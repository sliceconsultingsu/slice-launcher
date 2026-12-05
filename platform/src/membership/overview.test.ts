import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppView, MemberDetails, View } from "./contracts";
import { ProfileEditor, semesters, skillsFrom } from "./editors";
import {
  aboutRows,
  actionLine,
  Overview,
  overviewStats,
  timeSpent,
  usageStats,
  usedAppName,
} from "./overview";

const details: MemberDetails = {
  phone: "+1 (315) 555-0100",
  university: "Syracuse University",
  school: "Whitman",
  major: "Finance",
  year: "Junior",
  joinedSemester: "Fall 2025",
  graduationSemester: "Spring 2027",
  skills: ["Excel", "SQL"],
};
const told = (id: string, extra: Partial<AppView> = {}): AppView => ({
  id,
  canOpen: true,
  canManage: false,
  canEdit: false,
  role: "viewer",
  visibility: "private",
  managers: [],
  owners: [],
  ...extra,
});
const made = (id: string, name: string, extra: Partial<AppView> = {}): AppView =>
  told(id, {
    canManage: true,
    canEdit: true,
    role: "owner",
    member: {
      name,
      description: "",
      live: true,
      manage: {
        powers: [],
        liveVersion: 1,
        preview: null,
        latest: 1,
        publicApproved: false,
        publicRequestedBy: null,
        brief: null,
        tools: null,
      },
    },
    ...extra,
  });
const view = (apps: AppView[] = [], me: Partial<View["me"]> = {}): View => ({
  revision: 3,
  organization: "Slice Consulting",
  firm: { semester: "Fall 2026", positions: [], projects: [] },
  me: {
    id: "me",
    email: "riley@example.test",
    name: "Riley Example",
    title: "Project manager",
    status: "active",
    levelId: "member",
    allow: [],
    deny: [],
    owner: false,
    joinedAt: "2026-01-15T12:00:00Z",
    signedIn: true,
    ...me,
  },
  permissions: [],
  members: [],
  levels: [],
  catalog: [],
  apps,
  appHost: "slice.example",
});
const apps = [
  told("example", { role: null, visibility: "public" }),
  made("notes", "Team notes"),
  made("shared", "Field notes", { canManage: false, canEdit: false, role: "viewer" }),
];
const render = (props: Partial<Parameters<typeof Overview>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(Overview, {
      view: view(apps, { details }),
      activity: { kind: "ready", items: [] },
      editHref: "#profile",
      ...props,
    }),
  );

describe("a person's overview", () => {
  it("counts the apps they can open, own and were given, and says when they joined", () => {
    expect(overviewStats(view(apps))).toEqual([
      { label: "Apps you can open", value: "3" },
      { label: "Apps you own", value: "1" },
      { label: "Shared with you", value: "1" },
      { label: "Projects you have been on", value: "0" },
      { label: "Member since", value: "Jan 2026" },
    ]);
    expect(
      overviewStats(view())
        .map((stat) => stat.value)
        .slice(0, 3),
    ).toEqual(["0", "0", "0"]);
  });

  it("lists what they said about themselves, and marks what they have not", () => {
    expect(aboutRows(view([], { details }).me)).toContainEqual({
      label: "Skills",
      value: "Excel, SQL",
    });
    expect(
      aboutRows(view().me)
        .filter((row) => !row.value)
        .map((row) => row.label),
    ).toEqual([
      "Phone",
      "University",
      "School",
      "Major",
      "Year",
      "Joined the firm",
      "Graduates",
      "Skills",
    ]);
    const empty = render({ view: view(apps) });
    expect(empty).toContain('<dd class="about-blank">Not added</dd>');
    expect(empty).toContain('<a class="secondary-button" href="#profile">Add your details</a>');
    const full = render();
    expect(full).toContain("<dd>+1 (315) 555-0100</dd>");
    expect(full).toContain('<a class="secondary-button" href="#profile">Edit profile</a>');
    expect(full).toContain("Only you and Slice admins can see your phone, studies and skills.");
  });

  it("links the apps they own, saying where each stands, and says so when there are none", () => {
    const html = render();
    expect(html).toContain('<a href="/build/notes">Team notes</a>');
    expect(html).not.toContain("Field notes</a>");
    expect(render({ view: view([apps[0]]) })).toContain("You do not own an app yet.");
  });

  it("puts their own actions in words, naming the app when it is still there", () => {
    const shown = view(apps);
    expect(actionLine({ action: "memberapp.publish", targetId: "notes" }, shown)).toBe(
      "Published a version of Team notes",
    );
    expect(actionLine({ action: "app.update", targetId: "example" }, shown)).toBe(
      "Changed the settings of Example app",
    );
    expect(actionLine({ action: "memberapp.live", targetId: "gone" }, shown)).toBe(
      "Changed what is live for an app",
    );
    expect(actionLine({ action: "profile.update", targetId: "me" }, shown)).toBe(
      "Updated your profile",
    );
    // An action nobody has written words for is still shown, as it was recorded.
    expect(actionLine({ action: "something.new", targetId: "x" }, shown)).toBe("something new");
    const html = render({
      activity: {
        kind: "ready",
        items: [
          { id: "a", at: "2026-11-30T15:00:00Z", action: "memberapp.create", targetId: "notes" },
        ],
      },
    });
    expect(html).toContain("<span>Started Team notes</span>");
    expect(html).toContain('dateTime="2026-11-30T15:00:00Z"');
  });

  it("says what is happening while the activity loads, when it fails and when there is none", () => {
    expect(render({ activity: { kind: "loading" } })).toContain(
      '<p role="status">Loading your activity…</p>',
    );
    expect(render({ activity: { kind: "error" } })).toContain("could not be loaded");
    expect(render()).toContain("Nothing yet.");
  });
});

describe("this semester on the overview", () => {
  const assigned = (): View => {
    const base = view(apps, {
      positions: [
        { semester: "Fall 2026", position: "council", office: "DEI Chair" },
        { semester: "Spring 2026", position: "consultant", office: "" },
      ],
    });
    return {
      ...base,
      firm: {
        semester: "Fall 2026",
        positions: [],
        projects: [
          {
            id: "p1",
            client: "Northwind Bakery",
            semester: "Fall 2026",
            team: [
              { memberId: "pm", name: "Pat Lee", role: "pm" },
              { memberId: "me", name: "Riley Example", role: "consultant" },
            ],
          },
          {
            id: "p0",
            client: "Contoso Clinic",
            semester: "Spring 2026",
            team: [{ memberId: "me", name: "Riley Example", role: "consultant" }],
          },
        ],
      },
    };
  };

  it("shows the position Slice assigned and the team the person is on", () => {
    const html = render({
      view: assigned(),
      rosterHref: "/organization#positions-and-projects",
    });
    expect(html).toContain('<h2 id="overview-semester">Fall 2026 at Slice</h2>');
    expect(html).toContain("<dt>Position</dt><dd>DEI Chair, Executive Council</dd>");
    expect(html).toContain("<h3>Northwind Bakery</h3>");
    expect(html).toContain('<span><a href="/people/pm">Pat Lee</a></span>');
    expect(html).toContain('<span><a href="/people/me">Riley Example</a> (you)</span>');
    // Last semester's project is history, and is counted.
    expect(html).not.toContain("<h3>Contoso Clinic</h3>");
    expect(overviewStats(assigned())).toContainEqual({
      label: "Projects you have been on",
      value: "2",
    });
    // Everyone's positions and teams are on the Organization page, for someone shown them.
    expect(html).toContain(
      '<a class="secondary-button" href="/organization#positions-and-projects">See all positions and projects</a>',
    );
    expect(render({ view: assigned() })).not.toContain("See all positions and projects");
    // The person's own details are changed further down the same page.
    expect(html).toMatch(/<a class="secondary-button" href="#profile">[^<]+<\/a>/);
    // Their role is the assigned position, not what they once wrote.
    expect(aboutRows(assigned().me, "Fall 2026")[0]).toEqual({
      label: "Role",
      value: "DEI Chair, Executive Council",
    });
    expect(aboutRows(assigned().me, "Spring 2027")[0].value).toBe("Project manager");
  });

  it("says so when nothing is assigned, and offers the full list only to someone shown it", () => {
    const html = render();
    expect(html).toContain('<dd class="about-blank">Not assigned</dd>');
    expect(html).toContain("You are not on a project team for Fall 2026.");
    expect(html).not.toContain("See all positions and projects");
  });
});

describe("a person's own use of apps on the overview", () => {
  const usage = [
    { appId: "notes", opens: 3, seconds: 4800, lastDay: "2026-12-01" },
    { appId: "example", opens: 1, seconds: 20, lastDay: "2026-11-30" },
    { appId: "deleted", opens: 2, seconds: 600, lastDay: "2026-11-12" },
  ];

  it("says a length of time the way a person would", () => {
    expect(timeSpent(0)).toBe("under a minute");
    expect(timeSpent(59)).toBe("under a minute");
    expect(timeSpent(60)).toBe("1 min");
    expect(timeSpent(3599)).toBe("59 min");
    expect(timeSpent(3600)).toBe("1 hr");
    expect(timeSpent(4800)).toBe("1 hr 20 min");
  });

  it("adds up how many apps were used and for how long", () => {
    expect(usageStats(usage)).toEqual([
      { label: "Apps used, last 30 days", value: "3" },
      { label: "Time in apps, last 30 days", value: "1 hr 30 min" },
    ]);
    expect(usageStats([]).map((stat) => stat.value)).toEqual(["0", "0 min"]);
    expect(usageStats([usage[1]])[1].value).toBe("under 1 min");
  });

  it("names an app by what it is called now, and says so when it is gone", () => {
    const shown = view(apps);
    expect(usedAppName("notes", shown)).toBe("Team notes");
    expect(usedAppName("example", shown)).toBe("Example app");
    expect(usedAppName("deleted", shown)).toBe("An app that is gone");
  });

  it("lists each app with how often and how long, and says only the person sees it", () => {
    const html = render({ activity: { kind: "ready", items: [], usage } });
    expect(html).toContain('<h2 id="overview-usage">Your app use</h2>');
    expect(html).toContain("<span>Team notes</span>");
    expect(html).toContain("Used 3 times, 1 hr 20 min");
    expect(html).toContain("Used once, under a minute");
    expect(html).toContain("Only you can see this.");
    expect(html).toContain("<dt>Time in apps, last 30 days</dt><dd>1 hr 30 min</dd>");
  });

  it("says so when there is none yet, while it loads and when it cannot be loaded", () => {
    expect(render()).toContain("Nothing in the last 30 days. Apps you open are counted here.");
    expect(render()).toContain("<dt>Apps used, last 30 days</dt><dd>0</dd>");
    const loading = render({ activity: { kind: "loading" } });
    expect(loading).toContain("Loading your app use…");
    // The numbers are not shown as nought before they are known.
    expect(loading).not.toContain("Apps used, last 30 days");
    expect(render({ activity: { kind: "error" } })).toContain("Your app use could not be loaded.");
  });
});

describe("the profile form", () => {
  const form = (me: Partial<View["me"]> = {}) =>
    renderToStaticMarkup(
      createElement(ProfileEditor, {
        view: view([], me),
        save: async () => {},
        busy: false,
        thisYear: 2026,
      }),
    );

  it("asks for a role, contact, studies and skills, in groups", () => {
    const html = form({ details });
    for (const heading of ["About you", "At Slice", "Studies", "Skills"])
      expect(html).toContain(`<h3>${heading}</h3>`);
    expect(html).toContain('name="title"');
    expect(html).toContain(">Role<");
    expect(html).not.toContain("Job title");
    expect(html).toContain('type="tel"');
    expect(html).toContain('value="+1 (315) 555-0100"');
    expect(html).toContain('value="Excel, SQL"');
    expect(html).toContain('<option selected="">Junior</option>');
    expect(html).toContain('<option selected="">Fall 2025</option>');
    expect(html).toContain("shown only to you and Slice admins");
  });

  it("shows an assigned position as the role, and keeps what the person wrote before", () => {
    const html = form({
      title: "Analyst",
      positions: [{ semester: "Fall 2026", position: "pm", office: "" }],
    });
    expect(html).toContain(
      '<input readOnly="" aria-describedby="role-note" value="Project Manager"/>',
    );
    expect(html).toContain('<input type="hidden" name="title" value="Analyst"/>');
    expect(html).toContain("Your position for Fall 2026, assigned by a Slice admin.");
    // A position for another semester leaves the role theirs to write.
    expect(
      form({ positions: [{ semester: "Spring 2026", position: "pm", office: "" }] }),
    ).toContain('aria-describedby="role-note" name="title" value="Project manager"');
  });

  it("offers recent semesters to have joined in and coming ones to graduate in", () => {
    expect(semesters(2025, 2026)).toEqual([
      "Spring 2025",
      "Summer 2025",
      "Fall 2025",
      "Spring 2026",
      "Summer 2026",
      "Fall 2026",
    ]);
    const html = form();
    expect(html).toContain("<option>Spring 2020</option>");
    expect(html).toContain("<option>Fall 2032</option>");
    expect(html).not.toContain("2033");
    // A semester saved long ago can still be kept.
    expect(form({ details: { ...details, joinedSemester: "Fall 2012" } })).toContain(
      '<option selected="">Fall 2012</option>',
    );
  });

  it("reads skills typed with commas between them", () => {
    expect(skillsFrom(" Excel,SQL , , market research ")).toEqual([
      "Excel",
      "SQL",
      "market research",
    ]);
    expect(skillsFrom("")).toEqual([]);
  });
});
