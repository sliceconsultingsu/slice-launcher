// A tab's skills, filed in folders (docs/skills.md#folders): a tile for each folder, and one
// folder opened in place. Which folder is open is in the address, `?folder=<id>`, so the
// browser's back button closes it and a link to it can be shared.
import type { MouseEvent, ReactNode } from "react";
import { AppIcon, tileColor } from "@slice/ui";
import type { SkillFolderGroup } from "./app-arrange";

/** The address's parameter that names the open folder. */
export const FOLDER_PARAM = "folder";

/** The folder an address opens, or null. */
export function folderInAddress(search: string): string | null {
  return new URLSearchParams(search).get(FOLDER_PARAM);
}

/** The same address with this folder open, or with none open. Keeps the rest of it, tab included. */
export function addressWithFolder(
  location: { pathname: string; search: string; hash: string },
  folder: string | null,
) {
  const params = new URLSearchParams(location.search);
  if (folder) params.set(FOLDER_PARAM, folder);
  else params.delete(FOLDER_PARAM);
  const search = params.toString();
  return location.pathname + (search ? `?${search}` : "") + location.hash;
}

function FolderGlyph({ color, size }: { color: string; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden="true">
      <path
        d="M4 11a4 4 0 0 1 4-4h9.2a4 4 0 0 1 3 1.4L23 11.5h13a4 4 0 0 1 4 4V34a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"
        fill={color}
      />
      <path d="M4 17h36v17a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#fff" fillOpacity="0.16" />
    </svg>
  );
}

/** One folder's tile: its name, its line, how many skills it holds here, and the first three. */
function FolderTile({
  folder,
  href,
  onOpen,
}: {
  folder: SkillFolderGroup;
  href: string;
  onOpen: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const count = folder.tiles.length;
  return (
    <article className="app-card folder-card relative flex h-full flex-col rounded-2xl bg-(--surface) p-5 text-(--ink) shadow-(--card-shadow) transition-shadow hover:shadow-(--lift-shadow)">
      <div className="flex items-start gap-3">
        <FolderGlyph color={tileColor(folder.id)} size={44} />
        <span className="ml-auto inline-flex rounded-full bg-(--chip) px-2.5 py-[3px] text-[11.5px] leading-4 font-medium text-(--muted)">
          {count} {count === 1 ? "skill" : "skills"}
        </span>
      </div>
      <h3 className="mt-3.5 text-[15.5px] leading-snug font-semibold tracking-[-0.01em]">
        <a
          className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-(--accent)"
          href={href}
          onClick={onOpen}
        >
          {folder.name}
        </a>
      </h3>
      <p className="mt-1.5 line-clamp-3 text-[13.5px] leading-5 text-(--muted)">{folder.about}</p>
      <div className="mt-auto flex justify-end gap-1.5 pt-4" aria-hidden="true">
        {folder.tiles.slice(0, 3).map(({ app, kind }) => (
          <AppIcon
            key={app.id}
            src={app.icon}
            name={app.name}
            seed={app.id}
            shape={kind === "skill" ? "skill" : "app"}
            size={20}
          />
        ))}
      </div>
    </article>
  );
}

/**
 * The tab's skills as folder tiles, or one folder opened, showing its skills with `renderTiles`.
 * `open` names the folder to show; a folder this tab has none of shows the tiles instead.
 */
export function SkillFolders({
  folders,
  open,
  onOpen,
  headingId,
  renderTiles,
}: {
  folders: readonly SkillFolderGroup[];
  open: string | null;
  /** Opens a folder, or closes the open one with null. */
  onOpen: (folder: string | null) => void;
  /** The ID of the section's heading, which names the section for screen readers. */
  headingId: string;
  renderTiles: (folder: SkillFolderGroup) => ReactNode;
}) {
  const shown = folders.find((folder) => folder.id === open);
  // Built only in a browser, where the address is known; while drawn on the server the links
  // carry the folder alone.
  const href = (folder: string | null) =>
    typeof window === "undefined"
      ? folder
        ? `?${FOLDER_PARAM}=${encodeURIComponent(folder)}`
        : "?"
      : addressWithFolder(window.location, folder);
  // A plain click opens it in place; one that asks for a new tab or window goes there.
  const follow = (folder: string | null) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
      return;
    event.preventDefault();
    onOpen(folder);
  };
  if (shown)
    return (
      <>
        <h3 id={headingId} className="app-section-title folder-heading">
          <a className="folder-back" href={href(null)} onClick={follow(null)}>
            <span aria-hidden="true">← </span>All folders
          </a>
          <span>
            Skills <span aria-hidden="true">›</span>
            <span className="sr-only">, folder</span> {shown.name}{" "}
            <span className="app-tab-count">{shown.tiles.length}</span>
          </span>
        </h3>
        {renderTiles(shown)}
      </>
    );
  return (
    <>
      <h3 id={headingId} className="app-section-title">
        Skills
      </h3>
      <div className="app-grid">
        {folders.map((folder) => (
          <FolderTile
            key={folder.id}
            folder={folder}
            href={href(folder.id)}
            onOpen={follow(folder.id)}
          />
        ))}
      </div>
    </>
  );
}
