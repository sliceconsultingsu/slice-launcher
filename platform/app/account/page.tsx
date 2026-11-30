import { MembershipWorkspace } from "../../src/membership/workspace";
import { ConnectionStatus } from "../../src/ai-connections/connection-status";
import { BrandMark } from "../../src/lib/brand-mark";
export default function AccountPage() {
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <BrandMark />
        <ConnectionStatus />
        <a className="account-link" href="/">
          Applications
        </a>
      </header>
      <main id="main" className="workspace-main">
        <MembershipWorkspace />
      </main>
    </div>
  );
}
