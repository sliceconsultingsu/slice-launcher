import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AppView, View } from "../membership/contracts";
import { AboutContent } from "./about-view";
import { AppGridView } from "./app-grid-view";
import { AppPopup, withoutTitle, type MemberInfoLoad } from "./app-popup";
import { MemberAboutContent, type MemberAboutLoad, type MemberAppInfo } from "./member-about-view";
import {
  memberLauncherApp,
  memberTiles,
  toolsWaitingForAdmin,
  waitingForAdmin,
} from "./member-app-model";
import { confirmsPublic } from "./app-manage-model";

const manage = {
  powers: [{ id: "edit", label: "Edit notes" }],
  liveVersion: 2 as number | null,
  preview: null as number | null,
  latest: 2,
  publicApproved: false,
  publicRequestedBy: null as string | null,
  tools: null as { digest: string; count: number; approved: boolean } | null,
  brief: null as { audience: "me" | "team" | "everyone"; saves: boolean } | null,
};
const settings = {
  id: "notes",
  visibility: "private" as const,
  managers: ["ana"],
  editors: [] as string[],
  people: [{ memberId: "max", powers: ["edit"] }],
};
function notes(
  overrides: Partial<AppView> = {},
  managing: Partial<typeof manage> | null = {},
): AppView {
  return {
    id: "notes",
    canOpen: true,
    // Its owner when it is told how to manage it; otherwise someone it is shared with.
    canManage: managing !== null,
    canEdit: managing !== null,
    role: managing !== null ? "owner" : "viewer",
    visibility: "private",
    managers: ["Ana Example"],
    owners: [{ id: "ana", name: "Ana Example", title: "" }],
    ...(managing !== null ? { settings } : {}),
    member: {
      name: "Team notes",
      description: "Notes the team shares.",
      live: true,
      ...(managing !== null ? { manage: { ...manage, ...managing } } : {}),
    },
    ...overrides,
  };
}
function view(apps: AppView[], me: Partial<View["me"]> = {}): View {
  return {
    revision: 7,
    appHost: "slice.example",
    files: false,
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
      ...me,
    },
    permissions: [],
    members: [
      { id: "ana", name: "Ana Example", title: "", levelName: "Member" },
      { id: "max", name: "Max Example", title: "", levelName: "Member" },
    ],
    levels: [],
    catalog: [],
    apps,
    counts: { active: 3, invited: 1 },
  };
}
const info = {
  guide: "# Team notes\n\nWrite a note.",
  versions: [
    { version: 2, at: "2026-11-19T12:00:00.000Z", by: "Ana Example" },
    { version: 1, at: "2026-11-18T12:00:00.000Z", by: "Ana Example" },
  ],
};
const page = (load: MemberAboutLoad) =>
  renderToStaticMarkup(
    createElement(MemberAboutContent, {
      appId: "notes",
      load,
      save: () => {},
      reload: () => {},
    }),
  );
const shown = (app: AppView | null, me: Partial<View["me"]> = {}, guide: MemberAppInfo = info) =>
  page({ kind: "loaded", view: view(app ? [app] : [], me), info: app ? guide : null });

describe("the launcher grid with apps members made", () => {
  const grid = (apps: AppView[], owner = false) =>
    renderToStaticMarkup(
      createElement(AppGridView, {
        state: {
          kind: "ready",
          apps: memberTiles(apps, "slice.example"),
          waiting: waitingForAdmin(apps, owner),
          toolsWaiting: toolsWaitingForAdmin(apps, owner),
        },
      }),
    );

  const count = (title: string, n: number) =>
    `${title}</span> <span class="app-tab-count">${n}</span>`;

  it("shows one someone shared under Shared with you, opening under its bar", () => {
    const html = grid([notes({}, null)]);
    expect(html).toContain(count("Shared with you", 1));
    expect(html).toContain(count("Your apps", 0));
    expect(html).toContain('<a class="');
    expect(html).toContain('href="/build/notes"');
    expect(html).toContain("Team notes");
    expect(html).not.toContain("No apps have been shared with you yet.");
  });

  it("shows one the person runs under Your apps", () => {
    const html = grid([notes()]);
    expect(html).toContain(count("Your apps", 1));
    expect(html).toContain(count("Shared with you", 0));
  });

  it("marks an offline app instead of offering to open it", () => {
    const html = grid([
      notes({ member: { name: "Team notes", description: "", live: false } }, null),
    ]);
    expect(html).toContain("Offline");
    expect(html).not.toContain('href="https://notes.slice.example"');
    expect(html).not.toContain("Coming soon");
  });

  it("tells an owner which apps are waiting for their OK", () => {
    const html = grid([notes({}, { publicRequestedBy: "Ana Example" })], true);
    expect(html).toContain("Waiting for your OK to be Public");
    expect(html).toContain("Ana Example");
    expect(grid([notes({}, { publicRequestedBy: "Ana Example" })], false)).not.toContain(
      "Waiting for your OK",
    );
  });

  it("tells an owner, and nobody else, which apps have tools waiting to be read", () => {
    const tools = { digest: "d".repeat(32), count: 2, approved: false };
    const apps = [notes({}, { tools })];
    const html = grid(apps, true);
    expect(html).toContain("waiting for you to read and approve");
    expect(html).toContain('<a href="/about/notes">Team notes</a>, 2 tools');
    expect(grid(apps, false)).not.toContain("waiting for you to read");
    expect(grid([notes({}, { tools: { ...tools, approved: true } })], true)).not.toContain(
      "waiting for you to read",
    );
    expect(grid([notes({}, { tools: { ...tools, count: 1 } })], true)).toContain(", 1 tool<");
  });

  it("still says nothing has been shared when there are no apps of either kind", () => {
    const html = renderToStaticMarkup(
      createElement(AppGridView, { state: { kind: "ready", apps: [] } }),
    );
    expect(html).toContain("No apps have been shared with you yet.");
    expect(html).not.toContain("app-tabs");
  });
});

describe("the app page, told where Open goes", () => {
  const app = memberLauncherApp(notes())!;
  const html = (openHref: string | null) =>
    renderToStaticMarkup(
      createElement(AboutContent, {
        app,
        guide: createElement("p", null, "Write a note."),
        load: { kind: "loaded", view: view([notes()]) },
        save: () => {},
        reload: () => {},
        openHref,
        children: createElement("p", null, "More for its owners."),
      }),
    );

  it("opens a member app at its own address", () => {
    expect(html("https://notes.slice.example")).toContain('href="https://notes.slice.example"');
    expect(html("https://notes.slice.example")).not.toContain('href="/apps/notes"');
  });

  it("offers no way in while the app is offline", () => {
    expect(html(null)).not.toContain(">Open<");
  });

  it("shows the extra section only below the settings of someone who runs it", () => {
    expect(html(null)).toContain("More for its owners.");
  });
});

describe("a member app's page", () => {
  it("shows someone on the app its guide and the way in, and nothing to manage", () => {
    const html = shown(notes({}, null), { id: "max", name: "Max Example" }, { guide: info.guide });
    expect(html).toContain("<h1>Team notes</h1>");
    expect(html).toContain("Write a note.");
    expect(html).toContain('href="/build/notes"');
    // Each owner's name opens their profile.
    expect(html).toContain('Owned by <a href="/people/ana">Ana Example</a>');
    expect(html).not.toContain("Manage this app");
    expect(html).not.toContain("Take offline");
  });

  it("shows its owners its settings, its versions and what they can do", () => {
    const html = shown(notes());
    expect(html).toContain("Manage this app");
    // An app a member made can have editors, and its settings say what one can do.
    expect(html).toContain('<option value="editor">Editor</option>');
    expect(html).toContain("<dt>Editor</dt><dd>Also changes its code");
    expect(html).toContain("An editor can see and change everything the app has saved.");
    expect(html).toContain("Edit notes");
    expect(html).toContain("Version 2 is live");
    expect(html).toContain("https://notes.slice.example");
    expect(html).toContain("Take offline");
    expect(html).toContain("Delete this app");
    // Its versions are in History, in the app's own view, not listed here.
    expect(html).not.toContain("Make version 1 live");
    expect(html).toContain('choose <strong>History</strong> in <a href="/build/notes">');
    // Making it Public is its owners' own choice: nothing says a Slice admin has to agree.
    expect(html).toContain("Every active member of Slice");
    expect(html).not.toContain("Slice admin&#x27;s OK");
  });

  it("says an offline app is offline, and where to bring a version back", () => {
    const html = shown(
      notes({
        member: {
          name: "Team notes",
          description: "",
          live: false,
          manage: { ...manage, liveVersion: null },
        },
      }),
    );
    expect(html).toContain("Offline. Nobody can open it.");
    expect(html).toContain("choose <strong>History</strong>");
    expect(html).not.toContain("Take offline");
    expect(html).not.toContain(">Open<");
  });

  it("says which version its owners and editors are being shown in place of the live one", () => {
    const html = shown(notes({}, { liveVersion: 1, preview: 2 }));
    expect(html).toContain("Version 1 is live");
    expect(html).toContain(
      "Version 2 is being shown to this app&#x27;s owners and editors in place of it.",
    );
    expect(html).toContain("works on the app&#x27;s real data");
    expect(html).toContain("Take offline");
  });

  it("lets an owner open a draft that has never been live", () => {
    const html = shown(
      notes({
        member: {
          name: "Team notes",
          description: "",
          live: false,
          manage: { ...manage, liveVersion: null, preview: 1, latest: 1 },
        },
      }),
    );
    expect(html).toContain("Nothing is live yet.");
    expect(html).toContain("Version 1 is being shown to this app&#x27;s owners and editors");
    expect(html).toContain('href="/build/notes"');
    expect(html).not.toContain("Take offline");
  });

  it("tells an owner who has never published what to do next", () => {
    const html = shown(
      notes({
        member: {
          name: "Team notes",
          description: "",
          live: false,
          manage: { ...manage, liveVersion: null, latest: 0 },
        },
      }),
      {},
      { guide: "", versions: [] },
    );
    expect(html).toContain("Nothing has been published yet.");
    expect(html).toContain("slice_app_publish");
  });

  it("says nothing about waiting for a Slice admin, to an owner or to an admin", () => {
    // A record left by the earlier rule, in which an owner had asked.
    const asked = notes({}, { publicRequestedBy: "Ana Example" });
    expect(shown(asked)).not.toContain("Waiting for a Slice admin");
    const owner = shown(asked, { id: "owner", name: "Owner", owner: true });
    expect(owner).not.toContain("asked for this");
  });

  describe("with tools for a member's AI", () => {
    const digest = "d".repeat(32);
    const list = [
      {
        name: "notes__find_entry",
        description: "Find entries by part of their title.",
        readOnly: true,
        power: null,
        input: { type: "object", properties: { query: { type: "string" } } },
      },
      {
        name: "notes__add_entry",
        description: "Add an entry.",
        readOnly: false,
        power: "Edit notes",
        input: { type: "object", properties: {} },
      },
    ];
    const withTools = (approved: boolean): MemberAppInfo => ({
      ...info,
      tools: { list, approved, digest },
    });
    const summary = (approved: boolean) => ({ tools: { digest, count: 2, approved } });
    const owner = { id: "owner", name: "Owner", owner: true };

    it("shows the people who run the app each tool as an AI is told of it", () => {
      const html = shown(notes({}, summary(false)), {}, withTools(false));
      expect(html).toContain("<h3>Tools for your AI</h3>");
      expect(html).toContain("<code>notes__find_entry</code> · Reads only · Anyone who can open");
      expect(html).toContain(
        "<code>notes__add_entry</code> · Can change things · Needs “Edit notes”",
      );
      expect(html).toContain("Find entries by part of their title.");
      expect(html).toContain("What it takes");
      expect(html).toContain("&quot;query&quot;");
    });

    it("says the tools are offered to everyone on the app, with nothing for anyone to approve", () => {
      for (const viewer of [{}, owner]) {
        const html = shown(notes({}, summary(true)), viewer, withTools(true));
        expect(html).toContain("The AI of everyone this app is shared with is offered these tools");
        expect(html).toContain("read by other members&#x27; AI");
        expect(html).not.toContain("Waiting for a Slice admin");
        expect(html).not.toContain("Approve these tools");
        expect(html).not.toContain("Stop offering these tools");
      }
    });

    it("tells the people who run an app what it is told about people, and lets only a Slice admin change it", () => {
      const told = (details: "offered" | "all" | null): MemberAppInfo => ({
        ...info,
        history: { details },
      });
      const manager = shown(notes(), {}, told(null));
      expect(manager).toContain("<h3>People&#x27;s details</h3>");
      expect(manager).toContain("by name only");
      expect(manager).toContain("Only a Slice admin can change this.");
      expect(manager).not.toContain("What this app is told about people");
      const asOwner = shown(notes(), owner, told("offered"));
      expect(asOwner).toContain("Anyone using the app can be shown these.");
      expect(asOwner).toContain("What this app is told about people");
      expect(asOwner).toContain('<option value="offered" selected="">');
      // Nothing changes until another choice is made.
      expect(asOwner).toMatch(/<button class="secondary-button" type="button" disabled="">Save/);
      expect(shown(notes(), owner, told("all"))).toContain("never to its pages");
      // A skill, and someone who only opens the app, are shown nothing about it.
      expect(shown(notes(), owner, info)).not.toContain("People&#x27;s details");
      expect(shown(notes({}, null), { id: "max" }, told("all"))).not.toContain(
        "People&#x27;s details",
      );
    });

    it("shows someone on the app what their AI can do there, and nothing to manage", () => {
      const html = shown(
        notes({}, null),
        { id: "max" },
        {
          guide: info.guide,
          // As the page is told for someone who does not run the app: no inputs.
          tools: {
            list: list.map(({ name, description, readOnly, power }) => ({
              name,
              description,
              readOnly,
              power,
            })),
            approved: true,
          },
        },
      );
      expect(html).toContain("<h2>Tools for your AI</h2>");
      expect(html).toContain('<a href="/connect-ai">connected to Slice</a>');
      expect(html).toContain("<code>notes__find_entry</code>");
      expect(html).not.toContain("What it takes");
      expect(html).not.toContain("Approve these tools");
      expect(html).not.toContain("Waiting for a Slice admin");
    });

    it("shows no tools section for an app that offers none", () => {
      expect(shown(notes())).not.toContain("Tools for your AI");
      expect(shown(notes({}, null), { id: "max" }, { guide: info.guide })).not.toContain(
        "Tools for your AI",
      );
    });
  });

  it("tells someone on an offline app that it is offline", () => {
    const html = shown(
      notes({ member: { name: "Team notes", description: "", live: false } }, null),
      { id: "max" },
      { guide: "" },
    );
    expect(html).toContain("This app is offline.");
    expect(html).not.toContain(">Open<");
  });

  it("says the same for an app someone is not on as for one that does not exist", () => {
    const html = shown(null, { id: "sam" });
    expect(html).toContain("There is no app here that you can open.");
    expect(html).not.toContain("Team notes");
  });

  it("offers sign-in to a visitor, sends an inactive person to their account, and reports a failure", () => {
    expect(page({ kind: "signed-out" })).toContain("Sign in with Google");
    expect(page({ kind: "loaded", view: { needsEnrollment: true }, info: null })).toContain(
      'href="/account"',
    );
    expect(page({ kind: "failed", message: "This page could not be loaded." })).toContain(
      "This page could not be loaded.",
    );
    expect(page({ kind: "loading" })).toContain('aria-busy="true"');
  });
});

describe("asking before a member app is opened to everyone", () => {
  const saved = settings;
  const draft = { ...settings, visibility: "public" as const };
  it("asks when the save opens it, and not when the save only asks the owner", () => {
    expect(confirmsPublic(saved, draft, "free")).toBe(true);
    expect(confirmsPublic(saved, draft, "approve")).toBe(true);
    expect(confirmsPublic(saved, draft, "ask")).toBe(false);
    expect(confirmsPublic(saved, saved, "free")).toBe(false);
  });
});

describe("an app's pop-ups", () => {
  const loaded: MemberInfoLoad = { kind: "loaded", info };
  const popup = (
    kind: "details" | "settings" | "history" | "manage",
    app: AppView,
    member: MemberInfoLoad | null = loaded,
    extra: {
      notice?: string;
      error?: string;
      here?: boolean;
      onKind?: (kind: "details" | "settings" | "history" | "manage") => void;
    } = {},
  ) =>
    renderToStaticMarkup(
      createElement(AppPopup, {
        kind,
        tile: memberTiles([app], "slice.example")[0],
        told: app,
        view: view([app]),
        guide: null,
        member,
        address: "https://notes.slice.example",
        save: () => {},
        reload: () => {},
        onClose: () => {},
        ...extra,
      }),
    );

  it("names the pop-up after the app and can be closed", () => {
    const html = popup("details", notes({}, null));
    expect(html).toContain('<dialog class="app-dialog" aria-labelledby="app-dialog-title">');
    expect(html).toContain('<h2 id="app-dialog-title">Team notes</h2>');
    expect(html).toContain(">Close</button>");
  });

  it("shows in Details what the app is, who owns it, your own role, its address and the way in", () => {
    const html = popup("details", notes({}, null));
    expect(html).toContain("Notes the team shares.");
    expect(html).toContain('<span class="private-hint private-hint-text"');
    expect(html).toContain(
      '</span></span> · Owned by <a href="/people/ana">Ana Example</a> · You are a viewer.',
    );
    expect(popup("details", notes())).toContain("Ana Example</a> · You are an owner.");
    expect(html).toContain('<a href="https://notes.slice.example">notes.slice.example</a>');
    // The address is the app's own; the way in is its page on Slice OS, under the bar.
    expect(html).toMatch(/class="primary-button" href="\/build\/notes">Open/);
    expect(html).not.toContain("Save changes");
  });

  it("offers no way in from the app's own workspace, where the person already is", () => {
    const html = popup("details", notes({}, null), loaded, { here: true });
    expect(html).toContain("Notes the team shares.");
    expect(html).not.toContain('class="primary-button"');
  });

  it("shows the app's guide without repeating its title, which the pop-up already has", () => {
    const html = popup("details", notes({}, null));
    expect(html).toContain("Write a note.");
    expect(html).not.toContain("<h3>Team notes</h3>");
    expect(html).not.toContain("<h1");
    // Its name is in the pop-up's title, in its Open button and in the message for an AI.
    expect(html.match(/Team notes/g)).toHaveLength(3);
  });

  it("drops only a title at the very top of a guide", () => {
    expect(withoutTitle("# Notes\n\nWrite.")).toBe("Write.");
    expect(withoutTitle("\n# Notes\n\n## How\n\nWrite.")).toBe("## How\n\nWrite.");
    expect(withoutTitle("Write.\n\n# Later")).toBe("Write.\n\n# Later");
    expect(withoutTitle("## How\n\nWrite.")).toBe("## How\n\nWrite.");
  });

  it("gives one message for the person's AI, fitted to what they may do with the app", () => {
    const html = popup("details", notes({}, null));
    expect(html).toContain("For your AI");
    expect(html).toContain("Message for your AI");
    // A viewer's AI is asked to use it, with the access they have.
    expect(html).toContain("works with the access you have and no more");
    expect(html).toContain("Help me use the Slice app &quot;Team notes&quot; (app ID: notes)");
    expect(html).not.toContain("slice_app_guide");
    // Connecting is set up in one place, and this is not it: no address to copy, only the way there.
    expect(html).toContain('<a href="/connect-ai">Connect your AI</a>');
    expect(html).not.toContain("sliceos.app/mcp");
    expect(html).not.toContain("MCP");
    // An owner's or editor's AI is asked for a change, after reading what is there.
    const owned = popup("details", notes());
    expect(owned).toContain("publish changes to it");
    expect(owned).toContain("Change my Slice app &quot;Team notes&quot; (app ID: notes)");
    expect(owned).toContain("Read slice_app_guide first");
    const edited = notes({ canManage: false, role: "editor" });
    delete edited.settings;
    const editing = popup("details", edited);
    expect(editing).toContain("Read slice_app_guide first");
    expect(editing).toContain("You are an editor.");
    // An app nobody has built yet gets the message that builds it.
    const empty = popup("details", notes({}, { latest: 0, liveVersion: null }));
    expect(empty).toContain("Paste this into your AI. It builds the app with you.");
    expect(empty).toContain("Build my Slice app. App ID: notes.");
  });

  it("says so while the guide loads, and when there is none", () => {
    expect(popup("details", notes({}, null), { kind: "loading" })).toContain("Loading the guide…");
    expect(popup("details", notes({}, null), { kind: "loaded", info: null })).toContain(
      "This app has no guide yet.",
    );
  });

  it("tells someone on an offline app that it is offline, and offers no way in", () => {
    const html = popup(
      "details",
      notes({ member: { name: "Team notes", description: "", live: false } }, null),
    );
    expect(html).toContain("This app is offline.");
    expect(html).not.toContain("Write a note.");
    expect(html).not.toContain("primary-button");
  });

  it("shows in Settings the access form and where an app the person owns stands", () => {
    const html = popup("settings", notes());
    expect(html).toContain('<h2 id="app-dialog-title">Settings for Team notes</h2>');
    expect(html).toContain("Save changes");
    expect(html).toContain("Live or offline");
    expect(html).toContain("Version 2 is live");
    expect(html).toContain("Take offline");
    expect(html).toContain("Delete this app");
    expect(html).not.toContain("For your AI");
  });

  it("lists every version in History, with a way to look at each one that is not live", () => {
    const html = popup("history", notes());
    expect(html).toContain('<h2 id="app-dialog-title">History of Team notes</h2>');
    const row = (version: number) =>
      html.match(/<li>.*?<\/li>/g)!.find((item) => item.includes(`>Version ${version}<`))!;
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html.indexOf("Version 2<")).toBeLessThan(html.indexOf("Version 1<"));
    // What is live says so and needs no button; an earlier one can be looked at.
    expect(row(2)).toContain(">Live</span>");
    expect(row(2)).not.toContain("<button");
    expect(row(1)).toContain("Nov 18, 2026 · Ana Example");
    expect(row(1)).toContain('>View<span class="sr-only"> version 1</span></button>');
    expect(row(1)).not.toContain("Make it live");
    expect(html).toContain("Every version is kept.");
    expect(html).not.toContain("Save changes");
  });

  it("shows the people who run an app its analytics, who it is shared with and what is behind it", () => {
    const managed: MemberInfoLoad = {
      kind: "loaded",
      info: {
        ...info,
        sharing: {
          visibility: "private",
          people: [
            { id: "ana", name: "Ana Example", role: "owner" },
            { id: "max", name: "Max Example", role: "viewer" },
          ],
        },
        use: {
          days: 30,
          from: "2026-12-08",
          people: [
            { id: "max", name: "Max Example", opens: 2, seconds: 600, lastDay: "2026-12-09" },
          ],
          byDay: [{ day: "2026-12-09", people: 1, opens: 2, seconds: 600 }],
        },
      },
    };
    const html = popup("manage", notes(), managed, { onKind: () => {} });
    expect(html).toContain('<h2 id="app-dialog-title">Manage Team notes</h2>');
    for (const heading of ["Analytics", "Who can open it", "Behind the scenes"])
      expect(html).toContain(`>${heading}</h3>`);
    expect(html).toContain("1 person, 2 uses, 10 min");
    // An owner goes on to change the sharing, and anyone who runs it to every version.
    expect(html).toContain(">Change who can open it</button>");
    expect(html).toContain(">See every version</button>");

    // An editor is told the same and offered no way to change who it is shared with.
    const edited = notes({ canManage: false, role: "editor" });
    delete edited.settings;
    const editing = popup("manage", edited, managed, { onKind: () => {} });
    expect(editing).toContain("Max Example");
    expect(editing).not.toContain("Change who can open it");
    expect(editing).toContain("Only an owner can change who the app is shared with.");

    // Without a way to show another pop-up, it offers none.
    const alone = popup("manage", notes(), managed);
    expect(alone).not.toContain("Change who can open it");
    expect(alone).not.toContain("See every version");
  });

  it("tells someone who does not run the app that Manage is not theirs, and waits while it loads", () => {
    expect(popup("manage", notes({}, null))).toContain(
      "Only this app&#x27;s owners and editors can manage it.",
    );
    expect(popup("manage", notes(), { kind: "loaded", info: null })).toContain(
      "Only this app&#x27;s owners and editors can manage it.",
    );
    expect(popup("manage", notes(), { kind: "loading" })).toContain(
      '<p role="status">Loading…</p>',
    );
    expect(popup("manage", notes(), null)).toContain("This app is managed by Slice&#x27;s admins.");
  });

  it("offers Make it live and Stop viewing on the version being looked at", () => {
    const html = popup("history", notes({}, { liveVersion: 2, preview: 1 }));
    const row = (version: number) =>
      html.match(/<li>.*?<\/li>/g)!.find((item) => item.includes(`>Version ${version}<`))!;
    expect(row(1)).toContain(">Viewing</span>");
    expect(row(1)).toContain('>Make it live<span class="sr-only">: version 1</span></button>');
    expect(row(1)).toContain('>Stop viewing<span class="sr-only"> version 1</span></button>');
    expect(row(1)).not.toContain(">View<");
    expect(row(2)).toContain(">Live</span>");
  });

  it("says a version was changed by hand, and when older versions are not listed", () => {
    const html = popup("history", notes({}, { latest: 40 }), {
      kind: "loaded",
      info: {
        guide: "",
        versions: [
          { version: 40, at: "2026-11-20T12:00:00.000Z", by: "Max Example", byHand: true },
        ],
      },
    });
    expect(html).toContain("Nov 20, 2026 · Max Example · changed by hand");
    expect(html).toContain("These are the latest 1 of 40 versions.");
  });

  it("leaves putting a version live to an owner while nothing is live", () => {
    const edited = notes({ canManage: false, role: "editor" }, { liveVersion: null, preview: 2 });
    delete edited.settings;
    const html = popup("history", edited);
    expect(html).toContain(">Stop viewing<");
    expect(html).not.toContain(">Make it live<span");
    expect(html).toContain("Nothing is live, so an owner is the one who makes it live.");
    // Its owner, looking at the same version, is offered it.
    expect(popup("history", notes({}, { liveVersion: null, preview: 2 }))).toContain(
      ">Make it live<span",
    );
  });

  it("says so while the versions load, when they cannot be, and when there are none", () => {
    expect(popup("history", notes(), { kind: "loading" })).toContain("Loading versions…");
    expect(popup("history", notes(), { kind: "loaded", info: null })).toContain(
      "versions could not be loaded",
    );
    expect(
      popup("history", notes({}, { latest: 0, liveVersion: null }), {
        kind: "loaded",
        info: { guide: "", versions: [] },
      }),
    ).toContain("Nothing has been published yet");
    const failed = popup("history", notes(), loaded, { error: "Membership changed." });
    expect(failed).toContain('role="alert"');
    expect(failed).toContain(">Reload</button>");
  });

  it("shows what the last save said, or what went wrong with a way to reload", () => {
    expect(popup("settings", notes(), loaded, { notice: "Changes saved." })).toContain(
      '<p class="notice" role="status">Changes saved.</p>',
    );
    const failed = popup("settings", notes(), loaded, { error: "Someone else changed this." });
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("Someone else changed this.");
    expect(failed).toContain(">Reload</button>");
  });

  it("shows the whole of Settings without waiting for the versions to load", () => {
    const html = popup("settings", notes(), { kind: "loading" });
    expect(html).toContain("Save changes");
    expect(html).toContain("Delete this app");
    expect(html).not.toContain("Loading versions…");
  });

  it("tells someone who does not own the app that they cannot change its settings", () => {
    const html = popup("settings", notes({}, null));
    expect(html).toContain("Only an owner of this app can change its settings.");
    expect(html).not.toContain("Save changes");
  });

  it("shows a built-in app its own guide and route, and settings without versions", () => {
    const example: AppView = {
      id: "example",
      canOpen: true,
      canManage: true,
      canEdit: true,
      role: null,
      visibility: "public",
      managers: [],
      owners: [],
      settings: { id: "example", visibility: "public", managers: [], editors: [], people: [] },
    };
    const tile = {
      app: {
        id: "example",
        name: "Example app",
        description: "Find Slice example.",
        permissions: [],
        icon: "/app-icons/example.svg",
      },
      isPrivate: false,
      canManage: true,
      sections: ["firmwide"] as const,
    };
    const render = (kind: "details" | "settings") =>
      renderToStaticMarkup(
        createElement(AppPopup, {
          kind,
          tile,
          told: example,
          view: view([example]),
          guide: "# Example app\n\n## Find someone\n\nSearch by name.",
          member: null,
          address: null,
          save: () => {},
          reload: () => {},
          onClose: () => {},
        }),
      );
    const details = render("details");
    expect(details).toContain(
      "Public · Managed by Slice&#x27;s admins · You manage it as a Slice admin.",
    );
    expect(details).toContain("<h3>Find someone</h3>");
    expect(details).not.toContain("<h3>Example app</h3>");
    expect(details).toMatch(/class="primary-button" href="\/apps\/example">Open/);
    expect(details).not.toContain("Its address");
    const settings = render("settings");
    expect(settings).toContain("Save changes");
    expect(settings).not.toContain("Versions");
    expect(settings).not.toContain("Loading versions");
  });
});
