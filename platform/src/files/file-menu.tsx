"use client";
// What a person can do with one file (docs/files.md), offered from the three dots on its tile or
// row. It offers only what their role allows; the server checks every change again.
import { useEffect, useRef, useState } from "react";
import { FILE_LIMITS, endingOf } from "./rules";
import type { FileView } from "./service";

export type FileAction =
  | "open"
  | "open-with"
  | "download"
  | "rename"
  | "share"
  | "versions"
  | "new-version"
  | "delete"
  | "restore";

const LABELS: Record<FileAction, string> = {
  open: "Open",
  "open-with": "Open with",
  download: "Download",
  rename: "Rename",
  share: "Share",
  versions: "Versions",
  "new-version": "Upload a newer version",
  delete: "Delete",
  restore: "Bring back",
};

/**
 * What this person can do with this file, in the order the menu lists it. `openWith` is the
 * endings they have a member app for (docs/files.md, "Open with"): a file with one of them can
 * be opened with an app, whatever the person's role on it. `held` is whether an app already has
 * this file: its menu then offers Open with whatever its kind, since that is where the app is
 * taken off it.
 */
export function actionsFor(
  file: FileView,
  openWith: readonly string[] = [],
  held = false,
): FileAction[] {
  if (file.deletedAt) return file.role === "owner" ? ["restore"] : [];
  const actions: FileAction[] = file.draw ? ["open"] : [];
  const ending = endingOf(file.name);
  if (held || (ending && openWith.includes(ending))) actions.push("open-with");
  actions.push("download");
  if (file.role === "owner") actions.push("rename", "share");
  if (file.role === "owner" || file.role === "editor") actions.push("versions", "new-version");
  if (file.role === "owner") actions.push("delete");
  return actions;
}

export const deleteQuestion = (name: string) =>
  `Delete "${name}"? It stays under Deleted for 30 days.`;

const DAY = 86_400_000;
/** How long a deleted file has before it is removed for good. */
export function leftFor(deletedAt: string, now: Date): string {
  const left = Date.parse(deletedAt) + FILE_LIMITS.binDays * DAY - now.getTime();
  const days = Math.floor(left / DAY);
  if (!(days >= 1)) return "Removed for good soon";
  return `Removed for good in ${days} ${days === 1 ? "day" : "days"}`;
}

/** The three dots and, when open, the list. Download is a link; everything else a button. */
export function FileMenuView({
  file,
  openWith,
  held,
  open,
  onToggle,
  onAction,
}: {
  file: FileView;
  /** The endings this person has a member app for. */
  openWith?: readonly string[];
  /** Whether an app already has this file. */
  held?: boolean;
  open: boolean;
  onToggle: () => void;
  onAction: (action: FileAction) => void;
}) {
  const actions = actionsFor(file, openWith, held);
  if (actions.length === 0) return null;
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`More for ${file.name}`}
        onClick={onToggle}
        className="card-menu-button"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.75" />
          <circle cx="12" cy="12" r="1.75" />
          <circle cx="19" cy="12" r="1.75" />
        </svg>
      </button>
      {open && (
        <ul className="card-menu-list">
          {actions.map((action) => (
            <li key={action}>
              {action === "download" ? (
                <a href={`/api/files/${file.id}/content?download=1`} download="">
                  {LABELS[action]}
                  <span className="sr-only"> {file.name}</span>
                </a>
              ) : (
                <button type="button" onClick={() => onAction(action)}>
                  {LABELS[action]}
                  <span className="sr-only"> {file.name}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The menu with its open state, closed by Escape, by a press outside it, or by choosing. */
export function FileMenu({
  file,
  openWith,
  held,
  onAction,
}: {
  file: FileView;
  openWith?: readonly string[];
  /** Whether an app already has this file. */
  held?: boolean;
  onAction: (action: FileAction, file: FileView) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <div
      ref={root}
      className="card-menu"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        root.current?.querySelector<HTMLButtonElement>(".card-menu-button")?.focus();
      }}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !root.current?.contains(event.relatedTarget))
          setOpen(false);
      }}
    >
      <FileMenuView
        file={file}
        openWith={openWith}
        held={held}
        open={open}
        onToggle={() => setOpen((was) => !was)}
        onAction={(action) => {
          setOpen(false);
          // A pop-up that opens next hands focus back to the dots when it closes.
          root.current?.querySelector<HTMLButtonElement>(".card-menu-button")?.focus();
          onAction(action, file);
        }}
      />
    </div>
  );
}

/** A file's name, changed where it is shown. Escape or Cancel leaves it as it was. */
export function RenameField({
  name,
  busy,
  onSave,
  onCancel,
}: {
  name: string;
  busy: boolean;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(name);
  return (
    <form
      className="files-rename"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim() && value.trim() !== name) onSave(value.trim());
        else onCancel();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <label>
        <span className="sr-only">New name for {name}</span>
        <input
          value={value}
          maxLength={FILE_LIMITS.nameChars * 2}
          disabled={busy}
          autoFocus
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      <span className="files-rename-actions">
        <button type="submit" className="primary-button" disabled={busy}>
          Save
        </button>
        <button type="button" className="secondary-button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </span>
    </form>
  );
}
