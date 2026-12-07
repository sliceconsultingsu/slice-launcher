// The app every new app in the shape starts from: two screens that already work, written with
// the kit and listed as the two sections of the app's bar. The guide a member's AI reads carries it, and the tests build it, so what an AI is
// told to start from is always something Slice OS can build.
import type { SentFile } from "../member-apps/publish";
import { SHAPE } from "./rules";

const HOME = `import { Button, Page, Person, Section, useMe, useStored } from "@slice/kit";

export default function Home() {
  const me = useMe();
  // Kept in this browser only. Nobody else sees it, and it is not there on another device.
  const [count, setCount] = useStored("count", 0);
  return (
    <Page title={me ? \`Hello, \${me.name || "there"}.\` : "Hello."}>
      <Section title="A place to start">
        <p>
          {me && <Person name={me.name} size={28} />} This is the app's first screen. It is the
          file screens/home.tsx.
        </p>
        <Button onClick={() => setCount(count + 1)}>
          Pressed {count} {count === 1 ? "time" : "times"}
        </Button>
      </Section>
    </Page>
  );
}
`;

const ABOUT = `import { Empty, Page, Section } from "@slice/kit";

export default function About() {
  return (
    <Page title="About this app">
      <Section title="How this app is put together">
        <p>
          Every file in screens/ is a screen. This one is at /about. The app's bar is drawn by
          Slice OS from the "sections" in app.json.
        </p>
      </Section>
      <Empty title="Nothing here yet">
        <p>Use Empty where a list or a screen has nothing to show, and say what to do next.</p>
      </Empty>
    </Page>
  );
}
`;

/** The starter's files, named and described as the app is. */
export function starter(name: string, description: string): SentFile[] {
  return [
    {
      path: "app.json",
      text: `${JSON.stringify(
        {
          shape: SHAPE,
          name,
          description,
          sections: [
            { screen: "home", label: "Home", icon: "home" },
            { screen: "about", label: "About", icon: "document" },
          ],
        },
        null,
        2,
      )}\n`,
    },
    { path: "guide.md", text: `# ${name}\n\n${description}\n` },
    { path: "screens/home.tsx", text: HOME },
    { path: "screens/about.tsx", text: ABOUT },
  ];
}
