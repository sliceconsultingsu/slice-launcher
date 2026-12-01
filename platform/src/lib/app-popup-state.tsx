"use client";
// What it takes to show an app's Details or Settings pop-up over a page that already holds the
// person's membership view: which pop-up is open, the member app's guide and versions, and the
// saves made from it. Shared by the launcher and an app's workspace.
import { useEffect, useState, type ReactNode } from "react";
import type { Command, View } from "../membership/contracts";
import { saveCommand } from "../membership/membership-client";
import { visibleApps, type AppPopupKind } from "./app-grid-view";
import { AppPopup, type MemberInfoLoad } from "./app-popup";
import { apps } from "./apps";
import { findGuide } from "./guides";
import type { MemberAppInfo } from "./member-about-view";
import { memberAppUrl, memberTiles, skillTiles } from "./member-app-model";

/** Every tile this person is shown, built in or made by a member. */
export const tilesFor = (view: View) => [
  ...visibleApps(apps, view.apps),
  ...memberTiles(view.apps, view.appHost),
];

/**
 * `view` is the page's membership view; `onView` takes the one a save answers with, and `reload`
 * loads it again. Answers how to open a pop-up and the pop-up to render, if one is open.
 */
export function useAppPopup({
  view,
  onView,
  reload,
  here = false,
}: {
  view: View | null;
  onView: (view: View) => void;
  reload: () => void;
  /** Whether the page is an app's own workspace, so its Details offers no way into it. */
  here?: boolean;
}): { open: (kind: AppPopupKind, id: string) => void; element: ReactNode } {
  const [popup, setPopup] = useState<{ kind: AppPopupKind; id: string } | null>(null);
  const [member, setMember] = useState<{ id: string; load: MemberInfoLoad } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const told = (popup && view?.apps.find((item) => item.id === popup.id)) || null;
  // A skill (docs/skills.md) has the same pop-ups as an app; its tile is not among the apps'.
  const tile =
    (popup &&
      view &&
      [...tilesFor(view), ...skillTiles(view.apps)].find((item) => item.app.id === popup.id)) ||
    null;
  const skill = told?.member?.kind === "skill";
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

  const save = async (command: Command, after?: () => void) => {
    if (!view) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      onView(await saveCommand(view.revision, command));
      setNotice("Changes saved.");
      after?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save changes.");
    } finally {
      setBusy(false);
    }
  };
  const clear = () => {
    setNotice("");
    setError("");
  };

  return {
    open: (kind, id) => {
      clear();
      setPopup({ kind, id });
    },
    // An app that is gone after a save, such as one just deleted, takes its pop-up with it.
    element: popup && view && told && tile && (
      <AppPopup
        key={`${popup.kind}:${popup.id}`}
        kind={popup.kind}
        tile={tile}
        told={told}
        view={view}
        guide={findGuide(popup.id)?.markdown ?? null}
        member={memberId ? (member?.id === memberId ? member.load : { kind: "loading" }) : null}
        address={memberId && !skill ? memberAppUrl(memberId, view.appHost) : null}
        // A choice made in History is seen in the app behind it, so the pop-up gets out of the way.
        save={(command) =>
          void save(command, popup.kind === "history" ? () => setPopup(null) : undefined)
        }
        reload={() => {
          clear();
          reload();
        }}
        busy={busy}
        notice={notice}
        error={error}
        here={here}
        onClose={() => {
          setPopup(null);
          clear();
        }}
      />
    ),
  };
}
