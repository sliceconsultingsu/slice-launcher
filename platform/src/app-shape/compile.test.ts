import { describe, expect, it } from "vitest";
import { checkImports, compileSource, importsOf } from "./compile";
import { resolve, screenAddress, screenName, ShapeError } from "./rules";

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

describe("the shape's own rules", () => {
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
