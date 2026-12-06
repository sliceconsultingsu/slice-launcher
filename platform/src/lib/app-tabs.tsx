// The launcher's tabs as the side bar shows them: All apps, Your apps, Slice apps and Shared with
// you, each with how many it holds. The same list is drawn on every page, so the bar does not
// change shape from one page to the next. On the launcher a tab narrows the tiles in place; on
// any other page it is a link to the launcher with that tab open.
import type { ReactNode } from "react";
import { TABS, type TabId } from "./app-sections";

/** Where the launcher puts its own tabs once it knows a person's apps: this ID, in the bar. */
export const SIDE_SLOT = "side-slot";

/** The launcher's address with one tab open. */
export const tabHref = (id: TabId) => (id === "all" ? "/" : `/#${id}`);

/** The tab an address on the launcher names; every app when it names none. */
export const tabForHash = (hash: string): TabId =>
  TABS.find((tab) => tab.id !== "all" && `#${tab.id}` === hash)?.id ?? "all";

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
};

/**
 * The list of tabs. With `onPick` each is a button that narrows the tiles on the page; without it
 * each is a link to the launcher. `counts` is left out until a person's apps are known.
 */
export function AppTabsView({
  counts,
  current,
  onPick,
  className = "app-tabs",
}: {
  counts?: Record<TabId, number> | null;
  /** The tab being shown, on the launcher. No tab is marked on any other page. */
  current?: TabId;
  onPick?: (id: TabId) => void;
  className?: string;
}) {
  return (
    <nav className={className} aria-label="Which apps to show">
      {TABS.map((item) => {
        const inside = (
          <>
            <span className="app-tab-name">
              {TAB_ICONS[item.id]}
              {item.title}
            </span>{" "}
            {counts && <span className="app-tab-count">{counts[item.id]}</span>}
          </>
        );
        const marked = item.id === current ? "true" : undefined;
        return onPick ? (
          <button key={item.id} type="button" aria-current={marked} onClick={() => onPick(item.id)}>
            {inside}
          </button>
        ) : (
          <a key={item.id} href={tabHref(item.id)} aria-current={marked}>
            {inside}
          </a>
        );
      })}
    </nav>
  );
}
