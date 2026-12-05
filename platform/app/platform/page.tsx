import { MembershipWorkspace } from "../../src/membership/workspace";
import { SiteHeader } from "../../src/lib/site-header";
export default function PlatformPage() {
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader here="platform" />
      <main id="main" className="workspace-main">
        <MembershipWorkspace area="platform" />
      </main>
    </div>
  );
}
