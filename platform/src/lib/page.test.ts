import { afterEach, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { LauncherApp } from "./apps";
import catalog from "../platform/catalog.generated.json";
const { entries } = vi.hoisted(() => ({ entries: [] as LauncherApp[] }));
vi.mock("./apps", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./apps")>()),
  apps: entries,
}));
import Home from "../../app/page";
import { Footer, FrontPage, Launcher } from "./home-views";

afterEach(() => {
  entries.length = 0;
});
it("renders only the shell until it knows whether someone is signed in", () => {
  entries.push(...catalog);
  const html = renderToStaticMarkup(createElement(Home));
  expect(html).toContain('aria-busy="true"');
  expect(html).not.toContain("Example app");
  expect(html).not.toContain("Sign in with Google");
});
it("front page shows the logo, whose apps these are, and Google sign-in only", () => {
  const html = renderToStaticMarkup(createElement(FrontPage));
  expect(html).toContain('aria-label="Slice OS home"');
  // The logo names the product, so the heading under it names the firm instead of repeating it.
  expect(html).toContain('<h1 id="front-page-title">Slice Consulting</h1>');
  expect(html).toContain('href="/api/auth/google/start"');
  expect(html).not.toContain("App Launcher");
});
it("still loads a person's apps when none is built in, because members make their own", () => {
  const html = renderToStaticMarkup(createElement(Launcher));
  expect(html).toContain('aria-label="Slice OS home"');
  // The logo says the name once: no second label beside it.
  expect(html).not.toContain("workspace-label");
  expect(html).not.toContain("App Launcher");
  expect(html).toContain('aria-busy="true"');
  expect(html).not.toContain("No apps have been added yet");
});
it("shows no tiles until it knows which apps this person can open", () => {
  entries.push(...catalog);
  const html = renderToStaticMarkup(createElement(Launcher));
  expect(html).toContain("Applications");
  expect(html).toContain('aria-busy="true"');
  expect(html).not.toContain("Example app");
  expect(html).not.toContain('href="/apps/example"');
});
it("has no links under the app list: building with AI is reached from the side bar's AI button", () => {
  const html = renderToStaticMarkup(createElement(Footer));
  expect(html).toContain("Slice Consulting");
  expect(html).not.toContain("<a ");
});
it("keeps Build with AI and Positions and projects out of the side bar", () => {
  const html = renderToStaticMarkup(createElement(Launcher));
  expect(html).not.toContain("Build with AI");
  expect(html).not.toContain("Positions and projects");
  // Organization and Platform are drawn once the person's permissions are known, not before.
  expect(html).not.toContain('href="/organization"');
  expect(html).not.toContain('href="/platform"');
  expect(html).toContain('<a class="account-nav" href="/account">');
});
