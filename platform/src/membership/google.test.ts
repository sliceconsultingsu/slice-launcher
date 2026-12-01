import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from "jose";
import { database, migrate } from "../../tests/database";
import { googleCallback, googleStart, safeNext, type GoogleEnv } from "./google";
import { sessionIdentity, SESSION_COOKIE } from "./session";
import { Repository } from "./repository";
import { choosePhoto, enroll } from "./domain";
import { memoryPhotos, type PhotoStore } from "./photo";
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
async function signIn(
  claims: Record<string, unknown> = {},
  options: { next?: string; photos?: PhotoStore; fetchPhoto?: typeof fetch } = {},
) {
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
      photos: options.photos,
      fetchPhoto: options.fetchPhoto,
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

  // The first time someone signs in, the picture on their Google account becomes their picture
  // in Slice OS: a copy is stored and named on their record. After that it is theirs to change,
  // and sign-in leaves it alone.
  const picture = "https://lh3.googleusercontent.com/a/ACg8ocInvented=s96-c";
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const photoCookie = (response: Response) =>
    response.headers.getSetCookie().find((c) => c.startsWith("__Host-slice_photo="));
  /** A stand-in for Google's picture host, and where the copies go. */
  function google(answer: () => Response | Promise<Response> = () => new Response(jpeg)) {
    const asked: string[] = [];
    const photos = memoryPhotos();
    const fetchPhoto = (async (input: RequestInfo | URL) => {
      asked.push(String(input));
      return answer();
    }) as typeof fetch;
    return { asked, photos, fetchPhoto };
  }
  const googleSubject = "https://accounts.google.com|google-sub-1";

  it("holds a new person's Google picture address in a cookie until they ask to join", async () => {
    const repo = new Repository(fixture.db as unknown as D1Database);
    const { asked, photos, fetchPhoto } = google();
    const { response } = await signIn({ picture }, { photos, fetchPhoto });
    expect(photoCookie(response)).toBe(
      `__Host-slice_photo=${encodeURIComponent(picture)}; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax; Path=/`,
    );
    // Nothing is fetched or stored for someone who has no record yet.
    expect(asked).toEqual([]);
    expect(photos.keys()).toEqual([]);
    expect((await repo.load()).members).toEqual([]);
  });

  it("holds an invited person's picture the same way, and leaves the invitation as it was", async () => {
    const repo = await seed(null, "ana@g.syr.edu");
    const before = await repo.load();
    const { photos, fetchPhoto } = google();
    const { response } = await signIn({ picture }, { photos, fetchPhoto });
    expect(photoCookie(response)).toContain(encodeURIComponent(picture));
    expect(await repo.load()).toEqual(before);
  });

  it("stores a copy of a member's Google picture the first time, and never again", async () => {
    const repo = await seed(googleSubject, "ana@g.syr.edu", "active");
    const { asked, photos, fetchPhoto } = google();
    const first = await signIn({ picture }, { photos, fetchPhoto });
    // Asked of Google at the size Slice OS keeps.
    expect(asked).toEqual(["https://lh3.googleusercontent.com/a/ACg8ocInvented=s256-c"]);
    const [key] = photos.keys();
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(new Uint8Array((await photos.get(key))!.body)).toEqual(jpeg);
    expect((await photos.get(key))!.type).toBe("image/jpeg");
    expect((await repo.load()).members[0].photo).toBe(key);
    expect((await repo.history())[0]).toMatchObject({
      action: "member.photo",
      actorId: "m-ana@g.syr.edu",
      before: { photo: null },
      after: { photo: key },
    });
    // Nothing is left in the browser once it is on the record.
    expect(photoCookie(first.response)).toMatch(/^__Host-slice_photo=; Max-Age=0;/);

    // A later sign-in changes nothing, even with another picture at Google.
    const history = await repo.history();
    await signIn(
      { picture: "https://lh3.googleusercontent.com/a/ACg8ocChanged=s96-c" },
      { photos, fetchPhoto },
    );
    expect(asked).toHaveLength(1);
    expect(photos.keys()).toEqual([key]);
    expect((await repo.load()).members[0].photo).toBe(key);
    expect(await repo.history()).toEqual(history);
  });

  it("leaves alone someone who chose their own picture, or chose to have none", async () => {
    const repo = await seed(googleSubject, "ana@g.syr.edu", "active");
    const { asked, photos, fetchPhoto } = google();
    for (const chosen of ["0123456789abcdef0123456789abcdef", null]) {
      const state = await repo.load();
      await repo.commit(
        state,
        choosePhoto(state, googleSubject, chosen, {
          id: crypto.randomUUID(),
          now: new Date().toISOString(),
        }),
      );
      await signIn({ picture }, { photos, fetchPhoto });
      expect((await repo.load()).members[0].photo).toBe(chosen);
    }
    expect(asked).toEqual([]);
  });

  it("replaces the Google address an earlier release kept with a stored copy", async () => {
    const repo = await seed(googleSubject, "ana@g.syr.edu", "active");
    const state = await repo.load();
    const next = structuredClone(state);
    next.members[0].photo = picture;
    next.revision += 1;
    await repo.commit(state, {
      state: next,
      audit: {
        id: crypto.randomUUID(),
        at: "2026-11-30T00:00:00.000Z",
        actorId: "system",
        action: "member.photo",
        targetId: next.members[0].id,
        before: null,
        after: null,
      },
    });
    const { photos, fetchPhoto } = google();
    await signIn({ picture }, { photos, fetchPhoto });
    expect((await repo.load()).members[0].photo).toBe(photos.keys()[0]);
  });

  it("gives a member moved off their old Access identity their picture in the same sign-in", async () => {
    const repo = await seed(`${legacyIssuer}|access-uuid`, "ana@g.syr.edu", "active");
    const { photos, fetchPhoto } = google();
    await signIn({ picture }, { photos, fetchPhoto });
    const [member] = (await repo.load()).members;
    expect(member.subject).toBe(googleSubject);
    expect(member.photo).toBe(photos.keys()[0]);
  });

  it("keeps no picture that is not on Google's picture hosts, or none at all", async () => {
    const repo = await seed(googleSubject, "ana@g.syr.edu", "active");
    const { asked, photos, fetchPhoto } = google();
    for (const claim of ["https://evil.example/picture.png", "javascript:alert(1)", 7, undefined]) {
      const { response } = await signIn({ picture: claim }, { photos, fetchPhoto });
      expect(sessionCookie(response)).toBeDefined();
      expect(photoCookie(response)).toMatch(/^__Host-slice_photo=; Max-Age=0;/);
    }
    expect(asked).toEqual([]);
    expect((await repo.load()).members[0].photo).toBeUndefined();
  });

  it("signs the member in without a picture when Google's answer is not one, and tries again next time", async () => {
    const repo = await seed(googleSubject, "ana@g.syr.edu", "active");
    const answers: (() => Response | Promise<Response>)[] = [
      () => new Response("gone", { status: 404 }),
      () => new Response("<svg xmlns='http://www.w3.org/2000/svg'/>"),
      () => new Response(new Uint8Array(600 * 1024).fill(0xff)),
      () => Promise.reject(new Error("network")),
    ];
    for (const answer of answers) {
      const { photos, fetchPhoto } = google(answer);
      const { response } = await signIn({ picture }, { photos, fetchPhoto });
      expect(sessionCookie(response)).toBeDefined();
      expect(photos.keys()).toEqual([]);
      expect((await repo.load()).members[0].photo).toBeUndefined();
    }
    const { photos, fetchPhoto } = google();
    await signIn({ picture }, { photos, fetchPhoto });
    expect((await repo.load()).members[0].photo).toBe(photos.keys()[0]);
  });

  it("keeps no picture where there is nowhere to store one", async () => {
    const repo = await seed(googleSubject, "ana@g.syr.edu", "active");
    const { response } = await signIn({ picture });
    expect(sessionCookie(response)).toBeDefined();
    expect((await repo.load()).members[0].photo).toBeUndefined();
  });

  it("still signs the member in when their picture cannot be saved, and keeps no stray copy", async () => {
    const repo = await seed(googleSubject, "ana@g.syr.edu", "active");
    const { photos, fetchPhoto } = google();
    const commit = vi
      .spyOn(Repository.prototype, "commit")
      .mockRejectedValueOnce(new Error("D1_ERROR: storage is unavailable"));
    const errors: string[] = [];
    const error = vi.spyOn(console, "error").mockImplementation((line) => {
      errors.push(String(line));
    });
    try {
      const { response } = await signIn({ picture }, { photos, fetchPhoto });
      expect(response.headers.get("location")).toBe("/account");
      expect(sessionCookie(response)).toBeDefined();
      expect((await repo.load()).members[0].photo).toBeUndefined();
      expect(photos.keys()).toEqual([]);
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
