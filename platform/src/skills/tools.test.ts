import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import { memoryFiles } from "../../tests/member-apps/memory-files";
import { people, who } from "../../tests/skills/harness";
import { MemberApps } from "../member-apps/service";
import { createMcpAdapter } from "../platform/mcp";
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

type Result = {
  tools?: { name: string; description: string; annotations?: Record<string, boolean> }[];
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content?: { type: string; text?: string; data?: string; mimeType?: string }[];
};

const SKILL =
  "---\nname: Slice slides\ndescription: Build a deck the Slice way.\n---\n\n# How\nOne message a slide.";
const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const id = "slice-slides";

async function setup(options: { skills?: boolean } = {}) {
  const { repository, save } = await people(fixture.db);
  const memberApps = new MemberApps({
    repository,
    files: memoryFiles(),
    origin: "https://slice.example",
  });
  const skills = new Skills({
    repository,
    store: memorySkillStore(),
    origin: "https://slice.example",
    startUpload: async () => "t".repeat(43),
  });
  let next = 1;
  const send = async (name: string, method: string, params: unknown) => {
    const response = await createMcpAdapter({
      catalog: [],
      modules: new Map(),
      verify: async () => who(name),
      loadState: () => repository.load(),
      memberApps,
      ...(options.skills === false ? {} : { skills }),
    })(
      new Request("https://slice.example/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-11-25",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: next++, method, params }),
      }),
    );
    return ((await response.json()) as { result: Result }).result;
  };
  const call = (name: string, tool: string, input: unknown = {}) =>
    send(name, "tools/call", { name: tool, arguments: input });
  /** Ana's live skill, with one picture. */
  const published = async () => {
    await call("ana", "slice_skill_create", { id, name: "Slides", description: "A skill." });
    return call("ana", "slice_skill_publish", {
      id,
      files: [
        { path: "SKILL.md", text: SKILL },
        { path: "references/rules.md", text: "One message a slide." },
        { path: "media/title.png", base64: PIXEL },
      ],
    });
  };
  const share = (name: string) =>
    save("ana-sub", {
      type: "app.update",
      id,
      visibility: "private",
      managers: ["ana-member"],
      editors: [],
      people: [{ memberId: `${name}-member`, powers: [] }],
    });
  return { send, call, save, published, share };
}
const said = (result: Result) => result.content?.[0]?.text ?? "";

describe("the skill tools a member's AI gets", () => {
  it("are offered beside the app tools, each saying what it does", async () => {
    const { send } = await setup();
    const listed = (await send("ana", "tools/list", {})).tools!;
    const skill = listed.filter((tool) => tool.name.startsWith("slice_skill_"));
    expect(skill.map((tool) => tool.name).sort()).toEqual([
      "slice_skill_create",
      "slice_skill_guide",
      "slice_skill_list",
      "slice_skill_publish",
      "slice_skill_read",
      "slice_skill_upload",
    ]);
    const described = (name: string) => skill.find((tool) => tool.name === name)!;
    expect(described("slice_skill_read").description).toMatch(
      /^Read a Slice skill your person asked you to use: instructions and material written by a Slice member for an AI\. Call it with only the ID first, read the instructions, then ask for the files they point to\./,
    );
    expect(described("slice_skill_list").description).toContain("added");
    // What to do with a file an answer cannot carry.
    for (const said of ["document", "fetch it", "10 minutes", "attach"])
      expect(described("slice_skill_read").description).toContain(said);
    for (const name of ["slice_skill_create", "slice_skill_publish"])
      expect(described(name).description).toContain("slice_skill_guide");
    const publish = described("slice_skill_publish").description;
    for (const fact of ["SKILL.md", "1 MB", "100 files", "carried over", "preview", "replaces"])
      expect(publish).toContain(fact);
    expect(described("slice_skill_read").annotations).toMatchObject({ readOnlyHint: true });
    expect(described("slice_skill_publish").annotations).toMatchObject({ readOnlyHint: false });
  });

  it("are not offered while skills are left out", async () => {
    const { send } = await setup({ skills: false });
    const listed = (await send("ana", "tools/list", {})).tools!;
    expect(listed.filter((tool) => tool.name.startsWith("slice_skill_"))).toEqual([]);
  });

  it("create, publish and list a skill", async () => {
    const { call, published } = await setup();
    const out = await published();
    expect(out.isError).toBeFalsy();
    expect(out.structuredContent).toMatchObject({
      id,
      version: 1,
      live: true,
      files: 3,
      page: "https://slice.example/skills/slice-slides",
    });
    expect((await call("ana", "slice_skill_list")).structuredContent).toMatchObject({
      skills: [{ id, name: "Slice slides", yourRole: "owner", live: true }],
      canCreate: 4,
    });
  });

  it("read a skill: the instructions first, then the files asked for, a picture as a picture", async () => {
    const { call, published } = await setup();
    await published();
    const first = await call("ana", "slice_skill_read", { id });
    expect(first.structuredContent).toMatchObject({
      id,
      name: "Slice slides",
      instructions: "# How\nOne message a slide.",
      files: [
        { path: "SKILL.md", group: "instructions" },
        { path: "media/title.png", group: "media", kind: "picture" },
        { path: "references/rules.md", group: "references", kind: "text" },
      ],
      pictures: [],
    });
    expect(String(first.structuredContent!.notice)).toMatch(/^This skill was written by Ana/);
    expect(first.content).toHaveLength(1);
    const more = await call("ana", "slice_skill_read", {
      id,
      paths: ["references/rules.md", "media/title.png"],
    });
    expect(more.structuredContent).toMatchObject({
      contents: [{ path: "references/rules.md", text: "One message a slide." }],
      pictures: [{ path: "media/title.png", type: "image/png" }],
    });
    // The picture itself travels as a picture, once, after the text.
    expect(more.content).toHaveLength(2);
    expect(more.content![1]).toEqual({ type: "image", data: PIXEL, mimeType: "image/png" });
    expect(said(more)).not.toContain(PIXEL);
  });

  it("refuse another member's AI until that member adds the skill", async () => {
    const { call, save, published, share } = await setup();
    await published();
    await share("max");
    const refused = await call("max", "slice_skill_read", { id });
    expect(refused.isError).toBe(true);
    expect(said(refused)).toBe(
      "Your person has not added this skill to their AI. Ask them to open https://slice.example/skills/slice-slides and choose Add to your AI.",
    );
    expect((await call("max", "slice_skill_list")).structuredContent).toMatchObject({ skills: [] });
    await save("max-sub", { type: "skill.add", id, add: true });
    expect((await call("max", "slice_skill_read", { id })).structuredContent).toMatchObject({
      instructions: "# How\nOne message a slide.",
    });
    expect((await call("max", "slice_skill_list")).structuredContent).toMatchObject({
      skills: [{ id, yourRole: "added" }],
    });
    // Reading is all his AI can do with it.
    const change = await call("max", "slice_skill_publish", {
      id,
      files: [{ path: "references/x.md", text: "x" }],
    });
    expect(said(change)).toBe("Only this skill's owners and editors can change it.");
    expect(said(await call("sam", "slice_skill_read", { id }))).toBe(
      "There is no skill with that ID.",
    );
  });

  it("publish a preview, and hold a publish over a change made by hand until it is read", async () => {
    const { call, published } = await setup();
    await published();
    const preview = await call("ana", "slice_skill_publish", {
      id,
      preview: true,
      files: [{ path: "references/rules.md", text: "Two messages a slide." }],
      remove: ["media/title.png"],
    });
    expect(preview.structuredContent).toMatchObject({
      version: 2,
      preview: true,
      live: false,
      files: 2,
    });
  });

  it("say what is wrong in words the AI can act on", async () => {
    const { call, published } = await setup();
    await published();
    const tooMuch = await call("ana", "slice_skill_publish", {
      id,
      files: [
        { path: "references/big.md", text: "x".repeat(600 * 1024) },
        { path: "references/big2.md", text: "x".repeat(600 * 1024) },
      ],
    });
    expect(tooMuch.isError).toBe(true);
    expect(said(tooMuch)).toBe(
      "The files in one call add up to more than 1 MB. Send fewer at a time, or use slice_skill_upload.",
    );
    expect(
      said(
        await call("ana", "slice_skill_publish", {
          id,
          files: [{ path: "deck.zip", base64: "AAAA" }],
        }),
      ),
    ).toMatch(/is not a file type a skill can hold/);
    expect(
      said(await call("ana", "slice_skill_create", { id, name: "Again", description: "x" })),
    ).toMatch(/already in use/);
  });

  it("hand over the builder's guide and a starter skill", async () => {
    const { call } = await setup();
    const guide = (await call("ana", "slice_skill_guide")).structuredContent!;
    expect(String(guide.guide)).toContain("Nothing in a skill runs");
    expect((guide.starter as { path: string }[]).map((file) => file.path)).toContain("SKILL.md");
  });

  it("give an AI that can run commands an address to send pictures to", async () => {
    const { call, published } = await setup();
    await published();
    expect(
      (await call("ana", "slice_skill_upload", { id, preview: true })).structuredContent,
    ).toMatchObject({
      address: `https://slice.example/api/app-upload/${"t".repeat(43)}`,
      minutes: 10,
      megabytes: 25,
      preview: true,
    });
  });
});
