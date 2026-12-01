// What a skill's page (docs/skills.md) says, kept apart from React so it can be tested directly:
// how its files are grouped and named, where it stands, and the messages that hand it to a
// member's AI. What anyone may do is decided by the server; this only words it.
import type { SkillListed, SkillPage } from "./contracts";
import {
  INSTRUCTIONS_PATH,
  MAX_FILE_BYTES,
  MAX_TEXT_BYTES,
  skillType,
  type SkillGroup,
} from "./rules";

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

// Adding files from a person's computer, on the skill's page.

/** The groups a person can add a file to. The instructions are changed with Edit instead. */
export type AddFolder = "references" | "examples" | "media";
export const ADD_FOLDERS: readonly { id: AddFolder; title: string }[] = [
  { id: "references", title: "References" },
  { id: "examples", title: "Examples" },
  { id: "media", title: "Media" },
];

/**
 * A file's name as a skill can hold it, or null when nothing usable is left or a skill cannot
 * hold that kind of file. A path is letters, digits, dots, hyphens and underscores, so spaces
 * become hyphens, accents are taken off their letters and everything else is dropped. The server
 * checks every path again; this only keeps a person from being refused over a space.
 */
export function cleanName(name: string): string | null {
  const plain = name.normalize("NFKD").replace(/\p{M}/gu, "").trim();
  const dot = plain.lastIndexOf(".");
  if (dot <= 0) return null;
  const ending = plain
    .slice(dot + 1)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const base = plain
    .slice(0, dot)
    .replace(/\s+/g, "-")
    .replace(/[^A-Za-z0-9._-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^[^A-Za-z0-9]+/, "")
    .replace(/[-._]+$/, "")
    .slice(0, 80);
  if (!base || !ending) return null;
  const cleaned = `${base}.${ending}`;
  return skillType(cleaned) ? cleaned : null;
}

/** Where a file goes unless the person says otherwise: text with the references, the rest with the media. */
export const folderFor = (name: string): AddFolder =>
  skillType(name)?.kind === "text" ? "references" : "media";

/** One file a person chose to add: where it would go, and why it cannot if it cannot. */
export type AddItem = {
  /** Its name on the person's computer. */
  name: string;
  size: number;
  folder: AddFolder;
  /** Its path in the skill, or null when a skill cannot hold it. */
  path: string | null;
  /** Whether a file with that path is there already, which this one would replace. */
  replaces: boolean;
  problem: string | null;
};

const limitWords = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${bytes / (1024 * 1024)} MB` : `${bytes / 1024} KB`;

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
/**
 * What a person starts from when they write a skill's instructions by hand: the three lines of
 * front matter a SKILL.md needs, filled in from what the skill was called when it was started,
 * then headings to write under.
 */
export const starterSkill = (name: string, description: string) => `---
name: ${oneLine(name) || "My skill"}
description: ${oneLine(description) || "One line on what it helps an AI do"}
---

# ${oneLine(name) || "My skill"}

Say what an AI should do when it uses this skill.

## When to use it

## Steps

1.
`;

/**
 * What adding these files would do, in the order chosen. `folders` holds the group a person
 * picked for a file, by its place in the list.
 */
export function planAdd(
  chosen: readonly { name: string; size: number }[],
  existing: readonly SkillListed[],
  folders: Readonly<Record<number, AddFolder>> = {},
): AddItem[] {
  const seen = new Set<string>();
  return chosen.map(({ name, size }, index) => {
    const cleaned = cleanName(name);
    const folder = folders[index] ?? (cleaned ? folderFor(cleaned) : "media");
    if (!cleaned)
      return {
        name,
        size,
        folder,
        path: null,
        replaces: false,
        problem: "A skill cannot hold this kind of file.",
      };
    // The instructions live at the top of the skill, whatever group was chosen. Any other file
    // that differs from one there only in capitals takes that file's place.
    const wanted =
      cleaned.toLowerCase() === INSTRUCTIONS_PATH.toLowerCase()
        ? INSTRUCTIONS_PATH
        : `${folder}/${cleaned}`;
    const there = existing.find((file) => file.path.toLowerCase() === wanted.toLowerCase());
    const path = there?.path ?? wanted;
    const most = skillType(cleaned)?.kind === "text" ? MAX_TEXT_BYTES : MAX_FILE_BYTES;
    const problem = seen.has(path.toLowerCase())
      ? "Another file being added has this name."
      : size > most
        ? `Larger than ${limitWords(most)}.`
        : null;
    seen.add(path.toLowerCase());
    return { name, size, folder, path, replaces: Boolean(there), problem };
  });
}
