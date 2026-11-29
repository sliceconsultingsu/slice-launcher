import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AppView, View } from "../membership/contracts";
import type { BuildLoad } from "./build-view";
import type { Texts, WorkspaceFiles } from "./workspace-model";
import { WorkspaceContent } from "./workspace-view";

const manage = {
  powers: [],
  liveVersion: null as number | null,
  preview: null as number | null,
  latest: 0,
  publicApproved: false,
  publicRequestedBy: null as string | null,
  brief: null as { audience: "me" | "team" | "everyone"; saves: boolean } | null,
};
const app = (managing: Partial<typeof manage> = {}): AppView => ({
  id: "kickoff",
  canOpen: true,
  canManage: true,
  visibility: "private",
  managers: ["Ana Example"],
  settings: { id: "kickoff", visibility: "private", managers: ["ana"], people: [] },
  member: {
    name: "Kickoff checklist",
    description: "A checklist for kicking off a client project.",
    live: (managing.liveVersion ?? null) !== null,
    manage: { ...manage, ...managing },
  },
});
const view = (apps: AppView[]): View => ({
  revision: 3,
  organization: "Slice Consulting",
  me: {
    id: "ana",
    email: "ana@example.test",
    name: "Ana Example",
    title: "",
    status: "active",
    levelId: "member",
    allow: [],
    deny: [],
    owner: false,
    joinedAt: "2026-11-18",
    signedIn: true,
  },
  permissions: [],
  members: [],
  levels: [],
  catalog: [],
  apps,
  appHost: "slice.example",
  making: { used: apps.length, most: 5, saves: false },
});
const files = (overrides: Partial<WorkspaceFiles> = {}): WorkspaceFiles => ({
  id: "kickoff",
  version: 3,
  by: "Ana Example",
  byHand: false,
  changedByHand: [],
  files: [
    { path: "img/logo.png", size: 2048, text: false },
    { path: "app.js", size: 120, text: true },
    { path: "index.html", size: 300, text: true },
  ],
  contents: [],
  ...overrides,
});
const actions = {
  onOpen: () => {},
  onType: () => {},
  onSave: () => {},
  onUndo: () => {},
  onLive: () => {},
  onRefresh: () => {},
  onReloadFrame: () => {},
  reload: () => {},
};
type Props = Partial<Parameters<typeof WorkspaceContent>[0]>;
const page = (load: BuildLoad, props: Props = {}) =>
  renderToStaticMarkup(
    createElement(WorkspaceContent, { appId: "kickoff", load, actions, ...props }),
  );
const shown = (managing: Partial<typeof manage>, props: Props = {}) =>
  page({ kind: "loaded", view: view([app(managing)]) }, props);
const LIVE_BUTTON = /<button[^>]*>Make it live<\/button>/;
const open: Texts = { "index.html": { saved: "<h1>Kickoff</h1>", now: "<h1>Kickoff</h1>" } };

describe("an app's workspace", () => {
  it("shows the code beside the running app, with the first screen open", () => {
    const html = shown(
      { latest: 3, preview: 3, liveVersion: 2 },
      { files: files(), open: "index.html", texts: open },
    );
    expect(html).toContain("<h1>Kickoff checklist</h1>");
    expect(html).toContain(">Preview</span>");
    expect(html).toContain("Version 3 is a preview. Everyone else still gets version 2.");
    expect(html).toContain("Version 3, published by Ana Example");
    // Files in reading order, each with what it is in plain words.
    const order = ["index.html", "app.js", "img/logo.png"].map((path) =>
      html.indexOf(`<span class="build-file-name">${path}</span>`),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((at) => at > 0)).toBe(true);
    expect(html).toContain("The first screen");
    expect(html).toContain("What happens when you click or type");
    expect(html).toContain('aria-pressed="true"');
    // The open file, ready to change.
    expect(html).toContain("&lt;h1&gt;Kickoff&lt;/h1&gt;</textarea>");
    expect(html).toContain('<label for="build-editor">');
    // The app itself, at its own address, unable to move this page elsewhere.
    expect(html).toContain('src="https://kickoff.slice.example"');
    expect(html).toContain('title="Kickoff checklist, running"');
    expect(html).toContain('sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"');
    expect(html).not.toContain("allow-top-navigation");
    expect(html).toContain("Version 3, the preview, as you see it");
    // One slim bar and the two panes make up the page: no launcher header or tabs.
    expect(html.startsWith('<div class="build-stage"><header class="build-bar">')).toBe(true);
    expect(html).toContain('<a class="build-back" href="/build">All your apps</a>');
    expect(html).not.toContain("account-tabs");
    expect(html).toContain("(opens in a new tab)");
    expect(html).toMatch(LIVE_BUTTON);
    expect(html).toContain("Ask your AI for a bigger change");
    expect(html).toContain("Call slice_app_files first");
  });

  it("offers saving only once something has changed, and says what saving does", () => {
    const loaded = { files: files(), open: "index.html" };
    const before = shown({ latest: 3, liveVersion: 3 }, { ...loaded, texts: open });
    expect(before).toContain('type="submit" disabled="">Save as preview');
    expect(before).toContain("Change the text, then save.");
    expect(before).not.toMatch(LIVE_BUTTON);
    const after = shown(
      { latest: 3, liveVersion: 3 },
      {
        ...loaded,
        texts: {
          "index.html": { saved: "<h1>Kickoff</h1>", now: "<h1>Project kickoff</h1>" },
          "app.js": { saved: "1", now: "2" },
        },
      },
    );
    expect(after).toContain('type="submit">Save as preview');
    expect(after).toContain("2 files changed and not saved.");
    expect(after).toContain("The first screen. Changed, not saved");
    expect(after).toContain("only the people who run Kickoff checklist see");
    const one = shown(
      { latest: 3, liveVersion: 3 },
      { ...loaded, texts: { "index.html": { saved: "a", now: "b" } } },
    );
    expect(one).toContain("1 file changed and not saved.");
    // Nothing can be saved twice at once.
    expect(shown({ latest: 3, liveVersion: 3 }, { ...loaded, texts: open, busy: true })).toContain(
      'type="submit" disabled="">Save as preview',
    );
  });

  it("says a picture cannot be changed here, and waits for a file that is still loading", () => {
    const base = { latest: 1, liveVersion: 1 };
    const picture = shown(base, { files: files(), open: "img/logo.png" });
    expect(picture).toContain("<strong>img/logo.png</strong> is not text (2 KB)");
    expect(picture).not.toContain('id="build-editor"');
    expect(shown(base, { files: files(), open: "app.js" })).toContain("Loading app.js…");
    expect(shown(base, { files: files(), open: null })).toContain("Choose a file to read it.");
    const server = shown(base, {
      files: files({ files: [{ path: "worker.js", size: null, text: false }] }),
      open: "worker.js",
    });
    expect(server).toContain("<strong>worker.js</strong> is not text, so");
  });

  it("says who changed a version by hand", () => {
    const html = shown(
      { latest: 4, preview: 4, liveVersion: 2 },
      { files: files({ version: 4, byHand: true }), open: "index.html", texts: open },
    );
    expect(html).toContain("Version 4, changed by hand by Ana Example");
    expect(shown({ latest: 4, preview: 4 }, { files: files({ by: undefined }) })).toContain(
      '<p class="field-note">Version 3</p>',
    );
  });

  it("offers a newer version without dropping unsaved work unasked", () => {
    const html = shown(
      { latest: 4, preview: 4, liveVersion: 2 },
      { files: files(), open: "index.html", texts: open, newer: 4 },
    );
    expect(html).toContain("Version 4 has been published since you opened this page.");
    expect(html).toContain('<button class="text-button" type="button">Load version 4</button>');
    expect(html).toContain("Your unsaved changes will be dropped");
  });

  it("shows what was saved and what went wrong where a screen reader hears it", () => {
    const html = shown(
      { latest: 1, liveVersion: 1 },
      { files: files(), notice: "Saved as version 2.", error: "It now shows version 5." },
    );
    expect(html).toContain('<p class="notice" role="status">Saved as version 2.</p>');
    expect(html).toContain('role="alert">It now shows version 5.</p>');
  });

  it("keeps the code of an offline app and says why there is nothing running", () => {
    const html = shown({ latest: 2 }, { files: files(), open: "index.html", texts: open });
    expect(html).toContain(">Offline</span>");
    expect(html).toContain("Kickoff checklist is offline, so there is nothing to show.");
    expect(html).not.toContain("<iframe");
    expect(html).toContain('id="build-editor"');
    expect(html).toContain('href="/about/kickoff">Details');
  });

  it("gives a draft its brief, since there is no code yet", () => {
    const html = shown({ brief: { audience: "team", saves: true } });
    expect(html).toContain("Nothing to show yet");
    expect(html).toContain("App ID: kickoff");
    expect(html).toContain("Slice apps cannot do that yet");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain('<textarea id="build-editor"');
  });

  it("waits for the code of an app that has a version", () => {
    expect(shown({ latest: 1, liveVersion: 1 })).toContain("Loading the code…");
    expect(shown({ latest: 1, liveVersion: 1 }, { files: files({ version: null }) })).toContain(
      "Loading the code…",
    );
  });

  it("shares a live app from its page", () => {
    expect(shown({ latest: 1, liveVersion: 1 }, { files: files() })).toContain(
      'href="/about/kickoff">Share',
    );
  });
});

describe("an app's workspace for everyone else", () => {
  it("answers an app this person does not run like one that does not exist", () => {
    const other = app({ latest: 1, liveVersion: 1 });
    delete other.member!.manage;
    for (const load of [
      { kind: "loaded", view: view([other]) },
      { kind: "loaded", view: view([]) },
      { kind: "loaded", view: { needsEnrollment: true } },
    ] as BuildLoad[]) {
      const html = page(load);
      expect(html).toContain("<h1>App not found</h1>");
      expect(html).toContain('href="/build"');
      expect(html).not.toContain("Kickoff checklist");
    }
  });

  it("offers sign-in to a visitor, says when it is loading, and offers another try", () => {
    expect(page({ kind: "signed-out" })).toContain("Sign in with Google");
    expect(page({ kind: "loading" })).toContain('<p role="status">Loading this app…</p>');
    const failed = page({ kind: "failed", message: "This app could not be loaded." });
    expect(failed).toContain('role="alert">This app could not be loaded.</p>');
    expect(failed).toContain("Try again");
  });
});
