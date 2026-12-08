"use client";
// The versions kept of a file (docs/files.md), newest first, in the pop-up the launcher uses.
// The newest is the current one; any other can be downloaded, or brought back by the owner or an
// editor, which makes it the newest without losing anything in between.
import { AppDialog } from "../lib/app-dialog";
import { when } from "./files-model";
import { showBytes } from "./rules";
import type { FileView } from "./service";

export type Version = {
  version: number;
  bytes: number;
  at: string;
  by: { id: string; name: string };
};

export function VersionsDialogView({
  file,
  versions,
  busy,
  now,
  onBringBack,
  onClose,
}: {
  file: FileView;
  /** Null while they are being asked for. */
  versions: Version[] | null;
  busy: boolean;
  now: Date;
  onBringBack: (version: number) => void;
  onClose: () => void;
}) {
  const changes = file.role === "owner" || file.role === "editor";
  return (
    <AppDialog title={`Versions of ${file.name}`} onClose={onClose}>
      {!versions ? (
        <p role="status">Loading versions…</p>
      ) : (
        <div className="app-history">
          <ul className="manage-list">
            {versions.map((version, at) => (
              <li key={version.version} className="files-version">
                <span>
                  Version {version.version} · {showBytes(version.bytes)} · {version.by.name} ·{" "}
                  {when(version.at, now)}
                </span>
                {at === 0 ? (
                  <span className="status-badge status-active">Current</span>
                ) : (
                  <span className="files-version-actions">
                    <a
                      className="text-button"
                      href={`/api/files/${file.id}/content?version=${version.version}&download=1`}
                      download=""
                    >
                      Download<span className="sr-only"> version {version.version}</span>
                    </a>
                    {changes && (
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={busy}
                        onClick={() => onBringBack(version.version)}
                      >
                        Bring back<span className="sr-only"> version {version.version}</span>
                      </button>
                    )}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </AppDialog>
  );
}
