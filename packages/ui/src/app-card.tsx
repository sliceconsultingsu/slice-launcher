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
}

/** Marks an app that is still being built; used on its launcher card and guide page. */
export function WorkInProgressBadge() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-(--accent) px-3 py-1 text-[13px] leading-4 font-semibold text-(--accent)">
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
    <PrivateHint className="inline-flex shrink-0 items-center rounded-full border border-(--line) px-3 py-1 text-[13px] leading-4 font-semibold text-(--muted)" />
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
}: AppCardProps) {
  return (
    <article
      className={`app-card relative flex h-full flex-col rounded-2xl border border-(--line) bg-(--surface) p-6 text-(--ink) transition-colors ${href ? "hover:bg-(--selected)" : ""}`}
    >
      <div className="flex items-start gap-3">
        <AppIcon src={icon} name={name} seed={seed} shape={shape} size={48} />
        <span className="ml-auto flex flex-wrap justify-end gap-2">
          {isPrivate && <PrivateBadge />}
          {workInProgress && <WorkInProgressBadge />}
        </span>
        {menu}
      </div>
      <h3 className="mt-5 text-lg leading-snug font-bold tracking-tight">
        {href ? (
          <a
            className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline-3 focus-visible:after:outline-offset-3 focus-visible:after:outline-(--accent)"
            href={href}
          >
            {name}
          </a>
        ) : (
          name
        )}
      </h3>
      <p className="mt-2 line-clamp-3 text-[15px] leading-6 text-(--muted)">{description}</p>
      {(!href || standingLabel || owners) && (
        // The card's last line sits on its lower edge, so the owners line up across a row.
        <div className="mt-auto flex items-end gap-3 pt-4">
          {(!href || standingLabel) && (
            <span className="inline-flex rounded-full border border-(--line) bg-(--selected) px-3 py-1 text-[13px] font-semibold text-(--muted)">
              {href ? standingLabel : unavailableLabel}
            </span>
          )}
          {owners && <span className="ml-auto flex">{owners}</span>}
        </div>
      )}
    </article>
  );
}
