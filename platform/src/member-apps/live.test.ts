import { describe, expect, it } from "vitest";
import type { Repository } from "../membership/repository";
import { describedFromRecord, liveCommand } from "./live";

const described = {
  name: "As published",
  description: "What it said.",
  powers: [{ id: "edit", label: "Edit" }],
};
const record = { ...described, files: [{ path: "index.html" }] };
const digest = "d".repeat(32);
const withTools = {
  ...record,
  files: [{ path: "index.html" }, { path: "icon.svg" }, { path: "img/icon.png" }],
  tools: [{ name: "find", description: "Find.", readOnly: true, power: null, input: {} }],
  toolsDigest: digest,
};
const repository = {
  version: async (id: string, version: number) =>
    id !== "notes" ? null : version === 2 ? record : version === 3 ? withTools : null,
} as unknown as Repository;

describe("describing an app by the version made live", () => {
  it("takes the description from the version's saved record", async () => {
    expect(await liveCommand(repository, "notes", 2)).toEqual({
      type: "memberapp.live",
      id: "notes",
      version: 2,
      as: { ...described, tools: null, icon: null, opens: [] },
    });
  });

  it("takes the version's tools from its record too, in short", async () => {
    // Its icon too: only a file named icon.svg or icon.png at the top is the app's icon.
    expect((await liveCommand(repository, "notes", 3)).as).toEqual({
      ...described,
      tools: { digest, count: 1 },
      icon: "svg",
      opens: [],
    });
  });

  it("takes the kinds of file the version opens from its record, and none when it says none", async () => {
    const opening = {
      version: async () => ({ ...record, opens: ["csv", "tsv"] }),
    } as unknown as Repository;
    expect((await liveCommand(opening, "notes", 2)).as?.opens).toEqual(["csv", "tsv"]);
    expect((await liveCommand(repository, "notes", 2)).as?.opens).toEqual([]);
  });

  it("adds nothing when the app is taken offline or the version has no record", async () => {
    expect(await liveCommand(repository, "notes", null)).toEqual({
      type: "memberapp.live",
      id: "notes",
      version: null,
    });
    expect(await liveCommand(repository, "notes", 9)).not.toHaveProperty("as");
  });

  it("replaces whatever a browser sent as the description", async () => {
    // A fingerprint a browser sent could otherwise pass for the one an owner agreed to.
    const made = { name: "Made up", tools: { digest: "a".repeat(32), count: 1 } };
    const sent = { type: "memberapp.live", id: "notes", version: 2, as: made };
    expect(await describedFromRecord(repository, sent)).toMatchObject({
      as: { ...described, tools: null, icon: null },
    });
  });

  it.each([
    ["another kind of change", { type: "memberapp.delete", id: "notes" }],
    ["a version that is not a whole number", { type: "memberapp.live", id: "notes", version: 1.5 }],
    ["a version of zero", { type: "memberapp.live", id: "notes", version: 0 }],
    ["a version sent as text", { type: "memberapp.live", id: "notes", version: "2" }],
    ["no app ID", { type: "memberapp.live", version: 2 }],
    ["something that is not a command", "memberapp.live"],
    ["nothing", null],
  ])("leaves %s exactly as it arrived, for the rules to judge", async (_what, sent) => {
    expect(await describedFromRecord(repository, sent)).toBe(sent);
  });
});
