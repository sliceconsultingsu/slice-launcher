// The frame every Slice OS page shares: a bar down the left side of the window with the logo,
// the places a person can go, their AI connection and their account. On a narrow screen it lies
// across the top instead. The launcher's own list of tabs is shown inside it, under
// Applications (src/lib/app-grid-view.tsx puts it there).
import type { ReactNode } from "react";
import { ConnectionStatus } from "../ai-connections/connection-status";
import { AccountNav } from "../membership/account-nav";
import { BrandMark } from "./brand-mark";

/** Where the launcher's tabs are shown: the element with this ID, inside the bar. */
export const SIDE_SLOT = "side-slot";

type Place = "apps" | "build" | "positions" | "account" | "other";

function Icon({ children }: { children: ReactNode }) {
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
const ICONS = {
  apps: (
    <Icon>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </Icon>
  ),
  build: (
    <Icon>
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2" />
    </Icon>
  ),
  positions: (
    <Icon>
      <circle cx="12" cy="6" r="2.5" />
      <circle cx="5" cy="18" r="2.5" />
      <circle cx="19" cy="18" r="2.5" />
      <path d="M12 8.5V13M12 13H5v2.5M12 13h7v2.5" />
    </Icon>
  ),
};

/**
 * The bar. `here` is the page being shown, so its link is marked as the current one. On the
 * launcher (`here="apps"`) Applications is a heading with the launcher's tabs under it; on every
 * other page it is the link back to the launcher. `signedIn` false is the bar with only the
 * logo, for someone who is not signed in yet.
 */
export function SiteHeader({ here, signedIn = true }: { here: Place; signedIn?: boolean }) {
  if (!signedIn)
    return (
      <header className="site-header site-header-plain">
        <BrandMark />
      </header>
    );
  const link = (place: Place, href: string, label: string, icon: ReactNode) => (
    <a className="site-nav-link" href={href} aria-current={here === place ? "page" : undefined}>
      {icon}
      {label}
    </a>
  );
  return (
    <header className="site-header">
      <BrandMark />
      <nav className="site-nav" aria-label="Slice OS">
        {here === "apps" ? (
          <div className="site-nav-group">
            <p className="site-nav-label">Applications</p>
            <div id={SIDE_SLOT} />
          </div>
        ) : (
          link("apps", "/", "Applications", ICONS.apps)
        )}
        <div className="site-nav-group">
          {here === "apps" && <p className="site-nav-label">Workspace</p>}
          {link("build", "/connect-ai", "Build with AI", ICONS.build)}
          {link(
            "positions",
            "/account#positions-and-projects",
            "Positions and projects",
            ICONS.positions,
          )}
        </div>
      </nav>
      <div className="site-nav-foot">
        <ConnectionStatus />
        <AccountNav />
      </div>
    </header>
  );
}
