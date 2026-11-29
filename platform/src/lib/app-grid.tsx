"use client";
import { useCallback, useEffect, useState } from "react";
import type { Command, View } from "../membership/contracts";
import { loadView, saveCommand } from "../membership/membership-client";
import { AppGridView, visibleApps, type AppGridState, type AppPopupKind } from "./app-grid-view";
import { AppPopup, type MemberInfoLoad } from "./app-popup";
import { apps } from "./apps";
import { findGuide } from "./guides";
import type { MemberAppInfo } from "./member-about-view";
import { memberAppUrl, memberTiles, waitingForOwner } from "./member-app-model";

export type GridLoad =
  { kind: "loading" } | { kind: "error" } | { kind: "join" } | { kind: "ready"; view: View };

/** Every tile this person is shown, built in or made by a member. */
export const tilesFor = (view: View) => [
  ...visibleApps(apps, view.apps),
  ...memberTiles(view.apps, view.appHost, view.me.id),
];

/** What the grid shows for a membership view. */
export function gridState(load: GridLoad): AppGridState {
  if (load.kind !== "ready") return load;
  const { view } = load;
  return {
    kind: "ready",
    apps: tilesFor(view),
    waiting: waitingForOwner(view.apps, view.me.owner),
    canMake: view.appHost !== null,
  };
}

/**
 * Loads what this person can open, shows those tiles, and opens an app's details or settings
 * over them. The server enforces access itself.
 */
export function AppGrid() {
  const [load, setLoad] = useState<GridLoad>({ kind: "loading" });
  const [popup, setPopup] = useState<{ kind: AppPopupKind; id: string } | null>(null);
  const [member, setMember] = useState<{ id: string; load: MemberInfoLoad } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    setNotice("");
    setError("");
    try {
      const view = await loadView();
      setLoad("needsEnrollment" in view ? { kind: "join" } : { kind: "ready", view });
    } catch {
      setLoad({ kind: "error" });
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const view = load.kind === "ready" ? load.view : null;
  const told = (popup && view?.apps.find((item) => item.id === popup.id)) || null;
  const tile = (popup && view && tilesFor(view).find((item) => item.app.id === popup.id)) || null;
  const memberId = told?.member ? told.id : null;

  // A member app's guide and versions are not in the membership view; read them when its pop-up
  // opens, and again after a save, which can change them.
  useEffect(() => {
    if (!memberId) return;
    let active = true;
    fetch(`/api/member-apps/${memberId}`, { cache: "no-store", redirect: "error" })
      .then(async (response) => (response.ok ? ((await response.json()) as MemberAppInfo) : null))
      .catch(() => null)
      .then((info) => {
        if (active) setMember({ id: memberId, load: { kind: "loaded", info } });
      });
    return () => {
      active = false;
    };
  }, [memberId, view]);

  const save = async (command: Command) => {
    if (!view) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const next = await saveCommand(view.revision, command);
      setLoad("needsEnrollment" in next ? { kind: "join" } : { kind: "ready", view: next });
      setNotice("Changes saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save changes.");
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setPopup(null);
    setNotice("");
    setError("");
  };

  return (
    <>
      <AppGridView state={gridState(load)} onMenu={(kind, id) => setPopup({ kind, id })} />
      {/* An app that is gone after a save, such as one just deleted, takes its pop-up with it. */}
      {popup && view && told && tile && (
        <AppPopup
          key={`${popup.kind}:${popup.id}`}
          kind={popup.kind}
          tile={tile}
          told={told}
          view={view}
          guide={findGuide(popup.id)?.markdown ?? null}
          member={memberId ? (member?.id === memberId ? member.load : { kind: "loading" }) : null}
          address={memberId ? memberAppUrl(memberId, view.appHost) : null}
          save={(command) => void save(command)}
          reload={() => void reload()}
          busy={busy}
          notice={notice}
          error={error}
          onClose={close}
        />
      )}
    </>
  );
}
