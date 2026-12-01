"use client";
// The slim bar over every built-in app's pages. It is the bar a member app has
// (src/build/workspace-view.tsx): the way back, the app's name, and for those who run it
// History, Share and Code, with Details for everyone. A built-in app's code and versions are on
// GitHub, so History and Code open them there, and the bar says so.
// What is shown follows the membership view; the server enforces access on its own.
import { SeenPing } from "../usage/seen-ping";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { PrivateHint } from "@slice/ui";
import { ConnectionStatus } from "../ai-connections/connection-status";
import type { AppView, View } from "../membership/contracts";
import { loadView } from "../membership/membership-client";
import { AppCardMenu, type AppCardMenuItem } from "./app-card-menu";
import type { AppPopupKind } from "./app-grid-view";
import { useAppPopup } from "./app-popup-state";
import { getSourceUrls } from "./apps";
import { BrandMark } from "./brand-mark";

export interface BarApp {
  id: string;
  name: string;
}

/** Said to the people who run a built-in app, so they know where History and Code lead. */
export const BUILT_IN_LINE = "Built into Slice, so its code and history are on GitHub.";

export function AppBarContent({
  app,
  told,
  status = null,
  popup = null,
  onPopup,
  onLink,
}: {
  app: BarApp;
  /** What this person may do with the app; null until it is known, and when it cannot be told. */
  told: AppView | null;
  /** The person's AI connection, as the launcher's header shows it. */
  status?: ReactNode;
  /** The app's Details or Settings, when one is open. */
  popup?: ReactNode;
  onPopup: (kind: AppPopupKind) => void;
  /** Opens a page outside Slice in a new tab. */
  onLink: (url: string) => void;
}) {
  const source = getSourceUrls(app);
  const more: AppCardMenuItem[] = told
    ? [{ label: "Details", onSelect: () => onPopup("details") }]
    : [];
  return (
    <>
      <header className="build-bar app-bar">
        <BrandMark compact />
        <a className="build-back" href="/">
          Applications
        </a>
        <div className="build-bar-title">
          {/* Not a heading: each of the app's own pages has the page's one h1. */}
          <p className="build-bar-name">{app.name}</p>
          {told &&
            (told.visibility === "public" ? (
              <span className="status-badge">Public</span>
            ) : (
              <PrivateHint className="status-badge" />
            ))}
          {told?.canManage && <span className="build-standing">{BUILT_IN_LINE}</span>}
        </div>
        <div className="build-app-actions">
          {status}
          {/* The buttons a member app's bar has, in the same order. */}
          {told?.canManage && (
            <>
              <button
                className="secondary-button"
                type="button"
                aria-label={`History of ${app.name}, on GitHub`}
                onClick={() => onLink(source.history)}
              >
                History
              </button>
              <button
                className="secondary-button"
                type="button"
                onClick={() => onPopup("settings")}
              >
                Share
              </button>
              <button
                className="secondary-button"
                type="button"
                aria-label={`Code of ${app.name}, on GitHub`}
                onClick={() => onLink(source.code)}
              >
                Code
              </button>
            </>
          )}
          {more.length > 0 && <AppCardMenu name={app.name} items={more} />}
        </div>
      </header>
      {popup}
    </>
  );
}

/**
 * A built-in app's page: the bar across the window, then the app in the launcher's usual shell.
 * The one route that shows built-in apps renders this, so an app adds nothing to get the bar.
 */
export function AppPageFrame({ app, children }: { app: BarApp; children: ReactNode }) {
  return (
    <div className="app-page">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <AppBar app={app} />
      <SeenPing appId={app.id} />
      <div className="workspace-shell">
        <main id="main" className="workspace-main">
          {children}
        </main>
      </div>
    </div>
  );
}

/** Loads the person's membership view, so the bar offers only what they may do with this app. */
export function AppBar({ app }: { app: BarApp }) {
  const [view, setView] = useState<View | null>(null);
  const load = useCallback(
    () =>
      void loadView()
        .then((next) => setView("needsEnrollment" in next ? null : next))
        // The page under the bar is already there; without the view the bar only leads back.
        .catch(() => {}),
    [],
  );
  useEffect(load, [load]);
  const popup = useAppPopup({ view, onView: setView, reload: load, here: true });
  return (
    <AppBarContent
      app={app}
      told={view?.apps.find((item) => item.id === app.id && !item.member) ?? null}
      status={<ConnectionStatus />}
      popup={popup.element}
      onPopup={(kind) => popup.open(kind, app.id)}
      onLink={(url) => window.open(url, "_blank", "noopener,noreferrer")}
    />
  );
}
