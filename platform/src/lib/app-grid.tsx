"use client";
import { useCallback, useEffect, useState } from "react";
import { startApp, startSkill } from "../build/new-app";
import type { View } from "../membership/contracts";
import { loadView, MembershipRequestError, saveCommand } from "../membership/membership-client";
import { AppGridView, type AppGridState, type NewKind } from "./app-grid-view";
import { tilesFor, useAppPopup } from "./app-popup-state";
import {
  skillTiles,
  skillUrl,
  toolsWaitingForAdmin,
  waitingForAdmin,
  workspaceUrl,
} from "./member-app-model";

export { tilesFor } from "./app-popup-state";

export type GridLoad =
  { kind: "loading" } | { kind: "error" } | { kind: "join" } | { kind: "ready"; view: View };

/** What the grid shows for a membership view. */
export function gridState(load: GridLoad): AppGridState {
  if (load.kind !== "ready") return load;
  const { view } = load;
  return {
    kind: "ready",
    // Skills (docs/skills.md) are listed inside each tab, in a section under its apps.
    apps: [...tilesFor(view), ...skillTiles(view.apps)],
    waiting: waitingForAdmin(view.apps, view.me.owner),
    toolsWaiting: toolsWaitingForAdmin(view.apps, view.me.owner),
    canMake: view.appHost !== null,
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
      />
      {popup.element}
    </>
  );
}
