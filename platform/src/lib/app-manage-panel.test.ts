import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppView } from "../membership/contracts";
import { AppManage, behindRows, dayName, timeUsed, useNumbers } from "./app-manage-panel";
import type { MemberAppInfo } from "./member-about-view";

const told = (manage: Partial<{ liveVersion: number | null; preview: number | null }> = {}) =>
  ({
    id: "notes",
    member: {
      name: "Team notes",
      description: "Notes the team shares.",
      live: true,
      manage: { liveVersion: 2, preview: null, latest: 2, ...manage },
    },
  }) as unknown as AppView;
const use: NonNullable<MemberAppInfo["use"]> = {
  days: 30,
  from: "2026-12-08",
  people: [
    { id: "max", name: "Max Example", opens: 4, seconds: 4200, lastDay: "2026-12-10" },
    { id: "ana", name: "Ana Example", opens: 1, seconds: 40, lastDay: "2026-12-09" },
  ],
  byDay: [
    { day: "2026-12-09", people: 2, opens: 3, seconds: 1240 },
    { day: "2026-12-10", people: 1, opens: 2, seconds: 3000 },
  ],
};
const sharing: NonNullable<MemberAppInfo["sharing"]> = {
  visibility: "private",
  people: [
    { id: "ana", name: "Ana Example", role: "owner" },
    { id: "max", name: "Max Example", role: "editor" },
    { id: "lee", name: "Lee Example", role: "viewer" },
  ],
};
const info: MemberAppInfo = {
  guide: "# Team notes",
  versions: [
    { version: 2, at: "2026-12-09T12:00:00.000Z", by: "Max Example", byHand: true },
    { version: 1, at: "2026-12-08T12:00:00.000Z", by: "Ana Example" },
  ],
  sharing,
  use,
};
const shown = (
  given: MemberAppInfo = info,
  props: { onShare?: () => void; onHistory?: () => void } = {},
  app = told(),
) => renderToStaticMarkup(createElement(AppManage, { told: app, info: given, ...props }));

describe("saying a length of time and a day", () => {
  it("says time the way a person would", () => {
    expect(timeUsed(0)).toBe("0 min");
    expect(timeUsed(40)).toBe("under a minute");
    expect(timeUsed(60)).toBe("1 min");
    expect(timeUsed(2700)).toBe("45 min");
    expect(timeUsed(3600)).toBe("1 hr");
    expect(timeUsed(4800)).toBe("1 hr 20 min");
  });

  it("names a day by its month", () => {
    expect(dayName("2026-12-08")).toBe("Dec 8");
    expect(dayName("2027-01-31")).toBe("Jan 31");
  });
});

describe("an app's analytics, for the people who run it", () => {
  it("adds up who used the app, how often, for how long and when last", () => {
    expect(useNumbers(use)).toEqual([
      { label: "People who used it", value: "2" },
      { label: "Uses", value: "5" },
      { label: "Time in the app", value: "1 hr 10 min" },
      { label: "Last used", value: "Dec 10" },
    ]);
    expect(useNumbers({ ...use, people: [], byDay: [] }).map((stat) => stat.value)).toEqual([
      "0",
      "0",
      "0 min",
      "Not yet",
    ]);
  });

  it("lists the latest day first and each person with a link to their page", () => {
    const html = shown();
    expect(html).toContain('<h3 id="manage-use">Analytics</h3>');
    expect(html.indexOf("Dec 10</span>")).toBeLessThan(html.indexOf("Dec 9</span>"));
    expect(html).toContain("2 people, 3 uses, 20 min");
    expect(html).toContain("1 person, 2 uses, 50 min");
    // The longest day fills the bar; the bar is a picture of what the words beside it say.
    expect(html).toContain('<span class="manage-bar" aria-hidden="true"><span style="width:100%">');
    expect(html).toContain('<span style="width:41%">');
    expect(html).toContain(
      '<a href="/people/max">Max Example</a><span class="field-note">4 uses, 1 hr 10 min, last on Dec 10</span>',
    );
    expect(html).toContain("1 use, under a minute, last on Dec 9");
    // It says what is counted and who is shown it.
    expect(html).toContain("The last 30 days, counted from Dec 8.");
    expect(html).toContain(
      "Only this app&#x27;s owners and editors, and Slice&#x27;s admins, are shown this.",
    );
  });

  it("lists each screen and each thing the app counts, as totals and never by person", () => {
    const html = shown({
      ...info,
      use: {
        ...use,
        screens: [
          { name: "home", label: "Home", times: 9, people: 2 },
          { name: "team-tasks", label: "Team tasks", times: 1, people: 1 },
        ],
        events: [{ name: "task_closed", label: "Tasks closed", times: 3, people: 2 }],
      },
    });
    expect(html).toContain(
      '<h4>By screen</h4><ul class="overview-list"><li><span>Home</span><span class="field-note">9 times, 2 people</span></li>',
    );
    expect(html).toContain(
      '<span>Team tasks</span><span class="field-note">1 time, 1 person</span>',
    );
    expect(html).toContain(
      '<h4>What people did</h4><ul class="overview-list"><li><span>Tasks closed</span><span class="field-note">3 times, 2 people</span></li>',
    );
    expect(html).toContain(
      "Screens, and what the app counts for itself, are totals: they say how many people, not who.",
    );
    // An app with no screens of its own to count, or that counts nothing, has neither list.
    const without = shown();
    expect(without).not.toContain("By screen");
    expect(without).not.toContain("What people did");
    expect(shown({ ...info, use: { ...use, screens: [], events: [] } })).not.toContain("By screen");
  });

  it("says so when nobody has used the app yet", () => {
    const html = shown({ ...info, use: { ...use, people: [], byDay: [] } });
    expect(html).toContain("Nobody has used this app since Dec 8.");
    expect(html).not.toContain("By person");
  });

  it("shows at most the latest two weeks day by day", () => {
    const byDay = Array.from({ length: 20 }, (_, at) => ({
      day: `2026-12-${String(at + 8).padStart(2, "0")}`,
      people: 1,
      opens: 1,
      seconds: 60,
    }));
    const html = shown({ ...info, use: { ...use, byDay } });
    expect(html.match(/class="manage-day"/g)).toHaveLength(14);
    expect(html).not.toContain(">Dec 13</span>");
    expect(html).toContain(">Dec 14</span>");
  });

  it("leaves analytics out where the server sent none, as for a skill", () => {
    const html = shown({ ...info, use: undefined });
    expect(html).not.toContain("Analytics");
    expect(html).toContain("Who can open it");
  });
});

describe("who an app is shared with, for the people who run it", () => {
  it("names each person with what they are, and lets an owner change it", () => {
    const html = shown(info, { onShare: () => {} });
    expect(html).toContain("Private: only the people named here, and Slice&#x27;s admins");
    expect(html).toContain('<a href="/people/ana">Ana Example</a><span class="field-note">Owner');
    expect(html).toContain('<a href="/people/max">Max Example</a><span class="field-note">Editor');
    expect(html).toContain('<a href="/people/lee">Lee Example</a><span class="field-note">Viewer');
    expect(html).toContain(">Change who can open it</button>");
    expect(html).not.toContain("Only an owner can change");
  });

  it("shows an editor the same list with no way to change it", () => {
    const html = shown();
    expect(html).toContain("Lee Example");
    expect(html).not.toContain("Change who can open it");
    expect(html).toContain("Only an owner can change who the app is shared with.");
  });

  it("says a public app is open to every active member, and when nobody is named", () => {
    const html = shown({ ...info, sharing: { visibility: "public", people: [] } });
    expect(html).toContain("Public: every active member can open this app.");
    expect(html).toContain("Nobody is named on this app yet.");
  });
});

describe("what is going on behind an app", () => {
  it("says what is live, who last changed it and how, and what the app can do", () => {
    expect(
      behindRows(told({ preview: 3 }), {
        ...info,
        tools: { list: [{ name: "add_note", description: "x" }] },
        history: { details: "offered" },
        model: { allowed: false },
        open: { allowed: false, on: true },
      } as MemberAppInfo),
    ).toEqual([
      { label: "Live for everyone", value: "Version 2" },
      { label: "Preview, for owners and editors", value: "Version 3" },
      { label: "Last change", value: "Version 2, saved by hand by Max Example on Dec 9, 2026" },
      { label: "Tools for a member's AI", value: "1 tool" },
      { label: "People's details from Slice's history", value: "Told what people offered" },
      { label: "Outside model", value: "Not allowed" },
      { label: "Open pages", value: "Members only" },
    ]);
  });

  it("says when people outside Slice can open the app's pages", () => {
    const row = (open: MemberAppInfo["open"]) =>
      behindRows(told(), { ...info, open } as MemberAppInfo).find(
        (item) => item.label === "Open pages",
      )?.value;
    expect(row({ allowed: true, on: true })).toBe("Open to anyone");
    expect(row({ allowed: false, on: true })).toBe("Members only");
    // A skill has no pages, so the server says nothing and no row is shown.
    expect(row(undefined)).toBeUndefined();
  });

  it("says whether the app keeps data on Slice OS, where the server said", () => {
    const row = (server: boolean | undefined) =>
      behindRows(told(), { ...info, server } as MemberAppInfo).find(
        (item) => item.label === "Data kept on Slice OS",
      )?.value;
    expect(row(true)).toBe("Yes, in a database of the app's own");
    expect(row(false)).toBe("None");
    expect(row(undefined)).toBeUndefined();
  });

  it("says so when nothing is live, and names an AI's version as one", () => {
    const rows = behindRows(told({ liveVersion: null }), {
      guide: "",
      versions: [{ version: 1, at: "2026-12-08T12:00:00.000Z", by: "Ana Example" }],
      tools: { list: [{}, {}] },
      history: { details: "all" },
      model: { allowed: true },
    } as unknown as MemberAppInfo);
    expect(rows.map((row) => row.value)).toEqual([
      "Nothing is live",
      "Version 1, published by the AI of Ana Example on Dec 8, 2026",
      "2 tools",
      "Told all of them",
      "Allowed",
    ]);
    expect(
      behindRows(told(), { guide: "", history: { details: null } } as MemberAppInfo).map(
        (row) => row.value,
      ),
    ).toEqual(["Version 2", "None", "Not told any"]);
  });

  it("leads on to every version when there is a way to", () => {
    expect(shown(info, { onHistory: () => {} })).toContain(">See every version</button>");
    expect(shown()).not.toContain("See every version");
    expect(shown()).toContain('<h3 id="manage-behind">Behind the scenes</h3>');
  });
});
