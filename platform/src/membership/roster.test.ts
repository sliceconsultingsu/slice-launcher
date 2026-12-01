import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { View } from "./contracts";
import {
  earlierClients,
  HistoryAtSlice,
  positionGroups,
  projectsOf,
  Roster,
  rosterSemesters,
} from "./roster";

const fall = "Fall 2026";
const firm: View["firm"] = {
  semester: fall,
  positions: [
    { semester: fall, position: "board", office: "President", memberId: "pat", name: "Pat Lee" },
    {
      semester: fall,
      position: "board",
      office: "VP of Finance",
      memberId: "ana",
      name: "Ana Ruiz",
    },
    { semester: fall, position: "pm", office: "", memberId: "me", name: "Riley Example" },
    {
      semester: "Spring 2026",
      position: "consultant",
      office: "",
      memberId: "me",
      name: "Riley Example",
    },
  ],
  projects: [
    {
      id: "p-north",
      client: "Northwind Bakery",
      semester: fall,
      team: [
        { memberId: "me", name: "Riley Example", role: "pm" },
        { memberId: "ana", name: "Ana Ruiz", role: "consultant" },
      ],
    },
    { id: "p-tail", client: "Tailspin Toys", semester: fall, team: [] },
    {
      id: "p-old",
      client: "Contoso Clinic",
      semester: "Spring 2026",
      team: [{ memberId: "me", name: "Riley Example", role: "consultant" }],
    },
  ],
};
const view = (permissions: string[], extra: Partial<View> = {}): View => ({
  revision: 4,
  organization: "Slice Consulting",
  firm,
  me: {
    id: "me",
    email: "riley@example.test",
    name: "Riley Example",
    title: "",
    positions: firm.positions
      .filter((held) => held.memberId === "me")
      .map(({ semester, position, office }) => ({ semester, position, office })),
    status: "active",
    levelId: "member",
    allow: [],
    deny: [],
    owner: false,
    joinedAt: "2026-01-15T12:00:00Z",
    signedIn: true,
  },
  permissions,
  members: [
    { id: "me", name: "Riley Example", title: "", levelName: "Member" },
    { id: "ana", name: "Ana Ruiz", title: "", levelName: "Member" },
    { id: "pat", name: "Pat Lee", title: "", levelName: "Member" },
  ],
  levels: [],
  catalog: [],
  apps: [],
  appHost: null,
  ...extra,
});
const render = (permissions: string[], starting?: string) =>
  renderToStaticMarkup(
    createElement(Roster, { view: view(permissions), save: async () => {}, busy: false, starting }),
  );

describe("what the positions and projects page works out", () => {
  it("offers every semester with something in it, this one and the next, newest first", () => {
    expect(rosterSemesters(firm)).toEqual(["Spring 2027", fall, "Spring 2026"]);
  });

  it("groups a semester's positions in the firm's order, by name, without empty groups", () => {
    expect(
      positionGroups(firm, fall).map((group) => [group.name, group.people.map((p) => p.name)]),
    ).toEqual([
      ["Executive Board", ["Ana Ruiz", "Pat Lee"]],
      ["Project Manager", ["Riley Example"]],
    ]);
    expect(positionGroups(firm, "Spring 2027")).toEqual([]);
  });

  it("finds the projects a person is on, with what they are on each", () => {
    expect(projectsOf(firm, "me").map((p) => [p.client, p.role])).toEqual([
      ["Northwind Bakery", "pm"],
      ["Contoso Clinic", "consultant"],
    ]);
    expect(projectsOf(firm, "pat")).toEqual([]);
  });

  it("offers earlier clients that have no project in the semester yet", () => {
    expect(earlierClients(firm, fall)).toEqual(["Contoso Clinic"]);
    expect(earlierClients(firm, "Spring 2027")).toEqual([
      "Contoso Clinic",
      "Northwind Bakery",
      "Tailspin Toys",
    ]);
  });
});

describe("the positions and projects page", () => {
  it("lists a semester's positions and teams to a member, with nothing to change", () => {
    const html = render(["members.read"]);
    expect(html).toContain("Slice admins assign both.");
    expect(html).toContain('<h3 id="roster-board">Executive Board</h3>');
    expect(html).toContain('<span class="field-note">VP of Finance</span>');
    expect(html).toContain("Northwind Bakery</h2>");
    expect(html).toContain('<span><a href="/people/me">Riley Example</a> (you)</span>');
    // A name in the list of positions opens that person's profile too.
    expect(html).toContain('<a href="/people/pat">Pat Lee</a>');
    expect(html).toContain('<span class="field-note">Project manager</span>');
    expect(html).toContain("<p>No team yet.</p>");
    expect(html).not.toContain("Contoso Clinic");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("Remove");
  });

  it("says so when a semester has nothing yet", () => {
    const html = render(["members.read"], "Spring 2027");
    expect(html).toContain("Nobody has a position for Spring 2027 yet.");
    expect(html).toContain("No client projects are listed for Spring 2027 yet.");
  });

  it("gives someone who may assign them the forms and the ways to take people off", () => {
    const html = render(["members.read", "projects.manage"]);
    expect(html).not.toContain("Slice admins assign both.");
    expect(html).toContain("<legend>Assign a position</legend>");
    expect(html).toContain("Also for Spring 2027");
    expect(html).toContain('aria-label="Remove Pat Lee from Executive Board"');
    expect(html).toContain('aria-label="Remove Ana Ruiz from Northwind Bakery"');
    expect(html).toContain('aria-label="Add to Tailspin Toys"');
    expect(html).toContain("<legend>Add a client project</legend>");
    // A client from an earlier semester is offered by name.
    expect(html).toContain('<option value="Contoso Clinic"></option>');
    // Someone already on a team is not offered for it again: Pat is the only one left to add.
    const north = html.slice(html.indexOf('aria-label="Add to Northwind Bakery"'));
    const offered = north.slice(0, north.indexOf("</select>"));
    expect(offered).toContain("Pat Lee");
    expect(offered).not.toContain("Ana Ruiz");
  });
});

describe("people who have no name yet", () => {
  it("are listed and offered by their email to someone who is shown emails", () => {
    const record = (id: string, name: string, email: string) => ({
      id,
      name,
      email,
      title: "",
      status: "invited" as const,
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
      joinedAt: "2026-01-15T12:00:00Z",
      signedIn: false,
    });
    const html = renderToStaticMarkup(
      createElement(Roster, {
        view: view(["members.manage", "projects.manage"], {
          members: [
            record("pat", "Member", "pat@example.test"),
            record("ana", "Ana Ruiz", "ana@example.test"),
            record("me", "", "riley@example.test"),
          ],
        }),
        save: async () => {},
        busy: false,
      }),
    );
    // In a row: the email stands in for the placeholder, and a real name is left alone.
    // Each row's name opens that person's profile.
    expect(html).toContain('<a href="/people/pat">pat@example.test</a>');
    expect(html).toContain('<a href="/people/me">riley@example.test</a>');
    expect(html).toContain('<a href="/people/ana">Ana Ruiz</a>');
    // In a list to pick from: the email is beside every name, so nobody is one of many "Member"s.
    expect(html).toContain(">Member (pat@example.test)</option>");
    expect(html).toContain(">Ana Ruiz (ana@example.test)</option>");
    // Someone who is not shown emails still reads "Member".
    expect(render(["members.read", "projects.manage"])).not.toContain("@example.test");
  });
});

describe("a person's history at Slice", () => {
  it("lists their positions and their projects by semester", () => {
    const html = renderToStaticMarkup(createElement(HistoryAtSlice, { view: view([]) }));
    expect(html).toContain("<dt>Fall 2026</dt><dd>Project Manager</dd>");
    expect(html).toContain("<dt>Spring 2026</dt><dd>Consultant</dd>");
    expect(html).toContain("<dt>Fall 2026</dt><dd>Northwind Bakery, project manager</dd>");
    expect(html).toContain("<dt>Spring 2026</dt><dd>Contoso Clinic, consultant</dd>");
  });

  it("says so when Slice has assigned nothing", () => {
    const blank = view([], { firm: { semester: fall, positions: [], projects: [] } });
    const html = renderToStaticMarkup(
      createElement(HistoryAtSlice, { view: { ...blank, me: { ...blank.me, positions: [] } } }),
    );
    expect(html).toContain("Slice has not assigned you a position yet.");
    expect(html).toContain("You have not been on a project team yet.");
  });
});
