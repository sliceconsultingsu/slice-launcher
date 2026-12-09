"use client";
// Choosing a member app to open a file with (docs/files.md, "Open with"), in the pop-up the
// launcher uses. Each app listed is one this person can use that opens this kind of file, or
// one that already has the file. An app is handed the one file, for this person only; where it
// still holds the file, the row says until when and offers to take it away. An app that has the
// file and can no longer be handed it has only that.
import { AppDialog } from "../lib/app-dialog";
import { day } from "./files-model";
import type { Offered } from "./opens";
import type { FileView } from "./service";

export function OpenWithView({
  file,
  apps,
  busy,
  error,
  onOpen,
  onTake,
  onClose,
}: {
  file: FileView;
  /** Null while they are being asked for. */
  apps: Offered[] | null;
  busy: boolean;
  error: string | null;
  /** Hands the file to this app and goes to it. */
  onOpen: (app: string) => void;
  /** Takes the file back from this app. */
  onTake: (app: string) => void;
  onClose: () => void;
}) {
  return (
    <AppDialog title={`Open "${file.name}" with`} onClose={onClose}>
      {error && (
        <p className="notice error-notice" role="alert">
          {error}
        </p>
      )}
      {!apps ? (
        <p role="status">Loading apps…</p>
      ) : apps.length === 0 ? (
        <p className="field-note">No app you can use opens this kind of file any more.</p>
      ) : (
        <ul className="manage-list">
          {apps.map((app) => (
            <li key={app.id} className="files-version">
              <span className="files-open-app">
                <span className="manage-name">{app.name}</span>
                {app.until && (
                  <span className="field-note">Can open this file until {day(app.until)}</span>
                )}
              </span>
              <span className="files-version-actions">
                {app.until && (
                  <button
                    type="button"
                    className="text-button"
                    disabled={busy}
                    onClick={() => onTake(app.id)}
                  >
                    Take away<span className="sr-only"> from {app.name}</span>
                  </button>
                )}
                {app.canOpen && (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy}
                    onClick={() => onOpen(app.id)}
                  >
                    Open in {app.name}
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="field-note files-open-note">
        An app is given only this file, and acts as you: it can save a newer version only if you
        can.
      </p>
    </AppDialog>
  );
}
