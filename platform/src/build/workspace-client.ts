// Browser-side reads and saves for the workspace. The server checks every request; nothing here
// decides what anyone may do.
import type { WorkspaceFiles } from "./workspace-model";

/** Thrown with the server's own message and its status: 401 signed out, 409 the app moved on. */
export class WorkspaceRequestError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function read<T>(response: Response, fallback: string): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new WorkspaceRequestError(body.error ?? fallback, response.status);
  return body as T;
}

const address = (id: string) => `/api/member-apps/${encodeURIComponent(id)}/files`;

/** An app's files, with the text of `path` when one is given. */
export async function loadFiles(id: string, path?: string): Promise<WorkspaceFiles> {
  const query = path === undefined ? "" : `?path=${encodeURIComponent(path)}`;
  const response = await fetch(address(id) + query, { cache: "no-store", redirect: "error" });
  return read(response, "This app's files could not be loaded.");
}

/**
 * Saves what a person did by hand as a new preview: text changed, files added and files removed.
 * `base` is the version they started from, or 0 for an app with nothing published. Refused if
 * the app is no longer there.
 */
export async function saveEdit(
  id: string,
  base: number,
  changes: {
    changes: { path: string; text: string }[];
    add?: { path: string; text?: string; base64?: string }[];
    remove?: string[];
  },
): Promise<{ version: number }> {
  const response = await fetch(address(id), {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ base, ...changes }),
  });
  return read(response, "Your changes could not be saved.");
}

/** A file from a person's computer as the workspace keeps it until it is saved. */
export async function readPicked(file: File, asText: boolean) {
  if (asText) return { text: await file.text(), size: file.size };
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return { base64: btoa(binary), size: file.size };
}
