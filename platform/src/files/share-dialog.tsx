"use client";
// Sharing a file with named members (docs/files.md), for its owner, in the pop-up the launcher
// uses and laid out like an app's sharing (src/lib/app-manage.tsx). Every change is saved at
// once; the server checks that the person is an active member.
import { AppDialog } from "../lib/app-dialog";
import type { FileView, Shared } from "./service";

type Person = { id: string; name: string };
/** How many people a search offers at once. */
const OFFERED = 8;

/** The people whose name holds what was typed in, leaving out the owner and anyone already there. */
export function matches(
  people: readonly Person[],
  query: string,
  taken: readonly string[],
  owner: string,
): Person[] {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return [];
  return people
    .filter(
      (person) =>
        person.id !== owner &&
        !taken.includes(person.id) &&
        person.name.toLowerCase().includes(wanted),
    )
    .slice(0, OFFERED);
}

export function ShareDialogView({
  file,
  shares,
  people,
  query,
  busy,
  error,
  onQuery,
  onShare,
  onClose,
}: {
  file: FileView;
  shares: Shared[];
  /** Active members the page was told about. */
  people: Person[];
  query: string;
  busy: boolean;
  error: string | null;
  onQuery: (query: string) => void;
  /** A role gives or changes access; null takes it back. */
  onShare: (member: string, role: "viewer" | "editor" | null) => void;
  onClose: () => void;
}) {
  const found = matches(
    people,
    query,
    shares.map((share) => share.member.id),
    file.owner.id,
  );
  return (
    <AppDialog title={`Share ${file.name}`} onClose={onClose}>
      {error && (
        <p className="notice error-notice" role="alert">
          {error}
        </p>
      )}
      {shares.length === 0 ? (
        <p className="field-note">Only you can open this file.</p>
      ) : (
        <ul className="manage-list">
          {shares.map((share) => (
            <li key={share.member.id}>
              <span className="manage-name">{share.member.name}</span>
              <label className="manage-role">
                <span className="sr-only">Role for {share.member.name}</span>
                <select
                  value={share.role}
                  disabled={busy}
                  onChange={(event) =>
                    onShare(share.member.id, event.target.value === "editor" ? "editor" : "viewer")
                  }
                >
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                </select>
              </label>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => onShare(share.member.id, null)}
              >
                Remove<span className="sr-only"> {share.member.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="files-share-add">
        <label>
          Add a person
          <input
            type="search"
            value={query}
            placeholder="Type a name"
            autoComplete="off"
            disabled={busy}
            onChange={(event) => onQuery(event.target.value)}
          />
        </label>
        {query.trim() &&
          (found.length === 0 ? (
            <p className="field-note">Nobody by that name.</p>
          ) : (
            <ul className="files-share-found">
              {found.map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy}
                    onClick={() => {
                      onShare(person.id, "viewer");
                      onQuery("");
                    }}
                  >
                    Add {person.name}
                  </button>
                </li>
              ))}
            </ul>
          ))}
      </div>
      <dl className="manage-roles">
        <div>
          <dt>Viewer</dt>
          <dd>Opens and downloads it.</dd>
        </div>
        <div>
          <dt>Editor</dt>
          <dd>Also puts a newer version in its place.</dd>
        </div>
      </dl>
    </AppDialog>
  );
}
