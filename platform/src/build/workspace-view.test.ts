import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AppView, View } from "../membership/contracts";
import type { BuildLoad } from "./model";
import { BLANK_PURPOSE } from "./new-app";
import type { Texts, WorkspaceFiles } from "./workspace-model";
import { WorkspaceContent, frameAddress } from "./workspace-view";

const manage = {
  powers: [],
  liveVersion: null as number | null,
  preview: null as number | null,
  latest: 0,
  publicApproved: false,
  publicRequestedBy: null as string | null,
  brief: null as { audience: "me" | "team" | "everyone"; saves: boolean } | null,
  tools: null as { digest: string; count: number; approved: boolean } | null,
};
const app = (managing: Partial<typeof manage> = {}): AppView => ({
  id: "kickoff",
  canOpen: true,
  canManage: true,
  canEdit: true,
  role: "owner",
  visibility: "private",
  managers: ["Ana Example"],
  owners: [{ id: "ana", name: "Ana Example", title: "" }],
  settings: {
    id: "kickoff",
    visibility: "private",
    managers: ["ana"],
    editors: [],
    people: [],
  },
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
  firm: { semester: "Fall 2026", positions: [], projects: [] },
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
  files: false,
  making: { used: apps.length, most: 5, saves: false, skills: { used: 0, most: 5 } },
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
  onNewFile: () => {},
  onPick: () => {},
  onRemove: () => {},
  onKeep: () => {},
  onStart: () => {},
  onLive: () => {},
  onRefresh: () => {},
  onReloadFrame: () => {},
  onCode: () => {},
  onResize: () => {},
  onPopup: () => {},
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
/** The same app as someone named as its editor is told about it. */
const edited = (managing: Partial<typeof manage>, props: Props = {}) => {
  const item = app(managing);
  delete item.settings;
  return page(
    {
      kind: "loaded",
      view: view([{ ...item, canManage: false, role: "editor" }]),
    },
    props,
  );
};
const open: Texts = { "index.html": { saved: "<h1>Kickoff</h1>", now: "<h1>Kickoff</h1>" } };
const coding = { codeOpen: true, files: files(), open: "index.html", texts: open };

describe("an app's workspace", () => {
  it("is the app itself under one slim bar, with the code closed", () => {
    const html = shown({ latest: 3, preview: 3, liveVersion: 2 }, { files: files() });
    // One slim bar and the app make up the page: no launcher header or tabs.
    expect(html).toContain('<div class="build-stage"><header class="build-bar">');
    expect(html).not.toContain("site-header");
    // The bar starts with the Slice OS logo, small, then the way back.
    expect(html).toContain('<header class="build-bar"><a class="brand brand-compact" href="/"');
    expect(html).toContain('<a class="build-back" href="/">Applications</a>');
    expect(html).not.toContain("account-tabs");
    expect(html).toContain("<h1>Kickoff checklist</h1>");
    expect(html).toContain(">Preview</span>");
    expect(html).toContain("Version 3 is a preview. Everyone else still gets version 2.");
    // The app, at its own address, unable to move this page elsewhere.
    expect(html).toContain('src="https://kickoff.slice.example"');
    expect(html).toContain('title="Kickoff checklist, running"');
    // It may open a link in a new tab and copy text, as it could at its own address. It may not
    // move this page.
    expect(html).toContain(
      'sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox"',
    );
    expect(html).toContain('allow="clipboard-write"');
    expect(html).not.toContain("allow-top-navigation");
    expect(html).not.toContain("allow-top-navigation");
    // The code is one press away and not on the page until then.
    expect(html).toContain('aria-expanded="false" aria-controls="build-code">Code</button>');
    expect(html).toContain('data-code="closed"');
    expect(html).not.toContain('id="build-code"');
    expect(html).not.toContain('role="separator"');
    expect(html).not.toContain("<textarea");
    expect(html).toMatch(LIVE_BUTTON);
    expect(html).toContain(">History</button>");
    // Manage comes with every app: its analytics, who it is shared with, what is behind it.
    expect(html).toContain(">Manage</button>");
    expect(html.indexOf(">Manage</button>")).toBeLessThan(html.indexOf(">Share</button>"));
    expect(html).toContain(">Share</button>");
    expect(html).toContain('aria-label="More for Kickoff checklist"');
  });

  it("gives an editor the app and its code, with no way to share it", () => {
    const html = edited({ latest: 3, preview: 3, liveVersion: 2 });
    expect(html).toContain("<h1>Kickoff checklist</h1>");
    expect(html).toContain('src="https://kickoff.slice.example"');
    expect(html).toContain('aria-controls="build-code">Code</button>');
    // They choose which version is live once something is, and see every version.
    expect(html).toMatch(LIVE_BUTTON);
    expect(html).toContain(">History</button>");
    expect(html).toContain(">Manage</button>");
    expect(html).not.toContain(">Share</button>");
  });

  it("leaves putting an app live to an owner while nothing is live", () => {
    const html = edited({ latest: 1, preview: 1 });
    expect(html).toContain("An owner makes it live.");
    expect(html).not.toMatch(LIVE_BUTTON);
    expect(html).not.toContain(">Share</button>");
    // An owner, looking at the same preview, is offered both.
    const owned = shown({ latest: 1, preview: 1 });
    expect(owned).toMatch(LIVE_BUTTON);
    expect(owned).toContain(">Share</button>");
  });

  it("opens the code in a panel beside the app, with the first screen open", () => {
    const html = shown({ latest: 3, preview: 3, liveVersion: 2 }, coding);
    expect(html).toContain('aria-expanded="true" aria-controls="build-code">Code</button>');
    expect(html).toContain('data-code="open" style="--code-width:420px"');
    expect(html).toContain(
      '<aside id="build-code" class="build-code-panel" aria-labelledby="build-code-title">',
    );
    expect(html).toContain("Version 3, published by Ana Example");
    // Files in reading order, each with what it is in plain words.
    const order = [
      "index.html: the first screen",
      "app.js: what happens",
      "img/logo.png: a pic",
    ].map((text) => html.indexOf(`>${text}`));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((at) => at > 0)).toBe(true);
    expect(html).toContain('<option value="index.html" selected="">');
    // The open file, ready to change, beside the app that is still running.
    expect(html).toContain("&lt;h1&gt;Kickoff&lt;/h1&gt;</textarea>");
    expect(html).toContain('<label class="sr-only" for="build-editor">The text of index.html');
    expect(html).toContain('src="https://kickoff.slice.example"');
    expect(html).toContain('Close<span class="sr-only"> the code</span>');
  });

  it("lets the edge between the app and its code be moved without a mouse", () => {
    const html = shown({ latest: 1, liveVersion: 1 }, { ...coding, codeWidth: 600 });
    expect(html).toContain('role="separator"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-orientation="vertical"');
    expect(html).toContain('aria-label="Width of the code"');
    expect(html).toContain('aria-valuenow="600" aria-valuemin="320" aria-valuemax="960"');
    expect(html).toContain("--code-width:600px");
  });

  it("offers saving only once something has changed, and says what saving does", () => {
    const before = shown({ latest: 3, liveVersion: 3 }, coding);
    expect(before).toContain('type="submit" disabled="">Save as preview');
    expect(before).toContain("Change the text, start a new file or add files, then save.");
    expect(before).not.toMatch(LIVE_BUTTON);
    const after = shown(
      { latest: 3, liveVersion: 3 },
      {
        ...coding,
        texts: {
          "index.html": { saved: "<h1>Kickoff</h1>", now: "<h1>Project kickoff</h1>" },
          "app.js": { saved: "1", now: "2" },
        },
      },
    );
    expect(after).toContain('type="submit">Save as preview');
    expect(after).toContain("2 files changed and not saved.");
    expect(after).toContain("index.html: the first screen (changed, not saved)</option>");
    expect(after).toContain("only the owners and editors of Kickoff checklist see");
    expect(after).toContain("until you choose Make it live.");
    const one = shown(
      { latest: 3, liveVersion: 3 },
      { ...coding, texts: { "index.html": { saved: "a", now: "b" } } },
    );
    expect(one).toContain("1 file changed and not saved.");
    // Nothing can be saved twice at once.
    expect(shown({ latest: 3, liveVersion: 3 }, { ...coding, busy: true })).toContain(
      'type="submit" disabled="">Save as preview',
    );
  });

  it("says a picture cannot be changed here, and waits for a file that is still loading", () => {
    const base = { latest: 1, liveVersion: 1 };
    const picture = shown(base, { ...coding, open: "img/logo.png" });
    expect(picture).toContain("<strong>img/logo.png</strong> is not text (2 KB)");
    expect(picture).not.toContain('id="build-editor"');
    expect(shown(base, { ...coding, open: "app.js" })).toContain("Loading app.js…");
    const none = shown(base, { ...coding, open: null });
    expect(none).toContain("Choose a file to read it.");
    expect(none).toContain('<option value="" selected="">Choose a file</option>');
    const server = shown(base, {
      ...coding,
      files: files({ files: [{ path: "worker.js", size: null, text: false }] }),
      open: "worker.js",
    });
    expect(server).toContain("<strong>worker.js</strong> is not text, so");
  });

  it("says who changed a version by hand", () => {
    const html = shown(
      { latest: 4, preview: 4, liveVersion: 2 },
      { ...coding, files: files({ version: 4, byHand: true }) },
    );
    expect(html).toContain("Version 4, changed by hand by Ana Example");
    expect(
      shown({ latest: 4, preview: 4 }, { ...coding, files: files({ by: undefined }) }),
    ).toContain('<p class="field-note">Version 3</p>');
  });

  it("offers a newer version without dropping unsaved work unasked", () => {
    const html = shown({ latest: 4, preview: 4, liveVersion: 2 }, { ...coding, newer: 4 });
    expect(html).toContain("This app now shows version 4, not the one you opened.");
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
    const html = shown({ latest: 2 }, coding);
    expect(html).toContain(">Offline</span>");
    expect(html).toContain("Kickoff checklist is offline, so there is nothing to show.");
    expect(html).not.toContain("<iframe");
    expect(html).toContain('id="build-editor"');
  });

  it("waits for the code of an app that has a version", () => {
    const base = { latest: 1, liveVersion: 1 };
    expect(shown(base, { codeOpen: true })).toContain('<p role="status">Loading the code…</p>');
    expect(shown(base, { codeOpen: true, files: files({ version: null }) })).toContain(
      "Loading the code…",
    );
    // The app does not wait for its code.
    expect(shown(base)).toContain("<iframe");
  });

  it("shows the app's details or settings over the page when one is open", () => {
    const html = shown(
      { latest: 1, liveVersion: 1 },
      { popup: createElement("p", { id: "over" }, "Settings for Kickoff checklist") },
    );
    expect(html).toContain('<p id="over">Settings for Kickoff checklist</p>');
  });
});

describe("changing an app's files by hand", () => {
  it("offers a new file, files and a folder from the computer, and removing the open file", () => {
    const html = shown({ latest: 3, liveVersion: 3 }, { ...coding, open: "app.js" });
    expect(html).toContain(">New file</button>");
    expect(html).toContain("Add files<input");
    expect(html).toContain("Add a folder<input");
    expect(html).toContain(">Remove app.js</button>");
  });

  it("lists a file to be removed apart, with a way to keep it, and counts it as unsaved", () => {
    const html = shown(
      { latest: 3, liveVersion: 3 },
      { ...coding, pending: { added: {}, removed: ["app.js"] } },
    );
    expect(html).toContain("app.js will be removed when you save.");
    expect(html).toContain(">Keep it</button>");
    expect(html).not.toContain("app.js: what happens when you click or type</option>");
    expect(html).toContain("1 file changed and not saved.");
    expect(html).toContain('type="submit">Save as preview');
  });

  it("says a picture added by hand is kept until the save, and how to replace one", () => {
    const added = shown(
      { latest: 3, liveVersion: 3 },
      {
        ...coding,
        open: "img/new.png",
        pending: { added: { "img/new.png": { base64: "iVBORw0KGgo=", size: 2048 } }, removed: [] },
      },
    );
    expect(added).toContain("<strong>img/new.png</strong> is not text (2 KB)");
    expect(added).toContain("It is added when you save.");
    const published = shown({ latest: 3, liveVersion: 3 }, { ...coding, open: "img/logo.png" });
    expect(published).toContain("Add a file with the same name to replace it.");
  });
});

describe("the workspace of an app nobody has built yet", () => {
  const blank = (props: Props = {}) =>
    page(
      {
        kind: "loaded",
        view: view([
          {
            ...app(),
            member: {
              name: "Untitled Project 1",
              description: BLANK_PURPOSE,
              live: false,
              manage,
            },
          },
        ]),
      },
      props,
    );

  it("is an empty grid holding the message for the person's own AI", () => {
    const html = blank();
    expect(html).toContain("<h1>Untitled Project 1</h1>");
    expect(html).toContain(">Draft</span>");
    expect(html).toContain("Empty. Build it with your AI, or by hand under Code.");
    expect(html).toContain('<svg class="build-grid" aria-hidden="true">');
    expect(html).toContain('<h2 id="build-blank-title">Nothing here yet</h2>');
    expect(html).toContain("Paste this into your AI. What it builds appears here on its own.");
    expect(html).toContain(
      ">Build my Slice app. App ID: kickoff. Read slice_app_guide first and follow it.</textarea>",
    );
    expect(html).toContain(">Copy the message</button>");
    // What the AI is to do is in the guide it reads, not on the page.
    expect(html).not.toContain("slice_app_create");
    expect(html).not.toContain("<iframe");
    expect(html).not.toMatch(LIVE_BUTTON);
  });

  it("says when their AI is not connected, and nothing when that is unknown", () => {
    expect(blank()).not.toContain("not connected");
    expect(blank({ connected: true })).not.toContain("not connected");
    const html = blank({ connected: false });
    expect(html).toContain("Your AI is not connected to Slice yet, so it cannot build here.");
    expect(html).toContain('<a href="/connect-ai">Connect your AI</a>');
  });

  it("offers building it by hand beside the message for an AI", () => {
    const html = blank();
    expect(html).toContain("<h3>Build it with your AI</h3>");
    expect(html).toContain("<h3>Or build it by hand</h3>");
    expect(html).toContain(">Start with a first screen</button>");
    expect(html).toContain("Add files<input");
    // A whole folder can be chosen, with the places of its files inside it.
    expect(html).toMatch(/Add a folder<input[^>]*webkitdirectory/);
  });

  it("has a code panel that is empty and ready to be written in", () => {
    const html = blank({ codeOpen: true });
    expect(html).toContain("There is no code yet.");
    expect(html).toContain('<p class="field-note">Nothing published yet</p>');
    expect(html).not.toContain('id="build-editor"');
    expect(html).toContain(">New file</button>");
    // Nothing to save until something is written or added.
    expect(html).toContain('type="submit" disabled="">Save as preview');
  });

  it("shows a first screen started by hand in the editor, ready to save as the first version", () => {
    const html = blank({
      codeOpen: true,
      open: "index.html",
      pending: {
        added: {
          "index.html": { text: "<h1>Kickoff</h1>", size: 16 },
          "img/logo.png": { base64: "iVBORw0KGgo=", size: 8 },
        },
        removed: [],
      },
    });
    expect(html).toContain("index.html: the first screen (new, not saved)</option>");
    expect(html).toContain("img/logo.png: a picture (new, not saved)</option>");
    expect(html).toContain("&lt;h1&gt;Kickoff&lt;/h1&gt;</textarea>");
    expect(html).toContain('type="submit">Save as preview');
    expect(html).toContain("2 files changed and not saved.");
    // The first screen is never offered for removal.
    expect(html).not.toContain(">Remove index.html</button>");
  });

  it("carries what its maker said on the old Build page, for an app started there", () => {
    const html = shown({ brief: { audience: "team", saves: true } });
    expect(html).toContain("Name: Kickoff checklist");
    expect(html).toContain("Slice apps cannot do that yet");
  });
});

describe("an app's workspace for everyone else", () => {
  it("shows someone who can only open the app the same bar, with nothing to run it by", () => {
    const other = app({ latest: 1, liveVersion: 1 });
    delete other.member!.manage;
    const html = page({
      kind: "loaded",
      view: view([{ ...other, canEdit: false, canManage: false }]),
    });
    // The same bar: the logo, the way back, the app's name, and Details behind the three dots.
    expect(html).toContain('<header class="build-bar">');
    expect(html).toContain('<a class="build-back" href="/">Applications</a>');
    expect(html).toContain(`<h1>${other.member!.name}</h1>`);
    expect(html).toContain("private-hint status-badge");
    // The app itself, filling the page under it.
    expect(html).toContain('<iframe class="build-frame"');
    expect(html).toContain('src="https://kickoff.slice.example"');
    // Nothing that only its owners and editors may do.
    for (const label of [">History<", ">Manage<", ">Share<", ">Code<", "Make it live", "Version 1"])
      expect(html).not.toContain(label);
    // An app that is offline shows them nothing, and says who can put it back.
    const offline = page({
      kind: "loaded",
      view: view([
        { ...other, canEdit: false, canManage: false, member: { ...other.member!, live: false } },
      ]),
    });
    expect(offline).toContain("is offline, so there is nothing to show");
    expect(offline).not.toContain("<iframe");
  });

  it("answers an app this person cannot open like one that does not exist", () => {
    const other = app({ latest: 1, liveVersion: 1 });
    delete other.member!.manage;
    for (const load of [
      {
        kind: "loaded",
        view: view([{ ...other, canOpen: false, canEdit: false, canManage: false }]),
      },
      { kind: "loaded", view: view([]) },
      { kind: "loaded", view: { needsEnrollment: true } },
    ] as BuildLoad[]) {
      const html = page(load);
      expect(html).toContain("<h1>App not found</h1>");
      expect(html).toContain('<a class="primary-button" href="/">Go to your apps</a>');
      expect(html).not.toContain("Kickoff checklist");
    }
  });

  it("offers sign-in to a visitor, says when it is loading, and offers another try", () => {
    expect(page({ kind: "signed-out" })).toContain("Sign in with Google");
    expect(page({ kind: "loading" })).toContain('<p role="status">Loading this app…</p>');
    const failed = page({ kind: "failed", message: "Check your connection, then try again." });
    expect(failed).toContain("<h1>This app could not be loaded</h1>");
    expect(failed).toContain('role="alert">Check your connection, then try again.</p>');
    expect(failed).toContain("Try again");
  });
});

describe("the address an app is shown at in its frame", () => {
  const address = "https://sheets-example.slice.test";
  const id = "Abcdefghij0123456789_-";

  it("carries the file the person chose to open with the app", () => {
    expect(frameAddress(address, `?file=${id}`)).toBe(`${address}/?file=${id}`);
    expect(frameAddress(`${address}/`, `?file=${id}`)).toBe(`${address}/?file=${id}`);
  });

  it("carries nothing else the page's own address holds", () => {
    expect(frameAddress(address, `?open=manage&file=${id}&next=https://example.test`)).toBe(
      `${address}/?file=${id}`,
    );
    for (const search of ["", "?", "?open=manage", "?next=/tasks", `?File=${id}`])
      expect(frameAddress(address, search)).toBe(address);
  });

  it("carries nothing that is not a file's ID", () => {
    for (const value of [
      "",
      "short",
      `${id}x`,
      id.slice(1),
      `${id.slice(0, 21)}.`,
      `${id.slice(0, 21)}%2F`,
      "../../../../../etc/passwd",
      "https://example.test/aaaa",
    ])
      expect(frameAddress(address, `?file=${value}`)).toBe(address);
  });
});
