// The whole of one person's page: the shell every page has, around their profile. Kept apart from
// the route so the browser tests show the page as the route does.
import { AccountNav } from "../membership/account-nav";
import { ConnectionStatus } from "../ai-connections/connection-status";
import { BrandMark } from "../lib/brand-mark";
import { ProfileView } from "./profile-view";

/** What a member's ID can look like. Anything else in the address was never one. */
export const MEMBER_ID = /^[\w-]{1,80}$/;

export function ProfilePage({ id }: { id: string }) {
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <BrandMark />
        <ConnectionStatus />
        <AccountNav />
      </header>
      <main id="main" className="workspace-main">
        <ProfileView id={id} />
      </main>
    </div>
  );
}
