// The views behind the home page: the launcher for signed-in people, the front page for
// everyone else, and a placeholder while that is being checked.
import { TourOnFirstVisit } from "../connect-ai/connect-ai-tour";
import { SignInCard } from "../membership/sign-in-card";
import { AppGrid } from "./app-grid";
import { SiteHeader } from "./site-header";

export function Footer() {
  return (
    <footer className="site-footer">
      <span>Slice Consulting</span>
    </footer>
  );
}

/** Shown for the moment it takes to learn whether someone is signed in. */
export function Checking() {
  return (
    <>
      <SiteHeader here="apps" signedIn={false} />
      <main id="main" className="workspace-main" aria-busy="true" />
    </>
  );
}

/** What signed-out visitors see: the logo, whose apps these are, and Google sign-in. */
export function FrontPage() {
  return (
    <>
      <SiteHeader here="apps" signedIn={false} />
      <main id="main" className="workspace-main">
        <section className="front-page" aria-labelledby="front-page-title">
          <h1 id="front-page-title">Slice Consulting</h1>
          <SignInCard error={null} />
        </section>
      </main>
    </>
  );
}

export function Launcher() {
  return (
    <>
      <SiteHeader here="apps" />
      <main id="main" className="workspace-main">
        <section aria-labelledby="applications-title">
          <h1 id="applications-title">Applications</h1>
          <AppGrid />
        </section>
      </main>
      <TourOnFirstVisit />
    </>
  );
}
