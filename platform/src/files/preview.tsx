"use client";
// Looking at a file without downloading it (docs/files.md): a picture, a vector drawing, video,
// sound, text or a table, in the pop-up the launcher uses, sized to most of the window. Text is
// always shown as text, so nothing in a file becomes part of the page. Changing the file is done
// from its menu, not here.
import { AppDialog } from "../lib/app-dialog";
import { FILE_LIMITS } from "./rules";
import type { FileView } from "./service";

const UNREACHABLE = "Files could not be reached. Please try again.";

/**
 * The text of a file the page draws as text or a table. A file over 512 KB is read only from its
 * start, up to its last whole line, and `partial` says so.
 */
export async function readPreview(
  file: FileView,
  fetchFn: typeof fetch = fetch,
): Promise<{ text: string; partial: boolean }> {
  const partial = file.bytes > FILE_LIMITS.previewBytes;
  const answer = await fetchFn(`/api/files/${file.id}/content?version=${file.version}`, {
    cache: "no-store",
    headers: partial ? { Range: `bytes=0-${FILE_LIMITS.previewBytes - 1}` } : {},
  });
  if (!answer.ok) {
    const told = (await answer.json().catch(() => null)) as { error?: unknown } | null;
    throw new Error(typeof told?.error === "string" ? told.error : UNREACHABLE);
  }
  const text = new TextDecoder().decode(await answer.arrayBuffer());
  if (!partial) return { text, partial };
  const end = text.lastIndexOf("\n");
  return { text: end >= 0 ? text.slice(0, end + 1) : text, partial };
}

export function PreviewView({
  file,
  text,
  table,
  partial,
  error,
  onClose,
}: {
  file: FileView;
  /** For a file drawn as text, once it is read. */
  text: string | null;
  /** For a file drawn as a table, once it is read. */
  table: { rows: string[][]; more: boolean } | null;
  partial: boolean;
  error: string | null;
  onClose: () => void;
}) {
  const source = `/api/files/${file.id}/content?version=${file.version}`;
  const read = file.draw === "text" ? text !== null : file.draw === "table" ? table !== null : true;
  const [head = [], ...body] = table?.rows ?? [];
  return (
    <AppDialog title={file.name} onClose={onClose}>
      <div className="files-preview">
        {error ? (
          <p className="notice error-notice" role="alert">
            {error}
          </p>
        ) : !read ? (
          <p role="status">Opening the file…</p>
        ) : file.draw === "picture" ? (
          <img src={source} alt={file.name} />
        ) : file.draw === "video" ? (
          <video controls preload="metadata" src={source} />
        ) : file.draw === "sound" ? (
          <audio controls src={source} />
        ) : file.draw === "text" ? (
          <pre className="files-preview-text">{text}</pre>
        ) : file.draw === "table" ? (
          <div className="files-table">
            <table>
              <thead>
                <tr>
                  {head.map((cell, at) => (
                    <th scope="col" key={at}>
                      {cell}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {body.map((row, at) => (
                  <tr key={at}>
                    {row.map((cell, column) => (
                      <td key={column}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {table?.more && (
          <p className="field-note">
            Showing the first {FILE_LIMITS.previewRows} rows. Download the file for the rest.
          </p>
        )}
        {partial && <p className="field-note">Showing the start of this file.</p>}
        <p className="files-preview-actions">
          <a
            className="secondary-button"
            href={`/api/files/${file.id}/content?download=1`}
            download=""
          >
            Download<span className="sr-only"> {file.name}</span>
          </a>
        </p>
      </div>
    </AppDialog>
  );
}
