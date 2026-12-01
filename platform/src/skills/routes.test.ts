import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import { people, who } from "../../tests/skills/harness";
import { memoryDownloads } from "./downloads";
import { downloadRequest, fileRequest, infoRequest, saveRequest, ticketRequest } from "./routes";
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
  "---\nname: Slice slides\ndescription: Build a deck the Slice way.\n---\n<script>alert(1)</script> One message a slide.";
const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
const id = "slice-slides";
const origin = "https://slice.example";
const ana = who("ana");
const max = who("max");
const sam = who("sam");

/** Ana's live skill, shared with Max as a viewer. Sam is not on it. */
async function setup() {
  const { repository, save } = await people(fixture.db);
  const store = memorySkillStore();
  const skills = new Skills({ repository, store, origin });
  await skills.create(ana, { id, name: "Untitled Skill 1", description: "A new, empty skill." });
  await skills.publish(ana, id, {
    files: [
      { path: "SKILL.md", text: SKILL },
      { path: "references/rules.md", text: "# Rules" },
      { path: "media/title.png", base64: PIXEL },
      { path: "media/logo.svg", text: SVG },
    ],
  });
  await save("ana-sub", {
    type: "app.update",
    id,
    visibility: "private",
    managers: ["ana-member"],
    editors: [],
    people: [{ memberId: "max-member", powers: [] }],
  });
  return { skills, deps: { skills }, repository, store };
}

const get = (path: string) => new Request(`${origin}${path}`);
const file = (path: string) => get(`/api/skills/${id}/file?path=${encodeURIComponent(path)}`);
const edit = (
  headers: Record<string, string>,
  body = { base: 1, changes: [{ path: "references/rules.md", text: "# New" }] },
) =>
  new Request(`${origin}/api/skills/${id}/files`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
const own = { origin, "content-type": "application/json" };
const error = async (response: Response) => ((await response.json()) as { error: string }).error;

describe("the skill page's API", () => {
  it("describes the skill to someone who can open it", async () => {
    const { deps } = await setup();
    const response = await infoRequest(max, id, deps);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toMatchObject({
      id,
      name: "Slice slides",
      role: "viewer",
      added: false,
      version: 1,
      files: [
        { path: "SKILL.md", group: "instructions" },
        { path: "media/logo.svg", group: "media", kind: "picture" },
        { path: "media/title.png", group: "media", kind: "picture" },
        { path: "references/rules.md", group: "references", kind: "text" },
      ],
    });
  });

  it("answers someone who is not on the skill as it answers an ID nobody has", async () => {
    const { deps } = await setup();
    for (const ask of [
      (skill: string) => infoRequest(sam, skill, deps),
      (skill: string) =>
        fileRequest(get(`/api/skills/${skill}/file?path=SKILL.md`), sam, skill, deps),
      (skill: string) => downloadRequest(sam, skill, deps),
    ]) {
      const [theirs, none] = [await ask(id), await ask("nobody-has-this")];
      expect(theirs.status).toBe(404);
      expect(await theirs.text()).toBe(await none.text());
    }
    expect((await infoRequest(ana, id, {})).status).toBe(404);
  });

  it("answers a picture so that it shows and cannot run", async () => {
    const { deps } = await setup();
    const png = await fileRequest(file("media/title.png"), max, id, deps);
    expect(png.status).toBe(200);
    expect(png.headers.get("content-type")).toBe("image/png");
    expect(png.headers.get("content-disposition")).toBe('inline; filename="title.png"');
    expect(Buffer.from(await png.arrayBuffer()).toString("base64")).toBe(PIXEL);
    const svg = await fileRequest(file("media/logo.svg"), max, id, deps);
    expect(svg.headers.get("content-type")).toBe("image/svg+xml");
    for (const response of [png, svg]) {
      expect(response.headers.get("content-security-policy")).toBe("sandbox; default-src 'none'");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin");
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("answers text as plain characters and as a download", async () => {
    const { deps } = await setup();
    const response = await fileRequest(file("SKILL.md"), max, id, deps);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="SKILL.md"');
    expect(response.headers.get("content-security-policy")).toBe("sandbox; default-src 'none'");
    expect(await response.text()).toBe(SKILL);
  });

  it("answers a document as a download of its own type, never shown in the page", async () => {
    const { skills, deps } = await setup();
    await skills.publish(ana, id, {
      files: [{ path: "media/template.pptx", base64: Buffer.from("PK deck").toString("base64") }],
    });
    const response = await fileRequest(file("media/template.pptx"), ana, id, deps);
    expect(response.headers.get("content-type")).toBe(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    );
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="template.pptx"',
    );
    expect(response.headers.get("content-security-policy")).toBe("sandbox; default-src 'none'");
    expect(await response.text()).toBe("PK deck");
  });

  it("refuses a file that is not there, and a request without a path", async () => {
    const { deps } = await setup();
    expect((await fileRequest(file("media/none.png"), max, id, deps)).status).toBe(404);
    expect((await fileRequest(get(`/api/skills/${id}/file`), max, id, deps)).status).toBe(400);
  });

  it("saves an owner's change by hand, from Slice OS's own pages only", async () => {
    const { skills, deps } = await setup();
    expect(
      await error(
        await saveRequest(edit({ ...own, origin: "https://evil.example" }), ana, id, deps),
      ),
    ).toBe("This request must come from the Slice app.");
    expect((await saveRequest(edit({ origin }), ana, id, deps)).status).toBe(415);
    expect((await saveRequest(edit(own), max, id, deps)).status).toBe(403);
    expect((await saveRequest(get(`/api/skills/${id}/files`), ana, id, deps)).status).toBe(405);
    const limited = await saveRequest(edit(own), ana, id, {
      skills,
      allowWrite: async () => false,
    });
    expect(limited.status).toBe(429);
    const saved = await saveRequest(edit(own), ana, id, deps);
    expect(await saved.json()).toEqual({ id, version: 2 });
    expect((await skills.open(ana, id)).previewVersion).toBe(2);
  });

  it("adds and removes files sent from the page as a form", async () => {
    const { skills, deps } = await setup();
    const send = (
      parts: Record<string, string | Uint8Array>,
      headers: Record<string, string> = { origin },
    ) => {
      const form = new FormData();
      for (const [name, value] of Object.entries(parts))
        form.append(
          name,
          typeof value === "string" ? value : new File([value.slice().buffer as ArrayBuffer], "x"),
        );
      return new Request(`${origin}/api/skills/${id}/files`, {
        method: "POST",
        headers,
        body: form,
      });
    };
    const deck = new TextEncoder().encode("PK deck");
    expect(
      await error(
        await saveRequest(
          send({ base: "1", "media/deck.pptx": deck }, { origin: "https://evil.example" }),
          ana,
          id,
          deps,
        ),
      ),
    ).toBe("This request must come from the Slice app.");
    expect(await error(await saveRequest(send({ "media/deck.pptx": deck }), ana, id, deps))).toBe(
      "Say which version you started from.",
    );
    expect(
      (await saveRequest(send({ base: "1", "media/deck.pptx": deck }), max, id, deps)).status,
    ).toBe(403);
    const saved = await saveRequest(
      send({ base: "1", "media/deck.pptx": deck, remove: "references/rules.md" }),
      ana,
      id,
      deps,
    );
    expect(await saved.json()).toEqual({ id, version: 2 });
    const page = await skills.open(ana, id);
    expect(page.files.map((file) => file.path)).toEqual([
      "SKILL.md",
      "media/deck.pptx",
      "media/logo.svg",
      "media/title.png",
    ]);
    expect(page.removedByHand).toEqual(["references/rules.md"]);
  });

  it("answers a download address with the file as a download, once, to nobody signed in", async () => {
    const { repository, store } = await setup();
    const skills = new Skills({ repository, store, origin, downloads: memoryDownloads() });
    await skills.publish(ana, id, {
      files: [{ path: "media/template.pptx", base64: Buffer.from("PK deck").toString("base64") }],
    });
    const read = await skills.read(ana, id, { paths: ["media/template.pptx"] });
    const token = read.leftOut[0].download!.address.split("/").at(-1)!;
    const response = await ticketRequest(token, { skills });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="template.pptx"',
    );
    expect(response.headers.get("content-security-policy")).toBe("sandbox; default-src 'none'");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.text()).toBe("PK deck");
    const again = await ticketRequest(token, { skills });
    expect(again.status).toBe(404);
    expect(await error(again)).toMatch(/has been used or has expired/);
    expect((await ticketRequest(token, {})).status).toBe(404);
  });

  it("hands over the live version as a zip named after the skill", async () => {
    const { deps } = await setup();
    const response = await downloadRequest(max, id, deps);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="slice-slides.zip"',
    );
    const body = new Uint8Array(await response.arrayBuffer());
    expect([...body.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(new TextDecoder("latin1").decode(body)).toContain("slice-slides/FROM-SLICE.txt");
  });
});
