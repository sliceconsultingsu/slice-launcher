import { createRoot } from "react-dom/client";
import Markdown from "react-markdown";
import Home from "../../app/page";
import Account from "../../app/account/page";
import Organization from "../../app/organization/page";
import Platform from "../../app/platform/page";
import ConnectAi from "../../app/connect-ai/page";
import FilesPage from "../../app/files/page";
import { WorkspaceView } from "../../src/build/workspace-view";
import { AboutView } from "../../src/lib/about-view";
import { AppPageFrame } from "../../src/lib/app-bar";
import { apps } from "../../src/lib/apps";
import { findGuide } from "../../src/lib/guides";
import { MemberAboutView } from "../../src/lib/member-about-view";
import { PrivateHintBehavior } from "../../src/lib/private-hint-behavior";
import { ProfilePage } from "../../src/people/profile-page";
import { SkillView } from "../../src/skills/page-view";
import "../../app/globals.css";

/** The app page as the real route renders it, without the server-only header parts. */
function About({ appId }: { appId: string }) {
  const guide = findGuide(appId);
  return (
    <div className="workspace-shell">
      <main id="main" className="workspace-main">
        {guide ? (
          <AboutView app={guide.app} guide={<Markdown skipHtml>{guide.markdown}</Markdown>} />
        ) : (
          <MemberAboutView appId={appId} />
        )}
      </main>
    </div>
  );
}
/** One app's workspace as the real route renders it, without the server-only header parts. */
function Workspace({ appId }: { appId: string }) {
  return (
    <div className="workspace-shell build-stage-shell">
      <main id="main" className="workspace-main build-stage-main">
        <WorkspaceView appId={appId} />
      </main>
    </div>
  );
}
/** One skill's page as the real route renders it. */
function Skill({ skillId }: { skillId: string }) {
  return (
    <div className="workspace-shell build-stage-shell">
      <main id="main" className="workspace-main build-stage-main">
        <SkillView skillId={skillId} />
      </main>
    </div>
  );
}
/** A built-in app's page as the real route frames it; the app's own screens are server-rendered. */
function BuiltIn({ appId }: { appId: string }) {
  const name = apps.find((app) => app.id === appId)?.name ?? appId;
  return (
    <AppPageFrame app={{ id: appId, name }}>
      <h1>{name}</h1>
      <p>The app&apos;s own screens are shown here.</p>
    </AppPageFrame>
  );
}
const about = /^\/about\/([a-z][a-z0-9-]{0,39})$/.exec(location.pathname);
const workspace = /^\/build\/([a-z][a-z0-9-]{2,31})$/.exec(location.pathname);
const skill = /^\/skills\/([a-z][a-z0-9-]{2,31})$/.exec(location.pathname);
const builtIn = /^\/apps\/([a-z][a-z0-9-]{0,39})(?:\/.*)?$/.exec(location.pathname);
const person = /^\/people\/([\w-]{1,80})$/.exec(location.pathname);
// The real layout mounts this once for every page; so does this stand-in for it.
createRoot(document.getElementById("root")!).render(
  <>
    {about ? (
      <About appId={about[1]} />
    ) : workspace ? (
      <Workspace appId={workspace[1]} />
    ) : skill ? (
      <Skill skillId={skill[1]} />
    ) : builtIn ? (
      <BuiltIn appId={builtIn[1]} />
    ) : person ? (
      <ProfilePage id={person[1]} />
    ) : location.pathname === "/account" ? (
      <Account />
    ) : location.pathname === "/organization" ? (
      <Organization />
    ) : location.pathname === "/platform" ? (
      <Platform />
    ) : location.pathname === "/connect-ai" ? (
      <ConnectAi />
    ) : location.pathname === "/files" ? (
      <FilesPage />
    ) : (
      <Home />
    )}
    <PrivateHintBehavior />
  </>,
);
