import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import { Repository } from "./repository";
import { membershipRequest, errorResponse, PROFILE_EDITS_PER_DAY } from "./api";
import { applyCommand } from "./domain";
import { memoryPhotos } from "./photo";
import type { View, MemberRecord } from "./contracts";
let fixture: Awaited<ReturnType<typeof database>>;
beforeAll(async () => {
  fixture = await database();
  await migrate(fixture.db);
}, 30_000);
beforeEach(async () => {
  await reset(fixture.db);
});
afterAll(async () => {
  await fixture?.runtime.dispose();
});
it("runs onboarding, approval, privacy checks and revocation against D1", async () => {
  const { db } = fixture;
  const repo = new Repository(db);
  const owner = { subject: "owner", email: "owner@example.test", emailManaged: true };
  const person = { subject: "person", email: "person@example.test", emailManaged: true };
  const call = async (identity: typeof owner, body?: unknown, query = "") => {
    const req = new Request(
      `https://slice.example/api/membership${query}`,
      body
        ? {
            method: "POST",
            headers: { origin: "https://slice.example", "content-type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
    try {
      return await membershipRequest(req, identity, repo);
    } catch (e) {
      return errorResponse(e);
    }
  };
  expect(await (await call(person)).json()).toEqual({ needsEnrollment: true });
  let pending = (await (await call(person, { command: { type: "join" } })).json()) as View;
  expect(pending.me.status).toBe("pending");
  expect(pending.members).toEqual([]);
  expect((await call(person, undefined, "?view=history")).status).toBe(403);
  expect(
    (
      await call(person, {
        revision: pending.revision,
        command: {
          type: "member.add",
          name: "Other",
          email: "other@example.test",
          levelId: "member",
        },
      })
    ).status,
  ).toBe(403);
  const admin = (await (await call(owner, { command: { type: "join" } })).json()) as View;
  const approve = {
    type: "member.update",
    id: pending.me.id,
    status: "active",
    levelId: "member",
    owner: false,
    allow: [],
    deny: [],
  };
  expect((await call(owner, { revision: pending.revision, command: approve })).status).toBe(409);
  let current = (await (
    await call(owner, { revision: admin.revision, command: approve })
  ).json()) as View;
  pending = (await (await call(person)).json()) as View;
  expect(pending.me.status).toBe("active");
  expect(pending.members[0]).not.toHaveProperty("email");
  // Neither the member list nor history sends anyone's sign-in account ID to the browser.
  const managed = await (await call(owner)).text();
  expect(managed).toContain("person@example.test");
  expect(managed).not.toContain('"subject"');
  const shown = await (await call(owner, undefined, "?view=history")).text();
  expect(shown).toContain("member.signin");
  expect(shown).not.toContain('"subject"');
  expect((await repo.history())[0].after).toHaveProperty("subject");
  current = (await (
    await call(owner, { revision: current.revision, command: { ...approve, status: "suspended" } })
  ).json()) as View;
  expect((current.members.find((m) => m.id === pending.me.id) as MemberRecord).status).toBe(
    "suspended",
  );
  expect(((await (await call(person)).json()) as View).permissions).toEqual([]);
  expect(
    (
      await call(person, {
        revision: current.revision,
        command: { type: "profile.update", name: "Changed", title: "" },
      })
    ).status,
  ).toBe(403);
  expect(await (await call({ ...person, email: "other@example.test" })).json()).toHaveProperty(
    "error",
  );
});

it("rejects invalid envelopes and unrecognized methods without mutating D1", async () => {
  const repo = new Repository(fixture.db);
  const before = await repo.load();
  const identity = { subject: "unknown", email: "unknown@example.test", emailManaged: true };
  const invoke = async (method: string, body?: unknown) => {
    const request = new Request("https://slice.example/api/membership", {
      method,
      headers: { origin: "https://slice.example", "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    try {
      return await membershipRequest(request, identity, repo);
    } catch (error) {
      return errorResponse(error);
    }
  };
  expect((await invoke("DELETE")).status).toBe(405);
  for (const body of [
    { command: { type: "join" }, privilege: "owner" },
    { revision: -1, command: { type: "join" } },
    [],
  ]) {
    expect((await invoke("POST", body)).status).toBe(400);
  }
  expect(
    (
      await invoke("POST", {
        revision: 0,
        command: { type: "profile.update", name: "Unauthorized", title: "" },
      })
    ).status,
  ).toBe(403);
  expect(await repo.load()).toEqual(before);
  expect(await repo.history()).toEqual([]);
});
it("gives someone who joins a stored copy of the Google picture sign-in held for them", async () => {
  const repo = new Repository(fixture.db);
  const photos = memoryPhotos();
  const picture = "https://lh3.googleusercontent.com/a/ACg8ocInvented=s96-c";
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const asked: string[] = [];
  const fetchPhoto = (async (input: RequestInfo | URL) => {
    asked.push(String(input));
    return new Response(jpeg);
  }) as typeof fetch;
  const join = async (subject: string, cookie?: string) => {
    const { revision } = await repo.load();
    return membershipRequest(
      new Request("https://slice.example/api/membership", {
        method: "POST",
        headers: {
          origin: "https://slice.example",
          "content-type": "application/json",
          ...(cookie ? { Cookie: `__Host-slice_photo=${cookie}` } : {}),
        },
        body: JSON.stringify({ revision, command: { type: "join" } }),
      }),
      { subject, email: `${subject}@example.test`, emailManaged: true },
      repo,
      { photos, fetchPhoto },
    );
  };
  // Someone new.
  const joined = await join("pat", encodeURIComponent(picture));
  const [key] = photos.keys();
  expect(asked).toEqual(["https://lh3.googleusercontent.com/a/ACg8ocInvented=s256-c"]);
  expect(((await joined.json()) as View).me.photo).toBe(`/api/photos/${key}`);
  expect(joined.headers.getSetCookie()).toEqual([
    "__Host-slice_photo=; Max-Age=0; HttpOnly; Secure; SameSite=Lax; Path=/",
  ]);
  expect((await repo.history())[0]).toMatchObject({
    action: "member.signin",
    after: { photo: key },
  });
  // Joining again changes nothing and fetches nothing, whatever the cookie says now.
  const before = await repo.load();
  await join("pat", encodeURIComponent("https://lh3.googleusercontent.com/a/another"));
  expect(await repo.load()).toEqual(before);
  expect(asked).toHaveLength(1);
  expect(photos.keys()).toEqual([key]);
  // An address that is not a Google picture is not fetched, and a missing one is nothing.
  const odd = await join("quinn", encodeURIComponent("https://evil.example/picture.png"));
  expect(((await odd.json()) as View).me).not.toHaveProperty("photo");
  expect(((await (await join("rae")).json()) as View).me).not.toHaveProperty("photo");
  expect(asked).toHaveLength(1);
});
it("leaves no stray copy when someone cannot join after all", async () => {
  const repo = new Repository(fixture.db);
  const photos = memoryPhotos();
  let copies = 0;
  const fetchPhoto = (async () => {
    copies += 1;
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));
  }) as unknown as typeof fetch;
  // An address Google does not manage cannot claim the owner seat by email.
  await fixture.db
    .prepare("UPDATE organization SET owner_email = 'sam@example.test' WHERE id = 'slice'")
    .run();
  let status: number;
  try {
    status = (
      await membershipRequest(
        new Request("https://slice.example/api/membership", {
          method: "POST",
          headers: {
            origin: "https://slice.example",
            "content-type": "application/json",
            Cookie: `__Host-slice_photo=${encodeURIComponent("https://lh3.googleusercontent.com/a/invented")}`,
          },
          body: JSON.stringify({ command: { type: "join" } }),
        }),
        { subject: "sam", email: "sam@example.test", emailManaged: false },
        repo,
        { photos, fetchPhoto },
      )
    ).status;
  } catch (error) {
    status = (await errorResponse(error)).status;
  }
  expect(status).toBe(403);
  // The copy was made before the refusal, and taken away after it.
  expect(copies).toBe(1);
  expect(photos.keys()).toEqual([]);
});
it("keeps duplicate enrollment idempotent and protects invitations from another identity", async () => {
  const repo = new Repository(fixture.db);
  const owner = { subject: "owner", email: "owner@example.test", emailManaged: true };
  const member = { subject: "invited", email: "invited@example.test", emailManaged: true };
  const call = async (identity: typeof owner, command: unknown) => {
    const { revision } = await repo.load();
    const request = new Request("https://slice.example/api/membership", {
      method: "POST",
      headers: { origin: "https://slice.example", "content-type": "application/json" },
      body: JSON.stringify({ revision, command }),
    });
    try {
      return await membershipRequest(request, identity, repo);
    } catch (error) {
      return errorResponse(error);
    }
  };
  await call(owner, { type: "join" });
  await call(owner, {
    type: "member.add",
    email: member.email,
    name: "Invited",
    levelId: "member",
  });
  await call(
    { subject: "other", email: "other@example.test", emailManaged: true },
    { type: "join" },
  );
  expect(
    (await repo.load()).members.find((entry) => entry.email === member.email)?.subject,
  ).toBeNull();
  const joined = await call(member, { type: "join" });
  expect(((await joined.json()) as View).me.status).toBe("active");
  const before = await repo.load();
  const history = await repo.history();
  expect((await call(member, { type: "join" })).status).toBe(200);
  expect(await repo.load()).toEqual(before);
  expect(await repo.history()).toEqual(history);
  expect((await call({ ...member, subject: "forged-identity" }, { type: "join" })).status).toBe(
    403,
  );
  expect(
    (await call({ ...member, email: "different@example.test" }, { type: "join" })).status,
  ).toBe(403);
  expect(await repo.load()).toEqual(before);
});

it("logs a database failure's message, no other message, and tells the person nothing specific", async () => {
  const lines: string[] = [];
  const log = vi
    .spyOn(console, "error")
    .mockImplementation((line: string) => void lines.push(line));
  let response: Response;
  try {
    response = errorResponse(new Error(`D1_ERROR: no such table${"!".repeat(400)}`));
    // An app or tool failure may quote the record it was handling.
    errorResponse(new TypeError("Cannot read alumna Ana Diaz <ana@example.test>"));
    errorResponse("not an error");
  } finally {
    log.mockRestore();
  }
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({
    error: "Membership could not be loaded. Please try again.",
  });
  const [database, app, other] = lines.map((line) => JSON.parse(line));
  expect(database).toMatchObject({ event: "membership_request_failed", error: "Error" });
  expect(database.message).toMatch(/^D1_ERROR: no such table!/);
  expect(database.message).toHaveLength(300);
  expect(app).toEqual({ event: "membership_request_failed", error: "TypeError" });
  expect(other).toEqual({ event: "membership_request_failed", error: "UnknownError" });
  expect(lines.join("")).not.toContain("ana@example.test");
});

async function ownerAndPending() {
  const repo = new Repository(fixture.db);
  const owner = { subject: "owner", email: "owner@example.test", emailManaged: true };
  const person = { subject: "person", email: "person@example.test", emailManaged: true };
  const call = async (
    identity: typeof owner,
    body?: unknown,
    query = "",
    deps: Parameters<typeof membershipRequest>[3] = {},
  ) => {
    const req = new Request(
      `https://slice.example/api/membership${query}`,
      body
        ? {
            method: "POST",
            headers: { origin: "https://slice.example", "content-type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
    try {
      return await membershipRequest(req, identity, repo, deps);
    } catch (e) {
      return errorResponse(e);
    }
  };
  await call(owner, { command: { type: "join" } });
  await call(person, { command: { type: "join" } });
  const rename = async (identity: typeof owner, name: string) => {
    const view = (await (await call(identity)).json()) as View;
    return call(identity, {
      revision: view.revision,
      command: { type: "profile.update", name, title: "" },
    });
  };
  return { repo, owner, person, call, rename };
}

it("answers what one person said about themselves only to someone told about them", async () => {
  const { owner, person, call } = await ownerAndPending();
  const about = async (identity: typeof owner, id: string) => {
    const answer = await call(identity, undefined, `?person=${encodeURIComponent(id)}`);
    return { status: answer.status, body: (await answer.json()) as Record<string, unknown> };
  };
  const admin = (await (await call(owner)).json()) as View;
  const pending = (await (await call(person)).json()) as View;
  const details = {
    phone: "+1 (315) 555-0100",
    university: "Syracuse University",
    school: "",
    major: "Finance",
    year: "Junior",
    joinedSemester: "",
    graduationSemester: "",
    skills: ["Excel"],
    about: "I like messy data.",
  };
  for (const [identity, view] of [
    [owner, admin],
    [person, (await (await call(person)).json()) as View],
  ] as const)
    expect(
      (
        await call(identity, {
          revision: ((await (await call(identity)).json()) as View).revision,
          command: { type: "profile.update", name: view.me.name || "Pat", title: "", details },
        })
      ).status,
    ).toBe(200);
  // Someone waiting for approval is told about nobody but themselves.
  expect(await about(person, admin.me.id)).toEqual({
    status: 404,
    body: { error: "This profile is not available." },
  });
  expect(await about(person, pending.me.id)).toMatchObject({
    status: 200,
    body: { id: pending.me.id, whole: true, details: { phone: details.phone } },
  });
  // A Slice admin is sent all of it, the phone number too.
  expect(await about(owner, pending.me.id)).toMatchObject({
    status: 200,
    body: { whole: true, details: { phone: details.phone, about: details.about } },
  });
  // Once approved, the person is shown the admin's profile without the phone number.
  const latest = (await (await call(owner)).json()) as View;
  await call(owner, {
    revision: latest.revision,
    command: {
      type: "member.update",
      id: pending.me.id,
      status: "active",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    },
  });
  const shared = await about(person, admin.me.id);
  expect(shared).toMatchObject({
    status: 200,
    body: { id: admin.me.id, whole: false, details: { about: details.about, major: "Finance" } },
  });
  expect(JSON.stringify(shared.body)).not.toContain("555-0100");
  // Nobody is answered about someone who does not exist, in the same words as someone hidden.
  expect(await about(person, "nobody")).toEqual({
    status: 404,
    body: { error: "This profile is not available." },
  });
  // What they said is not in the list everyone is sent.
  expect(JSON.stringify(((await (await call(person)).json()) as View).members)).not.toContain(
    "messy data",
  );
});

it("saving an unchanged profile adds no history entry and no revision", async () => {
  const { repo, person, call, rename } = await ownerAndPending();
  expect((await rename(person, "Pat")).status).toBe(200);
  const before = (await (await call(person)).json()) as View;
  const entries = (await repo.history()).length;
  const again = await rename(person, "Pat");
  expect(again.status).toBe(200);
  expect(((await again.json()) as View).revision).toBe(before.revision);
  expect(await repo.history()).toHaveLength(entries);
});

it("caps how many profile edits one person can add to history in a day", async () => {
  const { repo, owner, person, rename } = await ownerAndPending();
  for (let i = 0; i < PROFILE_EDITS_PER_DAY; i++)
    expect((await rename(person, `Pat ${i}`)).status).toBe(200);
  const refused = await rename(person, "One more");
  expect(refused.status).toBe(429);
  expect(await refused.json()).toEqual({
    error: "You have changed your profile many times today. Try again tomorrow.",
  });
  expect((await repo.load()).members.find((m) => m.subject === "person")?.name).toBe(
    `Pat ${PROFILE_EDITS_PER_DAY - 1}`,
  );
  // One person's cap does not affect anyone else.
  expect((await rename(owner, "Olive")).status).toBe(200);
});

it("refuses changes once the per-person allowance is used up, before touching D1", async () => {
  const { repo, person, call, rename } = await ownerAndPending();
  const seen: string[] = [];
  const view = (await (await call(person)).json()) as View;
  const entries = (await repo.history()).length;
  const refused = await call(
    person,
    { revision: view.revision, command: { type: "profile.update", name: "Pat", title: "" } },
    "",
    {
      allowWrite: async (subject) => {
        seen.push(subject);
        return false;
      },
    },
  );
  expect(refused.status).toBe(429);
  expect(seen).toEqual(["person"]);
  expect(await repo.history()).toHaveLength(entries);
  // Reading is never counted, and a permitted change goes through.
  expect((await call(person, undefined, "", { allowWrite: async () => false })).status).toBe(200);
  expect((await rename(person, "Pat")).status).toBe(200);
});

it("keeps profile edits out of access history unless asked, and pages through the rest", async () => {
  const { owner, person, call, rename } = await ownerAndPending();
  for (let i = 0; i < 5; i++) await rename(person, `Pat ${i}`);
  type Page = { history: { action: string; id: string }[]; next: string | null };
  const read = async (query: string) =>
    (await (await call(owner, undefined, `?view=history${query}`)).json()) as Page;
  const quiet = await read("");
  expect(quiet.history.map((item) => item.action)).toEqual(["member.signin", "member.signin"]);
  expect(quiet.next).toBeNull();
  const everything = await read("&profileEdits=1");
  expect(everything.history).toHaveLength(7);
  expect(everything.history.slice(0, 5).every((item) => item.action === "profile.update")).toBe(
    true,
  );
  for (const bad of ["&before=", "&before=yesterday", "&before=2026-11-16T00:00:00.000Z~x"])
    expect((await call(owner, undefined, `?view=history${bad}`)).status).toBe(400);
});

it("reports the person an administrator's change leaves without active membership", async () => {
  const { repo, owner, person, call } = await ownerAndPending();
  const lost: string[] = [];
  const deps = {
    onAccessLoss: async (subject: string) => {
      const stored = (await repo.load()).members.find((m) => m.subject === subject);
      lost.push(`${subject}:${stored?.status ?? "removed"}`);
    },
  };
  const personId = (await repo.load()).members.find((m) => m.subject === "person")!.id;
  const set = async (status: string) => {
    const view = (await (await call(owner)).json()) as View;
    return call(
      owner,
      {
        revision: view.revision,
        command: {
          type: "member.update",
          id: personId,
          status,
          levelId: "member",
          allow: [],
          deny: [],
          owner: false,
        },
      },
      "",
      deps,
    );
  };
  // Approving takes nothing away, and neither does anything a person does to their own profile.
  expect((await set("active")).status).toBe(200);
  const mine = (await (await call(person)).json()) as View;
  await call(
    person,
    { revision: mine.revision, command: { type: "profile.update", name: "Pat", title: "" } },
    "",
    deps,
  );
  expect(lost).toEqual([]);
  // Suspension is stored before the person's apps are disconnected.
  expect((await set("suspended")).status).toBe(200);
  expect(lost).toEqual(["person:suspended"]);
  // Saving a suspended person again disconnects again, which is how a failed attempt is retried.
  expect((await set("suspended")).status).toBe(200);
  expect(lost).toEqual(["person:suspended", "person:suspended"]);
  expect((await set("active")).status).toBe(200);
  expect((await set("pending")).status).toBe(200);
  expect(lost.at(-1)).toBe("person:pending");
  // Removal disconnects first, while the record still exists, and again once it is gone, to
  // catch an app approved in between.
  const view = (await (await call(owner)).json()) as View;
  const removed = await call(
    owner,
    { revision: view.revision, command: { type: "member.remove", id: personId } },
    "",
    deps,
  );
  expect(removed.status).toBe(200);
  expect(lost.slice(-2)).toEqual(["person:pending", "person:removed"]);
  expect(lost).toHaveLength(5);
  expect((await repo.load()).members.some((m) => m.id === personId)).toBe(false);
});

it("never reports success when disconnecting fails: suspension stays saved, removal does not happen", async () => {
  const { repo, owner, person, call } = await ownerAndPending();
  const personId = (await repo.load()).members.find((m) => m.subject === "person")!.id;
  const update = {
    type: "member.update",
    id: personId,
    levelId: "member",
    allow: [],
    deny: [],
    owner: false,
  };
  let view = (await (await call(owner)).json()) as View;
  await call(owner, { revision: view.revision, command: { ...update, status: "active" } });
  let calls = 0;
  let broken = true;
  const deps = {
    onAccessLoss: async () => {
      calls += 1;
      if (broken) throw new Error("storage unavailable");
    },
  };
  // A stale revision and a person without permission are refused before anything runs.
  expect(
    (await call(owner, { revision: 0, command: { ...update, status: "suspended" } }, "", deps))
      .status,
  ).toBe(409);
  view = (await (await call(person)).json()) as View;
  expect(
    (
      await call(
        person,
        { revision: view.revision, command: { ...update, status: "suspended" } },
        "",
        deps,
      )
    ).status,
  ).toBe(403);
  expect(calls).toBe(0);

  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    // Suspension is what keeps someone out, so it is saved even though the disconnect failed.
    view = (await (await call(owner)).json()) as View;
    const suspended = await call(
      owner,
      { revision: view.revision, command: { ...update, status: "suspended" } },
      "",
      deps,
    );
    expect(suspended.status).toBe(502);
    expect(((await suspended.json()) as { error: string }).error).toMatch(/^The change was saved/);
    expect((await repo.load()).members.find((m) => m.id === personId)?.status).toBe("suspended");

    // Removal waits for the disconnect, so a failure leaves the person in place to try again.
    view = (await (await call(owner)).json()) as View;
    const removal = { revision: view.revision, command: { type: "member.remove", id: personId } };
    const refused = await call(owner, removal, "", deps);
    expect(refused.status).toBe(502);
    expect((await repo.load()).members.some((m) => m.id === personId)).toBe(true);
    expect(errors).toHaveBeenCalledTimes(2);

    // Once the store is back, the same two requests succeed.
    broken = false;
    expect(
      (
        await call(
          owner,
          { revision: view.revision, command: { ...update, status: "suspended" } },
          "",
          deps,
        )
      ).status,
    ).toBe(200);
    view = (await (await call(owner)).json()) as View;
    // If only the second pass after a removal fails, the removal still stands.
    let passes = 0;
    const secondPassFails = {
      onAccessLoss: async () => {
        passes += 1;
        if (passes === 2) throw new Error("storage unavailable");
      },
    };
    expect(
      (await call(owner, { ...removal, revision: view.revision }, "", secondPassFails)).status,
    ).toBe(200);
    expect(passes).toBe(2);
    expect((await repo.load()).members.some((m) => m.id === personId)).toBe(false);
    expect(errors).toHaveBeenCalledTimes(3);
  } finally {
    errors.mockRestore();
  }
});

it("saves an app's settings through the membership API, refusing a stale save", async () => {
  const repo = new Repository(fixture.db);
  const owner = { subject: "owner", email: "owner@example.test", emailManaged: true };
  const post = async (body: unknown) => {
    try {
      return await membershipRequest(
        new Request("https://slice.example/api/membership", {
          method: "POST",
          headers: { origin: "https://slice.example", "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
        owner,
        repo,
      );
    } catch (e) {
      return errorResponse(e);
    }
  };
  const joined = (await (await post({ command: { type: "join" } })).json()) as View;
  const command = {
    type: "app.update",
    id: "example",
    visibility: "public",
    managers: [joined.me.id],
    people: [],
  };
  const saved = (await (await post({ revision: joined.revision, command })).json()) as View;
  expect(saved.apps.find((app) => app.id === "example")).toMatchObject({
    canManage: true,
    visibility: "public",
    settings: { managers: [joined.me.id] },
  });
  const stale = await post({ revision: joined.revision, command: { ...command, managers: [] } });
  expect(stale.status).toBe(409);
  expect((await repo.load()).apps[0].managers).toEqual([joined.me.id]);
});

it("says Files is on only when it is told so", async () => {
  const { owner, call } = await ownerAndPending();
  const told = async (deps: Parameters<typeof membershipRequest>[3]) =>
    ((await (await call(owner, undefined, "", deps)).json()) as View).files;
  expect(await told({})).toBe(false);
  expect(await told({ files: false })).toBe(false);
  expect(await told({ files: true })).toBe(true);
});

it("lets a person start a member app from the Build page, under the same limits as their AI", async () => {
  const { repo, owner, person, call } = await ownerAndPending();
  const on = { appHost: "slice.example" };
  const revision = async () => ((await (await call(owner)).json()) as View).revision;
  const create = async (id: string, deps: Parameters<typeof membershipRequest>[3] = on) =>
    call(
      owner,
      {
        revision: await revision(),
        command: {
          type: "memberapp.create",
          id,
          name: "Kickoff checklist",
          description: "A checklist for kicking off a client project.",
          brief: { audience: "team", saves: true },
        },
      },
      "",
      deps,
    );
  // While member apps are switched off there is nowhere for an app to live.
  const refused = await create("too-early", {});
  expect(refused.status).toBe(400);
  expect(((await refused.json()) as { error: string }).error).toBe("Making apps is switched off.");
  expect((await repo.load()).memberApps).toEqual([]);
  const made = await create("kickoff");
  expect(made.status).toBe(200);
  const view = (await made.json()) as View;
  expect(view.making).toMatchObject({ used: 1, most: null, saves: false });
  expect(view.apps.find((item) => item.id === "kickoff")).toMatchObject({
    canManage: true,
    visibility: "private",
    member: {
      name: "Kickoff checklist",
      live: false,
      manage: { latest: 0, liveVersion: null, brief: { audience: "team", saves: true } },
    },
  });
  expect((await repo.load()).memberApps).toMatchObject([
    { id: "kickoff", latest: 0, live: null, brief: { audience: "team", saves: true } },
  ]);
  // The view says when an app can save data, so the page does not have to guess.
  const saving = (await (
    await call(owner, undefined, "", { ...on, appServer: true })
  ).json()) as View;
  expect(saving.making).toMatchObject({ saves: true });
  // Someone whose membership is not active yet cannot start one, and is told nothing of making.
  const pending = (await (await call(person, undefined, "", on)).json()) as View;
  expect(pending.making).toBeUndefined();
  const early = await call(
    person,
    {
      revision: pending.revision,
      command: { type: "memberapp.create", id: "mine", name: "Mine", description: "Mine." },
    },
    "",
    on,
  );
  expect(early.status).toBe(403);
  // The same refusals as when an AI creates it: a name in use, and one that cannot be an address.
  expect((await create("kickoff")).status).toBe(409);
  expect((await create("No Spaces")).status).toBe(400);
  // And the same pace: a Slice admin is not held to ten new apps in a day...
  for (let n = 2; n <= 11; n += 1) expect((await create(`kickoff-${n}`)).status).toBe(200);
  expect((await repo.load()).memberApps).toHaveLength(11);
  // ...and a member is, however they were created.
  const member = (await (await call(person)).json()) as View;
  await call(owner, {
    revision: await revision(),
    command: {
      type: "member.update",
      id: member.me.id,
      status: "active",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    },
  });
  const theirs = async (id: string) =>
    call(
      person,
      {
        revision: ((await (await call(person)).json()) as View).revision,
        command: { type: "memberapp.create", id, name: "Mine", description: "Mine." },
      },
      "",
      on,
    );
  // A member can hold five apps at a time, so they delete as they go, as a runaway AI might.
  for (let n = 1; n <= 10; n += 1) {
    expect((await theirs(`mine-${n}`)).status).toBe(200);
    const view = (await (await call(person)).json()) as View;
    expect(
      (
        await call(person, {
          revision: view.revision,
          command: { type: "memberapp.delete", id: `mine-${n}` },
        })
      ).status,
    ).toBe(200);
  }
  const eleventh = await theirs("mine-11");
  expect(eleventh.status).toBe(429);
  expect(((await eleventh.json()) as { error: string }).error).toMatch(/Try again tomorrow/);
});

it("takes a member app offline and deletes it through the membership API, but does not publish one", async () => {
  const { repo, owner, call } = await ownerAndPending();
  const revision = async () => ((await (await call(owner)).json()) as View).revision;
  const app = { id: "notes", name: "Notes", description: "Shared notes." };
  // Publishing belongs to the AI tools, which store the app's files with the change.
  const refused = await call(owner, {
    revision: await revision(),
    command: { type: "memberapp.publish", ...app, powers: [] },
  });
  expect(refused.status).toBe(400);
  expect(((await refused.json()) as { error: string }).error).toMatch(/connected AI/);
  expect((await repo.load()).memberApps).toEqual([]);
  // An app that exists (made here the way the tools make one) is managed from its page.
  let state = await repo.load();
  await repo.commit(
    state,
    applyCommand(state, "owner", { type: "memberapp.create", ...app }, { id: "c", now: "now" }),
  );
  state = await repo.load();
  await repo.commit(
    state,
    applyCommand(
      state,
      "owner",
      { type: "memberapp.publish", ...app, powers: [] },
      { id: "p", now: "now" },
    ),
  );
  const offline = await call(
    owner,
    { revision: await revision(), command: { type: "memberapp.live", id: "notes", version: null } },
    "",
    { appHost: "slice.example" },
  );
  expect(offline.status).toBe(200);
  const view = (await offline.json()) as View;
  expect(view.appHost).toBe("slice.example");
  expect(view.apps.find((item) => item.id === "notes")?.member).toMatchObject({ live: false });
  // Making a version live describes the app as that version did, from its saved record. Whatever
  // the browser says the version was called is ignored.
  await repo.commit(
    await repo.load(),
    {
      state: { ...(await repo.load()), revision: (await repo.load()).revision + 1 },
      audit: {
        id: "v",
        at: "now",
        actorId: "x",
        action: "test",
        targetId: "notes",
        before: null,
        after: null,
      },
    },
    {
      version: {
        appId: "notes",
        version: 1,
        at: "now",
        publishedBy: "x",
        store: "s",
        server: null,
        name: "As published",
        description: "What version 1 said.",
        guide: "",
        powers: [{ id: "edit", label: "Edit" }],
        files: [],
      },
    },
  );
  const live = await call(
    owner,
    {
      revision: await revision(),
      command: {
        type: "memberapp.live",
        id: "notes",
        version: 1,
        as: { name: "Whatever the browser says", description: "x", powers: [] },
      },
    },
    "",
    { appHost: "slice.example" },
  );
  expect(live.status).toBe(200);
  expect((await repo.load()).memberApps).toMatchObject([
    { live: 1, name: "As published", powers: [{ id: "edit", label: "Edit" }] },
  ]);
  const deleted = await call(owner, {
    revision: await revision(),
    command: { type: "memberapp.delete", id: "notes" },
  });
  expect(deleted.status).toBe(200);
  expect((await repo.load()).memberApps).toMatchObject([
    { id: "notes", deletedAt: expect.any(String) },
  ]);
});
it("sends a person their own use of apps and nobody else's, and forgets it when they are removed", async () => {
  const { db } = fixture;
  const repo = new Repository(db);
  const owner = { subject: "owner", email: "owner@example.test", emailManaged: true };
  const person = { subject: "person", email: "person@example.test", emailManaged: true };
  const asked: string[] = [];
  const forgotten: string[] = [];
  const deps = {
    usage: async (memberId: string) => {
      asked.push(memberId);
      return [{ appId: "notes", opens: 2, seconds: 90, lastDay: "2026-12-01" }];
    },
    forgetUsage: async (memberId: string) => void forgotten.push(memberId),
  };
  const call = async (identity: typeof owner, body?: unknown, query = "", using: object = deps) => {
    const req = new Request(
      `https://slice.example/api/membership${query}`,
      body
        ? {
            method: "POST",
            headers: { origin: "https://slice.example", "content-type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
    try {
      return await membershipRequest(req, identity, repo, using);
    } catch (e) {
      return errorResponse(e);
    }
  };
  const admin = (await (await call(owner, { command: { type: "join" } })).json()) as View;
  const joined = (await (await call(person, { command: { type: "join" } })).json()) as View;
  // Each person is asked about by their own ID, whoever they are.
  expect(await (await call(person, undefined, "?view=mine")).json()).toMatchObject({
    usage: [{ appId: "notes", opens: 2, seconds: 90 }],
  });
  await call(owner, undefined, "?view=mine");
  expect(asked).toEqual([joined.me.id, admin.me.id]);
  // Nothing about use is in what anyone is sent about other people.
  expect(JSON.stringify(await (await call(owner)).json())).not.toContain("seconds");
  // Without anywhere to read it from, there is none.
  expect(await (await call(person, undefined, "?view=mine", {})).json()).toMatchObject({
    usage: [],
  });
  const latest = (await (await call(owner)).json()) as View;
  const removed = await call(owner, {
    revision: latest.revision,
    command: { type: "member.remove", id: joined.me.id },
  });
  expect(removed.status).toBe(200);
  expect(forgotten).toEqual([joined.me.id]);
});
it("sends a person their use by day, and how many people used the apps they own and no others", async () => {
  const { db } = fixture;
  const repo = new Repository(db);
  const owner = { subject: "owner", email: "owner@example.test", emailManaged: true };
  const person = { subject: "person", email: "person@example.test", emailManaged: true };
  const asked: string[][] = [];
  const deps = {
    appHost: "slice.example",
    usageByDay: async (memberId: string) => [
      { day: "2026-12-09", opens: 2, seconds: 90, memberId },
    ],
    trends: async (appIds: string[]) => {
      asked.push(appIds);
      return {
        from: "2026-12-08",
        apps: [{ appId: "mine", people: 3, opens: 5, byDay: [{ day: "2026-12-09", people: 3 }] }],
      };
    },
  };
  const call = async (identity: typeof owner, body?: unknown, query = "", using: object = deps) => {
    const req = new Request(
      `https://slice.example/api/membership${query}`,
      body
        ? {
            method: "POST",
            headers: { origin: "https://slice.example", "content-type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
    try {
      return await membershipRequest(req, identity, repo, using);
    } catch (e) {
      return errorResponse(e);
    }
  };
  await call(owner, { command: { type: "join" } });
  const joined = (await (await call(person, { command: { type: "join" } })).json()) as View;
  const revision = async () => ((await (await call(owner)).json()) as View).revision;
  const standing = async (status: "active" | "suspended") =>
    call(owner, {
      revision: await revision(),
      command: {
        type: "member.update",
        id: joined.me.id,
        status,
        levelId: "member",
        owner: false,
        allow: [],
        deny: [],
      },
    });
  expect((await standing("active")).status).toBe(200);
  const create = async (id: string, by: typeof owner) =>
    call(by, {
      revision: await revision(),
      command: { type: "memberapp.create", id, name: id, description: `${id}.` },
    });
  expect((await create("mine", person)).status).toBe(200);
  expect((await create("unused", person)).status).toBe(200);
  expect((await create("theirs", owner)).status).toBe(200);
  // The person is told about the two they own: one that was used, and one nobody used.
  const mine = await (await call(person, undefined, "?view=mine")).json();
  expect(mine).toMatchObject({
    days: [{ day: "2026-12-09", opens: 2, seconds: 90, memberId: joined.me.id }],
    trends: {
      from: "2026-12-08",
      apps: [
        { appId: "mine", people: 3, opens: 5, byDay: [{ day: "2026-12-09", people: 3 }] },
        { appId: "unused", people: 0, opens: 0, byDay: [] },
      ],
    },
  });
  // A Slice admin can run every app, and is still told only about the ones they own.
  await call(owner, undefined, "?view=mine");
  expect(asked).toEqual([["mine", "unused"], ["theirs"]]);
  // Without anywhere to read them from there is no use by day and nothing about any app.
  const bare = (await (
    await call(person, undefined, "?view=mine", { appHost: "slice.example" })
  ).json()) as { days: unknown[] };
  expect(bare.days).toEqual([]);
  expect(bare).not.toHaveProperty("trends");
  // Someone suspended is told about no app.
  expect((await standing("suspended")).status).toBe(200);
  expect(await (await call(person, undefined, "?view=mine")).json()).not.toHaveProperty("trends");
});
