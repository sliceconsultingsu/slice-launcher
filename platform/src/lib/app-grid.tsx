"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { startApp, startSkill } from "../build/new-app";
import type { AppUse } from "../usage/usage";
import type { View } from "../membership/contracts";
import { loadView, MembershipRequestError, saveCommand } from "../membership/membership-client";
import { AppGridView, type AppGridState, type NewKind } from "./app-grid-view";
import { useAppPopup } from "./app-popup-state";
import { everyTile } from "./app-tiles";
import { skillUrl, toolsWaitingForAdmin, waitingForAdmin, workspaceUrl } from "./member-app-model";

export { tilesFor } from "./app-tiles";

export type GridLoad =
  { kind: "loading" } | { kind: "error" } | { kind: "join" } | { kind: "ready"; view: View };

/** The seconds a person spent in each app, by app ID, for sorting their apps by it. */
export const usedSeconds = (usage: readonly Pick<AppUse, "appId" | "seconds">[]) =>
  Object.fromEntries(usage.map((item) => [item.appId, item.seconds]));

/** What the grid shows for a membership view. */
export function gridState(load: GridLoad): AppGridState {
  if (load.kind !== "ready") return load;
  const { view } = load;
  return {
    kind: "ready",
    // Skills (docs/skills.md) are listed inside each tab, in a section under its apps.
    apps: everyTile(view),
    waiting: waitingForAdmin(view.apps, view.me.owner),
    toolsWaiting: toolsWaitingForAdmin(view.apps, view.me.owner),
    canMake: view.appHost !== null,
    me: view.me.id,
  };
}

/**
 * Loads what this person can open, shows those tiles, opens an app's details or settings over
 * them, and starts a new app from the plus button. The server enforces access itself.
 */
export function AppGrid() {
  const [load, setLoad] = useState<GridLoad>({ kind: "loading" });
  const [starting, setStarting] = useState<false | NewKind>(false);
  const [problem, setProblem] = useState("");
  // A person's own use of each app, read once, and only when they sort their apps by it.
  const [used, setUsed] = useState<Record<string, number> | null>(null);
  const askedForUsed = useRef(false);
  const loadUsed = useCallback(() => {
    if (askedForUsed.current) return;
    askedForUsed.current = true;
    fetch("/api/membership?view=mine", { cache: "no-store", redirect: "error" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load app use.");
        return (await response.json()) as { usage?: AppUse[] };
      })
      .then((mine) => setUsed(usedSeconds(mine.usage ?? [])))
      // Without it the apps stay in order of name, and the next visit asks again.
      .catch(() => setUsed({}));
  }, []);

  const reload = useCallback(async () => {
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
  const popup = useAppPopup({
    view,
    onView: (next) => setLoad({ kind: "ready", view: next }),
    reload: () => void reload(),
  });

  /** The plus button: this person's empty app if they have one, else a new one, then into it. */
  const start = async (kind: NewKind) => {
    if (!view || starting) return;
    setStarting(kind);
    setProblem("");
    try {
      const id = await (kind === "skill" ? startSkill : startApp)(view, {
        save: saveCommand,
        load: loadView,
        changed: (error) => error instanceof MembershipRequestError && error.changed,
      });
      // The button stays busy while the next page loads, so a second press cannot make a second
      // one.
      window.location.assign(kind === "skill" ? skillUrl(id) : workspaceUrl(id));
    } catch (e) {
      setProblem(
        e instanceof Error && e.message ? e.message : `A new ${kind} could not be started.`,
      );
      setStarting(false);
      void reload();
    }
  };

  return (
    <>
      <AppGridView
        state={gridState(load)}
        onMenu={popup.open}
        onNew={(kind) => void start(kind)}
        starting={starting}
        problem={problem}
        used={used}
        onNeedUsed={loadUsed}
      />
      {popup.element}
    </>
  );
}
