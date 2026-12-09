import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { screenShown, track } from "./count";
import { ask, listAddress, withEntry, withoutEntry, type Entry } from "./data";
import { fileAsked, sendFile } from "./file";
import { Frame, linksFor, screenAt, sectionsFor } from "./frame";
import {
  Badge,
  Button,
  Dialog,
  Empty,
  Field,
  Link,
  Notice,
  Page,
  Person,
  Row,
  Rows,
  Section,
  Select,
  Tabs,
  TextArea,
} from "./index";
import { ICONS } from "./names";
import { OPEN_FOOT, OpenApp, openScreenFor } from "./open";
import { jobDates, Profile, ProfileCards, type PersonProfile } from "./profile";
import { App, screenFor } from "./start";

const html = (node: ReactNode) => renderToStaticMarkup(node);

describe("the kit's components", () => {
  it("draws a screen with its title, and its parts on cards", () => {
    expect(
      html(
        createElement(
          Page,
          { title: "Tasks" },
          createElement(Section, { title: "Open" }, createElement("p", null, "None.")),
        ),
      ),
    ).toBe(
      '<main class="kit-page"><h1>Tasks</h1><section class="kit-section"><h2>Open</h2><p>None.</p></section></main>',
    );
    expect(html(createElement(Section, null, "x"))).toBe(
      '<section class="kit-section">x</section>',
    );
  });

  it("makes a button that does not submit a form unless it is told to", () => {
    expect(html(createElement(Button, null, "Save"))).toBe(
      '<button class="kit-button kit-button-primary" type="button">Save</button>',
    );
    expect(
      html(createElement(Button, { kind: "secondary", type: "submit", disabled: true }, "Add")),
    ).toBe(
      '<button class="kit-button kit-button-secondary" type="submit" disabled="">Add</button>',
    );
  });

  it("labels a field by wrapping it, with a note under it", () => {
    expect(
      html(
        createElement(Field, {
          label: "Title",
          note: "Up to 80 letters.",
          value: "A",
          onChange: () => {},
        }),
      ),
    ).toBe(
      '<label class="kit-field"><span>Title</span><input value="A"/><small>Up to 80 letters.</small></label>',
    );
  });

  it("says a notice to a screen reader, and an error at once", () => {
    expect(html(createElement(Notice, null, "Saved."))).toBe(
      '<p class="kit-notice kit-notice-note" role="status">Saved.</p>',
    );
    expect(html(createElement(Notice, { kind: "error" }, "Not saved."))).toContain('role="alert"');
  });

  it("shows where something stands, and facts in rows", () => {
    expect(html(createElement(Badge, { kind: "active" }, "live"))).toBe(
      '<span class="kit-badge kit-badge-active">live</span>',
    );
    expect(html(createElement(Rows, null, createElement(Row, { label: "Owner" }, "Ana")))).toBe(
      '<dl class="kit-rows"><div><dt>Owner</dt><dd>Ana</dd></div></dl>',
    );
  });

  it("puts a screen's buttons beside its title, and lets a tool use the whole width", () => {
    expect(
      html(
        createElement(Page, {
          title: "Board",
          fill: true,
          actions: createElement(Button, null, "Add"),
        }),
      ),
    ).toBe(
      '<main class="kit-page kit-page-fill"><div class="kit-page-head"><h1>Board</h1><div class="kit-page-actions"><button class="kit-button kit-button-primary" type="button">Add</button></div></div></main>',
    );
  });

  it("labels a longer answer and a menu the same way as a field", () => {
    expect(
      html(
        createElement(TextArea, {
          label: "Notes",
          value: "Hi",
          onChange: () => {},
          note: "Short.",
        }),
      ),
    ).toBe(
      '<label class="kit-field"><span>Notes</span><textarea rows="4">Hi</textarea><small>Short.</small></label>',
    );
    expect(
      html(
        createElement(Select, {
          label: "Kind",
          value: "job",
          onChange: () => {},
          options: ["job", { value: "intern", label: "Internship" }],
        }),
      ),
    ).toBe(
      '<label class="kit-field"><span>Kind</span><select><option value="job" selected="">job</option><option value="intern">Internship</option></select></label>',
    );
  });

  it("draws a person as a circle: their picture, or their initials on a tint of their own", () => {
    const ana = html(createElement(Person, { name: "Ana Maria Ruiz" }));
    expect(ana).toMatch(
      /^<span class="kit-person kit-tint-[0-5]" style="width:40px;height:40px;font-size:15px" aria-hidden="true">AR<\/span>$/,
    );
    // The tint comes from the name, so a person is the same colour everywhere.
    expect(html(createElement(Person, { name: " ana maria ruiz " }))).toBe(ana);
    expect(html(createElement(Person, { name: "", size: 28 }))).toContain(">?</span>");
    // React asks the browser to fetch a picture early, ahead of the circle itself.
    expect(html(createElement(Person, { name: "Ana", picture: "/p.png", size: 28 }))).toContain(
      '<span class="kit-person" style="width:28px;height:28px;font-size:11px" aria-hidden="true"><img src="/p.png" alt=""/></span>',
    );
  });

  it("offers a few views of a screen as buttons that say which is chosen", () => {
    expect(
      html(
        createElement(Tabs, {
          label: "Which tasks",
          tabs: [
            { id: "open", label: "Open" },
            { id: "done", label: "Done" },
          ],
          value: "done",
          onChange: () => {},
        }),
      ),
    ).toBe(
      '<div class="kit-tabs" role="group" aria-label="Which tasks"><button type="button" aria-pressed="false">Open</button><button type="button" aria-pressed="true">Done</button></div>',
    );
  });

  it("says what is missing where there is nothing, and names a pop-up by its heading", () => {
    expect(
      html(createElement(Empty, { title: "No tasks yet" }, createElement("p", null, "Add one."))),
    ).toBe(
      '<div class="kit-empty"><p class="kit-empty-title">No tasks yet</p><p>Add one.</p></div>',
    );
    const dialog = html(
      createElement(Dialog, { open: false, title: "Add a task", onClose: () => {} }, "x"),
    );
    const id = /aria-labelledby="([^"]+)"/.exec(dialog)?.[1];
    expect(id).toBeTruthy();
    expect(dialog).toContain(`<h2 id="${id}">Add a task</h2>`);
    expect(dialog).toContain('aria-label="Close"');
  });

  it("links to a screen with a real address, so it also opens in a new tab", () => {
    expect(html(createElement(Link, { to: "/tasks" }, "Tasks"))).toBe(
      '<a class="kit-link" href="/tasks">Tasks</a>',
    );
  });
});

describe("showing the screen an address is", () => {
  const Home = () => createElement(Page, { title: "Home" });
  const Tasks = () => createElement(Page, { title: "Tasks" });
  const screens = { home: { default: Home }, tasks: { default: Tasks }, broken: {} };

  it("finds the first screen at /, every other at its name, and nothing anywhere else", () => {
    expect(screenFor("/", screens)).toBe(Home);
    expect(screenFor("/tasks", screens)).toBe(Tasks);
    expect(screenFor("/tasks/", screens)).toBe(Tasks);
    expect(screenFor("/nope", screens)).toBeNull();
    // A file in screens/ with nothing to show, and names every object has, are not screens.
    expect(screenFor("/broken", screens)).toBeNull();
    expect(screenFor("/constructor", screens)).toBeNull();
    expect(screenFor("/tasks/1", screens)).toBeNull();
  });

  it("shows the first screen where there is no address yet, and says so when there is no screen", () => {
    expect(html(createElement(App, { screens }))).toBe(
      '<main class="kit-page"><h1>Home</h1></main>',
    );
    expect(html(createElement(App, { screens: {} }))).toContain("There is no page here.");
  });
});

describe("the frame every app is shown in", () => {
  const Home = () => createElement(Page, { title: "Home" });
  const about = {
    name: "Team notes",
    icon: "/icon.svg",
    sections: [
      { screen: "home", label: "Home", icon: "home" as const },
      { screen: "tasks", label: "Tasks" },
    ],
  };

  it("draws the app's sections as a bar, and marks the one a person is in", () => {
    const frame = html(createElement(Frame, { about }, createElement(Home)));
    expect(frame).toContain('<div class="kit-frame kit-frame-barred">');
    expect(frame).toContain('<nav aria-label="Team notes">');
    expect(frame).toMatch(
      /<a class="kit-bar-link" href="\/" aria-current="page"><svg[^>]*aria-hidden="true"[^>]*>.*?<\/svg><span>Home<\/span><\/a>/,
    );
    expect(frame).toMatch(/<a class="kit-bar-link" href="\/tasks"><svg/);
    // At its own address the app says its name, with its icon. Slice OS's links wait for /__slice/me.
    expect(frame).toContain(
      '<div class="kit-bar-head"><img src="/icon.svg" alt=""/><span>Team notes</span></div>',
    );
    expect(frame).not.toContain("kit-bar-foot");
    expect(frame).toContain(
      '<div class="kit-frame-main"><main class="kit-page"><h1>Home</h1></main></div>',
    );
  });

  it("has no list of sections for an app with one", () => {
    const frame = html(
      createElement(Frame, { about: { name: "Calc", sections: about.sections.slice(0, 1) } }),
    );
    expect(frame).toContain('<div class="kit-frame">');
    expect(frame).not.toContain("<nav");
    expect(frame).toContain("<span>Calc</span>");
  });

  it("is what an app is started in when it says what it is, and not otherwise", () => {
    const screens = { home: { default: Home } };
    expect(html(createElement(App, { screens, about }))).toContain("kit-frame");
    expect(html(createElement(App, { screens }))).toBe(
      '<main class="kit-page"><h1>Home</h1></main>',
    );
  });

  it("keeps a section for the people who run the app out of everyone else's bar", () => {
    const sections = [...about.sections, { screen: "numbers", label: "Numbers", managers: true }];
    expect(sectionsFor(sections, false).map((section) => section.screen)).toEqual([
      "home",
      "tasks",
    ]);
    expect(sectionsFor(sections, true).map((section) => section.screen)).toEqual([
      "home",
      "tasks",
      "numbers",
    ]);
    // Until Slice OS has said who is signed in, nobody is shown it.
    const frame = html(createElement(Frame, { about: { ...about, sections } }));
    expect(frame).not.toContain("Numbers");
  });

  it("links the people who run the app to Manage on Slice OS, and everyone to the app's page", () => {
    const me = {
      id: "riley",
      name: "Riley Example",
      manager: false,
      powers: [],
      app: { id: "notes", name: "Team notes" },
      slice: "https://slice.example",
    };
    expect(linksFor(null)).toEqual([]);
    // An app told nothing about Slice OS's address links nowhere.
    expect(linksFor({ ...me, slice: undefined })).toEqual([]);
    expect(linksFor(me)).toEqual([
      { label: "About this app", short: "Details", href: "https://slice.example/about/notes" },
      { label: "Open in Slice OS", short: "Open", href: "https://slice.example/build/notes" },
    ]);
    const running = linksFor({ ...me, manager: true });
    expect(running[0]).toEqual({
      label: "Manage this app",
      short: "Manage",
      href: "https://slice.example/build/notes?open=manage",
    });
    expect(running.slice(1)).toEqual(linksFor(me));
  });

  it("knows the screen an address shows, and has a picture for every icon the build accepts", () => {
    expect(screenAt("/")).toBe("home");
    expect(screenAt("/tasks/")).toBe("tasks");
    for (const icon of ICONS) {
      const drawn = html(
        createElement(Frame, {
          about: {
            name: "x",
            sections: [...about.sections, { screen: "more", label: "More", icon }],
          },
        }),
      );
      expect(drawn.match(/<path d="M10 12\.5a2\.5/g) ?? [], icon).toHaveLength(1);
    }
  });
});

describe("a person's profile, read from Slice OS", () => {
  const person: PersonProfile = {
    id: "riley",
    name: "Riley Example",
    role: "Consultant",
    picture: null,
    details: {
      about: "I like models.\nAnd people.",
      experience: [
        {
          title: "Intern",
          employer: "Example Co",
          kind: "Internship",
          startMonth: "2026-06",
          endMonth: "2026-08",
          city: "Syracuse",
          summary: "Built a model.",
        },
        { title: "Analyst", employer: "Campus Fund", kind: "Part-time job", startMonth: "2026-09" },
      ],
      university: "Syracuse University",
      school: "",
      major: "Finance",
      year: "Junior",
      joinedSemester: "Fall 2025",
      graduationSemester: "Spring 2027",
      skills: ["Excel", "SQL"],
      linkedin: "https://www.linkedin.com/in/riley-example",
    },
  };

  it("draws who the person is, then a card for each part they filled in", () => {
    const drawn = html(createElement(ProfileCards, { person }));
    expect(drawn).toMatch(
      /<header class="kit-profile-head"><span class="kit-person kit-tint-\d"[^>]*aria-hidden="true">RE<\/span><div><h2>Riley Example<\/h2><p>Consultant<\/p><p class="kit-profile-note">At Slice since Fall 2025<\/p>/,
    );
    expect(drawn.match(/<section class="kit-section"><h2>(.*?)<\/h2>/g)).toEqual([
      '<section class="kit-section"><h2>About</h2>',
      '<section class="kit-section"><h2>Experience</h2>',
      '<section class="kit-section"><h2>Studies</h2>',
      '<section class="kit-section"><h2>Good at</h2>',
      '<section class="kit-section"><h2>How to reach</h2>',
    ]);
    expect(drawn).toContain('<p class="kit-profile-words">I like models.\nAnd people.</p>');
    expect(drawn).toContain(
      '<li><h3>Intern</h3><p>Example Co <span aria-hidden="true">·</span> Internship</p><p class="kit-profile-note">Jun 2026 to Aug 2026 · Syracuse</p><p class="kit-profile-words">Built a model.</p></li>',
    );
    expect(drawn).toContain('<p class="kit-profile-note">Sep 2026 to now</p></li>');
    // A part of the studies left blank is left out.
    expect(drawn).toContain("<dt>University</dt><dd>Syracuse University</dd>");
    expect(drawn).not.toContain("<dt>School</dt>");
    expect(drawn).toContain('<ul class="kit-chips"><li>Excel</li><li>SQL</li></ul>');
    expect(drawn).toContain(
      '<a class="kit-link" href="https://www.linkedin.com/in/riley-example" target="_blank" rel="noreferrer">linkedin.com/in/riley-example</a>',
    );
    expect(drawn).not.toContain("Nothing added yet");
  });

  it("shows the person's picture where Slice OS gives the app one", () => {
    const drawn = html(
      createElement(ProfileCards, {
        person: { ...person, picture: "/__slice/pictures/riley", details: null },
      }),
    );
    expect(drawn).toContain('<img src="/__slice/pictures/riley" alt=""/>');
  });

  it("says so for someone who has filled in nothing, and never links anywhere but LinkedIn", () => {
    const bare = html(
      createElement(ProfileCards, { person: { ...person, role: "", details: null } }),
    );
    expect(bare).toContain("<h2>Riley Example</h2></div>");
    expect(bare).toContain("Riley Example has not filled in their profile on Slice OS.");
    expect(bare).not.toContain("kit-section");
    const odd = html(
      createElement(ProfileCards, {
        person: { ...person, details: { linkedin: "javascript:alert(1)", skills: [] } },
      }),
    );
    expect(odd).not.toContain("javascript:");
    expect(odd).toContain("Nothing added yet");
    for (const linkedin of ["http://www.linkedin.com/in/x", "https://linkedin.example/in/x", "x"])
      expect(
        html(createElement(ProfileCards, { person: { ...person, details: { linkedin } } })),
      ).not.toContain("<a ");
  });

  it("says when a job ran", () => {
    expect(jobDates({ startMonth: "2025-01", endMonth: "2025-12" })).toBe("Jan 2025 to Dec 2025");
    expect(jobDates({ startMonth: "2026-01", endMonth: "" })).toBe("Jan 2026 to now");
  });

  it("waits for Slice OS before it draws anyone", () => {
    expect(html(createElement(Profile, { id: "riley" }))).toBe(
      '<p class="kit-profile-wait" role="status">Loading the profile…</p>',
    );
    expect(html(createElement(Profile, { id: null }))).toContain("Loading the profile…");
  });
});

describe("what is counted inside an app, for the people who run it", () => {
  afterEach(() => vi.unstubAllGlobals());
  const settled = () => new Promise((done) => setTimeout(done, 0));

  it("tells Slice OS which screen was shown and what the app counts, without waiting", async () => {
    const asked: [string, RequestInit][] = [];
    vi.stubGlobal("fetch", async (address: string, how: RequestInit) => {
      asked.push([address, how]);
      return new Response(null, { status: 204 });
    });
    screenShown("team-tasks");
    expect(track("task_closed")).toBeUndefined();
    await settled();
    expect(asked).toEqual([
      ["/__slice/count?screen=team-tasks", { method: "POST", keepalive: true }],
      ["/__slice/count?event=task_closed", { method: "POST", keepalive: true }],
    ]);
  });

  it("says a name the app does not list where the person building it will see it", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () =>
      Response.json({ error: 'This app counts nothing named "x".' }, { status: 400 }),
    );
    track("x");
    await settled();
    expect(warned).toHaveBeenCalledWith('This app counts nothing named "x".');
    warned.mockRestore();
  });

  it("never fails the app: not when Slice OS cannot be reached, and not where there is no fetch", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("offline");
    });
    track("task_closed");
    vi.stubGlobal("fetch", () => {
      throw new TypeError("no fetch here");
    });
    track("task_closed");
    vi.stubGlobal("fetch", async () => new Response("not json", { status: 500 }));
    track("task_closed");
    await settled();
    expect(warned).not.toHaveBeenCalled();
    warned.mockRestore();
  });
});

describe("what an app keeps on Slice OS, for its screens", () => {
  const entry = (id: number, title: string): Entry<{ title: string }> => ({
    id,
    title,
    by: { id: "m1", name: "Riley Example" },
    at: "2026-12-07T10:00:00.000Z",
    changed: null,
    can: { change: true, remove: true },
  });
  const answering =
    (status: number, body: string, seen: { path?: string; init?: RequestInit } = {}) =>
    async (path: RequestInfo | URL, init?: RequestInit) => {
      seen.path = String(path);
      seen.init = init;
      return new Response(body, { status });
    };

  it("reads a list at the app's own address, by its name", () => {
    expect(listAddress("tasks")).toBe("/api/data/tasks");
    expect(listAddress("a b/c")).toBe("/api/data/a%20b%2Fc");
  });

  it("sends what is added as JSON and hands back what the app's server code answered", async () => {
    const seen: { path?: string; init?: RequestInit } = {};
    const answer = await ask<{ row: { id: number } }>(
      "/api/data/tasks",
      "POST",
      { title: "Memo" },
      answering(201, '{"row":{"id":4}}', seen) as typeof fetch,
    );
    expect(answer).toEqual({ row: { id: 4 } });
    expect(seen).toMatchObject({
      path: "/api/data/tasks",
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: '{"title":"Memo"}',
      },
    });
    // Reading sends nothing.
    await ask("/api/data/tasks", undefined, undefined, answering(200, "{}", seen) as typeof fetch);
    expect(seen.init).toEqual({ method: "GET" });
  });

  it("fails in the server's own words, or in plain ones when it gave none", async () => {
    const failed = (fetcher: unknown) =>
      ask("/api/data/tasks", "GET", undefined, fetcher as typeof fetch).then(
        () => "answered",
        (error: Error) => error.message,
      );
    expect(await failed(answering(400, '{"error":"Fill in \\"title\\"."}'))).toBe(
      'Fill in "title".',
    );
    expect(await failed(answering(502, "<html>"))).toBe("That did not work. Try again.");
    expect(await failed(answering(403, '{"error":5}'))).toBe("That did not work. Try again.");
    expect(
      await failed(async () => {
        throw new TypeError("offline");
      }),
    ).toBe("Slice OS could not be reached. Check your connection and try again.");
  });

  it("puts a new entry first, replaces one that changed, and drops one that was removed", () => {
    const rows = [entry(2, "Second"), entry(1, "First")];
    expect(withEntry(rows, entry(3, "Third")).map((row) => row.title)).toEqual([
      "Third",
      "Second",
      "First",
    ]);
    expect(withEntry(rows, entry(1, "First, changed")).map((row) => row.title)).toEqual([
      "Second",
      "First, changed",
    ]);
    expect(withoutEntry(rows, 2).map((row) => row.id)).toEqual([1]);
  });
});

describe("a screen open to people outside Slice", () => {
  afterEach(() => vi.unstubAllGlobals());
  const SignUp = () => createElement(Page, { title: "Sign up" });
  const Thanks = () => createElement(Page, { title: "Thank you" });
  const screens = { home: { default: Thanks }, form: { default: SignUp }, broken: {} };
  const at = (pathname: string) => vi.stubGlobal("window", { location: { pathname } });

  it("is found under /open/ by its name, the first one at /open, and nowhere else", () => {
    expect(openScreenFor("/open", screens)).toBe(Thanks);
    expect(openScreenFor("/open/", screens)).toBe(Thanks);
    expect(openScreenFor("/open/form", screens)).toBe(SignUp);
    expect(openScreenFor("/open/form/", screens)).toBe(SignUp);
    expect(openScreenFor("/open/nowhere", screens)).toBeNull();
    // An open screen has no address among the member screens, and a member screen none here.
    expect(openScreenFor("/form", screens)).toBeNull();
    expect(openScreenFor("/", screens)).toBeNull();
    expect(openScreenFor("/open/broken", screens)).toBeNull();
    expect(openScreenFor("/open/constructor", screens)).toBeNull();
    expect(openScreenFor("/open/form/1", screens)).toBeNull();
    expect(openScreenFor("/openform", screens)).toBeNull();
  });

  it("is drawn with a line at its foot and nothing that leads into Slice OS", () => {
    at("/open/form");
    const page = html(createElement(OpenApp, { screens, about: { name: "Info night" } }));
    expect(page).toBe(
      `<div class="slice-open"><main class="kit-page"><h1>Sign up</h1></main><p class="slice-open-foot">${OPEN_FOOT}</p></div>`,
    );
    expect(OPEN_FOOT).toBe(
      "A page made by a member of Slice Consulting. Nobody at Slice will ask for your password here.",
    );
    for (const absent of ["About this app", "Open in Slice OS", "Manage", "kit-frame", "<nav"])
      expect(page).not.toContain(absent);
  });

  it("says so where there is no open screen, without a link into the app", () => {
    at("/open/nowhere");
    const page = html(createElement(OpenApp, { screens, about: { name: "Info night" } }));
    expect(page).toContain("<h1>There is no page here.</h1>");
    expect(page).not.toContain("<a");
    expect(page).toContain(OPEN_FOOT);
  });

  /** The kit as an open page has it: loaded afresh, and started by startOpen(). */
  async function outside() {
    vi.resetModules();
    const where = await import("./where");
    where.markOpen();
    return {
      react: await import("react"),
      server: await import("react-dom/server"),
      kit: await import("./index"),
      me: await import("./me"),
      count: await import("./count"),
      data: await import("./data"),
      profile: await import("./profile"),
    };
  }

  it("answers as nobody without asking Slice OS anything", async () => {
    const asked = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", asked);
    at("/open/form");
    const { react, server, kit, me, count, data, profile } = await outside();
    expect(await me.whoIsHere()).toBeNull();
    expect(await profile.askPerson("riley")).toBeNull();
    await expect(data.ask(data.listAddress("tasks"))).rejects.toThrow("This list is for members.");
    await expect(data.ask(data.listAddress("tasks"), "POST", { title: "x" })).rejects.toThrow(
      "This list is for members.",
    );
    expect(count.track("signed_up")).toBeUndefined();
    count.screenShown("form");
    // What a screen is handed at once, before anything could have answered.
    const Probe = () => {
      const list = kit.useData("tasks");
      return JSON.stringify({
        me: kit.useMe(),
        person: kit.usePerson("riley"),
        nobody: kit.usePerson(null) ?? "waiting",
        rows: list.rows,
        error: list.error,
        canAdd: list.canAdd,
      });
    };
    const said = server.renderToStaticMarkup(react.createElement(Probe)).replaceAll("&quot;", '"');
    expect(JSON.parse(said)).toEqual({
      me: null,
      person: null,
      nobody: "waiting",
      rows: [],
      error: "This list is for members.",
      canAdd: false,
    });
    await new Promise((done) => setTimeout(done, 0));
    expect(asked).not.toHaveBeenCalled();
  });

  it("asks Slice OS as it always did on a member's screen, whatever the screen is named", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (address: string) => {
      asked.push(address);
      return Response.json({ id: "riley", name: "Riley Example", rows: [], more: false });
    });
    // An app with no open screens may have a member screen named "open", at /open.
    at("/open");
    vi.resetModules();
    const me = await import("./me");
    const profile = await import("./profile");
    const data = await import("./data");
    const count = await import("./count");
    expect(await me.whoIsHere()).toMatchObject({ id: "riley" });
    expect(await profile.askPerson("riley")).toMatchObject({ name: "Riley Example" });
    expect(await data.ask(data.listAddress("tasks"))).toMatchObject({ rows: [] });
    count.track("task_closed");
    expect(asked).toEqual([
      "/__slice/me",
      "/__slice/people/riley",
      "/api/data/tasks",
      "/__slice/count?event=task_closed",
    ]);
  });

  it("moves between open screens in place, and loads the page for anywhere else in the app", async () => {
    const pushed: string[] = [];
    const loaded: string[] = [];
    const told: string[] = [];
    const browser = {
      location: { pathname: "/open/form", assign: (address: string) => loaded.push(address) },
      history: { pushState: (_: unknown, __: string, address: string) => pushed.push(address) },
      dispatchEvent: (event: Event) => told.push(event.type),
    };
    vi.stubGlobal("window", browser);
    const { kit } = await outside();
    kit.go("/open");
    kit.go("/open/thanks?from=form");
    expect(pushed).toEqual(["/open", "/open/thanks?from=form"]);
    expect(told).toEqual(["slice:moved", "slice:moved"]);
    // The open page holds the open screens only: a member's screen is another page.
    kit.go("/");
    kit.go("/tasks");
    kit.go("/openly");
    expect(loaded).toEqual(["/", "/tasks", "/openly"]);
    expect(pushed).toHaveLength(2);

    // A member's page is as it was: every address inside the app is shown in place.
    vi.resetModules();
    const members = await import("./index");
    members.go("/open");
    expect(pushed).toEqual(["/open", "/open/thanks?from=form", "/open"]);
    expect(loaded).toHaveLength(3);
  });
});

describe("a person's file, opened with the app", () => {
  afterEach(() => vi.unstubAllGlobals());
  const ID = "Abcdefghij0123456789_-";
  const MB = 1024 * 1024;
  // A made-up file, as Slice OS tells an app's page about it.
  const budget = { id: ID, name: "budget.csv", kind: "sheet", bytes: 8, version: 1, role: "owner" };
  type Call = { method: string; path: string; body: unknown };
  /**
   * A made-up Slice OS. It notes what it was asked, and answers each address with what `answers`
   * gives for it, or with the usual answer for that address.
   */
  function sliceOs(answers: (call: Call, times: number) => Response | undefined = () => undefined) {
    const calls: Call[] = [];
    const ask = (async (path: RequestInfo | URL, init: RequestInit = {}) => {
      const body =
        typeof init.body === "string"
          ? (JSON.parse(init.body) as unknown)
          : init.body instanceof Blob
            ? init.body.size
            : undefined;
      const call = { method: init.method ?? "GET", path: String(path), body };
      calls.push(call);
      const times = calls.filter((c) => c.method === call.method && c.path === call.path).length;
      const given = answers(call, times);
      if (given) return given;
      if (call.path === "/__slice/files/uploads")
        return Response.json({ upload: "u1", pieces: 2, pieceBytes: 8 * MB }, { status: 201 });
      if (call.path.endsWith("/done"))
        return Response.json({ file: { ...budget, version: 2 } }, { status: 201 });
      if (call.method === "DELETE") return new Response(null, { status: 204 });
      if (call.method === "PUT") return Response.json({ piece: 1 });
      if (call.path.endsWith("/content")) return new Response("a,b\n1,2\n");
      return Response.json({ file: budget });
    }) as typeof fetch;
    return { ask, calls };
  }
  const told = (calls: Call[]) => calls.map((call) => `${call.method} ${call.path}`);

  it("reads which file from the page's own address, and only a file's ID", () => {
    expect(fileAsked(`?file=${ID}`)).toBe(ID);
    expect(fileAsked(`?tab=2&file=${ID}`)).toBe(ID);
    for (const search of [
      "",
      "?file=",
      "?file=short",
      `?file=${ID}x`,
      `?file=${ID.slice(1)}`,
      `?file=${ID.slice(0, 21)}/`,
      "?file=../../uploads/u1/done",
      `?File=${ID}`,
    ])
      expect(fileAsked(search)).toBeNull();
  });

  it("starts, sends each piece of the size it was told, finishes, and says how far it is", async () => {
    const { ask, calls } = sliceOs();
    const sent: number[] = [];
    const body = new Blob([new Uint8Array(9 * MB)]);
    const saved = await sendFile(body, "budget.csv", { id: ID, version: 1 }, ask, (bytes) =>
      sent.push(bytes),
    );
    expect(saved).toEqual({ file: { ...budget, version: 2 } });
    expect(calls).toEqual([
      {
        method: "POST",
        path: "/__slice/files/uploads",
        body: { name: "budget.csv", bytes: 9 * MB, replaces: { id: ID, version: 1 } },
      },
      { method: "PUT", path: "/__slice/files/uploads/u1/1", body: 8 * MB },
      { method: "PUT", path: "/__slice/files/uploads/u1/2", body: 1 * MB },
      { method: "POST", path: "/__slice/files/uploads/u1/done", body: {} },
    ]);
    expect(sent).toEqual([8 * MB, 9 * MB]);
  });

  it("sends no file to replace for a copy or a new file", async () => {
    const { ask, calls } = sliceOs();
    await sendFile(new Blob(["a,b\n"]), "Plan.csv", null, ask);
    expect(calls[0].body).toEqual({ name: "Plan.csv", bytes: 4 });
  });

  it("tries a piece three times, then gives the upload up and fails in Slice OS's words", async () => {
    const { ask, calls } = sliceOs((call) =>
      call.path.endsWith("/u1/2")
        ? Response.json({ error: "Files could not be reached. Please try again." }, { status: 500 })
        : undefined,
    );
    const failed = await sendFile(new Blob([new Uint8Array(9 * MB)]), "budget.csv", null, ask).then(
      () => "saved",
      (error: Error) => error.message,
    );
    expect(failed).toBe("Files could not be reached. Please try again.");
    expect(told(calls)).toEqual([
      "POST /__slice/files/uploads",
      "PUT /__slice/files/uploads/u1/1",
      "PUT /__slice/files/uploads/u1/2",
      "PUT /__slice/files/uploads/u1/2",
      "PUT /__slice/files/uploads/u1/2",
      "DELETE /__slice/files/uploads/u1",
    ]);
  });

  it("tries again a piece that did not arrive, and carries on once it does", async () => {
    const { ask, calls } = sliceOs((call, times) => {
      if (call.path.endsWith("/u1/1") && times === 1) throw new TypeError("offline");
      if (call.path.endsWith("/u1/2") && times === 1)
        return Response.json({ error: "Too many changes at once." }, { status: 429 });
      return undefined;
    });
    const saved = await sendFile(new Blob([new Uint8Array(9 * MB)]), "budget.csv", null, ask);
    expect(saved).toEqual({ file: { ...budget, version: 2 } });
    expect(told(calls).filter((line) => line.startsWith("PUT"))).toHaveLength(4);
    expect(told(calls)).not.toContain("DELETE /__slice/files/uploads/u1");
  });

  it("does not ask again for what Slice OS refused, and says why", async () => {
    const refusing = sliceOs((call) =>
      call.method === "PUT"
        ? Response.json({ error: "A piece of an upload can be up to 8 MB." }, { status: 413 })
        : undefined,
    );
    const failed = await sendFile(new Blob(["a,b\n"]), "Plan.csv", null, refusing.ask).then(
      () => "saved",
      (error: Error) => error.message,
    );
    expect(failed).toBe("A piece of an upload can be up to 8 MB.");
    expect(told(refusing.calls)).toEqual([
      "POST /__slice/files/uploads",
      "PUT /__slice/files/uploads/u1/1",
      "DELETE /__slice/files/uploads/u1",
    ]);
    // A start that is refused begins nothing, so there is nothing to give up.
    const full = sliceOs((call) =>
      call.path === "/__slice/files/uploads"
        ? Response.json({ error: "A file can be up to 1 GB." }, { status: 413 })
        : undefined,
    );
    await expect(sendFile(new Blob(["x"]), "Plan.csv", null, full.ask)).rejects.toThrow(
      "A file can be up to 1 GB.",
    );
    expect(told(full.calls)).toEqual(["POST /__slice/files/uploads"]);
    // Slice OS not reached at all.
    const offline = (async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    await expect(sendFile(new Blob(["x"]), "Plan.csv", null, offline)).rejects.toThrow(
      "Slice OS could not be reached. Check your connection and try again.",
    );
  });

  it("answers that the file was saved over, and gives nothing up, when someone saved first", async () => {
    const { ask, calls } = sliceOs((call) =>
      call.path.endsWith("/done")
        ? Response.json(
            {
              error: "Someone saved a newer version while you were working.",
              current: 2,
              upload: "u1",
            },
            { status: 409 },
          )
        : undefined,
    );
    const saved = await sendFile(new Blob(["a,b\n"]), "budget.csv", { id: ID, version: 1 }, ask);
    expect(saved).toEqual({ savedOver: "u1" });
    expect(told(calls).some((line) => line.startsWith("DELETE"))).toBe(false);
  });

  /** The kit loaded afresh in a made-up frame at this address, over a made-up Slice OS. */
  async function framed(search: string, os = sliceOs(), open = false) {
    vi.resetModules();
    const replaced: string[] = [];
    vi.stubGlobal("window", {
      location: { search, pathname: "/table" },
      history: {
        replaceState: (_: unknown, __: string, address: string) => replaced.push(address),
      },
    });
    vi.stubGlobal("fetch", os.ask);
    if (open) (await import("./where")).markOpen();
    return { file: await import("./file"), calls: os.calls, replaced };
  }

  it("asks Slice OS about the file once, and reads its bytes", async () => {
    const { file, calls } = await framed(`?file=${ID}`);
    expect(file.fileNow()).toEqual({ file: null, loading: true, error: null });
    await Promise.all([file.openedFile(), file.openedFile()]);
    expect(file.fileNow()).toEqual({ file: budget, loading: false, error: null });
    expect(new TextDecoder().decode(await file.readFile())).toBe("a,b\n1,2\n");
    // A read asks what the file is now before its bytes, so the two cannot be out of step.
    expect(told(calls)).toEqual([
      `GET /__slice/files/${ID}`,
      `GET /__slice/files/${ID}`,
      `GET /__slice/files/${ID}/content`,
    ]);
  });

  it("follows the newer version once it has been read, so a later save is not refused for ever", async () => {
    // Someone else saves version 3 after the page opened the file at version 1.
    const os = sliceOs((call, times) => {
      if (call.method === "GET" && call.path === `/__slice/files/${ID}` && times > 1)
        return Response.json({ file: { ...budget, version: 3, bytes: 9 } });
      if (call.path.endsWith("/done") && times === 1)
        return Response.json({ error: "Saved over.", current: 3, upload: "u1" }, { status: 409 });
      return undefined;
    });
    const { file, calls } = await framed(`?file=${ID}`, os);
    await file.openedFile();
    const first = await file.saveFile(new Blob(["a,b\n"]));
    if (first.saved) throw new Error("It should have been saved over.");
    await first.giveUp();
    // Giving up reads nothing, so the page still works from the version the person saw.
    expect(file.fileNow().file).toEqual(budget);
    // Reading again shows them the newer one, and the next save is made from it.
    await file.readFile();
    expect(file.fileNow().file).toEqual({ ...budget, version: 3, bytes: 9 });
    await file.saveFile(new Blob(["a,b\n5,6\n"]));
    const starts = calls.filter((call) => call.path === "/__slice/files/uploads");
    expect(starts.map((call) => (call.body as { replaces: unknown }).replaces)).toEqual([
      { id: ID, version: 1 },
      { id: ID, version: 3 },
    ]);
  });

  it("keeps the same file for the screens when a read finds nothing changed", async () => {
    const { file } = await framed(`?file=${ID}`);
    await file.openedFile();
    const before = file.fileNow();
    await file.readFile();
    expect(file.fileNow()).toBe(before);
  });

  it("fails a read in Slice OS's words when the file was taken away since", async () => {
    const os = sliceOs((call, times) =>
      call.method === "GET" && times > 1
        ? Response.json(
            { error: "This app was not given that file. Open it from Files." },
            { status: 404 },
          )
        : undefined,
    );
    const { file } = await framed(`?file=${ID}`, os);
    await file.openedFile();
    await expect(file.readFile()).rejects.toThrow(
      "This app was not given that file. Open it from Files.",
    );
  });

  it("says in Slice OS's words why a file could not be opened", async () => {
    const os = sliceOs(() =>
      Response.json(
        { error: "This app was not given that file. Open it from Files." },
        { status: 404 },
      ),
    );
    const { file } = await framed(`?file=${ID}`, os);
    await file.openedFile();
    expect(file.fileNow()).toEqual({
      file: null,
      loading: false,
      error: "This app was not given that file. Open it from Files.",
    });
    await expect(file.readFile()).rejects.toThrow("No file is open.");
  });

  it("has no file, and asks nothing, when the app was opened without one", async () => {
    const { file, calls } = await framed("");
    await file.openedFile();
    expect(file.fileNow()).toEqual({ file: null, loading: false, error: null });
    await expect(file.saveFile(new Blob(["x"]))).rejects.toThrow(
      "No file is open. Save a copy to make one.",
    );
    expect(calls).toEqual([]);
  });

  it("saves a newer version, and from then on works from that version", async () => {
    const { file, calls } = await framed(`?file=${ID}`);
    await file.openedFile();
    const saved = await file.saveFile(new Blob(["a,b\n3,4\n"]));
    expect(saved).toEqual({ saved: true, file: { ...budget, version: 2 } });
    expect(file.fileNow().file).toEqual({ ...budget, version: 2 });
    await file.saveFile(new Blob(["a,b\n5,6\n"]));
    const starts = calls.filter((call) => call.path === "/__slice/files/uploads");
    expect(starts.map((call) => (call.body as { replaces: unknown }).replaces)).toEqual([
      { id: ID, version: 1 },
      { id: ID, version: 2 },
    ]);
  });

  it("refuses to save over a file the person can only read, without asking", async () => {
    const os = sliceOs((call) =>
      call.method === "GET" && !call.path.endsWith("/content")
        ? Response.json({ file: { ...budget, role: "viewer" } })
        : undefined,
    );
    const { file, calls } = await framed(`?file=${ID}`, os);
    await file.openedFile();
    await expect(file.saveFile(new Blob(["x"]))).rejects.toThrow(
      "You can open this file, but not change it.",
    );
    expect(told(calls)).toEqual([`GET /__slice/files/${ID}`]);
  });

  it("keeps the work as a copy, or gives it up, when someone saved first", async () => {
    const copy = { ...budget, id: "Zyxwvutsrq9876543210-_", name: "budget (copy).csv" };
    const os = sliceOs((call) =>
      call.path.endsWith("/done")
        ? (call.body as { copy?: boolean }).copy
          ? Response.json({ file: copy }, { status: 201 })
          : Response.json({ error: "Saved over.", current: 2, upload: "u1" }, { status: 409 })
        : undefined,
    );
    const { file, calls, replaced } = await framed(`?file=${ID}`, os);
    await file.openedFile();
    const first = await file.saveFile(new Blob(["a,b\n"]));
    if (first.saved) throw new Error("It should have been saved over.");
    // Nothing changes until the person chooses.
    expect(file.fileNow().file).toEqual(budget);
    expect(await first.keepCopy()).toEqual(copy);
    expect(calls.at(-1)).toEqual({
      method: "POST",
      path: "/__slice/files/uploads/u1/done",
      body: { copy: true },
    });
    // The copy is the file now, here and after a reload of the frame.
    expect(file.fileNow().file).toEqual(copy);
    expect(replaced).toEqual([`/table?file=${copy.id}`]);
    const second = await file.saveFile(new Blob(["a,b\n"]));
    if (second.saved) throw new Error("It should have been saved over.");
    await second.giveUp();
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/__slice/files/uploads/u1" });
    expect(file.fileNow().file).toEqual(copy);
  });

  it("makes a new file with saveCopy, which is then the file the app has open", async () => {
    const made = { ...budget, id: "Zyxwvutsrq9876543210-_", name: "Plan.csv" };
    const os = sliceOs((call) =>
      call.path.endsWith("/done") ? Response.json({ file: made }, { status: 201 }) : undefined,
    );
    const { file, calls, replaced } = await framed("", os);
    await file.openedFile();
    expect(await file.saveFileCopy("Plan.csv", new Blob(["a,b\n"]))).toEqual(made);
    expect(calls[0].body).toEqual({ name: "Plan.csv", bytes: 4 });
    expect(file.fileNow()).toEqual({ file: made, loading: false, error: null });
    expect(replaced).toEqual([`/table?file=${made.id}`]);
  });

  it("asks Slice OS nothing on a screen open to people outside Slice", async () => {
    const { file, calls } = await framed(`?file=${ID}`, sliceOs(), true);
    await file.openedFile();
    expect(file.fileNow()).toEqual({ file: null, loading: false, error: null });
    await expect(file.saveFileCopy("Plan.csv", new Blob(["x"]))).rejects.toThrow(
      "Files are for members.",
    );
    await expect(file.saveFile(new Blob(["x"]))).rejects.toThrow("Files are for members.");
    await expect(file.readFile()).rejects.toThrow("Files are for members.");
    expect(calls).toEqual([]);
  });

  it("gives a screen the file through useFile, with nothing to save while there is none", async () => {
    const { file } = await framed("");
    const react = await import("react");
    const server = await import("react-dom/server");
    const Screen = () => {
      const open = file.useFile();
      return react.createElement(
        "p",
        null,
        `${open.file ? open.file.name : "no file"}, ${open.loading}, ${open.canSave}, ${typeof open.save}`,
      );
    };
    expect(server.renderToStaticMarkup(react.createElement(Screen))).toBe(
      "<p>no file, false, false, function</p>",
    );
  });
});
