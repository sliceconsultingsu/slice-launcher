"use client";
// The launcher's tiles for one person: only the apps they can open or run, with a list beside
// them that narrows the tiles to their own apps, the firm's, or the ones shared with them. A
// Slice admin has one more list, of the apps that are other people's, grouped by person.
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { AppCard } from "@slice/ui";
import type { AppView } from "../membership/contracts";
import { OwnerChips } from "../people/owner-chips";
import { ownersOf, profileUrl } from "../people/owners";
import { AppCardMenu } from "./app-card-menu";
import { browse, builtInSections, byPerson, type TabId, type VisibleApp } from "./app-sections";
import { getAboutUrl, getAppUrl, type LauncherApp } from "./apps";
import { SIDE_SLOT } from "./site-header";

export type { VisibleApp } from "./app-sections";

/**
 * Built-in apps this person can open or run. They are the firm's apps, and also the person's own
 * when they are named as an owner. Anything the membership view does not mention is hidden.
 */
export function visibleApps(catalog: readonly LauncherApp[], told: readonly AppView[]) {
  const shown: VisibleApp[] = [];
  for (const app of catalog) {
    const view = told.find((item) => item.id === app.id);
    if (view && (view.canOpen || view.canManage))
      shown.push({
        app,
        isPrivate: view.visibility === "private",
        canManage: view.canManage,
        sections: builtInSections(view),
        owners: ownersOf(view),
      });
  }
  return shown;
}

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
    };

/**
 * Which pop-up an app has. A card's three dots open Details and Settings; History opens from the
 * bar of an app's own view.
 */
export type AppPopupKind = "details" | "settings" | "history";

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
}: {
  apps: VisibleApp[];
  onMenu?: (kind: AppPopupKind, id: string) => void;
}) {
  return (
    <div className="app-grid">
      {apps.map(({ app, kind, isPrivate, canManage, href, unavailable, standing, owners = [] }) => (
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
          unavailableLabel={unavailable}
          standingLabel={standing}
          owners={owners.length > 0 ? <OwnerChips owners={owners} app={app.name} /> : undefined}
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
      ))}
    </div>
  );
}

/** What a tab says when it has no apps and nothing is being searched for. */
const NOTHING: Record<TabId, string> = {
  all: "No apps have been shared with you yet.",
  yours: "You have no apps of your own yet.",
  firmwide: "No Slice apps are open to you yet.",
  shared: "No apps have been shared with you yet.",
  others: "Nobody else has an app yet.",
};

/** What the plus button can start (docs/skills.md). */
export type NewKind = "app" | "skill";

const NEW: readonly { kind: NewKind; title: string; line: string }[] = [
  { kind: "app", title: "New app", line: "Something people open and use." },
  { kind: "skill", title: "New skill", line: "Instructions and material for an AI." },
];

/** A small picture for each tab, drawn like the others in the page's side bar. */
function TabIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="site-nav-icon"
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}
const TAB_ICONS: Record<TabId, ReactNode> = {
  all: (
    <TabIcon>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </TabIcon>
  ),
  yours: (
    <TabIcon>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </TabIcon>
  ),
  firmwide: (
    <TabIcon>
      <path d="M12 3l9 5-9 5-9-5z" />
      <path d="M3 13l9 5 9-5" />
    </TabIcon>
  ),
  shared: (
    <TabIcon>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2 20a7 7 0 0 1 14 0" />
      <path d="M16 5a3.5 3.5 0 0 1 0 7M18 14a7 7 0 0 1 4 6" />
    </TabIcon>
  ),
  others: (
    <TabIcon>
      <circle cx="6" cy="6" r="2.5" />
      <path d="M12 6h9" />
      <circle cx="6" cy="17" r="2.5" />
      <path d="M12 17h9" />
    </TabIcon>
  ),
};

/**
 * The apps that are other people's, for a Slice admin: one section for each person, with their
 * apps and then their skills. An admin can open and change all of them, and none of them is the
 * admin's own.
 */
function ByPerson({
  apps,
  onMenu,
}: {
  apps: VisibleApp[];
  onMenu?: (kind: AppPopupKind, id: string) => void;
}) {
  return (
    <>
      <p className="grid-note">
        Every app and skill that is someone else&apos;s, private ones included. You can open and
        change them as a Slice admin; they are not yours.
      </p>
      {byPerson(apps).map(({ person, tiles, skills }) => {
        const key = person?.id ?? "nobody";
        const count = tiles.length + skills.length;
        return (
          <section key={key} className="app-section" aria-labelledby={`person-${key}`}>
            {/* The section is named by the person alone; the number beside them is how many. */}
            <h3 className="app-section-title">
              {person ? (
                <a id={`person-${key}`} href={profileUrl(person.id)}>
                  {person.name}
                </a>
              ) : (
                <span id={`person-${key}`}>No owner named</span>
              )}{" "}
              <span className="app-tab-count">{count}</span>
            </h3>
            <Tiles apps={[...tiles, ...skills]} onMenu={onMenu} />
          </section>
        );
      })}
    </>
  );
}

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
}) {
  const [query, setQuery] = useState(startingQuery);
  const [tab, setTab] = useState<TabId>(startingTab);
  // The page's side bar has a place for the tabs (src/lib/site-header.tsx). They are shown there
  // once the page is in a browser; anywhere without that place they stay beside the tiles.
  const [slot, setSlot] = useState<Element | null>(null);
  useEffect(() => setSlot(document.getElementById(SIDE_SLOT)), []);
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
  const tabs = browse(state.apps, query);
  const current = tabs.find((item) => item.id === tab) ?? tabs[0];
  const searching = query.trim() !== "";
  // A tab's skills (docs/skills.md) are listed under its apps, in a section of their own.
  const apps = current.tiles.length;
  const skills = current.skills.length;
  const found = apps + skills;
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
    // The apps that are other people's are only on their own tab, so a search there stays there.
    if (next.trim() && !searching && tab !== "others") setTab("all");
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
        {canStart && onNew && (
          <NewMenu onNew={onNew} disabled={starting !== false} startingOpen={startingNewOpen} />
        )}
      </div>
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
      {state.apps.length === 0 ? (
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
            {found > 0 && current.id === "others" ? (
              <ByPerson apps={[...current.tiles, ...current.skills]} onMenu={onMenu} />
            ) : found > 0 ? (
              <>
                {apps > 0 && <Tiles apps={current.tiles} onMenu={onMenu} />}
                {skills > 0 && (
                  <section className="app-section" aria-labelledby={`skills-${current.id}`}>
                    <h3 id={`skills-${current.id}`} className="app-section-title">
                      Skills
                    </h3>
                    <Tiles apps={current.skills} onMenu={onMenu} />
                  </section>
                )}
              </>
            ) : searching ? (
              <p className="grid-note">
                No apps match “{query.trim()}”{current.id === "all" ? "" : ` in ${current.title}`}.
                Try another word.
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
    <nav className="app-tabs" aria-label="Which apps to show">
      {tabs.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-current={item.id === current.id ? "true" : undefined}
          onClick={() => setTab(item.id)}
        >
          <span className="app-tab-name">
            {TAB_ICONS[item.id]}
            {item.title}
          </span>{" "}
          <span className="app-tab-count">{item.tiles.length + item.skills.length}</span>
        </button>
      ))}
    </nav>
  );
  return (
    <div className={slot ? "app-browser app-browser-wide" : "app-browser"}>
      {slot ? createPortal(rail, slot) : rail}
      <div className="app-browser-main">{main}</div>
    </div>
  );
}
