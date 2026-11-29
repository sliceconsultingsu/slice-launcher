import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ConnectionStatus } from "../../../src/ai-connections/connection-status";
import { SectionNav } from "../../../src/build/build-view";
import { WorkspaceView } from "../../../src/build/workspace-view";
import { Footer } from "../../../src/lib/home-views";
import { validAppId } from "../../../src/member-apps/rules";
import { AccountNav } from "../../../src/membership/account-nav";

export const metadata: Metadata = { title: "Build | Slice Consulting" };

// One app's workspace: its code beside the running app (docs/member-apps.md). The shell says
// nothing about the app, not even whether it exists: what the page shows comes only from what
// the signed-in person runs, which the browser loads and the server checks on every request.
export default async function WorkspacePage({ params }: { params: Promise<{ appId: string }> }) {
  const { appId } = await params;
  if (!validAppId(appId)) notFound();
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <a className="brand" href="/" aria-label="Slice Consulting home">
          <img
            src="/brand/slice-logo.png"
            alt="Slice Consulting — Syracuse University"
            width="180"
            height="100"
          />
        </a>
        <div className="header-divider" aria-hidden="true" />
        <span className="workspace-label">App Launcher</span>
        <ConnectionStatus />
        <AccountNav />
      </header>
      <main id="main" className="workspace-main build-page">
        <SectionNav current="build" />
        <WorkspaceView appId={appId} />
      </main>
      <Footer />
    </div>
  );
}
