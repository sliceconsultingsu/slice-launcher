import type { ReactNode } from "react";
import { AppIcon } from "./app-icon";
import { PrivateHint } from "./private-hint";

export interface AppCardProps {
  name: string;
  description: string;
  /** The app's picture, or null for an app with none: it is shown as a tile made from its name. */
  icon: string | null;
  /** What a tile's colour is chosen from: the app's ID. */
  seed?: string;
  /** "skill" for a skill, whose tile has a folded corner. */
  shape?: "app" | "skill";
  /** Where a click on the card goes, or null while the app cannot be opened. */
  href: string | null;
  /** The card's three dots: a menu for the app's details and, for its owners, its settings. */
  menu?: ReactNode;
  /** Labels an app that consultants can open but that is still being built. */
  workInProgress?: boolean;
  /** Labels an app open only to the people added to it. */
  isPrivate?: boolean;
  /** What to say while `href` is null. */
  unavailableLabel?: string;
  /** Where an app that still opens stands, for its owners and editors: "Not built yet". */
  standingLabel?: string;
  /** The app's owners, shown in the card's lower right corner. Leave out when it has none. */
  owners?: ReactNode;
  /** What the app is for, as short names, shown under its description. Leave out when untagged. */
  tags?: readonly string[];
  /** For a skill: the name of the folder it is filed in, shown under its description. */
  folder?: string;
}

/** Marks an app that is still being built; used on its launcher card and guide page. */
export function WorkInProgressBadge() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-[#fff1e8] px-2.5 py-[3px] text-[11.5px] leading-4 font-medium text-[#a83c08]">
      Work in progress
    </span>
  );
}

/**
 * Marks an app open only to the people added to it; used on its launcher card and page. Hovering,
 * focusing or tapping it says that Slice's admins can open the app as well.
 */
export function PrivateBadge() {
  return (
    <PrivateHint className="inline-flex shrink-0 items-center rounded-full bg-(--chip) px-2.5 py-[3px] text-[11.5px] leading-4 font-medium text-(--muted)" />
  );
}

/**
 * One app in the launcher grid: icon, name and description, with its owners in the lower right
 * corner. The whole card opens the app; the name is the link, stretched over the card, so it is
 * one stop for a keyboard or screen reader. The menu and the owners sit above that link.
 */
export function AppCard({
  name,
  description,
  icon,
  seed,
  shape,
  href,
  menu,
  workInProgress = false,
  isPrivate = false,
  unavailableLabel = "Coming soon",
  standingLabel,
  owners,
  tags = [],
  folder,
}: AppCardProps) {
  return (
    <article
      className={`app-card relative flex h-full flex-col rounded-2xl bg-(--surface) p-5 text-(--ink) shadow-(--card-shadow) transition-shadow ${href ? "hover:shadow-(--lift-shadow)" : ""}`}
    >
      <div className="flex items-start gap-3">
        <AppIcon src={icon} name={name} seed={seed} shape={shape} size={44} />
        <span className="ml-auto flex flex-wrap justify-end gap-2">
          {isPrivate && <PrivateBadge />}
          {workInProgress && <WorkInProgressBadge />}
        </span>
        {menu}
      </div>
      <h3 className="mt-3.5 text-[15.5px] leading-snug font-semibold tracking-[-0.01em]">
        {href ? (
          <a
            className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-(--accent)"
            href={href}
          >
            {name}
          </a>
        ) : (
          name
        )}
      </h3>
      <p className="mt-1.5 line-clamp-3 text-[13.5px] leading-5 text-(--muted)">{description}</p>
      {folder && (
        <p className="m-0 mt-2.5 flex items-center gap-1.5 text-[11.5px] leading-4 font-medium text-(--ink-soft)">
          <svg width="12" height="12" viewBox="0 0 44 44" aria-hidden="true">
            <path
              d="M4 11a4 4 0 0 1 4-4h9.2a4 4 0 0 1 3 1.4L23 11.5h13a4 4 0 0 1 4 4V34a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"
              fill="currentColor"
            />
          </svg>
          <span className="sr-only">In the folder </span>
          {folder}
        </p>
      )}
      {tags.length > 0 && (
        <ul aria-label="Use cases" className="m-0 mt-2.5 flex list-none flex-wrap gap-1.5 p-0">
          {tags.map((tag) => (
            <li
              key={tag}
              className="rounded-full border border-(--line) px-2 py-px text-[11.5px] leading-4 text-(--ink-soft)"
            >
              {tag}
            </li>
          ))}
        </ul>
      )}
      {(!href || standingLabel || owners) && (
        // The card's last line sits on its lower edge, so the owners line up across a row.
        <div className="mt-auto flex items-end gap-3 pt-4">
          {(!href || standingLabel) && (
            <span className="inline-flex rounded-full bg-(--chip) px-2.5 py-[3px] text-[11.5px] font-medium text-(--muted)">
              {href ? standingLabel : unavailableLabel}
            </span>
          )}
          {owners && <span className="ml-auto flex">{owners}</span>}
        </div>
      )}
    </article>
  );
}
