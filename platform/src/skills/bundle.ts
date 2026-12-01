// Reading what a member's AI, or a person, sends for a skill (docs/skills.md): SKILL.md's front
// matter, the files one call adds, replaces and removes, and whether the version that results is
// within a skill's limits. Every refusal is a sentence the sender can act on.
import { z } from "zod";
import { decode, megabytes, pathPattern } from "../member-apps/publish";
import { MembershipError } from "../membership/contracts";
import {
  ALLOWED_TYPES,
  INSTRUCTIONS_PATH,
  MAX_INSTRUCTIONS,
  MAX_FILE_BYTES,
  MAX_SKILL_FILES,
  MAX_TEXT_BYTES,
  MAX_VERSION_BYTES,
  skillType,
} from "./rules";

function refuse(message: string): never {
  throw new MembershipError(400, message);
}

const FRONT_MATTER = `SKILL.md starts with three lines of front matter, then the instructions:
---
name: The skill's name
description: One line on what it helps an AI do
---`;

/**
 * A skill's name, its one-line description and its instructions, from SKILL.md. The front matter
 * is the block Claude's own skills start with: "key: value" lines between two lines of three
 * hyphens. Only name and description are read; any other key is left alone.
 */
export function parseSkill(text: string): { name: string; description: string; body: string } {
  // Some editors put a byte-order mark first; it is not part of the file's text.
  const lines = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const end =
    lines[0]?.trim() === "---" ? lines.findIndex((line, i) => i > 0 && line.trim() === "---") : -1;
  if (end < 0) refuse(FRONT_MATTER);
  const values: Record<string, string> = {};
  for (const line of lines.slice(1, end)) {
    const found = /^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/.exec(line);
    if (found)
      values[found[1].toLowerCase()] = found[2]
        .trim()
        .replace(/^(["'])(.*)\1$/, "$2")
        .trim();
  }
  const name = values.name ?? "";
  const description = values.description ?? "";
  if (!name)
    refuse('SKILL.md needs a name in its front matter, on a line like "name: Slice slides".');
  if (name.length > 80) refuse("The skill's name can be up to 80 characters.");
  if (!description)
    refuse(
      'SKILL.md needs a description in its front matter, on a line like "description: Build a deck the Slice way."',
    );
  if (description.length > 200) refuse("The skill's description can be up to 200 characters.");
  const body = lines
    .slice(end + 1)
    .join("\n")
    .trim();
  if (!body) refuse("SKILL.md needs instructions after its front matter.");
  if (body.length > MAX_INSTRUCTIONS)
    refuse(
      `The instructions in SKILL.md can be up to ${MAX_INSTRUCTIONS.toLocaleString("en")} characters. Move detail into files under references/.`,
    );
  return { name, description, body };
}

/** One file a call adds or replaces. */
export type SkillChange = { path: string; type: string; body: Uint8Array };

/** One file of a version: where it is listed, and the fingerprint its bytes are stored under. */
export type SkillFile = { path: string; type: string; size: number; hash: string };

const input = z.strictObject({
  files: z
    .array(
      z.strictObject({
        path: z.string().max(200),
        text: z.string().optional(),
        base64: z.string().optional(),
      }),
    )
    .max(MAX_SKILL_FILES)
    .default([]),
  remove: z.array(z.string().max(200)).max(MAX_SKILL_FILES).default([]),
});

// Checked on every path however it arrives, before anything else is done with it.
const MAX_PATH = 200;
const usable = (path: string) =>
  (path.length <= MAX_PATH && pathPattern.test(path)) ||
  refuse(
    `"${path.slice(0, 80)}" is not a usable file path. Use letters, digits, dots, hyphens and underscores, with / between folders.`,
  );

/**
 * Checks the files one call adds or replaces, already as bytes, and the ones it removes. `most`
 * is how many bytes the call may carry in all. Whether the skill is still within its limits
 * afterwards is checkVersion's job.
 */
export function checkChanges(
  sent: readonly { path: string; body: Uint8Array }[],
  removed: readonly string[],
  most: number,
): { files: SkillChange[]; remove: string[] } {
  // A skill holds at most this many files, so no call has reason to name more. Checked first: a
  // form upload is not read by the schema a tool call goes through.
  if (sent.length > MAX_SKILL_FILES || removed.length > MAX_SKILL_FILES)
    refuse(`One call can send up to ${MAX_SKILL_FILES} files and remove up to ${MAX_SKILL_FILES}.`);
  if (sent.length === 0 && removed.length === 0)
    refuse("Send at least one file, or name one to remove.");
  const seen = new Set<string>();
  const files: SkillChange[] = [];
  let total = 0;
  for (const { path, body } of sent) {
    usable(path);
    if (seen.has(path.toLowerCase())) refuse(`"${path}" is listed twice.`);
    seen.add(path.toLowerCase());
    const kind = skillType(path);
    if (!kind) refuse(`"${path}" is not a file type a skill can hold. Allowed: ${ALLOWED_TYPES}.`);
    total += body.byteLength;
    files.push({ path, type: kind.type, body });
  }
  if (total > most)
    refuse(
      `The files in one call add up to more than ${megabytes(most)}. Send fewer at a time, or use slice_skill_upload.`,
    );
  const remove = new Set<string>();
  for (const path of removed) {
    usable(path);
    if (seen.has(path.toLowerCase())) refuse(`"${path}" is both sent and removed. Choose one.`);
    remove.add(path);
  }
  return { files, remove: [...remove] };
}

/**
 * The files one tool call adds or replaces, and the ones it removes, from what an AI sent: text
 * as text, pictures as base64.
 */
export function readChanges(
  value: unknown,
  most: number,
): { files: SkillChange[]; remove: string[] } {
  const parsed = input.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join(".");
    refuse(`${where ? `${where}: ` : ""}${issue?.message ?? "Invalid request."}`);
  }
  const sent = parsed.data.files.map((file) => {
    const { path } = file;
    usable(path);
    const kind = skillType(path);
    if ((file.text === undefined) === (file.base64 === undefined))
      refuse(`"${path}": give each file either text or base64, not both.`);
    // An SVG is a picture written as text, so it may come either way. Nothing else that is not
    // text can.
    if (file.base64 === undefined && kind && kind.kind !== "text" && kind.type !== "image/svg+xml")
      refuse(`"${path}" must be sent as base64.`);
    return {
      path,
      body:
        file.base64 === undefined ? new TextEncoder().encode(file.text) : decode(path, file.base64),
    };
  });
  return checkChanges(sent, parsed.data.remove, most);
}

/** Refuses a version that is not a skill: no SKILL.md, or over a skill's limits. */
export function checkVersion(files: readonly SkillFile[]): void {
  if (!files.some((file) => file.path === INSTRUCTIONS_PATH))
    refuse("A skill needs a SKILL.md: it holds the skill's name, description and instructions.");
  if (files.length > MAX_SKILL_FILES) refuse(`A skill can have up to ${MAX_SKILL_FILES} files.`);
  let total = 0;
  for (const file of files) {
    const most = skillType(file.path)?.kind === "text" ? MAX_TEXT_BYTES : MAX_FILE_BYTES;
    if (file.size > most) refuse(`"${file.path}" is larger than ${megabytes(most)}.`);
    total += file.size;
  }
  if (total > MAX_VERSION_BYTES)
    refuse(`The skill's files add up to more than ${megabytes(MAX_VERSION_BYTES)}.`);
}
