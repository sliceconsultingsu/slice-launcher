import { describe, expect, it } from "vitest";
import { buildApp, isShaped } from "./build";
import { ShapeError } from "./rules";
import { LIST_TOOLS, listStarter, starter } from "./starter";

const most = { files: 50, fileBytes: 512 * 1024, bundleBytes: 1024 * 1024 };
const files = () => starter("Kickoff checklist", "What to do before a project starts.");
const text = (built: { path: string; body: Uint8Array }[], path: string) => {
  const file = built.find((item) => item.path === path);
  return file ? new TextDecoder().decode(file.body) : null;
};
/** The starter with one file added, replaced (same path) or, with null, taken out. */
const withFile = (path: string, value: string | null | { base64: string }) => [
  ...files().filter((file) => file.path !== path),
  ...(value === null
    ? []
    : [typeof value === "string" ? { path, text: value } : { path, ...value }]),
];
const said = (
  sent: Parameters<typeof buildApp>[0],
  limits: Parameters<typeof buildApp>[1] = most,
) => {
  try {
    buildApp(sent, limits);
    return "built";
  } catch (error) {
    expect(error).toBeInstanceOf(ShapeError);
    return (error as Error).message;
  }
};

describe("building an app in the shape", () => {
  it("builds the starter: its screens, the page and the entry, with the source kept as written", () => {
    const app = buildApp(files(), most);
    expect(app).toMatchObject({
      name: "Kickoff checklist",
      description: "What to do before a project starts.",
      powers: [],
      guide: "# Kickoff checklist\n\nWhat to do before a project starts.",
      screens: ["home", "about"],
    });
    expect(app.built.map((file) => [file.path, file.type.split(";")[0]])).toEqual([
      ["screens/home.tsx", "text/javascript"],
      ["screens/about.tsx", "text/javascript"],
      ["index.html", "text/html"],
      ["app.entry.js", "text/javascript"],
    ]);
    // A screen is served as JavaScript at its own path; its markup and types are gone.
    expect(text(app.built, "screens/home.tsx")).toContain('from "react/jsx-runtime"');
    expect(text(app.built, "screens/home.tsx")).not.toContain("<Page");
    // What the member wrote is kept byte for byte, about and guide included.
    expect(app.source.map((file) => file.path)).toEqual(files().map((file) => file.path));
    expect(text(app.source, "screens/home.tsx")).toBe(files()[2].text);
    expect(text(app.source, "app.json")).toBe(files()[0].text);
  });

  it("writes the page itself: where React and the kit are, Slice's look, and the entry", () => {
    const page = text(buildApp(files(), most).built, "index.html")!;
    expect(page).toContain("<title>Kickoff checklist</title>");
    expect(page).toContain(
      '<script type="importmap">{"imports":{"react":"/__slice/kit/1/react.js","react/jsx-runtime":"/__slice/kit/1/react.js","react-dom/client":"/__slice/kit/1/react.js","@slice/kit":"/__slice/kit/1/kit.js"}}</script>',
    );
    expect(page).toContain('<link rel="stylesheet" href="/__slice/kit/1/kit.css" />');
    expect(page).toContain('<script type="module" src="/app.entry.js"></script>');
    // Nothing in it comes from another address, and the app's own look is linked only if it has one.
    expect(page).not.toMatch(/https?:\/\//);
    expect(page).not.toContain("app.css");
    const styled = buildApp(withFile("app.css", "h1 { color: teal; }"), most);
    expect(text(styled.built, "index.html")).toContain('<link rel="stylesheet" href="/app.css" />');
    expect(text(styled.built, "app.css")).toBe("h1 { color: teal; }");
  });

  it("hands every screen to the kit by name, the first screen first, with the app's bar", () => {
    expect(text(buildApp(files(), most).built, "app.entry.js")).toBe(
      'import { start } from "@slice/kit";\nimport * as screen0 from "/screens/home.tsx";\nimport * as screen1 from "/screens/about.tsx";\n\nstart({\n  "home": screen0,\n  "about": screen1,\n}, {"name":"Kickoff checklist","sections":[{"screen":"home","label":"Home","icon":"home"},{"screen":"about","label":"About","icon":"document"}]});\n',
    );
  });

  it("draws an app that lists no sections in the frame, with its first screen alone", () => {
    const plain = files().map((file) =>
      file.path === "app.json"
        ? {
            path: "app.json",
            text: '{ "shape": 1, "name": "Old <app>", "description": "From before." }',
          }
        : file,
    );
    const built = buildApp([...plain, { path: "icon.svg", text: "<svg/>" }], most);
    expect(built.sections).toEqual([{ screen: "home", label: "Home", icon: "home" }]);
    // The app's own icon is named when it has one, and nothing in a name can end the script.
    expect(text(built.built, "app.entry.js")).toContain(
      '{"name":"Old \\u003capp>","icon":"/icon.svg","sections":[{"screen":"home","label":"Home","icon":"home"}]}',
    );
  });

  it("refuses a bar that names a screen the app does not have, a repeat, or too many", () => {
    const withSections = (sections: unknown) =>
      files().map((file) =>
        file.path === "app.json"
          ? {
              path: "app.json",
              text: JSON.stringify({ shape: 1, name: "Team notes", description: "x", sections }),
            }
          : file,
      );
    const said = (sections: unknown) => {
      try {
        buildApp(withSections(sections), most);
        return "built";
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    };
    expect(said([{ screen: "tasks", label: "Tasks" }])).toBe(
      'app.json, "sections": there is no screen named "tasks". A section opens one of the app\'s screens (home, about). Take it out of "sections", or add screens/tasks.tsx.',
    );
    expect(
      said([
        { screen: "home", label: "Home" },
        { screen: "home", label: "Again" },
      ]),
    ).toBe('app.json, "sections": "home" is listed twice.');
    expect(said([{ screen: "home", label: "Home", icon: "rocket" }])).toContain(
      'app.json, "sections.0.icon"',
    );
    expect(said(Array.from({ length: 6 }, () => ({ screen: "home", label: "Home" })))).toContain(
      'app.json, "sections"',
    );
    expect(said([{ screen: "about", label: "About" }])).toBe("built");
  });

  it("passes on which sections are for the people who run the app", () => {
    const built = buildApp(
      withFile(
        "app.json",
        JSON.stringify({
          shape: 1,
          name: "Team notes",
          description: "x",
          sections: [
            { screen: "home", label: "Home" },
            { screen: "about", label: "Numbers", icon: "chart", managers: true },
          ],
        }),
      ),
      most,
    );
    expect(built.sections[1]).toEqual({
      screen: "about",
      label: "Numbers",
      icon: "chart",
      managers: true,
    });
    expect(text(built.built, "app.entry.js")).toContain(
      '{"screen":"about","label":"Numbers","icon":"chart","managers":true}',
    );
    expect(() =>
      buildApp(
        withFile(
          "app.json",
          JSON.stringify({
            shape: 1,
            name: "Team notes",
            description: "x",
            sections: [{ screen: "home", label: "Home", managers: "yes" }],
          }),
        ),
        most,
      ),
    ).toThrow('app.json, "sections.0.managers"');
  });

  it("keeps a name with markup in it as text in the page", () => {
    const named = withFile(
      "app.json",
      JSON.stringify({ shape: 1, name: 'Notes <script>"x"</script>', description: "Notes." }),
    );
    expect(text(buildApp(named, most).built, "index.html")).toContain(
      "<title>Notes &lt;script&gt;&quot;x&quot;&lt;/script&gt;</title>",
    );
  });

  it("keeps parts, pictures and data files, and builds parts that screens share", () => {
    const app = buildApp(
      [
        ...withFile(
          "screens/home.tsx",
          'import { Page } from "@slice/kit";\nimport { total } from "../parts/sum.ts";\nexport default function Home() {\n  return <Page title={String(total([1, 2]))} />;\n}\n',
        ),
        {
          path: "parts/sum.ts",
          text: "export const total = (all: number[]) => all.reduce((a, b) => a + b, 0);",
        },
        { path: "media/dot.png", base64: "iVBORw0KGgo=" },
        { path: "data/list.json", text: "[1, 2]" },
      ],
      most,
    );
    expect(text(app.built, "parts/sum.ts")).toBe(
      "export const total = (all) => all.reduce((a, b) => a + b, 0);",
    );
    expect(app.built.find((file) => file.path === "media/dot.png")?.type).toBe("image/png");
    expect(app.built.find((file) => file.path === "data/list.json")?.type).toContain("json");
  });

  it("knows an app is in the shape by its app.json", () => {
    expect(isShaped(files())).toBe(true);
    expect(isShaped([{ path: "index.html" }])).toBe(false);
  });
});

describe("refusing an app that is not in the shape, in words that say what to do", () => {
  it("needs an about, a guide and a first screen", () => {
    expect(said(withFile("app.json", null))).toContain("An app in the shape has an app.json");
    expect(said(withFile("guide.md", null))).toContain("has a guide.md");
    expect(said(withFile("guide.md", "  \n"))).toContain("has a guide.md");
    expect(said(withFile("screens/home.tsx", null))).toBe(
      "An app needs a first screen: screens/home.tsx.",
    );
  });

  it("reads app.json strictly", () => {
    expect(said(withFile("app.json", "{ not json"))).toBe("app.json is not valid JSON.");
    expect(
      said(withFile("app.json", JSON.stringify({ shape: 2, name: "A", description: "B" }))),
    ).toContain('app.json, "shape"');
    expect(
      said(withFile("app.json", JSON.stringify({ shape: 1, name: "", description: "B" }))),
    ).toContain('app.json, "name"');
    expect(
      said(
        withFile("app.json", JSON.stringify({ shape: 1, name: "A", description: "B", extra: 1 })),
      ),
    ).toContain("app.json");
  });

  it("refuses what Slice OS writes itself, and what comes later", () => {
    expect(said(withFile("index.html", "<p>mine</p>"))).toContain(
      "is written by Slice OS for every app",
    );
    expect(said(withFile("app.entry.js", "x"))).toContain("is written by Slice OS");
    // Nothing can be sent to the launcher's own part of an app's address at all.
    expect(said(withFile("__slice/kit/1/react.js", "x"))).toContain("is not a usable file path");
    expect(said(withFile("server.ts", "export default {}"))).toContain(
      "saving data on Slice OS is not switched on yet",
    );
    for (const path of ["worker.js", "server.js", "Server.ts"])
      expect(said(withFile(path, "export default {}"), { ...most, server: true })).toContain(
        "keeps its server code in one file named server.ts",
      );
    expect(said(withFile("api/data.json", "{}"))).toContain("kept for an app's server code");
  });

  it("refuses files an app cannot have, and screens that are not where screens go", () => {
    expect(said(withFile("notes.docx", { base64: "eA==" }))).toContain(
      "is not a file an app in the shape can have",
    );
    expect(said(withFile("page.html", "<p>x</p>"))).toContain(
      "is not a file an app in the shape can have",
    );
    expect(said(withFile("css/site.css", "p{}"))).toContain(
      "one stylesheet of its own, named app.css",
    );
    expect(said(withFile("screens/Tasks.tsx", "export default () => null;"))).toContain(
      '"screens/Tasks.tsx" is not a screen',
    );
    expect(said(withFile("screens/team/list.tsx", "export default () => null;"))).toContain(
      "is not a screen",
    );
    expect(said(withFile("media/dot.png", "not base64 text"))).toContain("must be sent as base64");
    expect(said(withFile("../up.tsx", "x"))).toContain("is not a usable file path");
    expect(said([...files(), { path: "APP.json", text: "{}" }])).toContain("is listed twice");
  });

  it("passes on a mistake in the code and an import it cannot follow, with file and line", () => {
    expect(
      said(withFile("screens/about.tsx", "export default function A() {\n  return <div>;\n}")),
    ).toBe("screens/about.tsx, line 2: Unexpected token.");
    expect(
      said(
        withFile("screens/about.tsx", 'import dayjs from "dayjs";\nexport default () => dayjs();'),
      ),
    ).toContain('screens/about.tsx, line 1: "dayjs" cannot be imported');
    expect(
      said([
        ...withFile(
          "screens/about.tsx",
          'import list from "../data/list.json";\nexport default () => list;',
        ),
        { path: "data/list.json", text: "[]" },
      ]),
    ).toContain('"data/list.json" is not code, so it cannot be imported');
  });

  it("holds the source to the limits it is given", () => {
    const tight = { files: 4, fileBytes: 100, bundleBytes: 1000 };
    expect(said([...files(), { path: "parts/a.ts", text: "export {};" }], tight)).toBe(
      "An app can have up to 4 files.",
    );
    expect(said(files(), tight)).toMatch(/is larger than/);
    expect(said(files(), { files: 50, fileBytes: 512 * 1024, bundleBytes: 500 })).toMatch(
      /add up to more than/,
    );
  });
});

describe("what an app counts for the people who run it", () => {
  const withEvents = (events: unknown) =>
    files().map((file) =>
      file.path === "app.json"
        ? { path: file.path, text: JSON.stringify({ ...JSON.parse(file.text!), events }) }
        : file,
    );

  it("reads the names and labels from app.json, and none when it lists none", () => {
    expect(buildApp(files(), most).events).toEqual([]);
    expect(
      buildApp(withEvents([{ name: "task_closed", label: " Tasks closed " }]), most).events,
    ).toEqual([{ name: "task_closed", label: "Tasks closed" }]);
  });

  it("refuses a name that is not one, a name listed twice, too many, and a count with no label", () => {
    expect(said(withEvents([{ name: "Task closed", label: "Tasks closed" }]))).toBe(
      'app.json, "events": "Task closed" cannot be a name. Use lower-case letters, digits and underscores, starting with a letter, such as "task_closed".',
    );
    expect(
      said(
        withEvents([
          { name: "task_closed", label: "Tasks closed" },
          { name: "task_closed", label: "Closed" },
        ]),
      ),
    ).toBe('app.json, "events": "task_closed" is listed twice.');
    expect(
      said(
        withEvents(
          Array.from({ length: 13 }, (_, at) => ({ name: `count_${at}`, label: `Count ${at}` })),
        ),
      ),
    ).toContain('app.json, "events"');
    expect(said(withEvents([{ name: "task_closed" }]))).toContain('app.json, "events.0.label"');
  });
});

describe("which kinds of file an app opens", () => {
  const withOpens = (opens: unknown) =>
    files().map((file) =>
      file.path === "app.json"
        ? { path: file.path, text: JSON.stringify({ ...JSON.parse(file.text!), opens }) }
        : file,
    );

  it("reads the endings from app.json, and none when it lists none", () => {
    expect(buildApp(files(), most).opens).toEqual([]);
    expect(buildApp(withOpens(["csv", "tsv"]), most).opens).toEqual(["csv", "tsv"]);
  });

  it("refuses what is not an ending, an ending listed twice, and too many", () => {
    const not = (value: string) =>
      `app.json, "opens": "${value}" cannot be an ending. Use what follows the last full stop of a file's name, in small letters and digits, such as "csv".`;
    expect(said(withOpens(["CSV"]))).toBe(not("CSV"));
    expect(said(withOpens([".csv"]))).toBe(not(".csv"));
    expect(said(withOpens(["csv", "csv"]))).toBe('app.json, "opens": "csv" is listed twice.');
    expect(said(withOpens(Array.from({ length: 21 }, (_, at) => `kind${at}`)))).toContain(
      'app.json, "opens"',
    );
    // What app.json may hold names it, so a builder's AI learns of it from a refusal.
    expect(said(withOpens("csv"))).toContain('"opens" (up to 20 endings');
  });
});

describe("an app that saves data on Slice OS", () => {
  const on = { ...most, server: true };
  const list = () => listStarter("Shared list", "A list everyone on the team adds to.");
  const listWith = (path: string, value: string | null) => [
    ...list().filter((file) => file.path !== path),
    ...(value === null ? [] : [{ path, text: value }]),
  ];
  const about = (change: Record<string, unknown>) =>
    JSON.stringify({ shape: 1, name: "Shared list", description: "A list.", ...change });

  it("builds the list starter: its server code is one module, uploaded to run and never served", () => {
    const app = buildApp(list(), on);
    expect(app.server).toContain("Built by Slice OS from the app's server.ts");
    expect(app.server).toContain("export default __app.default;");
    expect(app.server).not.toMatch(/^import /m);
    // Nobody is served it, and the member's own words are kept with the rest of the source.
    expect(app.built.map((file) => file.path)).not.toContain("server.ts");
    expect(app.built.map((file) => file.path)).toContain("app.css");
    expect(text(app.source, "server.ts")).toContain('import { serve } from "@slice/server";');
    expect(app.tools.map((tool) => [tool.name, tool.readOnly, tool.power])).toEqual([
      ["add_item", false, null],
      ["list_items", true, null],
    ]);
    expect(LIST_TOOLS.map((tool) => tool.name)).toEqual(["list_items", "add_item"]);
    expect(text(app.built, "screens/home.tsx")).toContain('useData("items")');
  });

  it("has no server code and no tools when it has no server.ts", () => {
    expect(buildApp(files(), on)).toMatchObject({ server: null, tools: [] });
  });

  it("refuses tools nothing answers, and tools that are not described as Slice OS needs", () => {
    expect(said(listWith("server.ts", null), on)).toContain(
      'app.json, "tools": tools are answered by the app\'s server code. Add server.ts',
    );
    expect(
      said(
        listWith(
          "app.json",
          about({ tools: [{ name: "Find", description: "x", readOnly: true }] }),
        ),
        on,
      ),
    ).toContain("a tool's name is up to");
    expect(
      said(
        listWith(
          "app.json",
          about({
            tools: [{ name: "find", description: "Finds.", readOnly: true, power: "lead" }],
          }),
        ),
        on,
      ),
    ).toContain('"lead" is not one of this app\'s powers');
    expect(
      buildApp(
        listWith(
          "app.json",
          about({
            powers: [{ id: "lead", label: "Leads the team" }],
            tools: [{ name: "find", description: "Finds.", readOnly: true, power: "lead" }],
          }),
        ),
        on,
      ).tools,
    ).toMatchObject([{ name: "find", power: "lead" }]);
  });

  it("passes on a mistake in server.ts, and keeps it out of what a screen can import", () => {
    expect(
      said(listWith("server.ts", 'import x from "left-pad";\nexport default x;'), on),
    ).toContain('server.ts, line 1: "left-pad" cannot be imported');
    expect(
      said(
        listWith(
          "screens/home.tsx",
          'import kept from "../server.ts";\nexport default function Home() { return <p>{String(kept)}</p>; }',
        ),
        on,
      ),
    ).toContain('the app has no file "server.ts"');
  });
});

describe("an app with screens open to people outside Slice", () => {
  const openScreen = (title: string) =>
    `import { Page } from "@slice/kit";\nexport default function Screen() {\n  return <Page title="${title}" />;\n}\n`;
  /** The starter with files added under open/ (or anywhere else). */
  const withOpen = (added: Record<string, string>) => [
    ...files(),
    ...Object.entries(added).map(([path, text]) => ({ path, text })),
  ];
  const two = { "open/form.tsx": openScreen("Sign up"), "open/thanks.tsx": openScreen("Thanks") };

  it("builds them into a page and an entry of their own", () => {
    const app = buildApp(withOpen(two), most);
    expect(app.openScreens).toEqual(["form", "thanks"]);
    expect(app.built.map((file) => [file.path, file.type.split(";")[0]]).slice(-4)).toEqual([
      ["index.html", "text/html"],
      ["app.entry.js", "text/javascript"],
      ["open/index.html", "text/html"],
      ["open/app.entry.js", "text/javascript"],
    ]);
    const page = text(app.built, "open/index.html")!;
    expect(page).toContain("<title>Kickoff checklist</title>");
    expect(page).toContain('<link rel="stylesheet" href="/__slice/kit/1/kit.css" />');
    expect(page).toContain('<script type="module" src="/open/app.entry.js"></script>');
    expect(page).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(page).toContain('"@slice/kit":"/__slice/kit/1/kit.js"');
    // Nothing of the member side is loaded by it, and nothing from another address.
    expect(page).not.toContain('src="/app.entry.js"');
    expect(page).not.toContain("app.css");
    expect(page).not.toMatch(/https?:\/\//);
    // The entry hands the open screens, and only those, to the kit's plain frame.
    expect(text(app.built, "open/app.entry.js")).toBe(
      'import { startOpen } from "@slice/kit";\nimport * as screen0 from "/open/form.tsx";\nimport * as screen1 from "/open/thanks.tsx";\n\nstartOpen({\n  "form": screen0,\n  "thanks": screen1,\n}, {"name":"Kickoff checklist"});\n',
    );
    expect(text(app.built, "open/form.tsx")).toContain('from "react/jsx-runtime"');
  });

  it("puts the first open screen first, and links the open screens' own stylesheet", () => {
    const app = buildApp(
      withOpen({
        ...two,
        "open/home.jsx": openScreen("Welcome"),
        "open/app.css": "h1 { color: teal; }",
        "open/parts/fields.ts": "export const fields = ['name'];",
        "app.css": "h1 { color: navy; }",
      }),
      most,
    );
    expect(app.openScreens).toEqual(["home", "form", "thanks"]);
    const page = text(app.built, "open/index.html")!;
    expect(page).toContain('<link rel="stylesheet" href="/open/app.css" />');
    // The member side's look is the member side's.
    expect(page).not.toContain('href="/app.css"');
    expect(text(app.built, "index.html")).not.toContain("/open/app.css");
    expect(text(app.built, "open/app.entry.js")).toContain(
      'import * as screen0 from "/open/home.jsx";',
    );
    // A part under open/ is built and served like any other file of code, and is no screen.
    expect(text(app.built, "open/parts/fields.ts")).toContain("export const fields");
  });

  it("leaves the member side exactly as it is without them", () => {
    const plain = buildApp(files(), most);
    const app = buildApp(withOpen(two), most);
    for (const path of ["index.html", "app.entry.js", "screens/home.tsx"])
      expect(text(app.built, path), path).toBe(text(plain.built, path));
    expect(app.screens).toEqual(plain.screens);
    expect(text(app.built, "app.entry.js")).not.toContain("open/");
  });

  it("builds neither file for an app with no open screen", () => {
    const plain = buildApp(files(), most);
    expect(plain.openScreens).toEqual([]);
    expect(plain.built.some((file) => file.path.startsWith("open/"))).toBe(false);
    // A part or a picture under open/ is not a screen, so there is still no page for it.
    const parts = buildApp(withOpen({ "open/parts/fields.ts": "export const fields = [];" }), most);
    expect(parts.openScreens).toEqual([]);
    expect(parts.built.map((file) => file.path)).not.toContain("open/index.html");
  });

  it("refuses the two files Slice OS writes, a file that is not an open screen, and a name twice", () => {
    for (const path of ["open/index.html", "open/app.entry.js", "open/App.Entry.js"])
      expect(said(withOpen({ ...two, [path]: "mine" })), path).toBe(
        `"${path}" is written by Slice OS for every app. Leave it out.`,
      );
    expect(said(withOpen({ "open/Form.tsx": openScreen("Sign up") }))).toBe(
      '"open/Form.tsx" is not an open screen. An open screen is one file directly in open/, named in lower-case letters, digits and hyphens and ending in .tsx or .jsx, such as open/sign-up.tsx. Put pieces open screens share in a folder under open/, such as open/parts/.',
    );
    expect(
      said(withOpen({ "open/form.tsx": openScreen("A"), "open/form.jsx": openScreen("B") })),
    ).toBe('There are two open screens named "form".');
  });

  it("allows one more stylesheet, for the open screens, and no other", () => {
    expect(said(withOpen({ ...two, "open/app.css": "h1 { color: teal; }" }))).toBe("built");
    for (const path of ["open/form.css", "open/parts/app.css", "screens/app.css"])
      expect(said(withOpen({ ...two, [path]: "h1 { color: teal; }" })), path).toContain(
        "one stylesheet of its own, named app.css",
      );
  });

  it("refuses a member's screen named open beside open pages, since both would be at /open", () => {
    const named = { "screens/open.tsx": openScreen("Open items") };
    // On its own it is a screen like any other, as it always was.
    expect(said(withOpen(named))).toBe("built");
    expect(said(withOpen({ ...named, ...two }))).toBe(
      '"screens/open.tsx": an app with files under open/ cannot have a screen named "open", because /open is where its open pages are. Give the screen another name.',
    );
  });

  it("keeps an open screen to what an outsider may be served", () => {
    expect(
      said(
        withOpen({
          "open/form.tsx":
            'import Home from "../screens/home.tsx";\nexport default function Form() {\n  return <Home />;\n}\n',
        }),
      ),
    ).toContain('open/form.tsx, line 1: "screens/home.tsx" is not under open/.');
  });
});
