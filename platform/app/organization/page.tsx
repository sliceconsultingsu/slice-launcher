import { MembershipWorkspace } from "../../src/membership/workspace";
import { SiteHeader } from "../../src/lib/site-header";
export default function OrganizationPage() {
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader here="organization" />
      <main id="main" className="workspace-main">
        <MembershipWorkspace area="organization" />
      </main>
    </div>
  );
}
