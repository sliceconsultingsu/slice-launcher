import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from "jose";
import { database, migrate } from "../../tests/database";
import { googleCallback, googleStart, safeNext, type GoogleEnv } from "./google";
import { sessionIdentity, SESSION_COOKIE } from "./session";
import { Repository } from "./repository";
import { enroll } from "./domain";
import type { Member } from "./contracts";

const origin = "https://slice.example";
const legacyIssuer = "https://snowy-voice-36a1.cloudflareaccess.com";
let fixture: Awaited<ReturnType<typeof database>>;
let keys: JWTVerifyGetKey;
let privateKey: CryptoKey;
let allowed = true;

beforeAll(async () => {
  fixture = await database();
  await migrate(fixture.db);
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "test" }] });
}, 30_000);
afterAll(async () => {
  await fixture?.runtime.dispose();
});
beforeEach(async () => {
  allowed = true;
  await fixture.db.prepare("DELETE FROM sessions").run();
  await fixture.db.prepare("DELETE FROM members").run();
});

function env(overrides: Partial<GoogleEnv> = {}): GoogleEnv {
  return {
    GOOGLE_CLIENT_ID: "client-id",
    GOOGLE_CLIENT_SECRET: "client-secret",
    LEGACY_ACCESS_ISSUER: legacyIssuer,
    AUTH_LIMITER: { limit: async () => ({ success: allowed }) } as unknown as RateLimit,
    MEMBERSHIP_DB: fixture.db as unknown as D1Database,
    ...overrides,
  };
}

async function idToken(claims: Record<string, unknown>) {
  return new SignJWT({
    email: "ana@g.syr.edu",
    email_verified: true,
    hd: "g.syr.edu",
    name: "Ana",
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setIssuer("https://accounts.google.com")
    .setAudience(typeof claims.aud === "string" ? claims.aud : "client-id")
    .setSubject(typeof claims.sub === "string" ? claims.sub : "google-sub-1")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
}

/** Runs start, then the callback with Google's token response built from `claims`. */
async function signIn(claims: Record<string, unknown> = {}, options: { next?: string } = {}) {
  const start = await googleStart(
    new Request(
      `${origin}/api/auth/google/start${options.next ? `?next=${encodeURIComponent(options.next)}` : ""}`,
    ),
    env(),
  );
  const location = new URL(start.headers.get("location") ?? "");
  const stateCookie = (start.headers.get("set-cookie") ?? "").split(";")[0];
  const nonce = location.searchParams.get("nonce");
  const state = location.searchParams.get("state");
  const exchanged: URLSearchParams[] = [];
  const response = await googleCallback(
    new Request(`${origin}/api/auth/google/callback?code=abc&state=${state}`, {
      headers: { Cookie: stateCookie },
    }),
    env(),
    {
      keys,
      fetch: async (_input, init) => {
        exchanged.push(new URLSearchParams(String(init?.body)));
        return Response.json({ id_token: await idToken({ nonce, ...claims }) });
      },
    },
  );
  return { start, location, response, exchanged };
}

function sessionCookie(response: Response) {
  const cookies = response.headers.getSetCookie();
  return cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`) && !c.includes("Max-Age=0"));
}

describe("Google sign-in", () => {
  it("start sends the browser to Google with PKCE, state and nonce", async () => {
    const { start, location } = await signIn();
    expect(start.status).toBe(302);
    expect(location.origin + location.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(location.searchParams.get("client_id")).toBe("client-id");
    expect(location.searchParams.get("redirect_uri")).toBe(`${origin}/api/auth/google/callback`);
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    expect(location.searchParams.get("scope")).toBe("openid email profile");
    // No hosted-domain hint: any Google account may sign in; membership approval decides access.
    expect(location.searchParams.has("hd")).toBe(false);
    expect(start.headers.get("set-cookie")).toMatch(
      /^__Host-slice_oauth=.*Max-Age=600; HttpOnly; Secure/,
    );
  });

  it("a verified Google account gets a session and lands on the account page", async () => {
    const { response, exchanged } = await signIn();
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/account");
    expect(exchanged[0].get("code_verifier")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const cookie = sessionCookie(response);
    expect(cookie).toBeDefined();
    const token = /=([^;]*)/.exec(cookie ?? "")?.[1];
    const identity = await sessionIdentity(
      new Request(origin, { headers: { Cookie: `${SESSION_COOKIE}=${token}` } }),
      fixture.db,
    );
    expect(identity).toEqual({
      subject: "https://accounts.google.com|google-sub-1",
      email: "ana@g.syr.edu",
      emailManaged: true,
    });
  });

  it("returns to the AI approval page when asked, and nowhere else", async () => {
    expect(
      (await signIn({}, { next: "/authorize?client_id=x" })).response.headers.get("location"),
    ).toBe("/authorize?client_id=x");
    expect(
      (await signIn({}, { next: "https://evil.example/" })).response.headers.get("location"),
    ).toBe("/account");
  });

  it.each([
    ["a personal Gmail account", { email: "ana@gmail.com", hd: undefined }],
    ["another Workspace organization", { email: "ana@other.edu", hd: "other.edu" }],
    [
      "a Google account using another provider's address",
      { email: "ana@outlook.com", hd: undefined },
    ],
  ])("lets %s sign in; membership approval still decides access", async (_label, claims) => {
    const { response } = await signIn(claims);
    expect(response.headers.get("location")).toBe("/account");
    const token = /=([^;]*)/.exec(sessionCookie(response) ?? "")?.[1];
    const identity = await sessionIdentity(
      new Request(origin, { headers: { Cookie: `${SESSION_COOKIE}=${token}` } }),
      fixture.db,
    );
    // The session carries whether Google manages the address, so a later invitation or owner
    // seat for that address can't be claimed through it.
    expect(identity.emailManaged).toBe(claims.email !== "ana@outlook.com");
  });

  it.each([
    ["unverified email", { email_verified: false }, "unverified"],
    ["a wrong nonce", { nonce: "replayed" }, "google"],
    ["a token for another app", { aud: "other-client" }, "google"],
  ])("refuses %s", async (_label, claims, code) => {
    const { response } = await signIn(claims as Record<string, unknown>);
    expect(response.headers.get("location")).toBe(`/account?sign_in_error=${code}`);
    expect(sessionCookie(response)).toBeUndefined();
  });

  it("refuses a callback whose state does not match the browser's", async () => {
    const response = await googleCallback(
      new Request(`${origin}/api/auth/google/callback?code=abc&state=forged`, {
        headers: { Cookie: "__Host-slice_oauth=real.verifier.nonce" },
      }),
      env(),
      { keys, fetch: async () => Response.json({}) },
    );
    expect(response.headers.get("location")).toBe("/account?sign_in_error=state");
  });

  it("fails closed when Google sign-in is not configured", async () => {
    const response = await googleStart(
      new Request(`${origin}/api/auth/google/start`),
      env({ GOOGLE_CLIENT_SECRET: "" }),
    );
    expect(response.headers.get("location")).toBe("/account?sign_in_error=unavailable");
  });

  it("limits completed sign-ins per address, and never counts or refuses starting one", async () => {
    const counted: string[] = [];
    const limiter = {
      limit: async ({ key }: { key: string }) => {
        counted.push(key);
        return { success: false };
      },
    } as unknown as RateLimit;
    const start = await googleStart(
      new Request(`${origin}/api/auth/google/start`, {
        headers: { "CF-Connecting-IP": "203.0.113.7" },
      }),
      env({ AUTH_LIMITER: limiter }),
    );
    expect(new URL(start.headers.get("location") ?? "").origin).toBe("https://accounts.google.com");
    expect(counted).toEqual([]);
    const callback = await googleCallback(
      new Request(`${origin}/api/auth/google/callback?code=abc&state=x`, {
        headers: { "CF-Connecting-IP": "203.0.113.7" },
      }),
      env({ AUTH_LIMITER: limiter }),
      { fetch: async () => Promise.reject(new Error("must not reach Google")) },
    );
    expect(callback.headers.get("location")).toBe("/account?sign_in_error=rate");
    expect(counted).toEqual(["google:203.0.113.7"]);
  });

  it("logs each attempt with its outcome and the account ID, never the email address", async () => {
    const lines: string[] = [];
    const log = vi
      .spyOn(console, "log")
      .mockImplementation((line: string) => void lines.push(line));
    try {
      await signIn({ sub: "google-sub-9" });
      await signIn({ email_verified: false });
      const mismatch = await googleCallback(
        new Request(`${origin}/api/auth/google/callback?code=abc&state=wrong`, {
          headers: { Cookie: "__Host-slice_oauth=right.verifier.nonce" },
        }),
        env(),
      );
      expect(mismatch.headers.get("location")).toBe("/account?sign_in_error=state");
    } finally {
      log.mockRestore();
    }
    expect(lines.map((line) => JSON.parse(line))).toEqual([
      {
        event: "sign_in_succeeded",
        subject: "https://accounts.google.com|google-sub-9",
        emailManaged: true,
        known: false,
      },
      { event: "sign_in_failed", reason: "unverified" },
      { event: "sign_in_failed", reason: "state" },
    ]);
    expect(lines.join("")).not.toContain("ana@");
  });

  it("re-links a member from their old Access identity on first Google sign-in", async () => {
    const repo = new Repository(fixture.db as unknown as D1Database);
    const state = await repo.load();
    const enrolled = enroll(
      state,
      { subject: `${legacyIssuer}|access-uuid`, email: "ana@g.syr.edu", emailManaged: true },
      { id: "ana", now: "2026-10-01T00:00:00.000Z" },
    );
    if (!enrolled.audit) throw new Error("expected enrollment");
    await repo.commit(state, { ...enrolled, audit: enrolled.audit });
    await signIn();
    const after = await repo.load();
    expect(after.members[0].subject).toBe("https://accounts.google.com|google-sub-1");
    expect((await repo.history())[0]).toMatchObject({ action: "member.identity_migrated" });
  });

  // Google only vouches for an address it manages: a Gmail address, or one whose Workspace
  // domain (hd) matches. Anything else must not claim an invitation, the owner seat or an
  // existing member's record by email.
  async function seed(subject: string | null, email: string, status = "invited") {
    const repo = new Repository(fixture.db as unknown as D1Database);
    const state = await repo.load();
    const next = structuredClone(state);
    next.members.push({
      id: `m-${email}`,
      subject,
      email,
      name: "",
      title: "",
      status: status as Member["status"],
      levelId: null,
      allow: [],
      deny: [],
      owner: false,
      joinedAt: "2026-10-01T00:00:00.000Z",
    });
    next.revision += 1;
    await repo.commit(state, {
      state: next,
      audit: {
        // History is kept between tests, and several of them seed the same address.
        id: `seed-${email}-${crypto.randomUUID()}`,
        at: "2026-10-01T00:00:00.000Z",
        actorId: "system",
        action: "member.invited",
        targetId: `m-${email}`,
        before: null,
        after: null,
      },
    });
    return repo;
  }

  it("refuses an address Google doesn't manage when it matches an invitation", async () => {
    await seed(null, "ana@outlook.com");
    const { response } = await signIn({ email: "ana@outlook.com", hd: undefined });
    expect(response.headers.get("location")).toBe("/account?sign_in_error=email");
    expect(sessionCookie(response)).toBeUndefined();
  });

  it("refuses a personal account using a member's Syracuse address, and leaves the member alone", async () => {
    const repo = await seed(`${legacyIssuer}|access-uuid`, "ana@g.syr.edu", "active");
    const { response } = await signIn({ email: "ana@g.syr.edu", hd: undefined });
    expect(response.headers.get("location")).toBe("/account?sign_in_error=email");
    expect((await repo.load()).members[0].subject).toBe(`${legacyIssuer}|access-uuid`);
  });

  // The picture on the Google account is the person's picture in Slice OS. Sign-in keeps its
  // address: on the member's record, or in a cookie until someone new or invited joins.
  const picture = "https://lh3.googleusercontent.com/a/ACg8ocInvented=s96-c";
  const photoCookie = (response: Response) =>
    response.headers.getSetCookie().find((c) => c.startsWith("__Host-slice_photo="));

  it("holds a new person's Google picture in a cookie until they ask to join", async () => {
    const repo = new Repository(fixture.db as unknown as D1Database);
    const { response } = await signIn({ picture });
    expect(photoCookie(response)).toBe(
      `__Host-slice_photo=${encodeURIComponent(picture)}; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax; Path=/`,
    );
    expect((await repo.load()).members).toEqual([]);
  });

  it("holds an invited person's picture the same way, and leaves the invitation as it was", async () => {
    const repo = await seed(null, "ana@g.syr.edu");
    const before = await repo.load();
    const { response } = await signIn({ picture });
    expect(photoCookie(response)).toContain(encodeURIComponent(picture));
    expect(await repo.load()).toEqual(before);
  });

  it("puts a member's Google picture on their record, and follows it when it changes", async () => {
    const repo = await seed("https://accounts.google.com|google-sub-1", "ana@g.syr.edu", "active");
    const first = await signIn({ picture });
    expect((await repo.load()).members[0].photo).toBe(picture);
    expect((await repo.history())[0]).toMatchObject({
      action: "member.photo",
      actorId: "m-ana@g.syr.edu",
      before: { photo: null },
      after: { photo: picture },
    });
    // Nothing is left in the browser once it is on the record.
    expect(photoCookie(first.response)).toMatch(/^__Host-slice_photo=; Max-Age=0;/);

    // Signing in again with the same picture writes nothing.
    const history = await repo.history();
    await signIn({ picture });
    expect(await repo.history()).toEqual(history);

    const changed = "https://lh3.googleusercontent.com/a/ACg8ocChanged=s96-c";
    await signIn({ picture: changed });
    expect((await repo.load()).members[0].photo).toBe(changed);
    expect((await repo.history())[0]).toMatchObject({
      before: { photo: picture },
      after: { photo: changed },
    });
  });

  it("gives a member moved off their old Access identity their picture in the same sign-in", async () => {
    const repo = await seed(`${legacyIssuer}|access-uuid`, "ana@g.syr.edu", "active");
    await signIn({ picture });
    const [member] = (await repo.load()).members;
    expect(member.subject).toBe("https://accounts.google.com|google-sub-1");
    expect(member.photo).toBe(picture);
  });

  it("keeps no picture that is not on Google's picture hosts, or none at all", async () => {
    const repo = await seed("https://accounts.google.com|google-sub-1", "ana@g.syr.edu", "active");
    for (const claim of ["https://evil.example/picture.png", "javascript:alert(1)", 7, undefined]) {
      const { response } = await signIn({ picture: claim });
      expect(sessionCookie(response)).toBeDefined();
      expect(photoCookie(response)).toMatch(/^__Host-slice_photo=; Max-Age=0;/);
    }
    expect((await repo.load()).members[0].photo).toBeUndefined();
  });

  it("a later sign-in without a picture leaves the one already kept", async () => {
    const repo = await seed("https://accounts.google.com|google-sub-1", "ana@g.syr.edu", "active");
    await signIn({ picture });
    await signIn({});
    expect((await repo.load()).members[0].photo).toBe(picture);
  });

  it("still signs the member in when their picture cannot be saved", async () => {
    const repo = await seed("https://accounts.google.com|google-sub-1", "ana@g.syr.edu", "active");
    const commit = vi
      .spyOn(Repository.prototype, "commit")
      .mockRejectedValueOnce(new Error("D1_ERROR: storage is unavailable"));
    const errors: string[] = [];
    const error = vi.spyOn(console, "error").mockImplementation((line) => {
      errors.push(String(line));
    });
    try {
      const { response } = await signIn({ picture });
      expect(response.headers.get("location")).toBe("/account");
      expect(sessionCookie(response)).toBeDefined();
      expect((await repo.load()).members[0].photo).toBeUndefined();
      expect(errors.join("")).toContain("sign_in_photo_not_saved");
      // Neither the address nor the person is written to the log.
      expect(errors.join("")).not.toContain("googleusercontent");
      expect(errors.join("")).not.toContain("ana@");
    } finally {
      commit.mockRestore();
      error.mockRestore();
    }
  });

  it("lets a Gmail or matching Workspace account claim its invitation", async () => {
    await seed(null, "ana@gmail.com");
    await seed(null, "bo@g.syr.edu");
    expect(
      sessionCookie((await signIn({ email: "ana@gmail.com", hd: undefined })).response),
    ).toBeDefined();
    expect(
      sessionCookie(
        (await signIn({ email: "bo@g.syr.edu", hd: "g.syr.edu", sub: "google-sub-2" })).response,
      ),
    ).toBeDefined();
  });
});

describe("safeNext", () => {
  it("only allows the AI approval page and the pass to a member app", () => {
    expect(safeNext("/authorize?client_id=x")).toBe("/authorize?client_id=x");
    expect(safeNext("/api/app-pass?app=notes&next=%2F")).toBe("/api/app-pass?app=notes&next=%2F");
    for (const value of [
      null,
      "/",
      "/account",
      "//evil.example/authorize?x",
      "/authorize\\@evil",
      "/api/app-pass",
      "/api/app-passes?app=notes",
      "//evil.example/api/app-pass?app=notes",
      "https://evil.example/authorize?x",
    ])
      expect(safeNext(value)).toBeNull();
  });
});
