import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import { membershipRequest } from "./api";
import type { View } from "./contracts";
import { MAX_PHOTO_BYTES, memoryPhotos, photoPath } from "./photo";
import { PHOTO_CHANGES_PER_DAY, photoChange, photoFile } from "./photo-api";
import { Repository } from "./repository";

// A person choosing their own picture, and a picture being answered. Everyone here is invented.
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

const origin = "https://slice.example";
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);
const owner = { subject: "owner", email: "owner@example.test", emailManaged: true };
const pat = { subject: "pat", email: "pat@example.test", emailManaged: true };

function setup() {
  const repo = new Repository(fixture.db);
  const photos = memoryPhotos();
  const command = async (identity: typeof owner, body: unknown) => {
    const { revision } = await repo.load();
    return membershipRequest(
      new Request(`${origin}/api/membership`, {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({ revision, command: body }),
      }),
      identity,
      repo,
      { photos },
    );
  };
  const change = (
    identity: typeof owner,
    body: Uint8Array | null,
    options: { method?: string; origin?: string; allowWrite?: () => Promise<boolean> } = {},
  ) =>
    photoChange(
      new Request(`${origin}/api/photos`, {
        method: options.method ?? (body ? "POST" : "DELETE"),
        headers: {
          origin: options.origin ?? origin,
          ...(body ? { "content-type": "image/jpeg" } : {}),
        },
        body: body as unknown as BodyInit | null,
      }),
      identity,
      repo,
      { photos, allowWrite: options.allowWrite },
    );
  const me = async (identity: typeof owner) =>
    (await repo.load()).members.find((m) => m.subject === identity.subject)!;
  return { repo, photos, command, change, me };
}

describe("a person's own picture", () => {
  it("is stored, named on their record, and told as an address of Slice OS's own", async () => {
    const { repo, photos, command, change, me } = setup();
    await command(pat, { type: "join" });
    const response = await change(pat, jpeg);
    expect(response.status).toBe(200);
    const [key] = photos.keys();
    expect(await response.json()).toEqual({ photo: photoPath(key) });
    expect((await me(pat)).photo).toBe(key);
    expect((await repo.history())[0]).toMatchObject({
      action: "profile.photo",
      before: { photo: null },
      after: { photo: key },
    });
    const view = (await (
      await membershipRequest(new Request(`${origin}/api/membership`), pat, repo, { photos })
    ).json()) as View;
    expect(view.me.photo).toBe(`/api/photos/${key}`);
    // A person's own activity names it; the access history leaves it out unless asked.
    expect((await repo.ownActivity((await me(pat)).id)).map((item) => item.action)).toEqual([
      "profile.photo",
    ]);
    expect((await repo.historyPage()).items.map((item) => item.action)).not.toContain(
      "profile.photo",
    );
  });

  it("replaces the one before it, which is not kept", async () => {
    const { photos, command, change, me } = setup();
    await command(pat, { type: "join" });
    await change(pat, jpeg);
    const [first] = photos.keys();
    await change(pat, png);
    expect(photos.keys()).toHaveLength(1);
    expect(photos.keys()[0]).not.toBe(first);
    expect((await photos.get(photos.keys()[0]))!.type).toBe("image/png");
    expect((await me(pat)).photo).toBe(photos.keys()[0]);
  });

  it("can be taken off, which is remembered so sign-in does not put Google's back", async () => {
    const { photos, command, change, me } = setup();
    await command(pat, { type: "join" });
    await change(pat, jpeg);
    expect((await change(pat, null)).status).toBe(200);
    expect(photos.keys()).toEqual([]);
    expect((await me(pat)).photo).toBeNull();
    const view = (await (
      await membershipRequest(
        new Request(`${origin}/api/membership`),
        pat,
        new Repository(fixture.db),
        {
          photos,
        },
      )
    ).json()) as View;
    expect(view.me).not.toHaveProperty("photo");
  });

  it("refuses what is not a picture, what is too large, and what did not come from the app", async () => {
    const { photos, command, change, me } = setup();
    await command(pat, { type: "join" });
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>");
    expect((await change(pat, svg)).status).toBe(415);
    expect(await change(pat, new TextEncoder().encode("GIF89a")).then((r) => r.status)).toBe(415);
    const large = new Uint8Array(MAX_PHOTO_BYTES + 1);
    large.set(jpeg);
    expect((await change(pat, large)).status).toBe(413);
    expect((await change(pat, jpeg, { origin: "https://evil.example" })).status).toBe(403);
    expect((await change(pat, jpeg, { method: "PUT" })).status).toBe(405);
    expect((await change(pat, jpeg, { allowWrite: async () => false })).status).toBe(429);
    expect(photos.keys()).toEqual([]);
    expect((await me(pat)).photo).toBeUndefined();
  });

  it("is not theirs to change before they have joined, or while suspended", async () => {
    const { photos, command, change, me } = setup();
    expect((await change(pat, jpeg)).status).toBe(403);
    const admin = (await (await command(owner, { type: "join" })).json()) as View;
    await command(pat, { type: "join" });
    await change(pat, jpeg);
    const kept = photos.keys();
    await command(owner, {
      type: "member.update",
      id: (await me(pat)).id,
      status: "suspended",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    });
    expect(admin.me.owner).toBe(true);
    expect((await change(pat, png)).status).toBe(403);
    expect((await change(pat, null)).status).toBe(403);
    expect(photos.keys()).toEqual(kept);
  });

  it("can be changed only so many times a day", async () => {
    const { command, change } = setup();
    await command(pat, { type: "join" });
    for (let count = 0; count < PHOTO_CHANGES_PER_DAY; count += 1)
      expect((await change(pat, jpeg)).status).toBe(200);
    const refused = await change(pat, jpeg);
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({
      error: "You have changed your picture many times today. Try again tomorrow.",
    });
  });

  it("goes when the person is removed", async () => {
    const { photos, command, change, me } = setup();
    await command(owner, { type: "join" });
    await command(pat, { type: "join" });
    await change(pat, jpeg);
    await change(owner, png);
    expect(photos.keys()).toHaveLength(2);
    const kept = (await me(owner)).photo;
    expect((await command(owner, { type: "member.remove", id: (await me(pat)).id })).status).toBe(
      200,
    );
    expect(photos.keys()).toEqual([kept]);
  });
});

describe("answering a picture", () => {
  it("answers it as data that a browser may keep, and never as a page", async () => {
    const { photos, command, change } = setup();
    await command(pat, { type: "join" });
    await change(pat, jpeg);
    const response = await photoFile(photos.keys()[0], { photos });
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(jpeg);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-type": "image/jpeg",
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'",
      "cross-origin-resource-policy": "same-origin",
    });
  });

  it("says there is nothing for a name that is not a picture's", async () => {
    const { photos } = setup();
    for (const key of ["0123456789abcdef0123456789abcdef", "../members", "", "ABCDEF"]) {
      const response = await photoFile(key, { photos });
      expect(response.status, key).toBe(404);
    }
    expect((await photoFile("0123456789abcdef0123456789abcdef", {})).status).toBe(503);
  });
});
