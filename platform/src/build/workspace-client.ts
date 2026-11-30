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

/** Saves changed files as a new preview. Refused if the app is no longer at version `base`. */
export async function saveEdit(
  id: string,
  base: number,
  changes: { path: string; text: string }[],
): Promise<{ version: number }> {
  const response = await fetch(address(id), {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ base, changes }),
  });
  return read(response, "Your changes could not be saved.");
}
