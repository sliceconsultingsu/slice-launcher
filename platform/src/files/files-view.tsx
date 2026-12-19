// The Files page as a pure function of what it was told (docs/files.md). src/files/
// files-workspace.tsx holds the state and asks the server; this only draws.
import type { ReactNode } from "react";
import { KindIcon } from "./kind-icon";
import { chips, usedLine, when, type Layout, type Listing, type Scope } from "./files-model";
import { KINDS, showBytes, type FileKind } from "./rules";
import type { FileView } from "./service";
import type { Sending } from "./upload";

export const SWITCHED_OFF = "Files are switched off.";

const SCOPES: { id: Scope; label: string; empty: string }[] = [
  {
    id: "yours",
    label: "Yours",
    empty: "Nothing here yet. Upload a file, or drop one anywhere on this page.",
  },
  { id: "shared", label: "Shared with you", empty: "Nobody has shared a file with you yet." },
  { id: "deleted", label: "Deleted", empty: "Nothing is waiting to be removed." },
];
const KIND_NAME = Object.fromEntries(KINDS.map((kind) => [kind.id, kind.one])) as Record<
  FileKind,
  string
>;

export type FilesViewProps = {
  listing: Listing | null;
  scope: Scope;
  kind: FileKind | "all";
  search: string;
  layout: Layout;
  busy: boolean;
  /** What went wrong, in the server's words; the switched-off sentence replaces the page. */
  error: string | null;
  now: Date;
  onScope: (scope: Scope) => void;
  onKind: (kind: FileKind | "all") => void;
  onSearch: (search: string) => void;
  onLayout: (layout: Layout) => void;
  onMore: () => void;
  /** Drawn beside the search box: the page's actions, such as Upload. */
  actions?: ReactNode;
  /** Drawn above the files: what is being uploaded. */
  sending?: ReactNode;
  /** What a person can do with one file, drawn on its tile or row. */
  menu?: (file: FileView) => ReactNode;
  /** A line under a file's size on its tile, such as how long a deleted file has. */
  note?: (file: FileView) => ReactNode;
  /** The field that renames a file, drawn in place of its name; null for every other file. */
  rename?: (file: FileView) => ReactNode | null;
  /** Drawn at the foot of the page, under how much the person uses. */
  foot?: ReactNode;
  /** A Slice admin looking at one member's files: whose they are, and the way back. */
  viewing?: { name: string; onBack: () => void };
};

/** Who a file belongs to, for someone it was shared with. */
const sharedBy = (file: FileView) => (file.role === "owner" ? null : file.owner.name);

function Tile({ file, now, props }: { file: FileView; now: Date; props: FilesViewProps }) {
  // Looking at one member's files, every file is theirs, as the heading says.
  const owner = props.viewing ? null : sharedBy(file);
  return (
    <li className="files-tile">
      <div className="files-tile-art">
        {file.thumb ? (
          <img src={`/api/files/${file.id}/thumb`} alt="" loading="lazy" />
        ) : (
          <KindIcon kind={file.kind} size={36} />
        )}
      </div>
      <div className="files-tile-body">
        {props.rename?.(file) ?? (
          <p className="files-tile-name" title={file.name}>
            {file.name}
          </p>
        )}
        <p className="files-tile-meta">
          {showBytes(file.bytes)} · {when(file.changedAt, now)}
        </p>
        {owner && <p className="files-tile-meta">Shared by {owner}</p>}
        {props.note?.(file)}
      </div>
      {props.menu && <div className="files-tile-menu">{props.menu(file)}</div>}
    </li>
  );
}

function Rows({ files, now, props }: { files: FileView[]; now: Date; props: FilesViewProps }) {
  return (
    <div className="files-table">
      <table>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Kind</th>
            <th scope="col">Size</th>
            <th scope="col">Changed</th>
            <th scope="col">Owner</th>
            {props.menu && (
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {files.map((file) => (
            <tr key={file.id}>
              <th scope="row">
                {props.rename?.(file) ?? (
                  <span className="files-row-name">
                    <KindIcon kind={file.kind} size={18} />
                    <span title={file.name}>{file.name}</span>
                  </span>
                )}
                {props.note?.(file)}
              </th>
              <td data-label="Kind">{KIND_NAME[file.kind]}</td>
              <td data-label="Size">{showBytes(file.bytes)}</td>
              <td data-label="Changed">{when(file.changedAt, now)}</td>
              <td data-label="Owner">{sharedBy(file) ?? "You"}</td>
              {props.menu && <td>{props.menu(file)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FilesView(props: FilesViewProps) {
  const { listing, scope, kind, search, layout, busy, error, now, viewing } = props;
  if (error === SWITCHED_OFF)
    return (
      <section className="files-page" aria-labelledby="files-title">
        <h1 id="files-title">Files</h1>
        <p className="notice" role="status">
          {SWITCHED_OFF}
        </p>
      </section>
    );
  const narrowed = Boolean(search.trim()) || kind !== "all";
  return (
    <section className="files-page" aria-labelledby="files-title" aria-busy={busy || undefined}>
      <h1 id="files-title">Files</h1>
      {viewing ? (
        <div className="files-viewing">
          <h2>{viewing.name}’s files</h2>
          <p className="field-note">
            You can open and download them. Only {viewing.name} can change them.
          </p>
          <button type="button" className="secondary-button" onClick={viewing.onBack}>
            Back to your files
          </button>
        </div>
      ) : (
        <nav className="account-tabs" aria-label="Which files to show">
          {SCOPES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={scope === item.id ? "page" : undefined}
              onClick={() => props.onScope(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      )}
      <div className="app-toolbar">
        <label className="search-label">
          <span className="sr-only">Search files</span>
          <input
            type="search"
            placeholder="Search files"
            value={search}
            onChange={(event) => props.onSearch(event.target.value)}
          />
        </label>
        <div className="files-layout" role="group" aria-label="Show files as">
          {(["tiles", "list"] as const).map((item) => (
            <button
              key={item}
              type="button"
              className="secondary-button"
              aria-pressed={layout === item}
              onClick={() => props.onLayout(item)}
            >
              {item === "tiles" ? "Tiles" : "List"}
            </button>
          ))}
        </div>
        {!viewing && props.actions}
      </div>
      {listing && (
        <div className="files-kinds" role="group" aria-label="Narrow to a kind">
          {chips(listing.counts).map((chip) => (
            <button
              key={chip.id}
              type="button"
              className="use-chip"
              aria-pressed={kind === chip.id}
              onClick={() => props.onKind(chip.id)}
            >
              {chip.label} <span className="files-chip-count">{chip.count}</span>
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="notice error-notice" role="alert">
          {error}
        </p>
      )}
      {props.sending}
      {!listing ? (
        !error && <p role="status">Loading your files…</p>
      ) : listing.files.length === 0 ? (
        <div className="empty-catalog" role="status">
          <h2>
            {narrowed
              ? listing.next
                ? "Choose Show more to keep searching."
                : "No files match."
              : viewing
                ? `${viewing.name} has no files in use.`
                : SCOPES.find((item) => item.id === scope)?.empty}
          </h2>
        </div>
      ) : layout === "tiles" ? (
        <ul className="files-grid">
          {listing.files.map((file) => (
            <Tile key={file.id} file={file} now={now} props={props} />
          ))}
        </ul>
      ) : (
        <Rows files={listing.files} now={now} props={props} />
      )}
      {listing?.next && (
        <p className="files-more">
          <button type="button" className="secondary-button" disabled={busy} onClick={props.onMore}>
            Show more
          </button>
        </p>
      )}
      {listing && <p className="files-used">{usedLine(listing.used, listing.allowance)}</p>}
      {props.foot}
    </section>
  );
}

/** The page's main action: choosing files from the computer to upload. */
export function UploadButton({ onPick }: { onPick: () => void }) {
  return (
    <button type="button" className="primary-button" onClick={onPick}>
      Upload
    </button>
  );
}

/** One line for each file being sent, or just sent, and what happened to it. */
export function SendingView({
  sending,
  onCopy,
  onNewer,
  onDismiss,
  onStop,
}: {
  sending: Sending[];
  onCopy: (item: Sending) => void;
  onNewer: (item: Sending) => void;
  onDismiss: (item: Sending) => void;
  onStop: (item: Sending) => void;
}) {
  if (sending.length === 0) return null;
  return (
    <ul className="files-sending" aria-label="Uploads">
      {sending.map((item, at) => (
        <li key={`${at}-${item.name}`} className="files-sending-item">
          <span className="files-sending-name" title={item.name}>
            {item.name}
          </span>
          {item.state === "sending" && (
            <>
              <progress max={item.bytes} value={item.sent} aria-hidden="true" />
              <span className="files-sending-note">
                {showBytes(item.sent)} of {showBytes(item.bytes)}
              </span>
              <button type="button" className="text-button" onClick={() => onStop(item)}>
                Stop<span className="sr-only"> sending {item.name}</span>
              </button>
            </>
          )}
          {item.state === "done" && <span className="files-sending-note">Saved</span>}
          {item.state === "failed" && (
            <>
              <span className="files-sending-note" role="alert">
                {item.error}
              </span>
              <button type="button" className="text-button" onClick={() => onDismiss(item)}>
                Dismiss
              </button>
            </>
          )}
          {item.state === "saved-over" && (
            <>
              <span className="files-sending-note" role="alert">
                Someone saved a newer version while you were working.
              </span>
              <span className="files-sending-actions">
                <button type="button" className="secondary-button" onClick={() => onCopy(item)}>
                  Keep mine as a copy
                </button>
                <button type="button" className="secondary-button" onClick={() => onNewer(item)}>
                  Open the newer one
                </button>
              </span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
