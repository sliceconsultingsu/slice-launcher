// What a skill's page (docs/skills.md) says, kept apart from React so it can be tested directly:
// how its files are grouped and named, where it stands, and the messages that hand it to a
// member's AI. What anyone may do is decided by the server; this only words it.
import type { SkillListed, SkillPage } from "./contracts";
import { INSTRUCTIONS_PATH, type SkillGroup } from "./rules";

/** The groups a skill's files are listed in, in reading order. */
export const GROUPS: readonly { id: SkillGroup; title: string }[] = [
  { id: "instructions", title: "Start here" },
  { id: "references", title: "References" },
  { id: "examples", title: "Examples" },
  { id: "media", title: "Media" },
  { id: "other", title: "Other files" },
];

/**
 * A file's name as a person reads it: the name without its folders or its ending, with hyphens
 * and underscores as spaces. The instructions are called that.
 */
export function labelOf(path: string): string {
  if (path === INSTRUCTIONS_PATH) return "Instructions";
  const name = path
    .slice(path.lastIndexOf("/") + 1)
    .replace(/\.[A-Za-z0-9]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim();
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export type LabelledFile = SkillListed & { label: string };

/**
 * A skill's files in their groups, each group in alphabetical order. A group with nothing in it
 * is left out, except the first, which is where the instructions go.
 */
export function groupFiles(
  files: readonly SkillListed[],
): { id: SkillGroup; title: string; files: LabelledFile[] }[] {
  return GROUPS.map(({ id, title }) => ({
    id,
    title,
    files: files
      .filter((file) => file.group === id)
      .map((file) => ({ ...file, label: labelOf(file.path) }))
      .sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base", numeric: true })),
  })).filter((group) => group.id === "instructions" || group.files.length > 0);
}

/** How much a skill's Media holds, in words: "2 pictures and 1 document". */
export function mediaNote(files: readonly SkillListed[]): string {
  const count = (kind: SkillListed["kind"], one: string) => {
    const found = files.filter((file) => file.kind === kind).length;
    return found === 0 ? "" : `${found} ${one}${found === 1 ? "" : "s"}`;
  };
  const parts = [count("picture", "picture"), count("document", "document")].filter(Boolean);
  return parts.length ? parts.join(" and ") : "No pictures or documents";
}

/** Whether the version being shown is a preview: one only the skill's owners and editors see. */
const previewing = (page: SkillPage) =>
  page.previewVersion !== null && page.version === page.previewVersion;

/** Where a skill stands, in a few words. */
export function standing(page: SkillPage): string {
  if (page.version === 0) return "Not built yet";
  if (previewing(page)) return `Preview, version ${page.version}`;
  return page.liveVersion === null ? "Offline" : `Live, version ${page.liveVersion}`;
}

/** The profile's status badges, as an app's workspace uses them: a preview waits on its maker. */
export function standingBadge(page: SkillPage): string {
  if (page.version === 0) return "";
  if (previewing(page)) return "status-pending";
  return page.liveVersion === null ? "" : "status-active";
}

/** The one line that hands an empty skill to its maker's AI. */
export const skillBrief = (skill: { id: string }) =>
  `Build my Slice skill. Skill ID: ${skill.id}. Read slice_skill_guide first and follow it.`;

/** The message that asks a person's AI to use a skill; the person finishes the last line. */
export const useMessage = (skill: { id: string; name: string }) =>
  `Use the Slice skill "${skill.name}" (skill ID: ${skill.id}) for this. Read it with slice_skill_read first.

What I want to do:
`;

/** The message that asks the maker's AI to change a skill that has been built. */
export const skillChangeRequest = (skill: { id: string; name: string }) =>
  `Change my Slice skill "${skill.name}" (skill ID: ${skill.id}). Read slice_skill_guide first and follow it.

What I want changed:
`;
