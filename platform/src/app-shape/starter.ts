// The app every new app in the shape starts from: two screens that already work, written with
// the kit. The guide a member's AI reads carries it, and the tests build it, so what an AI is
// told to start from is always something Slice OS can build.
import type { SentFile } from "../member-apps/publish";
import { SHAPE } from "./rules";

const HOME = `import { Button, Link, Page, Section, useMe, useStored } from "@slice/kit";

export default function Home() {
  const me = useMe();
  // Kept in this browser only. Nobody else sees it, and it is not there on another device.
  const [count, setCount] = useStored("count", 0);
  return (
    <Page title={me ? \`Hello, \${me.name || "there"}.\` : "Hello."}>
      <Section title="A place to start">
        <p>This is the app's first screen. It is the file screens/home.tsx.</p>
        <Button onClick={() => setCount(count + 1)}>
          Pressed {count} {count === 1 ? "time" : "times"}
        </Button>
      </Section>
      <p>
        <Link to="/about">About this app</Link>
      </p>
    </Page>
  );
}
`;

const ABOUT = `import { Link, Notice, Page } from "@slice/kit";

export default function About() {
  return (
    <Page title="About this app">
      <Notice>Every file in screens/ is a screen. This one is at /about.</Notice>
      <p>
        <Link to="/">Back to the first screen</Link>
      </p>
    </Page>
  );
}
`;

/** The starter's files, named and described as the app is. */
export function starter(name: string, description: string): SentFile[] {
  return [
    { path: "app.json", text: `${JSON.stringify({ shape: SHAPE, name, description }, null, 2)}\n` },
    { path: "guide.md", text: `# ${name}\n\n${description}\n` },
    { path: "screens/home.tsx", text: HOME },
    { path: "screens/about.tsx", text: ABOUT },
  ];
}
