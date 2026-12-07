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

const LIST_HOME = `import { useState } from "react";
import { Button, Empty, Field, Notice, Page, Person, Section, track, useData } from "@slice/kit";

type Item = { title: string; done: boolean };

export default function Home() {
  // Everyone who can open the app reads the same list. server.ts says who may change it.
  const items = useData<Item>("items");
  const [title, setTitle] = useState("");
  const [said, setSaid] = useState("");
  // Each change is tried, and what Slice OS refuses is shown in its own words.
  const attempt = (change: Promise<unknown>) =>
    change.then(() => setSaid("")).catch((error: Error) => setSaid(error.message));
  return (
    <Page title="Shared list">
      {(said || items.error) && <Notice kind="error">{said || items.error}</Notice>}
      {items.canAdd && (
        <Section title="Add an item">
          <Field label="Item" value={title} onChange={setTitle} maxLength={500} />
          <Button
            onClick={() =>
              attempt(
                items.add({ title }).then(() => {
                  setTitle("");
                  // Counted for the people who run the app, under a name app.json lists.
                  track("item_added");
                }),
              )
            }
          >
            Add
          </Button>
        </Section>
      )}
      {items.rows?.length === 0 && (
        <Empty title="Nothing here yet">
          <p>Add the first item. Everyone this app is shared with will see it.</p>
        </Empty>
      )}
      {items.rows && items.rows.length > 0 && (
        <Section title="Items">
          <ul className="items">
            {items.rows.map((item) => (
              <li key={item.id}>
                <Person name={item.by.name} size={28} />
                <span className="item-title">{item.done ? <s>{item.title}</s> : item.title}</span>
                {item.can.change && (
                  <Button
                    kind="secondary"
                    onClick={() => attempt(items.change(item.id, { done: !item.done }))}
                  >
                    {item.done ? "Not done" : "Done"}
                  </Button>
                )}
                {item.can.remove && (
                  <Button kind="secondary" onClick={() => attempt(items.remove(item.id))}>
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </Page>
  );
}
`;

const LIST_SERVER = `import { serve } from "@slice/server";

// What the app keeps on Slice OS, and who may change it. Slice OS applies these rules to the
// app's screens and to its tools alike. A screen is only told what the person may do.
export default serve({
  data: {
    items: {
      fields: { title: "text", done: "boolean" },
      see: "everyone",
      add: "everyone",
      // "own" is the person who added the entry. The app's owners and editors may always do
      // everything.
      change: "own",
      remove: "own",
    },
  },
  // Tools for a member's AI. Each is listed in app.json, under "tools", by the same name, and
  // follows the same rules as the screens, for the person whose AI is calling.
  tools: {
    list_items: async (_input, { data }) => ({
      items: (await data.items.list({ limit: 50 })).rows,
    }),
    add_item: async (input, { data }) => ({
      added: await data.items.add({ title: input.title }),
    }),
  },
});
`;

const LIST_CSS = `.items {
  list-style: none;
  margin: 0;
  padding: 0;
}
.items li {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--line);
}
.items li:first-child {
  border-top: 0;
}
.item-title {
  flex: 1 1 12rem;
  overflow-wrap: anywhere;
}
`;

/** The tools the list starter's server.ts answers, as its app.json lists them. */
export const LIST_TOOLS = [
  {
    name: "list_items",
    description: "List the newest items on this app's shared list, with who added each and when.",
    readOnly: true,
  },
  {
    name: "add_item",
    description: "Add one item to this app's shared list, as the signed-in member.",
    readOnly: false,
    input: {
      type: "object",
      properties: {
        title: { type: "string", description: "The item, up to 500 characters.", maxLength: 500 },
      },
      required: ["title"],
    },
  },
];

/**
 * The starter for an app that saves something everyone it is shared with can see: one list,
 * kept on Slice OS by server.ts, a screen that reads and changes it, and two tools for a
 * member's AI. Only for when server code is switched on.
 */
export function listStarter(name: string, description: string): SentFile[] {
  return [
    {
      path: "app.json",
      text: `${JSON.stringify(
        {
          shape: SHAPE,
          name,
          description,
          sections: [
            { screen: "home", label: "List", icon: "list" },
            { screen: "about", label: "About", icon: "document" },
          ],
          // What the app counts for the people who run it: track("item_added") in a screen.
          events: [{ name: "item_added", label: "Items added" }],
          tools: LIST_TOOLS,
        },
        null,
        2,
      )}\n`,
    },
    { path: "guide.md", text: `# ${name}\n\n${description}\n` },
    { path: "screens/home.tsx", text: LIST_HOME },
    { path: "screens/about.tsx", text: ABOUT },
    { path: "server.ts", text: LIST_SERVER },
    { path: "app.css", text: LIST_CSS },
  ];
}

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
