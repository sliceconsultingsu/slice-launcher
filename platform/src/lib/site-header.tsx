// The frame every Slice OS page shares: a bar down the left side of the window with the logo,
// the places a person can go (Applications, and Organization and Platform for whoever is shown
// them), their AI connection and their account. On a narrow screen it lies
// across the top instead. The launcher's own list of tabs is shown inside it, under
// Applications (src/lib/app-grid-view.tsx puts it there).
import type { ReactNode } from "react";
import { ConnectionStatus } from "../ai-connections/connection-status";
import { AccountNav } from "../membership/account-nav";
import { PlaceLinks } from "../membership/place-links";
import { BrandMark } from "./brand-mark";

/** Where the launcher's tabs are shown: the element with this ID, inside the bar. */
export const SIDE_SLOT = "side-slot";

type Place = "apps" | "organization" | "platform" | "ai" | "account" | "other";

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
  organization: (
    <Icon>
      <circle cx="12" cy="6" r="2.5" />
      <circle cx="5" cy="18" r="2.5" />
      <circle cx="19" cy="18" r="2.5" />
      <path d="M12 8.5V13M12 13H5v2.5M12 13h7v2.5" />
    </Icon>
  ),
  platform: (
    <Icon>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </Icon>
  ),
};

/**
 * The bar. `here` is the page being shown, so its link is marked as the current one. On the
 * launcher (`here="apps"`) Applications is a heading with the launcher's tabs under it; on every
 * other page it is the link back to the launcher. The AI connection and the person's account are
 * at the foot, and are how those two pages are reached. `signedIn` false is the bar with only
 * the logo, for someone who is not signed in yet.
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
        <PlaceLinks
          here={here}
          icons={{ organization: ICONS.organization, platform: ICONS.platform }}
          label={here === "apps" ? "Slice Consulting" : undefined}
        />
      </nav>
      <div className="site-nav-foot">
        <ConnectionStatus current={here === "ai"} />
        <AccountNav current={here === "account"} />
      </div>
    </header>
  );
}
