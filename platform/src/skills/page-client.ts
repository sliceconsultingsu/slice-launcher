// Browser-side reads and saves for a skill's page (docs/skills.md). The server checks every
// request; nothing here decides what anyone may do.
import type { SkillPage } from "./contracts";

/** Thrown with the server's own message and its status: 401 signed out, 404 no such skill for
 * this person, 409 the skill is offline or has moved on. */
export class SkillRequestError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const base = (id: string) => `/api/skills/${encodeURIComponent(id)}`;

/**
 * Where one file of a skill is answered from. The version is there only so a browser asks again
 * when the skill changes; the server answers with the version this person is shown.
 */
export const fileUrl = (id: string, path: string, version: number) =>
  `${base(id)}/file?path=${encodeURIComponent(path)}&v=${version}`;

/** Where the live version is handed over as one zip file. */
export const downloadUrl = (id: string) => `${base(id)}/download`;

async function refused(response: Response, fallback: string): Promise<never> {
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  throw new SkillRequestError(body.error ?? fallback, response.status);
}

/** The skill as its page shows it. */
export async function loadSkill(id: string): Promise<SkillPage> {
  const response = await fetch(base(id), { cache: "no-store", redirect: "error" });
  if (!response.ok) await refused(response, "This skill could not be loaded.");
  return (await response.json()) as SkillPage;
}

/** The text of one of its files. */
export async function loadText(id: string, path: string, version: number): Promise<string> {
  const response = await fetch(fileUrl(id, path, version), {
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) await refused(response, "This file could not be loaded.");
  return response.text();
}

/** Saves changed text as a new preview. Refused if the skill is no longer at version `from`. */
export async function saveSkillEdit(
  id: string,
  from: number,
  changes: { path: string; text: string }[],
): Promise<{ version: number }> {
  const response = await fetch(`${base(id)}/files`, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ base: from, changes }),
  });
  if (!response.ok) await refused(response, "Your changes could not be saved.");
  return (await response.json()) as { version: number };
}

/**
 * Adds, replaces and removes files as a new preview. Each file is sent as it is, named by the
 * path it is to have. Refused if the skill is no longer at version `from`.
 */
export async function changeFiles(
  id: string,
  from: number,
  add: readonly { path: string; file: Blob }[],
  remove: readonly string[] = [],
): Promise<{ version: number }> {
  const form = new FormData();
  form.append("base", String(from));
  for (const item of add) form.append(item.path, item.file, item.path.split("/").at(-1));
  if (remove.length) form.append("remove", remove.join("\n"));
  // The browser sets the form's content type, with the boundary between its parts.
  const response = await fetch(`${base(id)}/files`, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    body: form,
  });
  if (!response.ok) await refused(response, "Your changes could not be saved.");
  return (await response.json()) as { version: number };
}
