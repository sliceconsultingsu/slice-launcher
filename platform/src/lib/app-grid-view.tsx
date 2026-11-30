"use client";
// The launcher's tiles for one person: only the apps they can open or run, on three shelves.
import { useState } from "react";
import { AppCard } from "@slice/ui";
import type { AppView } from "../membership/contracts";
import { AppCardMenu } from "./app-card-menu";
import { shelve, type VisibleApp } from "./app-sections";
import { getAboutUrl, getAppUrl, type LauncherApp } from "./apps";

export type { VisibleApp } from "./app-sections";

/**
 * Built-in apps this person can open or run. They are the firm's apps, so they all sit on that
 * shelf. Anything the membership view does not mention is hidden.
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
        section: "firmwide",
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
      {apps.map(({ app, isPrivate, canManage, href, unavailable, standing }) => (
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

export function AppGridView({
  state,
  onMenu,
  onNew,
  starting = false,
  problem = "",
  startingQuery = "",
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
}) {
  const [query, setQuery] = useState(startingQuery);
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
  const shelves = shelve(state.apps, query);
  const found = shelves.reduce((count, shelf) => count + shelf.tiles.length, 0);
  const toolsWaiting = state.toolsWaiting ?? [];
  return (
    <>
      <div className="app-toolbar">
        <label className="search-label">
          <span className="sr-only">Search apps</span>
          <input
            type="search"
            placeholder="Search apps"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {state.canMake && onNew && (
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
          <h2>No apps have been shared with you yet.</h2>
          {state.canMake && onNew && <p className="grid-note">Use the plus button to make one.</p>}
        </div>
      ) : (
        <>
          {/* Read out as the list changes, so a search says what it found. */}
          <p className="sr-only" role="status">
            {query.trim() ? `${found} ${found === 1 ? "app matches" : "apps match"}.` : ""}
          </p>
          {shelves.length === 0 && (
            <p className="grid-note">No apps match “{query.trim()}”. Try another word.</p>
          )}
          {shelves.map((shelf) => (
            <section key={shelf.id} aria-labelledby={`apps-${shelf.id}`}>
              <h2 id={`apps-${shelf.id}`} className="grid-heading">
                {shelf.title}
              </h2>
              <Tiles apps={shelf.tiles} onMenu={onMenu} />
            </section>
          ))}
        </>
      )}
    </>
  );
}
