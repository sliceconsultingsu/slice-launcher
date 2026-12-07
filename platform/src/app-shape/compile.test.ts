import { describe, expect, it } from "vitest";
import { checkImports, compileServer, compileSource, importsOf } from "./compile";
import {
  openScreenAddress,
  openScreenName,
  resolve,
  screenAddress,
  screenName,
  ShapeError,
} from "./rules";

const screen = `import { useState } from "react";
import { Page, Button } from "@slice/kit";
import { List } from "./parts/list.tsx";

type Task = { id: number; title: string };

export default function Home({ start }: { start: Task[] }) {
  const [tasks, setTasks] = useState<Task[]>(start);
  return (
    <Page title="Tasks">
      <List items={tasks} />
      <Button onClick={() => setTasks([])}>Clear</Button>
    </Page>
  );
}
`;
const said = (work: () => unknown) => {
  try {
    work();
    return "no refusal";
  } catch (error) {
    expect(error).toBeInstanceOf(ShapeError);
    return (error as Error).message;
  }
};

describe("building one file of an app", () => {
  it("removes the types and turns the markup into plain JavaScript", () => {
    const built = compileSource("screens/home.tsx", screen);
    expect(built).not.toContain("type Task");
    expect(built).not.toContain(": Task[]");
    expect(built).not.toContain("<Page");
    expect(built).toContain('from "react/jsx-runtime"');
    expect(built).toContain("_jsx(List, { items: tasks,} )");
    // It is JavaScript the browser can run, importing what the source imported.
    expect(importsOf("screens/home.tsx", built).map((item) => item.specifier)).toEqual([
      "react/jsx-runtime",
      "react",
      "@slice/kit",
      "./parts/list.tsx",
    ]);
  });

  it("keeps each line where it was, so an error's line is the source's line", () => {
    const built = compileSource("screens/home.tsx", screen);
    expect(importsOf("screens/home.tsx", built).at(-1)).toEqual({
      specifier: "./parts/list.tsx",
      line: 3,
    });
  });

  it("builds plain JavaScript and typed files with no markup", () => {
    expect(
      compileSource("parts/sum.ts", "export const sum = (a: number, b: number) => a + b;"),
    ).toBe("export const sum = (a, b) => a + b;");
    expect(compileSource("parts/two.js", "export const two = 2;")).toBe("export const two = 2;");
  });

  it("names the file and the line of a mistake", () => {
    expect(
      said(() =>
        compileSource("screens/a.tsx", "export default function A() {\n  return <div>;\n}"),
      ),
    ).toMatch(/^screens\/a\.tsx, line 2: Unexpected token\.$/);
  });
});

describe("what a file may import", () => {
  const files = new Set(["screens/home.tsx", "screens/parts/list.tsx", "parts/sum.ts"]);
  const check = (text: string, path = "screens/home.tsx") =>
    said(() => checkImports(path, compileSource(path, text), files));

  it("passes React, the kit and the app's own files written with their endings", () => {
    expect(check(screen)).toBe("no refusal");
    expect(check('import { sum } from "../parts/sum.ts";\nexport const x = sum(1, 2);')).toBe(
      "no refusal",
    );
    expect(check('export const later = () => import("./parts/list.tsx");')).toBe("no refusal");
  });

  it("refuses any other library, naming the file, the line and what an app can use", () => {
    const refused = check(
      'import { useState } from "react";\nimport dayjs from "dayjs";\nexport const d = dayjs();',
    );
    expect(refused).toBe(
      'screens/home.tsx, line 2: "dayjs" cannot be imported. An app can use react and @slice/kit, and its own files, and nothing else.',
    );
    expect(check('export * from "https://example.test/x.js";')).toContain("cannot be imported");
  });

  it("refuses a file the app does not have, and says to write the whole name", () => {
    expect(check('import { List } from "./parts/list";\nexport const l = List;')).toContain(
      'the app has no file "screens/parts/list". Write the file\'s whole name, ending included',
    );
    expect(check('import { x } from "./missing.tsx";\nexport const y = x;')).toContain(
      'no file "screens/missing.tsx"',
    );
  });

  it("refuses a path that climbs out of the app, and an import worked out as the app runs", () => {
    expect(check('import { x } from "../../up.ts";\nexport const y = x;')).toContain(
      "is outside the app",
    );
    expect(check("export const load = (name: string) => import(name);")).toContain(
      "import() needs the file's name written out as plain text",
    );
  });
});

describe("what a file under open/ may import", () => {
  // Everything under open/ is served to people outside Slice, so it may not pull in a file that
  // is not.
  const files = new Set([
    "open/form.tsx",
    "open/parts/fields.ts",
    "parts/list.tsx",
    "screens/home.tsx",
  ]);
  const check = (text: string, path = "open/form.tsx") =>
    said(() => checkImports(path, compileSource(path, text), files));

  it("passes React, the kit and other files under open/", () => {
    expect(
      check(
        'import { useState } from "react";\nimport { Page } from "@slice/kit";\nimport { fields } from "./parts/fields.ts";\nexport default function Form() {\n  const [at] = useState(0);\n  return <Page title={fields[at]} />;\n}',
      ),
    ).toBe("no refusal");
    expect(check('export const later = () => import("./parts/fields.ts");')).toBe("no refusal");
    expect(
      check('import { fields } from "../form.tsx";\nexport const f = fields;', "open/parts/a.ts"),
    ).toBe("no refusal");
  });

  it("refuses a file that is not under open/, and says why", () => {
    expect(check('import { List } from "../parts/list.tsx";\nexport const l = List;')).toBe(
      'open/form.tsx, line 1: "parts/list.tsx" is not under open/. A file under open/ is served to people outside Slice, so it can import react, @slice/kit and other files under open/, and nothing else.',
    );
    expect(
      check('const one = 1;\nexport const later = () => import("../screens/home.tsx");'),
    ).toContain('open/form.tsx, line 2: "screens/home.tsx" is not under open/.');
  });

  it("lets a member's screen use what is under open/, so a preview and the page share a part", () => {
    expect(
      check(
        'import { fields } from "../open/parts/fields.ts";\nexport const f = fields;',
        "screens/home.tsx",
      ),
    ).toBe("no refusal");
  });
});

describe("the shape's own rules", () => {
  it("names an open screen from its file and gives it an address", () => {
    expect(openScreenName("open/form.tsx")).toBe("form");
    expect(openScreenName("open/home.jsx")).toBe("home");
    expect(openScreenName("open/sign-up.tsx")).toBe("sign-up");
    // Not open screens: nested files, capital letters, files that are not markup, and other
    // folders, one of which only starts the same way.
    for (const path of [
      "open/parts/list.tsx",
      "open/Form.tsx",
      "open/fields.ts",
      "screens/form.tsx",
      "opening/form.tsx",
    ])
      expect(openScreenName(path), path).toBeNull();
    expect(openScreenAddress("home")).toBe("/open");
    expect(openScreenAddress("form")).toBe("/open/form");
  });

  it("finds the file a relative import means", () => {
    expect(resolve("screens/home.tsx", "./parts/list.tsx")).toBe("screens/parts/list.tsx");
    expect(resolve("screens/home.tsx", "../parts/sum.ts")).toBe("parts/sum.ts");
    expect(resolve("home.tsx", "../x.ts")).toBeNull();
  });

  it("names a screen from its file and gives it an address", () => {
    expect(screenName("screens/home.tsx")).toBe("home");
    expect(screenName("screens/team-tasks.jsx")).toBe("team-tasks");
    // Not screens: other folders, nested files, capital letters, and files that are not markup.
    for (const path of ["parts/home.tsx", "screens/a/b.tsx", "screens/Home.tsx", "screens/x.ts"])
      expect(screenName(path)).toBeNull();
    expect(screenAddress("home")).toBe("/");
    expect(screenAddress("tasks")).toBe("/tasks");
  });
});

describe("building an app's server code", () => {
  const server = `import { serve, refuse, type Config } from "@slice/server";

const kept: Config = { api: { "GET /api/hello": ({ me }) => ({ hello: me.id }) } };
export default serve({
  ...kept,
  tools: {
    stop: () => {
      throw refuse(403, "Not you.");
    },
  },
});
`;
  type Worker = { fetch(request: Request, env: { DB: unknown }): Promise<Response> };
  const run = async (built: string) =>
    (
      (await import(
        /* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(built).toString("base64")}`
      )) as { default: Worker }
    ).default;

  it("puts Slice OS's server side in front of it, as one module that imports nothing and runs", async () => {
    const built = compileServer("server.ts", server);
    expect(importsOf("server.ts", built)).toEqual([]);
    expect(built).not.toContain(": Config");
    const worker = await run(built);
    // What server.ts imported is Slice OS's own: a tool's refusal is answered in its words.
    const answer = await worker.fetch(
      new Request("https://notes.slice.example/__slice/tools/stop", {
        method: "POST",
        headers: { "X-Slice-Member-Id": "ana" },
      }),
      { DB: {} },
    );
    expect([answer.status, await answer.json()]).toEqual([403, { error: "Not you." }]);
  });

  it("takes what is exported by default under a name, too", async () => {
    const built = compileServer(
      "server.ts",
      'import { serve } from "@slice/server";\nconst app = serve({});\nexport { app as default };\n',
    );
    const worker = await run(built);
    const answer = await worker.fetch(
      new Request("https://notes.slice.example/api/x", { headers: { "X-Slice-Member-Id": "a" } }),
      { DB: {} },
    );
    expect(answer.status).toBe(404);
  });

  it("refuses any import but the server side of the kit, with the line", () => {
    expect(
      said(() =>
        compileServer(
          "server.ts",
          'import { serve } from "@slice/server";\nimport x from "./parts/x.ts";\nexport default serve(x);',
        ),
      ),
    ).toBe(
      'server.ts, line 2: "./parts/x.ts" cannot be imported. An app\'s server code is one file, and it imports only "@slice/server".',
    );
    expect(
      said(() => compileServer("server.ts", 'import React from "react";\nexport default React;')),
    ).toContain('"react" cannot be imported');
    expect(
      said(() => compileServer("server.ts", "const name = 'x';\nexport default import(name);")),
    ).toContain("line 2: import() cannot be imported");
  });

  it("needs something exported by default, and code that can run inside a function", () => {
    expect(
      said(() =>
        compileServer(
          "server.ts",
          'import { serve } from "@slice/server";\nexport const app = serve({});',
        ),
      ),
    ).toBe(
      "server.ts: export what the app keeps by default: export default serve({ data: { ... } }).",
    );
    expect(
      said(() =>
        compileServer(
          "server.ts",
          'import { serve } from "@slice/server";\nconst kept = {};\nawait Promise.resolve();\nexport default serve(kept);',
        ),
      ),
    ).toBe(
      'server.ts, line 3: this cannot run as server code. "await" works only inside a function.',
    );
    expect(said(() => compileServer("server.ts", "export default {"))).toContain(
      "server.ts, line 1",
    );
  });
});
