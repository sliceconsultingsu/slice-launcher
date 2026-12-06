"use client";
// The launcher's tabs in the side bar, as links (src/lib/app-tabs.tsx). They are drawn at once,
// and the number each holds is filled in when the person's apps are known. On the launcher they
// stand in until the launcher has drawn its own tabs, and stay for someone with no apps.
import { useEffect, useState } from "react";
import { useMe } from "../membership/me";
import type { TabId } from "./app-sections";
import { AppTabsView, tabForHash } from "./app-tabs";
import { everyTile, tabCounts } from "./app-tiles";

export function AppTabLinks({ onLauncher = false }: { onLauncher?: boolean }) {
  const me = useMe();
  // On the launcher the address says which tab is open; elsewhere no tab is the current page.
  const [open, setOpen] = useState<TabId>("all");
  useEffect(() => {
    if (!onLauncher) return;
    const read = () => setOpen(tabForHash(window.location.hash));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [onLauncher]);
  return (
    <AppTabsView
      counts={me ? tabCounts(everyTile(me)) : null}
      current={onLauncher ? open : undefined}
    />
  );
}
