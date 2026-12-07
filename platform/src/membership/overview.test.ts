import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppView, MemberDetails, View } from "./contracts";
import { semesters, skillsFrom } from "./editors";
import { monthFrom, OwnProfile, type Editing } from "./own-profile";
import {
  actionLine,
  foldedActivity,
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
/** A profile with every part filled in. */
const whole: MemberDetails = {
  ...details,
  about: "I study finance and like messy data.",
  linkedin: "https://www.linkedin.com/in/riley-example",
  experience: [
    {
      title: "Research assistant",
      employer: "Example Lab",
      kind: "Research",
      startMonth: "2026-01",
      endMonth: "",
      city: "",
      summary: "",
      fromAi: true,
    },
    {
      title: "Summer analyst",
      employer: "Northwind Bank",
      kind: "Internship",
      startMonth: "2025-06",
      endMonth: "2025-08",
      city: "New York",
      summary: "Built a pricing model.",
    },
  ],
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
  it("counts the apps they can open and own and the projects they have been on", () => {
    expect(overviewStats(view(apps))).toEqual([
      { label: "Apps you can open", value: "3" },
      { label: "Apps you own", value: "1" },
      { label: "Projects you have been on", value: "0" },
    ]);
    expect(overviewStats(view()).map((stat) => stat.value)).toEqual(["0", "0", "0"]);
    // Four numbers in all: the fourth is the time in apps, once it has loaded.
    expect(render().match(/class="account-card stat-tile"/g)).toHaveLength(4);
  });

  it("opens with who the person is and what is left to add, without repeating the profile", () => {
    const some = render();
    expect(some).toContain('<h2 id="overview-you">Riley Example</h2>');
    expect(some).toContain("<p>Project manager</p>");
    expect(some).toContain('<strong aria-label="Your organization role">Member</strong>');
    expect(some).toContain("<span>On Slice OS since Jan 2026</span>");
    expect(some).toContain(
      "2 of 5 parts of your profile are filled in. Still to add: About, Experience, LinkedIn.",
    );
    expect(some).toContain('<a class="secondary-button" href="#profile">Finish your profile</a>');
    expect(some).toContain('<a class="secondary-button" href="/people/me">See your page</a>');
    // What they said about themselves is on the profile, one tab over.
    expect(some).not.toContain("About you");
    expect(some).not.toContain("+1 (315) 555-0100");
    const full = render({ view: view(apps, { details: whole }) });
    expect(full).toContain('<a class="secondary-button" href="#profile">Edit profile</a>');
    expect(full).not.toContain("Still to add");
    // A suspended member cannot change their profile, so nothing asks them to.
    expect(render({ view: view(apps, { status: "suspended" }) })).not.toContain("Still to add");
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

  it("says once what was done several times running on one day", () => {
    const at = (id: string, when: string, action = "profile.update", targetId = "me") => ({
      id,
      at: when,
      action,
      targetId,
    });
    const items = [
      at("a", "2026-12-06T18:00:00Z"),
      at("b", "2026-12-06T17:30:00Z"),
      at("c", "2026-12-06T17:00:00Z"),
      at("d", "2026-12-06T16:00:00Z", "memberapp.create", "notes"),
      at("e", "2026-12-06T15:00:00Z"),
      at("f", "2026-12-04T15:00:00Z"),
    ];
    expect(foldedActivity(items).map((line) => [line.id, line.times])).toEqual([
      ["a", 3],
      ["d", 1],
      ["e", 1],
      ["f", 1],
    ]);
    const html = render({ activity: { kind: "ready", items } });
    expect(html).toContain("<span>Updated your profile, 3 times</span>");
    expect(html).toContain("<span>Started Team notes</span>");
    expect(html.match(/<span>Updated your profile<\/span>/g)).toHaveLength(2);
    // What it was given is left as it was.
    expect(items).toHaveLength(6);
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
    expect(html).toContain("<p>DEI Chair, Executive Council</p>");
    expect(html).not.toContain("<p>Project manager</p>");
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

  it("adds up how long apps were used", () => {
    expect(usageStats(usage)).toEqual([
      { label: "Time in apps, last 30 days", value: "1 hr 30 min" },
    ]);
    expect(usageStats([])[0].value).toBe("0 min");
    expect(usageStats([usage[1]])[0].value).toBe("under 1 min");
    // Not shown as nought before it is known.
    expect(usageStats(null)[0].value).toBe("–");
  });

  it("names an app by what it is called now, and says so when it is gone", () => {
    const shown = view(apps);
    expect(usedAppName("notes", shown)).toBe("Team notes");
    expect(usedAppName("example", shown)).toBe("Example app");
    expect(usedAppName("deleted", shown)).toBe("An app that is gone");
  });

  it("lists each app with how often and how long, and says who else is shown it", () => {
    const html = render({ activity: { kind: "ready", items: [], usage } });
    expect(html).toContain('<h2 id="overview-usage">Your app use</h2>');
    expect(html).toContain("<span>Team notes</span>");
    expect(html).toContain("Used 3 times, 1 hr 20 min");
    expect(html).toContain("Used once, under a minute");
    // Each app's owners and editors are shown its use from the day that began, and no earlier.
    expect(html).toContain(
      "You see all of it. The owners and editors of an app, and Slice&#x27;s admins, see your use of that app, counted from December 8, 2026, and how often each of its screens was shown to everyone together.",
    );
    expect(html).not.toContain("Only you can see this.");
    expect(html).toContain("<dt>Time in apps, last 30 days</dt><dd>1 hr 30 min</dd>");
  });

  it("says so when there is none yet, while it loads and when it cannot be loaded", () => {
    expect(render()).toContain("Nothing in the last 30 days. Apps you open are counted here.");
    expect(render()).toContain("<dt>Time in apps, last 30 days</dt><dd>0 min</dd>");
    const loading = render({ activity: { kind: "loading" } });
    expect(loading).toContain("Loading your app use…");
    // The number is not shown as nought before it is known.
    expect(loading).toContain("<dt>Time in apps, last 30 days</dt><dd>–</dd>");
    expect(render({ activity: { kind: "error" } })).toContain("Your app use could not be loaded.");
  });
});

describe("a person's own profile", () => {
  const profile = (me: Partial<View["me"]> = {}, startAt: Editing = null) =>
    renderToStaticMarkup(
      createElement(OwnProfile, {
        view: view([], me),
        saveAll: async () => 1,
        busy: false,
        problem: "",
        onPhoto: () => {},
        thisYear: 2026,
        startAt,
      }),
    );

  it("is a card for each part, each with a round button that opens it", () => {
    const html = profile({ details: whole });
    for (const heading of ["About", "Experience", "Studies", "Good at", "How to reach you"])
      expect(html).toContain(`>${heading}</h2>`);
    for (const label of [
      "Edit name and role",
      "Edit about",
      "Add experience",
      "Edit Summer analyst at Northwind Bank",
      "Edit studies",
      "Edit what you are good at",
      "Edit how to reach you",
    ])
      expect(html).toContain(`aria-label="${label}"`);
    expect(html).toContain('<p class="fact-words">I study finance and like messy data.</p>');
    expect(html).toContain("<h3>Summer analyst</h3>");
    expect(html).toContain("Jun 2025 to Aug 2025 · New York");
    expect(html).toContain("Jan 2026 to now");
    // The one their AI added asks to be checked.
    expect(html.match(/Your AI added this\./g)).toHaveLength(1);
    expect(html).toContain("<li>Excel</li><li>SQL</li>");
    expect(html).toContain("<dt>Phone</dt><dd>+1 (315) 555-0100</dd>");
    expect(html).toContain(
      '<a href="https://www.linkedin.com/in/riley-example" target="_blank" rel="noreferrer">linkedin.com/in/riley-example</a>',
    );
    expect(html).toContain("5 of 5 parts filled in.");
    expect(html).toContain("Joined Slice in Fall 2025");
    expect(html).toContain('<a href="/people/me">See your page</a>');
    expect(html).toContain("except your phone number");
    // Nothing is open until a button is pressed.
    expect(html).not.toContain("<dialog");
  });

  it("says what is missing on an empty profile and offers to add each part", () => {
    const html = profile();
    expect(html).toContain(
      "0 of 5 parts filled in. Still to add: About, Experience, Studies, Good at, LinkedIn.",
    );
    for (const label of ["Add about", "Add experience", "Add studies", "Add what you are good at"])
      expect(html).toContain(`aria-label="${label}"`);
    expect(html).toContain('<dt>LinkedIn</dt><dd class="about-blank">Not added</dd>');
    expect(html).toContain("ask your connected AI to add them from your resume");
  });

  it("leaves a suspended member nothing to change", () => {
    const html = profile({ status: "suspended", details: whole });
    expect(html).toContain("<h3>Summer analyst</h3>");
    expect(html).not.toContain("round-button");
  });

  it("asks for the name, the role and the semester they joined in one pop-up", () => {
    const html = profile({ details }, { part: "identity" });
    expect(html).toContain('<h2 id="app-dialog-title">Name and role</h2>');
    expect(html).toContain('name="name"');
    expect(html).toContain('name="title"');
    expect(html).toContain(">Role<");
    expect(html).toContain('<option selected="">Fall 2025</option>');
    // The other parts are not in this pop-up.
    expect(html).not.toContain('name="phone"');
  });

  it("shows an assigned position as the role, and keeps what the person wrote before", () => {
    const html = profile(
      { title: "Analyst", positions: [{ semester: "Fall 2026", position: "pm", office: "" }] },
      { part: "identity" },
    );
    expect(html).toContain(
      '<input readOnly="" aria-describedby="role-note" value="Project Manager"/>',
    );
    expect(html).toContain('<input type="hidden" name="title" value="Analyst"/>');
    expect(html).toContain("Your position for Fall 2026, assigned by a Slice admin.");
    // A position for another semester leaves the role theirs to write.
    expect(
      profile(
        { positions: [{ semester: "Spring 2026", position: "pm", office: "" }] },
        { part: "identity" },
      ),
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
    const joined = profile({}, { part: "identity" });
    expect(joined).toContain("<option>Spring 2020</option>");
    expect(joined).not.toContain("2027");
    const studies = profile({ details }, { part: "studies" });
    expect(studies).toContain("<option>Fall 2032</option>");
    expect(studies).not.toContain("2033");
    expect(studies).toContain('<option selected="">Junior</option>');
    expect(studies).toContain('value="Syracuse University"');
    // A semester saved long ago can still be kept.
    expect(
      profile({ details: { ...details, joinedSemester: "Fall 2012" } }, { part: "identity" }),
    ).toContain('<option selected="">Fall 2012</option>');
  });

  it("says who is shown the phone number and the LinkedIn address where they are typed", () => {
    const html = profile({ details: whole }, { part: "reach" });
    expect(html).toContain('type="tel"');
    expect(html).toContain('value="+1 (315) 555-0100"');
    expect(html).toContain("Shown only to you and Slice admins.");
    expect(html).toContain('value="https://www.linkedin.com/in/riley-example"');
    expect(html).toContain("Members who can see your profile are shown this.");
    expect(profile({ details: whole }, { part: "skills" })).toContain('value="Excel, SQL"');
    expect(profile({ details: whole }, { part: "about" })).toContain(
      "I study finance and like messy data.</textarea>",
    );
  });

  it("opens one job to change or remove, and a blank one to add", () => {
    // The newest job is first: the research role, which their AI added.
    const first = profile({ details: whole }, { part: "experience", at: 0 });
    expect(first).toContain('<h2 id="app-dialog-title">Edit experience</h2>');
    expect(first).toContain('value="Research assistant"');
    expect(first).toContain("Your AI added this. Check it, change what is wrong and save.");
    expect(first).toContain('<option value="01" selected="">January</option>');
    expect(first).toContain('<option value="" selected="">Still there</option>');
    expect(first).toContain(">Remove</button>");
    const second = profile({ details: whole }, { part: "experience", at: 1 });
    expect(second).toContain('<option value="08" selected="">August</option>');
    expect(second).toContain('<option selected="">Internship</option>');
    const blank = profile({ details: whole }, { part: "experience", at: "new" });
    expect(blank).toContain('<h2 id="app-dialog-title">Add experience</h2>');
    expect(blank).not.toContain(">Remove</button>");
    // Next year is offered, for an internship already accepted.
    expect(blank).toContain("<option>2027</option>");
  });

  it("reads a month from its two lists, and none when either is blank", () => {
    const form = new FormData();
    form.set("startMonth", "06");
    form.set("startYear", "2025");
    form.set("endMonth", "");
    form.set("endYear", "2025");
    expect(monthFrom(form, "start")).toBe("2025-06");
    expect(monthFrom(form, "end")).toBe("");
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
