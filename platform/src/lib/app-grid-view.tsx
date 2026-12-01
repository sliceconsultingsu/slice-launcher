"use client";
// The launcher's tiles for one person: only the apps they can open or run, with a list beside
// them that narrows the tiles to their own apps, the firm's, or the ones shared with them.
import { useState } from "react";
import { AppCard } from "@slice/ui";
import type { AppView } from "../membership/contracts";
import { OwnerChips } from "../people/owner-chips";
import { ownersOf } from "../people/owners";
import { AppCardMenu } from "./app-card-menu";
import { browse, builtInSections, type TabId, type VisibleApp } from "./app-sections";
import { getAboutUrl, getAppUrl, type LauncherApp } from "./apps";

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
      {apps.map(({ app, isPrivate, canManage, href, unavailable, standing, owners = [] }) => (
        <AppCard
          key={app.id}
          name={app.name}
          description={app.description}
          icon={app.icon}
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
  skills: "No skills yet.",
};

export function AppGridView({
  state,
  onMenu,
  onNew,
  starting = false,
  problem = "",
  startingQuery = "",
  startingTab = "all",
}: {
  state: AppGridState;
  /** Opens an app's details or settings. Without it the cards have no three dots. */
  onMenu?: (kind: AppPopupKind, id: string) => void;
  /** Starts a new app and opens it. Without it there is no plus button. */
  onNew?: () => void;
  /** Whether a new app is being started just now. */
  starting?: boolean;
  /** Why a new app could not be started. */
  problem?: string;
  startingQuery?: string;
  startingTab?: TabId;
}) {
  const [query, setQuery] = useState(startingQuery);
  const [tab, setTab] = useState<TabId>(startingTab);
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
  const found = current.tiles.length;
  const canStart = Boolean(state.canMake && onNew);
  const search = (next: string) => {
    // A search looks through every app, so it starts from all of them; a tab then narrows it.
    if (next.trim() && !searching) setTab("all");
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
        {canStart && (
          <button
            className="secondary-button icon-button"
            type="button"
            aria-label="New app"
            title="New app"
            disabled={starting}
            onClick={onNew}
          >
            <PlusIcon />
          </button>
        )}
      </div>
      {starting && <p role="status">Starting a new app…</p>}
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
            {searching ? `${found} ${found === 1 ? "app matches" : "apps match"}.` : ""}
          </p>
          <section aria-labelledby={`apps-${current.id}`}>
            {/* The tab beside the tiles already shows this name, so it is for screen readers. */}
            <h2 id={`apps-${current.id}`} className="sr-only">
              {current.title}
            </h2>
            {found > 0 ? (
              <Tiles apps={current.tiles} onMenu={onMenu} />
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
  return (
    <div className="app-browser">
      <nav className="app-tabs" aria-label="Which apps to show">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={item.id === current.id ? "true" : undefined}
            onClick={() => setTab(item.id)}
          >
            {item.title} <span className="app-tab-count">{item.tiles.length}</span>
          </button>
        ))}
      </nav>
      <div className="app-browser-main">{main}</div>
    </div>
  );
}
