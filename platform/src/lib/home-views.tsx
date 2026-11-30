// The views behind the home page: the launcher for signed-in people, the front page for
// everyone else, and a placeholder while that is being checked.
import { AccountNav } from "../membership/account-nav";
import { SignInCard } from "../membership/sign-in-card";
import { ConnectionStatus } from "../ai-connections/connection-status";
import { AppGrid } from "./app-grid";
import { BrandMark } from "./brand-mark";

export function Footer() {
  return (
    <footer className="site-footer">
      <span>Slice Consulting</span>
      <nav className="project-links" aria-label="Project resources">
        <a href="/connect-ai">Connect your AI</a>
        <a
          href="https://github.com/sliceconsultingsu/slice-launcher/blob/main/docs/building-an-app.md"
          target="_blank"
          rel="noopener noreferrer"
        >
          Making an app<span className="sr-only"> (opens in a new tab)</span>
        </a>
        <a
          href="https://github.com/sliceconsultingsu/slice-launcher"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </nav>
    </footer>
  );
}

/** Shown for the moment it takes to learn whether someone is signed in. */
export function Checking() {
  return (
    <>
      <header className="site-header">
        <BrandMark />
      </header>
      <main id="main" className="workspace-main" aria-busy="true" />
    </>
  );
}

/** What signed-out visitors see: the logo, whose apps these are, and Google sign-in. */
export function FrontPage() {
  return (
    <>
      <header className="site-header">
        <BrandMark />
      </header>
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
      <header className="site-header">
        <BrandMark />
        <ConnectionStatus />
        <AccountNav />
      </header>
      <main id="main" className="workspace-main">
        <section aria-labelledby="applications-title">
          <h1 id="applications-title">Applications</h1>
          <AppGrid />
        </section>
      </main>
    </>
  );
}
