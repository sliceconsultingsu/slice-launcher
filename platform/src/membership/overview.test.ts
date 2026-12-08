import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppView, MemberDetails, View } from "./contracts";
import { semesters, skillsFrom } from "./editors";
import { monthFrom, OwnProfile, type Editing } from "./own-profile";
import {
  actionLine,
  activityByDay,
  DayBars,
  daysBetween,
  lastDays,
  Overview,
  SHOWN_ACTIVITY,
  SHOWN_APPS,
  Spark,
  timeSpent,
  totalTime,
  usageRows,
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
  files: false,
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
  it("has no row of numbers that only repeat what is under them", () => {
    const html = render();
    expect(html).not.toContain("stat-tile");
    expect(html).not.toContain("Apps you can open");
    expect(html).not.toContain("Apps you own");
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
    expect(actionLine({ action: "memberapp.files", targetId: "notes" }, shown)).toBe(
      "Changed whether Team notes is offered in Files",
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
    expect(html).toContain("<li>Started Team notes</li>");
    expect(html).toContain('dateTime="2026-11-30T15:00:00Z"');
  });

  const at = (id: string, when: string, action = "profile.update", targetId = "me") => ({
    id,
    at: when,
    action,
    targetId,
  });

  it("lists what was done a day at a time, each kind of thing once", () => {
    const items = [
      at("a", "2026-12-06T18:00:00Z"),
      at("b", "2026-12-06T17:30:00Z", "position.remove", "pat"),
      at("c", "2026-12-06T17:29:00Z", "position.assign", "pat"),
      at("d", "2026-12-06T17:00:00Z", "memberapp.create", "notes"),
      at("e", "2026-12-06T16:00:00Z"),
      at("f", "2026-12-06T15:30:00Z", "position.assign", "sam"),
      at("g", "2026-12-04T15:00:00Z"),
      at("h", "2026-12-04T14:00:00Z", "position.assign", "sam"),
    ];
    expect(activityByDay(items, view(apps))).toEqual([
      {
        day: "Dec 6",
        at: "2026-12-06T18:00:00Z",
        // The same thing is one line however far apart it was done, in the order first met.
        lines: [
          "Updated your profile, 2 times",
          "Changed positions, 3 times",
          "Started Team notes",
        ],
      },
      // One change to a position is said as what it was.
      {
        day: "Dec 4",
        at: "2026-12-04T15:00:00Z",
        lines: ["Updated your profile", "Assigned a position"],
      },
    ]);
    const html = render({ activity: { kind: "ready", items } });
    expect(html).toContain('<time class="field-note" dateTime="2026-12-06T18:00:00Z">Dec 6</time>');
    expect(html).toContain("<li>Changed positions, 3 times</li>");
    expect(html.match(/<li>Updated your profile/g)).toHaveLength(2);
    // What it was given is left as it was.
    expect(items).toHaveLength(8);
  });

  it("says the same thing done to several apps once, with every app's name", () => {
    const shown = view([...apps, made("list", "Shared list"), made("codes", "QR codes")]);
    const lines = (items: ReturnType<typeof at>[]) => activityByDay(items, shown)[0]!.lines;
    expect(
      lines([
        at("a", "2026-12-07T18:00:00Z", "memberapp.publish", "notes"),
        at("b", "2026-12-07T17:00:00Z", "memberapp.publish", "list"),
        at("c", "2026-12-07T16:00:00Z", "memberapp.publish", "notes"),
        at("d", "2026-12-07T15:00:00Z", "memberapp.publish", "codes"),
        at("e", "2026-12-07T14:00:00Z", "memberapp.create", "codes"),
      ]),
    ).toEqual(["Published versions of Team notes, Shared list, and QR codes", "Started QR codes"]);
    // To one app it is said as before, with how many times.
    expect(
      lines([
        at("a", "2026-12-07T18:00:00Z", "memberapp.publish", "notes"),
        at("b", "2026-12-07T17:00:00Z", "memberapp.publish", "notes"),
      ]),
    ).toEqual(["Published a version of Team notes, 2 times"]);
    // Apps that are gone have no name, so they are counted.
    expect(
      lines([
        at("a", "2026-12-07T18:00:00Z", "app.update", "notes"),
        at("b", "2026-12-07T17:00:00Z", "app.update", "gone-1"),
        at("c", "2026-12-07T16:00:00Z", "app.update", "gone-2"),
      ]),
    ).toEqual(["Changed the settings of Team notes and 2 apps that are gone"]);
    // Something done to different things with nothing to tell them apart is counted too.
    expect(
      lines([
        at("a", "2026-12-07T18:00:00Z", "member.update", "pat"),
        at("b", "2026-12-07T17:00:00Z", "member.update", "sam"),
      ]),
    ).toEqual(["Changed a member's access, 2 times"]);
  });

  it("leaves out the oldest day when it may be cut short, and folds away the earlier days", () => {
    const items = [
      at("a", "2026-12-07T18:00:00Z"),
      at("b", "2026-12-06T18:00:00Z"),
      at("c", "2026-12-05T18:00:00Z"),
    ];
    // As many as are ever sent: there may be more on the last day than arrived.
    expect(activityByDay(items, view(apps), 3).map((item) => item.day)).toEqual(["Dec 7", "Dec 6"]);
    expect(activityByDay(items, view(apps), 4)).toHaveLength(3);
    // One day is all there is to show, so it stays.
    expect(activityByDay(items.slice(0, 1), view(apps), 1)).toHaveLength(1);
    // More lines than fit are kept under Earlier, a whole day at a time.
    const many = Array.from({ length: SHOWN_ACTIVITY + 2 }, (_, day) =>
      at(`d${day}`, `2026-11-${String(28 - day).padStart(2, "0")}T12:00:00Z`),
    );
    const html = render({ activity: { kind: "ready", items: many } });
    expect(html).toContain("<summary>Earlier</summary>");
    expect(html.split("<summary>Earlier</summary>")[0]!.match(/<time /g)).toHaveLength(
      SHOWN_ACTIVITY,
    );
    expect(render({ activity: { kind: "ready", items } })).not.toContain("Earlier");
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
    // The manager is first and said to be one; a consultant is only named.
    expect(html).toContain('<a href="/people/pm">Pat Lee</a><small>Project manager</small>');
    expect(html).toContain('<a href="/people/me">Riley Example</a> (you)</span>');
    // Last semester's project is history.
    expect(html).not.toContain("<h3>Contoso Clinic</h3>");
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
    expect(totalTime(usage)).toBe("1 hr 30 min");
    expect(totalTime([usage[1]!])).toBe("Under 1 min");
  });

  it("names an app by what it is called now, and says so when it is gone", () => {
    const shown = view(apps);
    expect(usedAppName("notes", shown)).toBe("Team notes");
    expect(usedAppName("example", shown)).toBe("Example app");
    expect(usedAppName("deleted", shown)).toBe("An app that is gone");
  });

  it("lists apps by time, with every app that is gone on one line", () => {
    const more = [...usage, { appId: "deleted-too", opens: 1, seconds: 90, lastDay: "2026-11-10" }];
    expect(usageRows(more, view(apps))).toEqual([
      { key: "notes", name: "Team notes", opens: 3, seconds: 4800 },
      { key: "gone", name: "2 apps that are gone", opens: 3, seconds: 690 },
      { key: "example", name: "Example app", opens: 1, seconds: 20 },
    ]);
    expect(usageRows(usage, view(apps))[1]!.name).toBe("An app that is gone");
    expect(usageRows([], view(apps))).toEqual([]);
  });

  it("shows the total, a bar for each day and each app, and says who else is shown it", () => {
    const html = render({
      activity: {
        kind: "ready",
        items: [],
        usage,
        days: [
          { day: "2026-11-30", opens: 1, seconds: 20 },
          { day: "2026-12-01", opens: 3, seconds: 4800 },
        ],
      },
      today: "2026-12-07",
    });
    expect(html).toContain('<h2 id="overview-usage">Your app use</h2>');
    expect(html).toContain("<strong>1 hr 30 min</strong>");
    expect(html).toContain("6 uses across 3 apps");
    // The chart says in words what it shows, and each bar says its day.
    expect(html).toContain(
      'aria-label="Your time in apps on each of the last 30 days. The most was on Dec 1: 1 hr 20 min."',
    );
    expect(html.match(/<rect class="use-bar"/g)).toHaveLength(2);
    // Every day answers a pointer, with or without a bar. No day's numbers are shown until one
    // is pointed at.
    expect(html.match(/<rect class="use-hit"/g)).toHaveLength(30);
    expect(html).not.toContain("chart-tip");
    expect(html).toContain(
      'tabindex="0" aria-label="Your time in apps by day. The left and right arrow keys read each day."',
    );
    expect(html).toContain("<figcaption><span>Nov 8</span><span>Today</span></figcaption>");
    // Each app has a bar as long as its share of the longest.
    expect(html).toContain('<span class="use-name">Team notes</span>');
    expect(html).toContain('<i style="width:100%"></i>');
    expect(html).toContain("1 hr 20 min, 3 uses");
    expect(html).toContain("under a minute, 1 use");
    expect(html).toContain('<span class="use-name">An app that is gone</span>');
    // Each app's owners and editors are shown its use from the day that began, and no earlier.
    expect(html).toContain(
      "You see all of it. The owners and editors of an app, and Slice&#x27;s admins, see your use of that app, counted from December 8, 2026, and how often each of its screens was shown to everyone together.",
    );
    expect(html).not.toContain("Only you can see this.");
  });

  it("folds away the apps past the first few", () => {
    const many = Array.from({ length: SHOWN_APPS + 2 }, (_, at) => made(`app-${at}`, `App ${at}`));
    const html = renderToStaticMarkup(
      createElement(Overview, {
        view: view(many),
        activity: {
          kind: "ready",
          items: [],
          usage: many.map((app, at) => ({
            appId: app.id,
            opens: 1,
            seconds: 600 - at * 60,
            lastDay: "2026-12-01",
          })),
        },
        editHref: "#profile",
      }),
    );
    expect(html).toContain("<summary>2 more apps</summary>");
    expect(
      html.split("<summary>2 more apps</summary>")[0]!.match(/class="use-name"/g),
    ).toHaveLength(SHOWN_APPS);
  });

  it("counts days as app use is kept, in UTC", () => {
    expect(daysBetween("2026-11-29", "2026-12-01")).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
    ]);
    expect(daysBetween("2026-12-08", "2026-12-07")).toEqual([]);
    expect(lastDays("2026-12-07")).toHaveLength(30);
    expect(lastDays("2026-12-07")[0]).toBe("2026-11-08");
    expect(lastDays("2026-03-01", 2)).toEqual(["2026-02-28", "2026-03-01"]);
  });

  it("says so when there is none yet, while it loads and when it cannot be loaded", () => {
    expect(render()).toContain("Nothing in the last 30 days. Apps you open are counted here.");
    // Use with no day to put it on draws no chart: an empty one would say there was none.
    const undated = render({ activity: { kind: "ready", items: [], usage } });
    expect(undated).toContain("<strong>1 hr 30 min</strong>");
    expect(undated).not.toContain("use-days");
    // No total and no chart before there is anything to add up.
    expect(render()).not.toContain("use-total");
    expect(render()).not.toContain("<svg");
    const loading = render({ activity: { kind: "loading" } });
    expect(loading).toContain("Loading your app use…");
    expect(loading).not.toContain("use-total");
    expect(render({ activity: { kind: "error" } })).toContain("Your app use could not be loaded.");
  });
});

describe("the numbers shown over a chart", () => {
  const days = [
    { day: "2026-11-30", opens: 1, seconds: 20 },
    { day: "2026-12-01", opens: 3, seconds: 4800 },
  ];
  const bars = (startingAt: number | null) =>
    renderToStaticMarkup(createElement(DayBars, { days, today: "2026-12-07", startingAt }));

  it("gives a day's date, time and uses over that day, and marks its bar", () => {
    // Thirty days end on Dec 7, so Dec 1 is the 24th of them, counted from none.
    const html = bars(23);
    expect(html).toContain(
      '<span class="chart-tip" data-side="middle" style="left:78.33%" role="status"><strong>Tue, Dec 1</strong><span>1 hr 20 min · 3 uses</span></span>',
    );
    expect(html.match(/<g class="on">/g)).toHaveLength(1);
    expect(html).toContain('<g class="on"><rect class="use-hit" x="230"');
    expect(bars(22)).toContain("<strong>Mon, Nov 30</strong><span>under a minute · 1 use</span>");
  });

  it("says so for a day with no use, and stays inside the card at either end", () => {
    const first = bars(0);
    expect(first).toContain('data-side="start"');
    expect(first).toContain("<strong>Sun, Nov 8</strong><span>No app use</span>");
    expect(bars(29)).toContain('data-side="end"');
    expect(bars(29)).toContain("<strong>Mon, Dec 7</strong>");
  });

  it("gives the day and how many people over the small line for an owned app", () => {
    const trend = {
      appId: "notes",
      people: 4,
      opens: 8,
      byDay: [
        { day: "2026-12-09", people: 1 },
        { day: "2026-12-11", people: 4 },
      ],
    };
    const line = (startingAt: number | null) =>
      renderToStaticMarkup(
        createElement(Spark, { trend, from: "2026-12-08", today: "2026-12-12", startingAt }),
      );
    expect(line(null)).not.toContain("chart-tip");
    expect(line(null)).not.toContain("<circle");
    expect(line(3)).toContain("<strong>Dec 11</strong><span>4 people</span>");
    // The point it is about is marked on the line.
    expect(line(3)).toContain('<circle cx="53" cy="2" r="2.5">');
    expect(line(1)).toContain("<strong>Dec 9</strong><span>1 person</span>");
    expect(line(0)).toContain("<strong>Dec 8</strong><span>No one</span>");
  });
});

describe("how many people used the apps a person owns", () => {
  const trends = (people: number, byDay: { day: string; people: number }[] = []) => ({
    from: "2026-12-08",
    apps: [{ appId: "notes", people, opens: people * 2, byDay }],
  });
  const owned = (given: ReturnType<typeof trends> | undefined, today = "2026-12-12") =>
    render({ activity: { kind: "ready", items: [], trends: given }, today });

  it("says how many beside each app they own, with a line for the days", () => {
    const html = owned(
      trends(4, [
        { day: "2026-12-09", people: 1 },
        { day: "2026-12-11", people: 4 },
      ]),
    );
    expect(html).toContain('<span class="field-note">4 people</span>');
    // Five days from the first one counted: none, one, none, four, none.
    expect(html).toContain('aria-label="People each day since Dec 8: 4 at most."');
    expect(html).toContain('<polyline points="2.0,18.0 19.0,14.0 36.0,18.0 53.0,2.0 70.0,18.0">');
    expect(html).toContain(
      "How many people used each app you own in the last 30 days, counted from December 8, 2026. Who they were is under Manage on the app.",
    );
    expect(owned(trends(1))).toContain('<span class="field-note">1 person</span>');
  });

  it("says nobody yet without a line, and nothing at all where nothing was sent", () => {
    const none = owned(trends(0));
    expect(none).toContain('<span class="field-note">No one yet</span>');
    expect(none).not.toContain("<polyline");
    // One day is not a trend.
    expect(owned(trends(2, [{ day: "2026-12-08", people: 2 }]), "2026-12-08")).not.toContain(
      "<polyline",
    );
    const without = owned(undefined);
    expect(without).not.toContain("No one yet");
    expect(without).not.toContain("How many people used each app");
    // Once thirty days have passed, the day it began no longer needs saying.
    expect(owned({ ...trends(2), from: "2027-01-10" }, "2027-02-08")).toContain(
      "in the last 30 days. Who they were",
    );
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
