import { FilesWorkspace } from "../../src/files/files-workspace";
import { SiteHeader } from "../../src/lib/site-header";
export default function FilesPage() {
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader here="files" />
      <main id="main" className="workspace-main">
        <FilesWorkspace />
      </main>
    </div>
  );
}
