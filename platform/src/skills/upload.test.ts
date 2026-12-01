// A skill's files sent to a one-time upload address as form uploads, one part per file
// (docs/skills.md). An app's address keeps taking JSON.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import { memoryFiles } from "../../tests/member-apps/memory-files";
import { people, who } from "../../tests/skills/harness";
import { MemberApps } from "../member-apps/service";
import type { Identity } from "../membership/contracts";
import { MAX_SKILL_UPLOAD_BYTES, uploadRequest } from "../member-apps/upload-route";
import { startUpload } from "../member-apps/uploads";
import { Skills } from "./service";
import { memorySkillStore } from "./store";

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

const SKILL =
  "---\nname: Slice slides\ndescription: Build a deck the Slice way.\n---\nOne message a slide.";
const PIXEL = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  ),
  (character) => character.charCodeAt(0),
);
const ana = who("ana");
const id = "slice-slides";

/** Ana owns the empty skill "slice-slides" and the empty app "notes". */
async function setup() {
  const { repository } = await people(fixture.db);
  const begin = (identity: Identity, thing: string, preview: boolean) =>
    startUpload(fixture.db, identity, thing, preview);
  const skills = new Skills({
    repository,
    store: memorySkillStore(),
    origin: "https://slice.example",
    startUpload: begin,
  });
  const service = new MemberApps({
    repository,
    files: memoryFiles(),
    origin: "https://slice.example",
    startUpload: begin,
  });
  await skills.create(ana, { id, name: "Untitled Skill 1", description: "A new, empty skill." });
  await service.create(ana, { id: "notes", name: "Notes", description: "Shared notes." });
  const deps = { db: fixture.db, service, skills };
  const token = async (thing = id, preview = false) =>
    (thing === id
      ? await skills.upload(ana, id, { preview })
      : await service.upload(ana, thing)
    ).address
      .split("/")
      .at(-1)!;
  return { skills, service, deps, token };
}

const form = (parts: Record<string, string | Uint8Array>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(parts))
    data.append(
      name,
      typeof value === "string"
        ? value
        : new File([value.slice().buffer as ArrayBuffer], name.split("/").at(-1)!),
    );
  return data;
};
const post = (token: string, body: BodyInit, headers: Record<string, string> = {}) =>
  new Request(`https://slice.example/api/app-upload/${token}`, { method: "POST", body, headers });
const file = (text: string) => new TextEncoder().encode(text);

describe("sending a skill's files to a one-time upload address", () => {
  it("publishes text and a picture as they were sent, and works once", async () => {
    const { skills, deps, token } = await setup();
    const address = await token();
    const response = await uploadRequest(
      post(address, form({ "SKILL.md": file(SKILL), "media/title.png": PIXEL })),
      address,
      deps,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id, version: 1, live: true, files: 2 });
    const picture = await skills.file(ana, id, "media/title.png");
    expect([...new Uint8Array(picture.body)]).toEqual([...PIXEL]);
    expect((await skills.open(ana, id)).instructions).toBe("One message a slide.");
    const again = await uploadRequest(
      post(address, form({ "SKILL.md": file(SKILL) })),
      address,
      deps,
    );
    expect(again.status).toBe(404);
    expect(((await again.json()) as { error: string }).error).toBe(
      "This upload address has been used or has expired. Ask for a new one with slice_skill_upload.",
    );
  });

  it("publishes a preview when the address was asked for as one, and takes plain text fields", async () => {
    const { skills, deps, token } = await setup();
    const address = await token(id, true);
    const response = await uploadRequest(post(address, form({ "SKILL.md": SKILL })), address, deps);
    expect(await response.json()).toMatchObject({ version: 1, preview: true, live: false });
    expect((await skills.open(ana, id)).previewVersion).toBe(1);
  });

  it("builds on what is there: adds files, removes named ones, and says which version it read", async () => {
    const { skills, deps, token } = await setup();
    await skills.publish(ana, id, {
      files: [
        { path: "SKILL.md", text: SKILL },
        { path: "references/a.md", text: "a" },
        { path: "references/b.md", text: "b" },
      ],
    });
    await skills.edit(ana, id, {
      base: 1,
      changes: [{ path: "references/a.md", text: "by hand" }],
    });
    let address = await token();
    const unseen = await uploadRequest(
      post(address, form({ "media/x.png": PIXEL })),
      address,
      deps,
    );
    expect(unseen.status).toBe(409);
    address = await token();
    const response = await uploadRequest(
      post(
        address,
        form({
          "media/x.png": PIXEL,
          remove: "references/b.md\n\nreferences/a.md\n",
          replaces: "2",
        }),
      ),
      address,
      deps,
    );
    expect(response.status).toBe(200);
    expect((await skills.open(ana, id)).files.map((item) => item.path)).toEqual([
      "SKILL.md",
      "media/x.png",
    ]);
  });

  it("says what is wrong with what was sent", async () => {
    const { deps, token } = await setup();
    const refused = async (body: BodyInit, headers?: Record<string, string>) => {
      const address = await token();
      const response = await uploadRequest(post(address, body, headers), address, deps);
      return [response.status, ((await response.json()) as { error: string }).error];
    };
    expect(
      await refused(JSON.stringify({ files: [] }), { "content-type": "application/json" }),
    ).toEqual([415, "Send a skill's files as form uploads, one part per file, named by its path."]);
    expect(await refused(form({ "deck.zip": file("x") }))).toEqual([
      400,
      '"deck.zip" is not a file type a skill can hold. Allowed: md, txt, csv, json, png, jpg, jpeg, gif, webp, svg, pdf, pptx, potx, docx, xlsx.',
    ]);
    expect((await refused(form({ "references/a.md": file("x") })))[1]).toMatch(/needs a SKILL.md/);
    expect((await refused(form({ replaces: "soon", "SKILL.md": file(SKILL) })))[1]).toBe(
      '"replaces" is a version number, such as 3.',
    );
    expect(
      (await refused("not a form", { "content-type": "multipart/form-data; boundary=x" }))[0],
    ).toBe(400);
  });

  it("refuses more than the limit without using the address up", async () => {
    const { deps, token } = await setup();
    const address = await token();
    const tooMuch = await uploadRequest(
      post(address, form({ "media/big.png": new Uint8Array(MAX_SKILL_UPLOAD_BYTES + 1) })),
      address,
      deps,
    );
    expect(tooMuch.status).toBe(413);
    const then = await uploadRequest(
      post(address, form({ "SKILL.md": file(SKILL) })),
      address,
      deps,
    );
    expect(then.status).toBe(200);
  }, 30_000);

  it("reads a request that names no content type as JSON, as it always has", async () => {
    const { deps, token } = await setup();
    const address = await token("notes");
    const bare = new Request(`https://slice.example/api/app-upload/${address}`, {
      method: "POST",
      body: new TextEncoder().encode(
        JSON.stringify({
          name: "Notes",
          description: "Shared notes.",
          guide: "# Notes",
          files: [{ path: "index.html", text: "<p>notes</p>" }],
        }),
      ),
    });
    expect(bare.headers.get("content-type")).toBeNull();
    expect((await uploadRequest(bare, address, deps)).status).toBe(200);
  });

  it("keeps an app's address for an app: JSON as before, and no form uploads", async () => {
    const { deps, token } = await setup();
    let address = await token("notes");
    const asForm = await uploadRequest(
      post(address, form({ "index.html": file("x") })),
      address,
      deps,
    );
    expect(asForm.status).toBe(400);
    expect(((await asForm.json()) as { error: string }).error).toMatch(/^Send JSON/);
    address = await token("notes");
    const asJson = await uploadRequest(
      post(
        address,
        JSON.stringify({
          name: "Notes",
          description: "Shared notes.",
          guide: "# Notes",
          files: [{ path: "index.html", text: "<p>notes</p>" }],
        }),
      ),
      address,
      deps,
    );
    expect(asJson.status).toBe(200);
  });
});
