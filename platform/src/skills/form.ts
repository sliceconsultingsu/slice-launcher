// A skill's files sent as a form (docs/skills.md): by an AI at a terminal, to a one-time upload
// address, or by a person adding files on the skill's page. One part per file, named by the
// file's path, as curl sends with -F "media/title.png=@title.png".
import { MembershipError } from "../membership/contracts";
import { checkChanges, type SkillChange } from "./bundle";
import { MAX_VERSION_BYTES } from "./rules";

// "base" is 0 for a skill nobody has built yet; a version an AI read is never 0.
const version = (name: string, value: string): number => {
  if (!(name === "base" ? /^(0|[1-9]\d{0,8})$/ : /^[1-9]\d{0,8}$/).test(value.trim()))
    throw new MembershipError(400, `"${name}" is a version number, such as 3.`);
  return Number(value.trim());
};

/**
 * The files a form adds or replaces and the ones it removes, checked. A field named "remove"
 * lists paths to remove, one a line. "replaces" is the version an AI read before building on it,
 * and "base" the version a person was looking at.
 */
export async function readSkillForm(
  body: ArrayBuffer,
  contentType: string,
): Promise<{
  changes: { files: SkillChange[]; remove: string[] };
  replaces?: number;
  base?: number;
}> {
  let data: FormData;
  try {
    data = await new Response(body, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new MembershipError(
      400,
      'The form upload could not be read. Send one part per file, named by its path: curl -F "SKILL.md=@SKILL.md".',
    );
  }
  const files: { path: string; body: Uint8Array }[] = [];
  const remove: string[] = [];
  let replaces: number | undefined;
  let base: number | undefined;
  for (const [name, value] of data.entries()) {
    if (typeof value !== "string") {
      files.push({ path: name, body: new Uint8Array(await value.arrayBuffer()) });
    } else if (name === "remove") {
      remove.push(
        ...value
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
      );
    } else if (name === "replaces") replaces = version(name, value);
    else if (name === "base") base = version(name, value);
    else files.push({ path: name, body: new TextEncoder().encode(value) });
  }
  return { changes: checkChanges(files, remove, MAX_VERSION_BYTES), replaces, base };
}
