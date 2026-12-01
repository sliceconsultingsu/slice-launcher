import { describe, expect, it } from "vitest";
import { megabytes } from "../member-apps/publish";
import { checkVersion, parseSkill, readChanges } from "./bundle";
import { skillGuide } from "./guide";
import {
  MAX_INSTRUCTIONS,
  MAX_FILE_BYTES,
  MAX_PUBLISH_BYTES,
  MAX_SKILL_FILES,
  MAX_TEXT_BYTES,
  MAX_VERSION_BYTES,
  SKILL_LIMIT,
} from "./rules";

const { guide, starter } = skillGuide();

describe("the skill builder's guide", () => {
  it("tells an AI how to work with someone who has never written a skill", () => {
    for (const step of [
      "what the skill should make an AI good at",
      "who will use it",
      "what a good result looks like",
      "what a bad one looks like",
      "One question at a time",
      "do not create another",
      "ask what to call it",
      "as a preview",
      "slice_skill_read",
      "Add to your AI",
      "cannot",
    ])
      expect(guide).toContain(step);
  });

  it("says how a skill is laid out", () => {
    for (const part of ["SKILL.md", "references/", "examples/", "media/", "name:", "description:"])
      expect(guide).toContain(part);
  });

  it("states the real limits", () => {
    for (const fact of [
      `${MAX_SKILL_FILES} files`,
      `${megabytes(MAX_TEXT_BYTES)} a text file`,
      `${megabytes(MAX_FILE_BYTES)} a picture or document`,
      `${megabytes(MAX_VERSION_BYTES)} in all`,
      `${MAX_INSTRUCTIONS.toLocaleString("en-US")} characters`,
      `${megabytes(MAX_PUBLISH_BYTES)} in one slice_skill_publish`,
      `${SKILL_LIMIT} skills`,
      "md, txt, csv, json, png, jpg, jpeg, gif, webp, svg, pdf, pptx, potx, docx, xlsx",
    ])
      expect(guide).toContain(fact);
  });

  it("says how a document reaches an AI", () => {
    expect(guide).toContain("an address to fetch it from");
    expect(guide).toContain("add them on the skill's page");
  });

  it("warns against putting a client's material in a shared skill", () => {
    expect(guide).toContain(
      "Examples must not contain a client's name, figures or anything confidential: a shared skill is read by other people and by their AI.",
    );
  });

  it("points a skill at Slice's own records in place of carrying a copy", () => {
    expect(skillGuide().guide).toContain("slice_history");
  });

  it("is honest that nothing in a skill runs and what a person must do themselves", () => {
    expect(guide).toContain("Nothing in a skill runs");
    for (const theirs of ["share", "Public", "Add to your AI", "delete"])
      expect(guide).toContain(theirs);
  });

  it("comes with a starter skill that Slice OS would accept as it is", () => {
    expect(starter.map((file) => file.path)).toEqual([
      "SKILL.md",
      "references/checklist.md",
      "examples/before-and-after.md",
    ]);
    const { files } = readChanges({ files: starter }, MAX_PUBLISH_BYTES);
    expect(() =>
      checkVersion(
        files.map((file) => ({
          path: file.path,
          type: file.type,
          size: file.body.length,
          hash: "h",
        })),
      ),
    ).not.toThrow();
    const skill = parseSkill(starter[0].text);
    expect(skill.name.length).toBeGreaterThan(0);
    // The starter's instructions point at the files that come with it, as the guide asks.
    expect(skill.body).toContain("references/checklist.md");
    expect(skill.body).toContain("examples/before-and-after.md");
  });
});
