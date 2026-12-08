import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AppSettings, AppView, View } from "../membership/contracts";
import { AboutContent, type AboutLoad } from "./about-view";
import type { LauncherApp } from "./apps";

const app: LauncherApp = {
  id: "example",
  name: "Example app",
  description: "Find example.",
  icon: "/app-icons/example.svg?v=0123456789ab",
  workInProgress: true,
  permissions: [
    { id: "records.read", label: "Browse example", withAccess: true },
    { id: "admin", label: "Manage example data" },
    { id: "refresh.run", label: "Run the refresh" },
  ],
};
const settings: AppSettings & { editors: string[] } = {
  id: "example",
  visibility: "private",
  managers: ["max"],
  editors: [],
  people: [
    { memberId: "ana", powers: ["admin"] },
    { memberId: "ivy-hidden", powers: [] },
  ],
};
function view(told: Partial<AppView>, status: View["me"]["status"] = "active"): View {
  return {
    revision: 7,
    appHost: null,
    files: false,
    organization: "Slice Consulting",
    firm: { semester: "Fall 2026", positions: [], projects: [] },
    me: {
      id: "max",
      email: "max@example.test",
      name: "Max Example",
      title: "",
      status,
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
      joinedAt: "2026-11-18",
      signedIn: true,
    },
    permissions: [],
    members: [
      { id: "ana", name: "Ana Example", title: "", levelName: "Member" },
      { id: "max", name: "Max Example", title: "", levelName: "Member" },
      { id: "sam", name: "Sam Example", title: "", levelName: "Member" },
    ],
    levels: [],
    catalog: [],
    apps: [
      {
        id: "example",
        canOpen: true,
        canManage: false,
        canEdit: told.canManage ?? false,
        role: told.canManage ? "owner" : "viewer",
        visibility: "private",
        managers: ["Max Example"],
        owners: [{ id: "max", name: "Max Example", title: "" }],
        ...told,
      },
    ],
    counts: { active: 3, invited: 1 },
  };
}
const render = (load: AboutLoad) =>
  renderToStaticMarkup(
    createElement(AboutContent, {
      app,
      guide: createElement("p", null, "How to use the example app."),
      load,
      save: () => {},
      reload: () => {},
    }),
  );
const loaded = (told: Partial<AppView>, status?: View["me"]["status"]) =>
  render({ kind: "loaded", view: view(told, status) });

describe("the app page", () => {
  it("offers sign-in to a visitor who is not signed in, and nothing about the app", () => {
    const html = render({ kind: "signed-out" });
    expect(html).toContain("Sign in with Google");
    expect(html).not.toContain("How to use");
    expect(html).not.toContain('href="/apps/example"');
  });

  it.each([
    ["has no profile yet", { kind: "loaded", view: { needsEnrollment: true } } as AboutLoad],
    [
      "is pending",
      { kind: "loaded", view: view({ canOpen: false, managers: [] }, "pending") } as AboutLoad,
    ],
  ])("sends someone who %s to their account", (_name, load) => {
    const html = render(load);
    expect(html).toContain("Your Slice membership is not active yet");
    expect(html).toContain('href="/account"');
    expect(html).not.toContain("How to use");
  });

  it("tells a member without access that the app is private and who to ask", () => {
    const html = loaded({ canOpen: false });
    expect(html).toContain("This app is private.");
    expect(html).toContain("Ask Max Example for access.");
    expect(html).not.toContain("How to use");
    expect(html).not.toContain('href="/apps/example"');
    expect(html).not.toContain("Manage this app");
  });

  it("names a Slice admin when the app has no owner", () => {
    expect(loaded({ canOpen: false, managers: [] })).toContain("Ask a Slice admin for access.");
  });

  it("shows a member the guide, who owns the app and the way in, but no settings", () => {
    const html = loaded({});
    // The word Private carries its note about Slice's admins, then the line goes on.
    expect(html).toContain(
      'Slice admins can still see and open this app.</span></span> · Owned by <a href="/people/max">Max Example</a>',
    );
    expect(html).toContain("How to use the example app.");
    expect(html).toMatch(/href="\/apps\/example"[^>]*>Open/);
    expect(html).toContain("Work in progress");
    expect(html).not.toContain("Manage this app");
    expect(html).not.toContain("Save changes");
  });

  it("shows the app's owners its settings below the guide", () => {
    const html = loaded({ canManage: true, settings });
    expect(html.indexOf("How to use")).toBeLessThan(html.indexOf("Manage this app"));
    const choice = (value: string) =>
      html.match(/<input[^>]*type="radio"[^>]*>/g)!.find((tag) => tag.includes(`"${value}"`))!;
    expect(choice("private")).toContain("checked");
    expect(choice("public")).not.toContain("checked");
    expect(html).toContain("Every active member of Slice");
    // Private does not keep Slice's admins out, and the choice says so.
    expect(html).toContain(
      "Only the people you add below. Slice admins can still see and open this app.",
    );
    // Each person once, by name, with their role. A built-in app has no code to change on Slice,
    // so nobody can be made its editor.
    const row = (name: string) =>
      html.match(/<li>.*?<\/li>/g)!.find((item) => item.includes(`manage-name">${name}<`))!;
    expect(html.match(/<li>/g)).toHaveLength(3);
    expect(row("Max Example")).toContain('<option value="owner" selected="">Owner</option>');
    expect(row("Ana Example")).toContain('<option value="viewer" selected="">Viewer</option>');
    expect(row("Ana Example")).toContain("Role for Ana Example");
    expect(html).not.toContain('value="editor"');
    expect(html).not.toContain("<dt>Editor</dt>");
    expect(html).toContain("<dt>Owner</dt><dd>Also changes these settings. Slice");
    // A viewer has a tick box for each extra power, and none for what comes with access; an
    // owner holds them all, so has none.
    expect(row("Ana Example")).toContain("Manage example data");
    expect(row("Ana Example")).toContain("Run the refresh");
    expect(row("Max Example")).not.toContain("checkbox");
    expect(html).not.toContain("Browse example");
    // Someone the owner cannot see in the member list is never shown by ID.
    expect(html).toContain("Invited member");
    expect(html).not.toContain("ivy-hidden");
    // Only people not already listed are offered.
    expect(html).toContain("Sam Example");
    expect(html).toContain("Save changes");
    expect(html).not.toContain("@");
  });

  it("lets its owners say what the app is for, up to three use cases", () => {
    const box = (html: string, name: string) =>
      html
        .match(/<label class="check-label"><input[^>]*><span>[^<]*<\/span><\/label>/g)!
        .find((label) => label.includes(`<span>${name}</span>`))!;
    const none = loaded({ canManage: true, settings });
    expect(none).toContain("<legend>What it is for</legend>");
    expect(none).toContain("Up to three.");
    for (const name of [
      "Recruiting",
      "Client work",
      "Operations",
      "Alumni",
      "Marketing",
      "Training",
    ])
      expect(box(none, name)).not.toContain("checked");
    const two = loaded({
      canManage: true,
      settings: { ...settings, uses: ["alumni", "training"] },
    });
    expect(box(two, "Alumni")).toContain("checked");
    expect(box(two, "Training")).toContain("checked");
    expect(box(two, "Recruiting")).not.toContain("disabled");
    // With three chosen the others wait until one is taken off.
    const three = loaded({
      canManage: true,
      settings: { ...settings, uses: ["recruiting", "alumni", "training"] },
    });
    expect(box(three, "Marketing")).toContain("disabled");
    expect(box(three, "Alumni")).not.toContain("disabled");
  });

  it("says a public app is managed by Slice's admins when it has no owner", () => {
    expect(loaded({ visibility: "public", managers: [], owners: [] })).toContain(
      "Public · Managed by Slice&#x27;s admins",
    );
  });

  it("says so when the page could not be loaded", () => {
    const html = render({ kind: "failed", message: "This page could not be loaded." });
    expect(html).toContain("This page could not be loaded.");
    expect(html).toContain("Try again");
  });
});
