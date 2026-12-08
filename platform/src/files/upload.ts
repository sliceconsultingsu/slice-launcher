// Sending a file to Files from the page (docs/files.md): the upload is started, its pieces go
// one at a time, each tried up to three times, and then it is finished. The server checks
// everything again; what the page refuses first only saves a person waiting for a refusal.
import { FILE_LIMITS } from "./rules";
import type { FileView } from "./service";

/** One file the page is sending, as the page shows it. */
export type Sending = {
  name: string;
  bytes: number;
  sent: number;
  state: "sending" | "done" | "failed" | "saved-over";
  error?: string;
  upload?: string;
  file?: FileView;
};

const UNREACHABLE = "Files could not be reached. Please try again.";
const TRIES = 3;
const JSON_HEADERS = { "Content-Type": "application/json" };

/** The server's sentence from a refused answer, or a plain one when it gave none. */
async function sentence(response: Response): Promise<string> {
  const told = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof told?.error === "string" ? told.error : UNREACHABLE;
}
const stopped = () => new DOMException("The upload was stopped.", "AbortError");

/** Why the page will not send a file at all, or null when it may try. */
export function refusedBeforeSending(bytes: number, used: number, allowance: number) {
  if (bytes <= 0) return "This file is empty. Files keeps only files with something in them.";
  if (bytes > FILE_LIMITS.fileBytes) return "A file can be up to 1 GB.";
  if (used + bytes > allowance)
    return "That would take you over your 5 GB. Delete something first, and empty Deleted.";
  return null;
}

/**
 * Sends one file. Resolves to the saved file, or, when someone saved a newer version in the
 * meantime, to the upload that is still held so the person can keep it as a copy.
 */
export async function send(
  file: Blob & { name: string },
  options: {
    replaces?: { id: string; version: number };
    onProgress: (sent: number) => void;
    fetch?: typeof fetch;
    signal?: AbortSignal;
  },
): Promise<{ file: FileView } | { savedOver: { upload: string; current: number } }> {
  const ask = options.fetch ?? fetch;
  const { signal } = options;
  const start = await ask("/api/files/uploads", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({
      name: file.name,
      bytes: file.size,
      ...(options.replaces ? { replaces: options.replaces } : {}),
    }),
    signal,
  });
  if (!start.ok) throw new Error(await sentence(start));
  const { upload, pieces, pieceBytes } = (await start.json()) as {
    upload: string;
    pieces: number;
    pieceBytes: number;
  };
  const at = `/api/files/uploads/${encodeURIComponent(upload)}`;
  const cancel = () => ask(at, { method: "DELETE" }).catch(() => undefined);
  try {
    for (let n = 1; n <= pieces; n++) {
      if (signal?.aborted) throw stopped();
      const body = file.slice((n - 1) * pieceBytes, n * pieceBytes);
      let problem = UNREACHABLE;
      let kept = false;
      for (let tried = 1; tried <= TRIES && !kept; tried++) {
        let answer: Response;
        try {
          answer = await ask(`${at}/${n}`, { method: "PUT", body, signal });
        } catch (error) {
          if (signal?.aborted) throw stopped();
          problem = error instanceof Error && error.name === "AbortError" ? problem : UNREACHABLE;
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
      options.onProgress(Math.min(n * pieceBytes, file.size));
    }
    if (signal?.aborted) throw stopped();
  } catch (error) {
    await cancel();
    throw error;
  }
  const done = await ask(`${at}/done`, { method: "POST", headers: JSON_HEADERS, body: "{}" });
  if (done.status === 409) {
    const told = (await done.json()) as { upload: string; current: number };
    return { savedOver: { upload: told.upload, current: told.current } };
  }
  if (!done.ok) {
    const problem = await sentence(done);
    // Given up, so it does not hold room against the allowance until it is cleared away.
    await cancel();
    throw new Error(problem);
  }
  return { file: ((await done.json()) as { file: FileView }).file };
}

/** Keeps an upload that was saved over as a file of the person's own. */
export async function keepAsCopy(upload: string, fetchFn: typeof fetch = fetch): Promise<FileView> {
  const answer = await fetchFn(`/api/files/uploads/${encodeURIComponent(upload)}/done`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ copy: true }),
  });
  if (!answer.ok) throw new Error(await sentence(answer));
  return ((await answer.json()) as { file: FileView }).file;
}

/** The longest side of a picture's small copy, in pixels. */
const SMALL_SIDE = 320;

/**
 * A picture's small copy: at most 320 pixels on its longer side, as WebP where the browser can
 * write it. Null when the browser cannot draw the picture, or the copy would be too large.
 */
export async function smallPicture(file: Blob): Promise<Blob | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const picture = await createImageBitmap(file);
    const scale = Math.min(1, SMALL_SIDE / Math.max(picture.width, picture.height));
    const width = Math.max(1, Math.round(picture.width * scale));
    const height = Math.max(1, Math.round(picture.height * scale));
    const canvas =
      typeof OffscreenCanvas === "function"
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement("canvas"), { width, height });
    const context = canvas.getContext("2d") as
      CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!context) return null;
    context.drawImage(picture, 0, 0, width, height);
    picture.close();
    const small =
      canvas instanceof HTMLCanvasElement
        ? await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", 0.8))
        : await canvas.convertToBlob({ type: "image/webp", quality: 0.8 });
    return small && small.size <= FILE_LIMITS.thumbBytes ? small : null;
  } catch {
    return null;
  }
}
