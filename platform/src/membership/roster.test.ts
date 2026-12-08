import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { View } from "./contracts";
import {
  clientsOf,
  earlierClients,
  HistoryAtSlice,
  positionGroups,
  projectsOf,
  Roster,
  rosterSemesters,
  SHOWN_OPEN,
  teamInOrder,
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
  files: false,
  ...extra,
});
const render = (permissions: string[], starting?: string, startEditing = false) =>
  renderToStaticMarkup(
    createElement(Roster, {
      view: view(permissions),
      saveAll: async () => 5,
      busy: false,
      starting,
      startEditing,
    }),
  );
/** The page as someone who may assign positions gets it after choosing Edit placements. */
const editing = (starting?: string) => render(["members.read", "projects.manage"], starting, true);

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
    // Leadership first, each person with their office under their name.
    expect(html).toContain('<h2 id="roster-leadership-title" tabindex="-1">Leadership</h2>');
    expect(html).toContain('<h3 id="roster-board">Executive Board</h3>');
    expect(html).toContain(
      '<a href="/people/ana" draggable="false">Ana Ruiz</a><small>VP of Finance</small>',
    );
    // Then the client teams. Only someone who is not a consultant has what they are said.
    expect(html).toContain('<h3 id="roster-project-p-north">Northwind Bakery</h3>');
    expect(html).toContain(
      '<a href="/people/me" draggable="false">Riley Example</a> (you)<small>Project manager</small>',
    );
    expect(html).toContain('<a href="/people/ana" draggable="false">Ana Ruiz</a></span>');
    expect(html).toContain("No team yet.");
    // Then the other positions, each with how many hold it, and each person's team under them.
    expect(html).toContain(
      '<summary><h3 id="roster-pm">Project Manager</h3><span class="field-note">1</span></summary>',
    );
    expect(html).toContain("(you)<small>Northwind Bakery</small>");
    // A position nobody holds is left out for a reader.
    expect(html).not.toContain("Executive Council");
    expect(html).not.toContain("Contoso Clinic");
    // Nothing to drag, place or change, and no way into changing it.
    expect(html).not.toContain('draggable="true"');
    expect(html).not.toContain('id="board-people"');
    expect(html).not.toContain("<select class");
    expect(html).not.toContain("Remove");
    expect(html).not.toContain(">Move<");
    expect(html).not.toContain("Edit placements");
    expect(html).not.toContain("Add a client project");
    expect(html).not.toContain("Not placed yet");
  });

  it("says so when a semester has nothing yet", () => {
    const html = render(["members.read"], "Spring 2027");
    expect(html).toContain("Nobody has a position for Spring 2027 yet.");
    expect(html).toContain("No client projects are listed for Spring 2027 yet.");
    expect(html).not.toContain('id="roster-positions"');
  });

  it("says who is on no team, and folds a position that many people hold", () => {
    const many = Array.from({ length: SHOWN_OPEN + 1 }, (_, index) => ({
      semester: fall,
      position: "consultant" as const,
      office: "",
      memberId: index === 0 ? "ana" : `c${index}`,
      name: index === 0 ? "Ana Ruiz" : `Consultant ${index}`,
    }));
    const html = renderToStaticMarkup(
      createElement(Roster, {
        view: view(["members.read"], {
          firm: { ...firm, positions: [...firm.positions, ...many] },
        }),
        saveAll: async () => 5,
        busy: false,
      }),
    );
    // Ana is on Northwind Bakery; the other eight consultants are on no team.
    expect(html).toContain(
      '<details class="board-fold"><summary><h3 id="roster-consultant">Consultant</h3><span class="field-note">9 · 8 on no team</span></summary>',
    );
    // A position a few people hold opens with them shown.
    expect(html).toContain('<details class="board-fold" open=""><summary><h3 id="roster-pm">');
  });

  it("opens as a record for someone who may assign them, with the way into changing it", () => {
    const html = render(["members.read", "projects.manage"]);
    expect(html).not.toContain("Slice admins assign both.");
    expect(html).toContain(">Edit placements</button>");
    expect(html).toContain(">Add a client project</button>");
    // Who has nothing yet is said without going into the board; here, nobody.
    expect(html).toContain('<h3 id="roster-unplaced">Not placed yet</h3>');
    expect(html).toContain("Everyone has a place for Fall 2026.");
    // Until they ask, nothing can be picked up, moved or taken off.
    expect(html).not.toContain('draggable="true"');
    expect(html).not.toContain('id="board-people"');
    expect(html).not.toContain(">Move<");
    expect(html).not.toContain("Remove");
    expect(html).not.toContain("<select class");
    expect(html).not.toContain(">Done</button>");
    // A semester with nobody placed lists everyone as not placed.
    const next = render(["members.read", "projects.manage"], "Spring 2027");
    expect(next).toContain(
      '<summary><h3 id="roster-unplaced">Not placed yet</h3><span class="field-note">3</span></summary>',
    );
  });

  it("becomes a board when asked: people to carry and places to drop them", () => {
    const html = editing();
    expect(html).toContain(">Done</button>");
    expect(html).not.toContain("Edit placements");
    // Everyone in the firm, with a way to place each without dragging.
    expect(html).toContain('<h2 id="board-people">People</h2>');
    expect(html).toContain("Every change is saved at once.");
    expect(html).toContain('aria-label="Place Pat Lee"');
    // All three hold something this semester.
    expect(html).toContain("Not placed yet (0)");
    expect(html).toContain("Everyone has a place for Fall 2026.");
    expect(html).toContain("Placed (3)");
    expect(html).toContain("<small>Project Manager · Northwind Bakery</small>");
    // Every position is somewhere to drop, the empty ones too.
    for (const name of ["Executive Council", "Junior Project Manager", "Consultant"])
      expect(html).toContain(`${name}</h3><p class="field-note board-empty">Nobody yet.</p>`);
    // Beside a row's buttons an office goes under the name.
    expect(html).toContain("<small>VP of Finance</small>");
    // Each row can be picked up, moved from a pop-up, and taken off.
    expect(html).toContain('<li class="board-person" draggable="true">');
    expect(html).toContain('aria-label="Move Pat Lee from Executive Board"');
    expect(html).toContain('aria-label="Remove Pat Lee from Executive Board"');
    expect(html).toContain('aria-label="Remove Ana Ruiz from Northwind Bakery"');
    // What a person is on a team is changed on their row.
    expect(html).toContain('aria-label="Ana Ruiz on Northwind Bakery as"');
    expect(html).toContain('<option value="consultant" selected="">Consultant</option>');
    expect(html).toContain("Remove project");
    expect(html).toContain(">Add a client project</button>");
    // This semester's next one can be staffed the same way.
    expect(editing("Spring 2027")).toContain("Not placed yet (3)");
  });

  it("keeps an earlier semester as a record, to be edited only when asked", () => {
    const html = render(["members.read", "projects.manage"], "Spring 2026");
    expect(html).toContain("Spring 2026 is an earlier semester, kept as a record.");
    expect(html).toContain("Edit this semester");
    expect(html).toContain('<h3 id="roster-project-p-old">Contoso Clinic</h3>');
    expect(html).not.toContain('draggable="true"');
    expect(html).not.toContain('id="board-people"');
    expect(html).not.toContain("Remove");
    // A record is not added to without asking, either.
    expect(html).not.toContain("Edit placements");
    expect(html).not.toContain("Add a client project");
    // A reader is not offered the way to edit it.
    expect(render(["members.read"], "Spring 2026")).not.toContain("Edit this semester");
    // Asked, it is a board like any other semester.
    expect(editing("Spring 2026")).toContain('aria-label="Remove Riley Example from Consultant"');
  });
});

describe("what the record works out", () => {
  it("names the clients whose teams a person is on in a semester", () => {
    expect(clientsOf(firm, fall, "me")).toEqual(["Northwind Bakery"]);
    expect(clientsOf(firm, "Spring 2026", "me")).toEqual(["Contoso Clinic"]);
    expect(clientsOf(firm, fall, "pat")).toEqual([]);
  });

  it("reads a team with its manager first, then a junior manager, then consultants", () => {
    const team = teamInOrder([
      { memberId: "a", name: "A", role: "consultant" },
      { memberId: "b", name: "B", role: "junior-pm" },
      { memberId: "c", name: "C", role: "pm" },
      { memberId: "d", name: "D", role: "consultant" },
    ]);
    expect(team.map((person) => person.memberId)).toEqual(["c", "b", "a", "d"]);
  });
});

describe("people who have no name yet", () => {
  it("are listed by their email to someone who is shown emails", () => {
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
            record("new", "Dana Kim", "dana@example.test"),
          ],
        }),
        saveAll: async () => 5,
        busy: false,
        startEditing: true,
      }),
    );
    // In a row: the email stands in for the placeholder, and a real name is left alone.
    // Each row's name opens that person's profile.
    expect(html).toContain('<a href="/people/pat" draggable="false">pat@example.test</a>');
    expect(html).toContain('<a href="/people/me" draggable="false">riley@example.test</a>');
    expect(html).toContain('<a href="/people/ana" draggable="false">Ana Ruiz</a>');
    expect(html).toContain('aria-label="Place pat@example.test"');
    // Someone with nothing yet this semester has their email under their name, so two people
    // with the same name can be told apart.
    expect(html).toContain("Not placed yet (1)");
    expect(html).toContain("Dana Kim</a><small>dana@example.test</small>");
    // Someone who is not shown emails still reads "Member".
    expect(editing()).not.toContain("@example.test");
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
