"use client";
// The launcher's tiles for one person: only the apps they can open or run, with a list beside
// them that narrows the tiles to their own apps, the firm's, or the ones shared with them.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AppCard } from "@slice/ui";
import { skillFolder } from "../membership/skill-folders";
import { useCaseName, type UseCaseId } from "../membership/use-cases";
import { OwnerChips } from "../people/owner-chips";
import {
  GROUPS,
  groupTiles,
  isGroup,
  isSort,
  skillFolders,
  SORTS,
  sortTiles,
  usesAmong,
  type GroupBy,
  type SortBy,
} from "./app-arrange";
import { AppCardMenu } from "./app-card-menu";
import { browse, type TabId, type VisibleApp } from "./app-sections";
import { AppTabsView, SIDE_SLOT, tabForHash } from "./app-tabs";
import { tabCounts } from "./app-tiles";
import { getAboutUrl, getAppUrl } from "./apps";
import { addressWithFolder, folderInAddress, SkillFolders } from "./skill-folder-view";

export type { VisibleApp } from "./app-sections";

export { visibleApps } from "./app-tiles";

export type AppGridState =
  | { kind: "loading" }
  | { kind: "error" }
  /** Signed in, but no member profile yet. */
  | { kind: "join" }
  | {
      kind: "ready";
      /** Every app this person can open or works on, built in or made by a member. */
      apps: VisibleApp[];
      /** For a Slice admin: member apps whose owners asked to make them Public. */
      waiting?: { id: string; name: string; by: string }[];
      /** For a Slice admin: member apps whose tools for a member's AI nobody has agreed to yet. */
      toolsWaiting?: { id: string; name: string; count: number }[];
      /** Whether members can make their own apps: true while member apps are switched on. */
      canMake?: boolean;
      /** The ID of the person looking, so grouping by owner can head their own apps "You". */
      me?: string;
    };

/**
 * Which pop-up an app has. A card's three dots open Details and Settings; History opens from the
 * bar of an app's own view.
 */
export type AppPopupKind = "details" | "settings" | "history" | "manage";

function PlusIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function Tiles({
  apps,
  onMenu,
  showFolder = false,
}: {
  apps: VisibleApp[];
  onMenu?: (kind: AppPopupKind, id: string) => void;
  /** Whether a skill's card names its folder, as it does while its folder is not on screen. */
  showFolder?: boolean;
}) {
  return (
    <div className="app-grid">
      {apps.map(
        ({
          app,
          kind,
          isPrivate,
          canManage,
          href,
          unavailable,
          standing,
          owners = [],
          uses,
          folder,
        }) => (
          <AppCard
            key={app.id}
            name={app.name}
            description={app.description}
            icon={app.icon}
            seed={app.id}
            shape={kind === "skill" ? "skill" : "app"}
            href={href === undefined ? getAppUrl(app) : href}
            workInProgress={app.workInProgress}
            isPrivate={isPrivate}
            tags={uses?.flatMap((id) => useCaseName(id) ?? [])}
            folder={showFolder ? skillFolder(folder)?.name : undefined}
            unavailableLabel={unavailable}
            standingLabel={standing}
            owners={
              owners.length > 0 ? (
                <OwnerChips
                  owners={owners}
                  app={app.name}
                  kind={kind === "skill" ? "skill" : "app"}
                />
              ) : undefined
            }
            menu={
              onMenu && (
                <AppCardMenu
                  name={app.name}
                  items={[
                    { label: "Details", onSelect: () => onMenu("details", app.id) },
                    ...(canManage
                      ? [{ label: "Settings", onSelect: () => onMenu("settings", app.id) }]
                      : []),
                  ]}
                />
              )
            }
          />
        ),
      )}
    </div>
  );
}

/** Where a browser tab remembers that a Slice admin asked for the private apps they are not on. */
const UNLISTED_KEY = "slice.apps.unlisted";
/** Where a browser remembers how a person last grouped and sorted their apps. */
const ARRANGE_KEY = "slice.apps.arrange";

/** What a tab says when it has no apps and nothing is being searched for. */
const NOTHING: Record<TabId, string> = {
  all: "No apps have been shared with you yet.",
  yours: "You have no apps of your own yet.",
  firmwide: "No Slice apps are open to you yet.",
  shared: "No apps have been shared with you yet.",
};

/** What the plus button can start (docs/skills.md). */
export type NewKind = "app" | "skill";

const NEW: readonly { kind: NewKind; title: string; line: string }[] = [
  { kind: "app", title: "New app", line: "Something people open and use." },
  { kind: "skill", title: "New skill", line: "Instructions and material for an AI." },
];

/**
 * The plus button: it asks which kind of thing to start, an app or a skill, and starts it.
 * Escape closes the list and gives focus back to the button; the arrow keys move through it.
 */
function NewMenu({
  onNew,
  disabled,
  startingOpen,
}: {
  onNew: (kind: NewKind) => void;
  disabled: boolean;
  startingOpen: boolean;
}) {
  const [open, setOpen] = useState(startingOpen);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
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
      className="new-menu"
      onKeyDown={(event) => {
        if (!open) return;
        if (event.key === "Escape") {
          event.stopPropagation();
          setOpen(false);
          button.current?.focus();
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const items = [...(root.current?.querySelectorAll<HTMLButtonElement>("ul button") ?? [])];
          const at = items.indexOf(document.activeElement as HTMLButtonElement);
          const step = event.key === "ArrowDown" ? 1 : -1;
          items[(at + step + items.length) % items.length]?.focus();
        }
      }}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !root.current?.contains(event.relatedTarget))
          setOpen(false);
      }}
    >
      <button
        ref={button}
        className="secondary-button"
        type="button"
        aria-expanded={open}
        title="New app or skill"
        disabled={disabled}
        onClick={() => setOpen((was) => !was)}
      >
        <PlusIcon />
        Create a New App
      </button>
      {open && (
        <ul className="card-menu-list new-menu-list">
          {NEW.map((item) => (
            <li key={item.kind}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  button.current?.focus();
                  onNew(item.kind);
                }}
              >
                <strong>{item.title}</strong>
                <span>{item.line}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AppGridView({
  state,
  onMenu,
  onNew,
  starting = false,
  problem = "",
  startingQuery = "",
  startingTab = "all",
  startingNewOpen = false,
  startingUnlisted = false,
  used = null,
  onNeedUsed,
  startingGroup = "kind",
  startingSort = "name",
  startingUses = [],
  startingFolder = null,
}: {
  state: AppGridState;
  /** Opens an app's details or settings. Without it the cards have no three dots. */
  onMenu?: (kind: AppPopupKind, id: string) => void;
  /** Starts a new app or skill and opens it. Without it there is no plus button. */
  onNew?: (kind: NewKind) => void;
  /** What is being started just now, if anything. */
  starting?: false | NewKind;
  /** Why a new app could not be started. */
  problem?: string;
  startingQuery?: string;
  startingTab?: TabId;
  /** Whether the plus button's list starts open, which only a test asks for. */
  startingNewOpen?: boolean;
  /** Whether the private apps a Slice admin is not on start shown, which only a test asks for. */
  startingUnlisted?: boolean;
  /** The seconds this person spent in each app lately, by app ID, once that has been loaded. */
  used?: Readonly<Record<string, number>> | null;
  /** Asks for `used`, the first time the apps are sorted by it. */
  onNeedUsed?: () => void;
  /** How the apps start grouped, sorted and narrowed, which only a test asks for. */
  startingGroup?: GroupBy;
  startingSort?: SortBy;
  startingUses?: readonly UseCaseId[];
  /** The skill folder that starts open, which only a test asks for; a browser reads the address. */
  startingFolder?: string | null;
}) {
  const [query, setQuery] = useState(startingQuery);
  const [tab, setTab] = useState<TabId>(startingTab);
  // A Slice admin can ask to be shown the private apps nobody put them on. It lasts while this
  // browser tab is open, so coming back from one of those apps does not hide the rest again.
  const [unlisted, setUnlisted] = useState(startingUnlisted);
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(UNLISTED_KEY) === "1") setUnlisted(true);
    } catch {
      // A browser that keeps nothing for the page shows them only until the page is left.
    }
  }, []);
  // How the tiles are grouped and sorted is the person's own taste, so this browser keeps it. The
  // use cases picked are a passing question, and start empty each time.
  const [group, setGroup] = useState<GroupBy>(startingGroup);
  const [sort, setSort] = useState<SortBy>(startingSort);
  const [uses, setUses] = useState<readonly UseCaseId[]>(startingUses);
  // Which skill folder is open is in the address, so back closes it and a link opens it.
  const [folder, setFolder] = useState<string | null>(startingFolder);
  useEffect(() => {
    const read = () => setFolder(folderInAddress(window.location.search));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const openFolder = (next: string | null) => {
    setFolder(next);
    window.history.pushState(null, "", addressWithFolder(window.location, next));
  };
  useEffect(() => {
    try {
      const was = JSON.parse(window.localStorage.getItem(ARRANGE_KEY) ?? "null") as {
        group?: unknown;
        sort?: unknown;
      } | null;
      if (isGroup(was?.group)) setGroup(was.group);
      if (isSort(was?.sort)) setSort(was.sort);
    } catch {
      // A browser that keeps nothing for the page starts from the usual arrangement.
    }
  }, []);
  const arrange = (next: { group?: GroupBy; sort?: SortBy }) => {
    const chosen = { group: next.group ?? group, sort: next.sort ?? sort };
    setGroup(chosen.group);
    setSort(chosen.sort);
    try {
      window.localStorage.setItem(ARRANGE_KEY, JSON.stringify(chosen));
    } catch {
      // As above.
    }
  };
  // A person's own use is read only once they ask for the apps in that order.
  useEffect(() => {
    if (sort === "used") onNeedUsed?.();
  }, [sort, onNeedUsed]);
  // The page's side bar has a place for the tabs (src/lib/site-header.tsx). They are shown there
  // once the page is in a browser; anywhere without that place they stay beside the tiles.
  const [slot, setSlot] = useState<Element | null>(null);
  useEffect(() => setSlot(document.getElementById(SIDE_SLOT)), []);
  // The address names the open tab, so a link from another page's side bar opens it, a reload
  // stays on it, and the side bar's own links work before the tabs here have been drawn.
  useEffect(() => {
    const read = () => setTab(tabForHash(window.location.hash));
    if (window.location.hash) read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const pick = (next: TabId) => {
    setTab(next);
    const { pathname, search } = window.location;
    window.history.replaceState(null, "", pathname + search + (next === "all" ? "" : `#${next}`));
  };
  const showUnlisted = (next: boolean) => {
    setUnlisted(next);
    // They are under All apps only, so that is where turning them on goes.
    if (next) pick("all");
    try {
      if (next) window.sessionStorage.setItem(UNLISTED_KEY, "1");
      else window.sessionStorage.removeItem(UNLISTED_KEY);
    } catch {
      // As above.
    }
  };
  if (state.kind === "loading") return <div className="app-grid" aria-busy="true" />;
  if (state.kind === "error")
    return (
      <div className="empty-catalog" role="alert">
        <h2>Your apps could not be loaded.</h2>
        <p>Refresh the page to try again.</p>
      </div>
    );
  if (state.kind === "join")
    return (
      <div className="empty-catalog">
        <h2>Finish setting up your account to see your apps.</h2>
        <p>
          <a href="/account">Go to your account</a>
        </p>
      </div>
    );
  const waiting = state.waiting ?? [];
  const toolsWaiting = state.toolsWaiting ?? [];
  // Only a Slice admin is told about a private app they are not on, so only they have any of
  // these, and only then is there a switch for them.
  const kept = state.apps.filter((item) => item.unlisted).length;
  const listed = state.apps.length - (unlisted ? 0 : kept);
  const narrowing = { unlisted, uses };
  const tabs = browse(state.apps, query, narrowing);
  // The use cases that can be picked: the ones some app here has, and any already picked.
  const offered = usesAmong(state.apps.filter((item) => unlisted || !item.unlisted));
  const picked = offered.filter((item) => uses.includes(item.id));
  const current = tabs.find((item) => item.id === tab) ?? tabs[0];
  const searching = query.trim() !== "";
  // A tab's skills (docs/skills.md) are listed under its apps, in a section of their own.
  const apps = current.tiles.length;
  const skills = current.skills.length;
  const found = apps + skills;
  const arranged = groupTiles(
    sortTiles([...current.tiles, ...current.skills], sort, used ?? {}),
    group,
    state.me,
  );
  const canStart = Boolean(state.canMake && onNew);
  // "2 apps and 1 skill match." Skills are named only when some matched.
  const counted = [
    apps > 0 || skills === 0 ? `${apps} ${apps === 1 ? "app" : "apps"}` : "",
    skills > 0 ? `${skills} ${skills === 1 ? "skill" : "skills"}` : "",
  ]
    .filter(Boolean)
    .join(" and ");
  const search = (next: string) => {
    // A search looks through every app, so it starts from all of them; a tab then narrows it.
    if (next.trim() && !searching) pick("all");
    setQuery(next);
  };
  const main = (
    <>
      <div className="app-toolbar">
        <label className="search-label">
          <span className="sr-only">Search apps</span>
          <input
            type="search"
            placeholder="Search apps"
            value={query}
            onChange={(event) => search(event.target.value)}
          />
        </label>
        {kept > 0 && (
          <label className="unlisted-switch" title="Show the private apps nobody put you on">
            <input
              type="checkbox"
              checked={unlisted}
              onChange={(event) => showUnlisted(event.target.checked)}
            />
            <span>
              Private <span className="app-tab-count">{kept}</span>
            </span>
          </label>
        )}
        {canStart && onNew && (
          <NewMenu onNew={onNew} disabled={starting !== false} startingOpen={startingNewOpen} />
        )}
      </div>
      {listed > 0 && (
        <div className="app-arrange">
          {offered.length > 0 && (
            <div className="use-filter" role="group" aria-label="Narrow to a use case">
              <span className="app-arrange-label" aria-hidden="true">
                Use case
              </span>
              {offered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="use-chip"
                  aria-pressed={uses.includes(item.id)}
                  onClick={() =>
                    setUses(
                      uses.includes(item.id)
                        ? uses.filter((id) => id !== item.id)
                        : [...uses, item.id],
                    )
                  }
                >
                  {item.name}
                </button>
              ))}
            </div>
          )}
          <div className="app-arrange-picks">
            <label>
              <span className="app-arrange-label">Group by</span>
              <select
                value={group}
                onChange={(event) =>
                  isGroup(event.target.value) && arrange({ group: event.target.value })
                }
              >
                {GROUPS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="app-arrange-label">Sort by</span>
              <select
                value={sort}
                onChange={(event) =>
                  isSort(event.target.value) && arrange({ sort: event.target.value })
                }
              >
                {SORTS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
      {starting && <p role="status">Starting a new {starting}…</p>}
      {problem && (
        <p className="notice error-notice" role="alert">
          {problem}
        </p>
      )}
      {waiting.length > 0 && (
        <div className="notice" role="status">
          <p>Waiting for your OK to be Public:</p>
          <ul>
            {waiting.map((item) => (
              <li key={item.id}>
                <a href={getAboutUrl(item)}>{item.name}</a>, asked by {item.by}
              </li>
            ))}
          </ul>
        </div>
      )}
      {toolsWaiting.length > 0 && (
        <div className="notice" role="status">
          <p>Tools for members&apos; AI, waiting for you to read and approve:</p>
          <ul>
            {toolsWaiting.map((item) => (
              <li key={item.id}>
                <a href={getAboutUrl(item)}>{item.name}</a>, {item.count}{" "}
                {item.count === 1 ? "tool" : "tools"}
              </li>
            ))}
          </ul>
        </div>
      )}
      {listed === 0 ? (
        <div className="empty-catalog">
          <h2>{NOTHING.all}</h2>
          {canStart && <p className="grid-note">Use the plus button to make one.</p>}
        </div>
      ) : (
        <>
          {/* Read out as the list changes, so a search says what it found. */}
          <p className="sr-only" role="status">
            {searching ? `${counted} ${found === 1 ? "matches" : "match"}.` : ""}
          </p>
          <section aria-labelledby={`apps-${current.id}`}>
            {/* The tab beside the tiles already shows this name, so it is for screen readers. */}
            <h2 id={`apps-${current.id}`} className="sr-only">
              {current.title}
            </h2>
            {found > 0 ? (
              arranged.map((item) =>
                // Skills are shown in their folders while nothing narrows them and some are filed.
                group === "kind" &&
                item.key === "skills" &&
                !searching &&
                uses.length === 0 &&
                item.tiles.some((tile) => tile.folder) ? (
                  <section
                    key={item.key}
                    className="app-section"
                    aria-labelledby={`${item.key}-${current.id}`}
                  >
                    <SkillFolders
                      folders={skillFolders(item.tiles)}
                      open={folder}
                      onOpen={openFolder}
                      headingId={`${item.key}-${current.id}`}
                      renderTiles={(shown) => <Tiles apps={shown.tiles} onMenu={onMenu} />}
                    />
                  </section>
                ) : item.title === "" ? (
                  <Tiles key={item.key} apps={item.tiles} onMenu={onMenu} showFolder />
                ) : (
                  <section
                    key={item.key}
                    className="app-section"
                    aria-labelledby={`${item.key}-${current.id}`}
                  >
                    <h3 id={`${item.key}-${current.id}`} className="app-section-title">
                      {item.title}
                      {/* Apps or skills are counted on the tab; a use case or an owner is not. */}
                      {group !== "kind" && (
                        <>
                          {" "}
                          <span className="app-tab-count">{item.tiles.length}</span>
                        </>
                      )}
                    </h3>
                    <Tiles apps={item.tiles} onMenu={onMenu} showFolder />
                  </section>
                ),
              )
            ) : searching ? (
              <p className="grid-note">
                No apps match “{query.trim()}”{current.id === "all" ? "" : ` in ${current.title}`}.
                Try another word.
              </p>
            ) : picked.length > 0 ? (
              <p className="grid-note">
                No apps{current.id === "all" ? "" : ` in ${current.title}`} are tagged{" "}
                {new Intl.ListFormat("en", { type: "disjunction" }).format(
                  picked.map((item) => item.name),
                )}
                . Clear a use case to see more.
              </p>
            ) : (
              <p className="grid-note">
                {NOTHING[current.id]}
                {current.id === "yours" && canStart && " Use the plus button to make one."}
              </p>
            )}
          </section>
        </>
      )}
    </>
  );
  // Someone with no apps at all has nothing to narrow, so there is no list beside the page.
  if (state.apps.length === 0) return main;
  const rail = (
    <AppTabsView
      counts={tabCounts(state.apps, query, narrowing)}
      current={current.id}
      onPick={pick}
    />
  );
  return (
    <div className={slot ? "app-browser app-browser-wide" : "app-browser"}>
      {slot ? createPortal(rail, slot) : rail}
      <div className="app-browser-main">{main}</div>
    </div>
  );
}
