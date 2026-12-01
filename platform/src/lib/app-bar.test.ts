import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { PRIVATE_NOTE } from "@slice/ui";
import { renderToStaticMarkup } from "react-dom/server";
import type { AppView } from "../membership/contracts";
import { AppBarContent, BUILT_IN_LINE } from "./app-bar";
import { getSourceUrls } from "./apps";

const told = (overrides: Partial<AppView> = {}): AppView => ({
  id: "alumni",
  canOpen: true,
  canManage: false,
  canEdit: false,
  role: "viewer",
  visibility: "private",
  managers: [],
  owners: [],
  ...overrides,
});
const bar = (view: AppView | null) =>
  renderToStaticMarkup(
    createElement(AppBarContent, {
      app: { id: "alumni", name: "Alumni directory" },
      told: view,
      onPopup: vi.fn(),
      onLink: vi.fn(),
    }),
  );

describe("the bar over a built-in app", () => {
  it("leads back to the launcher and names the app before anything else is known", () => {
    const html = bar(null);
    expect(html).toContain(
      '<header class="build-bar app-bar"><a class="brand brand-compact" href="/"',
    );
    expect(html).toContain('<a class="build-back" href="/">Applications</a>');
    expect(html).toContain('<p class="build-bar-name">Alumni directory</p>');
    // Each of the app's own pages has the one h1; the bar must not add a second.
    expect(html).not.toContain("<h1");
    expect(html).not.toContain("Share");
    expect(html).not.toContain("More for Alumni directory");
    expect(html).not.toContain("status-badge");
  });

  it("offers a member the app's details and nothing about running it", () => {
    const html = bar(told({ visibility: "public" }));
    expect(html).toContain('<span class="status-badge">Public</span>');
    expect(html).not.toContain(PRIVATE_NOTE);
    expect(html).toContain("More for Alumni directory");
    expect(html).not.toContain(">Share<");
    expect(html).not.toContain(BUILT_IN_LINE);
  });

  it("offers whoever runs the app the buttons a member app's bar has, and says where they lead", () => {
    const html = bar(told({ canManage: true, canEdit: true, role: "owner" }));
    // Private carries its note about Slice's admins; Public has nothing to add.
    expect(html).toContain('<span class="private-hint status-badge" tabindex="0">');
    expect(html).toContain(PRIVATE_NOTE);
    expect(html).toContain(">Share<");
    expect(html).toContain(BUILT_IN_LINE);
    // The same three buttons, in the same order. A built-in app's versions and files are on
    // GitHub, so History and Code say so to a screen reader and open them there.
    const buttons = [...html.matchAll(/<button class="secondary-button"[^>]*>([^<]+)</g)].map(
      (match) => match[1],
    );
    expect(buttons).toEqual(["History", "Share", "Code"]);
    expect(html).toContain('aria-label="History of Alumni directory, on GitHub"');
    expect(html).toContain('aria-label="Code of Alumni directory, on GitHub"');
    expect(html).not.toContain("Make it live");
  });
});

describe("where a built-in app's code is", () => {
  it("points at the app's folder in the launcher's repository", () => {
    expect(getSourceUrls({ id: "alumni" })).toEqual({
      code: "https://github.com/sliceconsultingsu/slice-launcher/tree/main/platform/apps/alumni",
      history:
        "https://github.com/sliceconsultingsu/slice-launcher/commits/main/platform/apps/alumni",
    });
  });

  it("refuses an ID that is not an app's", () => {
    expect(() => getSourceUrls({ id: "../secrets" })).toThrow("Invalid application ID");
  });
});
