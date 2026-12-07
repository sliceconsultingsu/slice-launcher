import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { screenShown, track } from "./count";
import { ask, listAddress, withEntry, withoutEntry, type Entry } from "./data";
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
