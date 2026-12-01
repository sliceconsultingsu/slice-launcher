// What a skill can hold (docs/skills.md). A skill is a folder of files for a member's AI to read:
// one set of instructions, and the references, examples, pictures and documents they point to.
// Nothing in it runs, on Slice OS or anywhere else. Text is read, a picture is looked at, and a
// document (a slide template, say) is only ever kept and handed over: Slice OS never opens one.

/** How many skills one member can have at a time, apart from their apps. Slice's admins are not limited. */
export const SKILL_LIMIT = 5;
export const MAX_SKILL_FILES = 100;
export const MAX_TEXT_BYTES = 512 * 1024;
/** A picture or a document. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Every file of one version, added together. */
export const MAX_VERSION_BYTES = 25 * 1024 * 1024;
/** The instructions in SKILL.md, after its front matter, in characters. */
export const MAX_INSTRUCTIONS = 20_000;
/** The most one slice_skill_publish call carries. More goes through an upload address. */
export const MAX_PUBLISH_BYTES = 1024 * 1024;
/** The one file every skill has: its name, its description and its instructions. */
export const INSTRUCTIONS_PATH = "SKILL.md";

const TEXT: Record<string, string> = {
  md: "text/markdown; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  json: "application/json; charset=utf-8",
};
const PICTURES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
};

const OFFICE = "application/vnd.openxmlformats-officedocument";
const DOCUMENTS: Record<string, string> = {
  pdf: "application/pdf",
  pptx: `${OFFICE}.presentationml.presentation`,
  potx: `${OFFICE}.presentationml.template`,
  docx: `${OFFICE}.wordprocessingml.document`,
  xlsx: `${OFFICE}.spreadsheetml.sheet`,
};

/** The allowed file types, as a refusal lists them. */
export const ALLOWED_TYPES = [
  ...Object.keys(TEXT),
  ...Object.keys(PICTURES),
  ...Object.keys(DOCUMENTS),
].join(", ");

/** What a file is to Slice OS: read as text, looked at as a picture, or only kept and handed over. */
export type SkillKind = "text" | "picture" | "document";

/** What a file is, going by its name, or null when a skill cannot hold it. */
export function skillType(path: string): { type: string; kind: SkillKind } | null {
  const extension = /\.([A-Za-z0-9]+)$/.exec(path)?.[1].toLowerCase() ?? "";
  if (extension in TEXT) return { type: TEXT[extension], kind: "text" };
  if (extension in PICTURES) return { type: PICTURES[extension], kind: "picture" };
  if (extension in DOCUMENTS) return { type: DOCUMENTS[extension], kind: "document" };
  return null;
}

/** Where a file is listed on the skill's page. */
export type SkillGroup = "instructions" | "references" | "examples" | "media" | "other";

/**
 * The group a file belongs to. Its first folder decides; a picture or document kept anywhere
 * else is media, and any other loose file is listed last.
 */
export function groupOf(path: string): SkillGroup {
  if (path === INSTRUCTIONS_PATH) return "instructions";
  const folder = path.includes("/") ? path.slice(0, path.indexOf("/")).toLowerCase() : "";
  if (folder === "references" || folder === "examples" || folder === "media") return folder;
  const kind = skillType(path)?.kind;
  return kind === "picture" || kind === "document" ? "media" : "other";
}
