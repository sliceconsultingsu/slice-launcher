import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WorkspaceView } from "../../../src/build/workspace-view";
import { validAppId } from "../../../src/member-apps/rules";

export const metadata: Metadata = { title: "Build | Slice Consulting" };

// One app's workspace: its code beside the running app (docs/member-apps.md). The shell says
// nothing about the app, not even whether it exists: what the page shows comes only from what
// the signed-in person runs, which the browser loads and the server checks on every request.
export default async function WorkspacePage({ params }: { params: Promise<{ appId: string }> }) {
  const { appId } = await params;
  if (!validAppId(appId)) notFound();
  // No launcher header, tabs or footer here: the workspace is a tool that fills the window, with
  // one slim bar of its own that leads back to the Build page.
  return (
    <div className="workspace-shell build-stage-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <main id="main" className="workspace-main build-page build-stage-main">
        <WorkspaceView appId={appId} />
      </main>
    </div>
  );
}
