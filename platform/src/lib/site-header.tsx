// The frame every Slice OS page shares: a bar down the left side of the window with the logo,
// the places a person can go (Applications, and Organization and Platform for whoever is shown
// them), their AI connection and their account. On a narrow screen it lies
// across the top instead. The bar is the same on every page: the launcher's tabs under
// Applications (src/lib/app-tabs.tsx) and Files once it is switched on, then the firm's pages
// under Slice Consulting.
import type { ReactNode } from "react";
import { ConnectionStatus } from "../ai-connections/connection-status";
import { FilesLink } from "../files/files-link";
import { AccountNav } from "../membership/account-nav";
import { PlaceLinks } from "../membership/place-links";
import { AppTabLinks } from "./app-tab-links";
import { SIDE_SLOT } from "./app-tabs";
import { BrandMark } from "./brand-mark";

export { SIDE_SLOT } from "./app-tabs";

type Place = "apps" | "files" | "organization" | "platform" | "ai" | "account" | "other";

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
 * The bar. `here` is the page being shown, so its link is marked as the current one. The
 * launcher's tabs are listed under Applications on every page: as links to the launcher, which
 * the launcher replaces with its own once it knows the person's apps (`here="apps"`). The AI
 * connection and the person's account are at the foot, and are how those two pages are reached.
 * `signedIn` false is the bar with only the logo, for someone who is not signed in yet.
 */
export function SiteHeader({ here, signedIn = true }: { here: Place; signedIn?: boolean }) {
  if (!signedIn)
    return (
      <header className="site-header site-header-plain">
        <BrandMark />
      </header>
    );
  return (
    <header className="site-header">
      <BrandMark />
      <nav className="site-nav" aria-label="Slice OS">
        <div className="site-nav-group">
          <p className="site-nav-label">Applications</p>
          {here === "apps" && <div id={SIDE_SLOT} />}
          <AppTabLinks onLauncher={here === "apps"} />
          <FilesLink current={here === "files"} />
        </div>
        <PlaceLinks
          here={here}
          icons={{ organization: ICONS.organization, platform: ICONS.platform }}
          label="Slice Consulting"
        />
      </nav>
      <div className="site-nav-foot">
        <ConnectionStatus current={here === "ai"} />
        <AccountNav current={here === "account"} />
      </div>
    </header>
  );
}
