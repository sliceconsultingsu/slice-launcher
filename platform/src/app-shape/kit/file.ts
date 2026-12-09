// A person's file, opened with the app. In Files on Slice OS a person chooses "Open with" on a
// file and picks this app; the app's page then arrives with ?file=<id>, and Slice OS answers
// the page about that one file, as that person. The app is given no other file and cannot list
// any. A page opened without a file has none, and makes one with saveCopy(). A file is sent in
// pieces, as Files takes them, and nothing is ever saved over a version the person has not seen.
import { useEffect, useSyncExternalStore } from "react";
import { onOpenPage } from "./where";

/** A file as Slice OS tells the app about it. */
export type OpenFile = {
  id: string;
  name: string;
  kind: string;
  bytes: number;
  version: number;
  /** What the person using the app is on it. A viewer can read it and save a copy. */
  role: "owner" | "editor" | "viewer";
};

/** What became of a save. */
export type Saved =
  | { saved: true; file: OpenFile }
  /** Someone saved a newer version first. Nothing is lost until one of these is chosen. */
  | { saved: false; keepCopy(): Promise<OpenFile>; giveUp(): Promise<void> };

/** The file the app was opened with, as a screen uses it. */
export interface FileHandle {
  /** Null until Slice OS has answered, and when the app was opened without a file. */
  file: OpenFile | null;
  loading: boolean;
  /** Slice OS's sentence when the file could not be opened. */
  error: string | null;
  /** True when there is a file and the person may change it. */
  canSave: boolean;
  /** The file's newest bytes. */
  read(): Promise<ArrayBuffer>;
  /** Saves a newer version of the file. `onProgress` is told how many bytes have gone. */
  save(body: Blob, onProgress?: (sent: number) => void): Promise<Saved>;
  /** Saves a new file of the person's own, which is then the file the app has open. */
  saveCopy(name: string, body: Blob, onProgress?: (sent: number) => void): Promise<OpenFile>;
}

const AT = "/__slice/files";
/** A file's ID, as Files makes them. */
const FILE_ID = /^[A-Za-z0-9_-]{22}$/;
const UNREACHABLE = "Slice OS could not be reached. Check your connection and try again.";
const MEMBERS_ONLY = "Files are for members.";
const NO_FILE = "No file is open. Save a copy to make one.";
const CANNOT_CHANGE = "You can open this file, but not change it.";
/** How many times one piece is sent before the save is given up. */
const TRIES = 3;
const JSON_HEADERS = { "Content-Type": "application/json" };

/** The file an address asks for, or null when it names none or something that is not a file. */
export function fileAsked(search: string): string | null {
  const id = new URLSearchParams(search).get("file");
  return id !== null && FILE_ID.test(id) ? id : null;
}

/** Slice OS's sentence from a refused answer, or a plain one when it gave none. */
async function sentence(response: Response): Promise<string> {
  const told = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof told?.error === "string" ? told.error : "That did not work. Try again.";
}

/** One question to Slice OS, which fails in plain words when it cannot be reached at all. */
async function reach(ask: typeof fetch, path: string, init?: RequestInit): Promise<Response> {
  try {
    return await ask(path, init);
  } catch {
    throw new Error(UNREACHABLE);
  }
}

/**
 * Sends a whole file: starts the upload, sends each piece of the size Slice OS said, and
 * finishes. With `replaces` it is a newer version of that file, saved only if nobody saved one
 * since that version; otherwise it is a new file of the person's own. Answers the saved file,
 * or, when someone saved first, the upload that is still held so the work can be kept as a copy.
 */
export async function sendFile(
  body: Blob,
  name: string,
  replaces: { id: string; version: number } | null,
  ask: typeof fetch,
  onProgress?: (sent: number) => void,
): Promise<{ file: OpenFile } | { savedOver: string }> {
  if (onOpenPage()) throw new Error(MEMBERS_ONLY);
  const start = await reach(ask, `${AT}/uploads`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ name, bytes: body.size, ...(replaces ? { replaces } : {}) }),
  });
  if (!start.ok) throw new Error(await sentence(start));
  const { upload, pieces, pieceBytes } = (await start.json()) as {
    upload: string;
    pieces: number;
    pieceBytes: number;
  };
  const at = `${AT}/uploads/${encodeURIComponent(upload)}`;
  // Given up, so it does not hold room against the person's allowance until it is cleared away.
  const giveUp = () => ask(at, { method: "DELETE" }).catch(() => undefined);
  try {
    for (let piece = 1; piece <= pieces; piece++) {
      const part = body.slice((piece - 1) * pieceBytes, piece * pieceBytes);
      let problem = UNREACHABLE;
      let kept = false;
      for (let tried = 1; tried <= TRIES && !kept; tried++) {
        let answer: Response;
        try {
          answer = await ask(`${at}/${piece}`, { method: "PUT", body: part });
        } catch {
          problem = UNREACHABLE;
          continue;
        }
        if (answer.ok) kept = true;
        else {
          problem = await sentence(answer);
          // Only a server that could not answer, or asked for a pause, is worth asking again.
          if (answer.status < 500 && answer.status !== 429) break;
        }
      }
      if (!kept) throw new Error(problem);
      onProgress?.(Math.min(piece * pieceBytes, body.size));
    }
  } catch (error) {
    await giveUp();
    throw error;
  }
  const done = await reach(ask, `${at}/done`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: "{}",
  });
  if (done.status === 409) return { savedOver: upload };
  if (!done.ok) {
    const problem = await sentence(done);
    await giveUp();
    throw new Error(problem);
  }
  return { file: ((await done.json()) as { file: OpenFile }).file };
}

/** What every screen of the page is told about the one file. */
type Held = { file: OpenFile | null; loading: boolean; error: string | null };
const NONE: Held = { file: null, loading: false, error: null };
const watchers = new Set<() => void>();
// The file is read from the address once, when the page loads, and kept for the page's life:
// moving between the app's screens changes the address and must not lose the file.
let held: Held | undefined;
let asked: string | null = null;
let opening: Promise<void> | undefined;

function begin(): Held {
  if (held) return held;
  asked = typeof window === "undefined" || onOpenPage() ? null : fileAsked(window.location.search);
  held = asked ? { file: null, loading: true, error: null } : NONE;
  return held;
}
function tell(next: Held) {
  held = next;
  for (const watcher of watchers) watcher();
}
const watch = (changed: () => void) => {
  watchers.add(changed);
  return () => void watchers.delete(changed);
};

/** What is known about the file just now. The same object until something changes. */
export const fileNow = (): Held => begin();

/** Asks Slice OS about the file the page was opened with, once for the whole page. */
export function openedFile(): Promise<void> {
  begin();
  const id = asked;
  if (!id) return Promise.resolve();
  return (opening ??= (async () => {
    try {
      const answer = await reach(fetch, `${AT}/${id}`);
      if (!answer.ok) tell({ file: null, loading: false, error: await sentence(answer) });
      else
        tell({
          file: ((await answer.json()) as { file: OpenFile }).file,
          loading: false,
          error: null,
        });
    } catch (error) {
      tell({ file: null, loading: false, error: (error as Error).message });
    }
  })());
}

/** From now on this is the file the app has open, here and after the frame is loaded again. */
function adopt(file: OpenFile): OpenFile {
  asked = file.id;
  tell({ file, loading: false, error: null });
  window.history.replaceState(null, "", `${window.location.pathname}?file=${file.id}`);
  return file;
}

/**
 * The newest bytes of the file the app has open. From then on a save is made from the version
 * that was read: when someone else saved since the page opened the file, reading again is how
 * the person sees the newer one and can go on working from it.
 */
export async function readFile(): Promise<ArrayBuffer> {
  if (onOpenPage()) throw new Error(MEMBERS_ONLY);
  const { file } = begin();
  if (!file) throw new Error("No file is open.");
  // What the file is now is asked before its bytes, never after. If someone saves between the
  // two, the bytes are newer than the version noted, and a save is refused rather than landing
  // on a version the person has not seen.
  const about = await reach(fetch, `${AT}/${file.id}`);
  if (!about.ok) throw new Error(await sentence(about));
  const now = ((await about.json()) as { file: OpenFile }).file;
  const answer = await reach(fetch, `${AT}/${file.id}/content`);
  if (!answer.ok) throw new Error(await sentence(answer));
  const bytes = await answer.arrayBuffer();
  // Told to the screens only when something changed, and only if this is still the open file.
  const open = begin().file;
  if (
    open?.id === now.id &&
    (open.version !== now.version ||
      open.name !== now.name ||
      open.bytes !== now.bytes ||
      open.role !== now.role)
  )
    tell({ file: now, loading: false, error: null });
  return bytes;
}

/** Saves a newer version of the file the app has open. */
export async function saveFile(body: Blob, onProgress?: (sent: number) => void): Promise<Saved> {
  if (onOpenPage()) throw new Error(MEMBERS_ONLY);
  const { file } = begin();
  if (!file) throw new Error(NO_FILE);
  if (file.role === "viewer") throw new Error(CANNOT_CHANGE);
  const sent = await sendFile(
    body,
    file.name,
    { id: file.id, version: file.version },
    fetch,
    onProgress,
  );
  if ("file" in sent) {
    tell({ file: sent.file, loading: false, error: null });
    return { saved: true, file: sent.file };
  }
  const at = `${AT}/uploads/${encodeURIComponent(sent.savedOver)}`;
  return {
    saved: false,
    keepCopy: async () => {
      const answer = await reach(fetch, `${at}/done`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ copy: true }),
      });
      if (!answer.ok) throw new Error(await sentence(answer));
      return adopt(((await answer.json()) as { file: OpenFile }).file);
    },
    giveUp: async () => {
      await reach(fetch, at, { method: "DELETE" });
    },
  };
}

/** Saves a new file of the person's own, which is then the file the app has open. */
export async function saveFileCopy(
  name: string,
  body: Blob,
  onProgress?: (sent: number) => void,
): Promise<OpenFile> {
  const sent = await sendFile(body, name, null, fetch, onProgress);
  // A new file replaces nothing, so nobody can have saved over it.
  if (!("file" in sent)) throw new Error("That did not work. Try again.");
  return adopt(sent.file);
}

/**
 * The file a person opened with this app from Files, for a screen: `const open = useFile()`.
 * `open.file` is null while Slice OS is asked (`open.loading`), when the file could not be
 * opened (`open.error` says why), and when the app was opened from its own tile. Every screen
 * of the page is given the same file. On a screen open to people outside Slice there is never
 * one, and Slice OS is asked nothing.
 */
export function useFile(): FileHandle {
  const now = useSyncExternalStore(watch, fileNow, fileNow);
  useEffect(() => {
    void openedFile();
  }, []);
  return {
    ...now,
    canSave: now.file !== null && now.file.role !== "viewer",
    read: readFile,
    save: saveFile,
    saveCopy: saveFileCopy,
  };
}
