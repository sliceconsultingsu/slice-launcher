// What the launcher hands a member's AI before it builds an app: how to work with someone who has
// never built one, the rules in one place, and a small starter app that already works. The
// numbers come from the code's own limits, so the guide cannot drift from what the launcher does.
import { MOST_EVENTS } from "../app-shape/kit/names";
import { MOST } from "../app-shape/server";
import { listStarter, starter as shapeStarter } from "../app-shape/starter";
import {
  MAX_TOOL_DESCRIPTION,
  MAX_TOOL_NAME,
  MAX_TOOL_RESULT_BYTES,
  MAX_TOOLS,
  TOOL_MILLISECONDS,
} from "./app-tools";
import { FILE_LIMITS } from "../files/rules";
import { OPEN_LIMITS } from "./open";
import { LARGE, MAX_BUNDLE_BYTES, MAX_FILE_BYTES, MAX_FILES, MAX_GUIDE } from "./publish";
import { APP_LIMIT } from "./rules";

const megabytes = (bytes: number) => `${bytes / (1024 * 1024)} MB`;

// The starter's files avoid template literals so they can sit in this file unescaped.
const INDEX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>My app</title>
    <link rel="stylesheet" href="css/site.css" />
  </head>
  <body>
    <header>
      <h1>My app</h1>
      <p id="greeting">Loading…</p>
    </header>
    <main id="main">
      <p>Replace this with what the app is for.</p>
    </main>
    <script src="js/app.js"></script>
  </body>
</html>
`;

const SITE_CSS = `:root {
  --ink: #1d1d1b;
  --muted: #5f5b53;
  --line: #ddd8cf;
  --surface: #fffdf8;
  --page: #f9f8f5;
  --accent: #a0401c;
}
* {
  box-sizing: border-box;
}
body {
  margin: 0;
  background: var(--page);
  color: var(--ink);
  font:
    16px/1.5 system-ui,
    sans-serif;
}
header,
main {
  max-width: 720px;
  margin: 0 auto;
  padding: 24px;
}
h1 {
  margin: 0 0 4px;
}
#greeting {
  margin: 0;
  color: var(--muted);
}
`;

const APP_JS = `// Who is using the app. Slice OS answers this; it never includes an email address.
fetch("/__slice/me")
  .then(function (response) {
    return response.json();
  })
  .then(function (me) {
    document.getElementById("greeting").textContent = "Hello, " + (me.name || "there") + ".";
  })
  .catch(function () {
    document.getElementById("greeting").textContent = "";
  });
`;

const FOLDER_RECIPE = `python3 - <<'PY' > bundle.json
import base64, json, os, sys
root = "app"  # the folder that holds index.html
text = {".html", ".css", ".js", ".mjs", ".json", ".txt", ".md", ".csv", ".svg"}
files = []
for folder, _, names in os.walk(root):
    for name in names:
        path = os.path.join(folder, name)
        relative = os.path.relpath(path, root).replace(os.sep, "/")
        data = open(path, "rb").read()
        if os.path.splitext(name)[1].lower() in text:
            files.append({"path": relative, "text": data.decode("utf-8")})
        else:
            files.append({"path": relative, "base64": base64.b64encode(data).decode("ascii")})
json.dump({
    "name": "The app's name",
    "description": "One line on what it is for.",
    "guide": open("GUIDE.md", encoding="utf-8").read(),
    "files": files,
}, sys.stdout)
PY
curl -sS -X POST -H "Content-Type: application/json" --data-binary @bundle.json "THE ADDRESS FROM slice_app_upload"`;

const thousands = (value: number) => value.toLocaleString("en-US");

// How an app in the shape saves data and offers tools. Only for when server code is on.
const DATA_SECTION = `## Saving data in the shape

An app saves data on Slice OS with one more file, server.ts, at the top of its files. In it the app says what it keeps and who may change it, and Slice OS does the rest. You write no SQL, no addresses and no checks of your own: the rules you give are applied on Slice OS, to the app's screens and to its tools alike, where a page cannot get around them. "shapeListStarter" in this result is an app that keeps one shared list, with two tools: start from it when the member needs something saved or shared between people.

server.ts is one file. It imports "@slice/server" and nothing else, and exports what serve() returns by default:

\`\`\`
import { serve } from "@slice/server";

export default serve({
  data: {
    tasks: {
      fields: { title: "text", notes: "long?", points: "number?", done: "boolean", due: "date?", owner: "member?", stage: ["open", "closed"] },
      see: "everyone",
      add: "everyone",
      change: "own",
      remove: "own",
    },
  },
});
\`\`\`

- "data" names the app's lists, up to ${MOST.lists}, each in lower-case letters, digits and underscores. A list has up to ${MOST.fields} "fields".
- A field is "text" (up to ${thousands(MOST.text)} characters), "long" (up to ${thousands(MOST.long)}), "number", "boolean", "date" (written as 2026-12-31), "member" (a member's ID, as in useMe().id), or a list of choices such as ["open", "closed"]. Put "?" after a kind to let the field be left empty: "date?". A boolean that is left out is false. A field cannot be named id, by, at, changed or can.
- "see", "add", "change" and "remove" say who may: "everyone" (everyone who can open the app), "own" (the person who added the entry; as "see" it means each person is shown only their own entries), "managers" (the app's owners and editors), or { power: "approve" } (the people given that power, which is one of "powers" in app.json). Owners and editors may always do everything. Left out, "see" and "add" are "everyone" and "change" and "remove" are "own".
- Slice OS adds to every entry: id, by ({ id, name }: who added it), at (when), changed (when it was last changed, or null), and can ({ change, remove }: what the person looking at it may do).
- The lists are kept in the app's own database, which every version of the app shares, so a preview changes the same entries as the live app. A list holds up to ${thousands(MOST.entries)} entries. Changing a list's fields later is safe: a field you add is empty on the entries already there, and one you take out is no longer shown. A list you rename starts empty, so do not rename one that has entries.

In a screen, useData("tasks") from "@slice/kit" is that list: { rows, error, more, canAdd, add(values), change(id, values), remove(id), reload(), loadMore() }. "rows" is null until Slice OS has answered, then the newest ${MOST.page} entries, newest first; loadMore() adds older ones while "more" is true. "error" says why the list could not be read. add, change and remove each return a promise, which fails with an Error whose message is Slice OS's refusal in plain words, such as 'Fill in "title".': show that message in a Notice. Show the form for adding only when canAdd is true, and an entry's buttons only when its can.change and can.remove are. Never decide in a screen who may do what; change the rules in server.ts.

For more than the lists themselves, give serve() an "api": { "POST /api/tasks/:id/close": async ({ me, data, params, body, db }) => ({ ... }) }. The address is under /api/ and not under /api/data, parts written ":id" arrive in "params", "body" is the JSON that was sent, and what the function returns is sent back as JSON. "me" is { id, name, manager, powers }, as Slice OS says, never from the page. data.tasks has list({ before, limit }), get(id), add(values), change(id, values) and remove(id), each under the list's rules for the person asking. To refuse, throw refuse(403, "Only the lead can close a task."), with refuse imported from "@slice/server". "db" is the app's database itself (SQLite, through Cloudflare D1), for a question the lists cannot answer: make tables of your own with CREATE TABLE IF NOT EXISTS, and leave the table slice_entries to Slice OS. A screen calls an address of the app's own with fetch.

Server code cannot call any other service, holds no secrets, and gets 50 ms of processing and at most 1 MB in a request. It reads Slice's history with fetch("https://slice.internal/history/..."), as described below for worker.js.

### Tools for a member's AI, in the shape

An app with server.ts can offer tools: things the AI of the people it is shared with can do in the app, such as finding an entry or adding one. Offer them only if the member wants the app used that way; most apps need none.

- List them in app.json under "tools", up to ${MAX_TOOLS}: { "name", "description", "readOnly", "power" (optional), "input" (optional) }, as described under "Tools for a member's AI" below. Do not send "tools" beside the files.
- Answer each one in server.ts, under "tools", by the same name: tools: { find_tasks: async (input, { me, data }) => ({ tasks: (await data.tasks.list()).rows }) }. The function is given the input, which Slice OS has already checked against the tool's "input", and what it returns is the answer: a JSON object of up to ${MAX_TOOL_RESULT_BYTES / 1024} KB within ${TOOL_MILLISECONDS / 1000} seconds. "data" follows the lists' rules for the person whose AI is calling, so a tool cannot do what that person could not do in the app. To refuse, throw refuse(403, "...").
- They reach people at once, as described below. Publish as a preview to try them.

`;

// Where the guide sends an AI for screens people outside Slice can open. The whole of it is a
// part of its own (openGuide), handed over when asked for, so the guide stays one tool result.
const OPEN_POINTER = `## Screens for people outside Slice

An app can have screens anyone opens without signing in, from a link or a QR code, such as a sign-up form. Before building one, call slice_app_guide again with { "about": "open" } and follow what it says.

`;

// The example's files avoid template literals so they can sit in this file unescaped.
const OPEN_SCREEN = `import { useState } from "react";
import { Button, Field, Notice, Page, Section } from "@slice/kit";

export default function SignUp() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<{ kind: "note" | "error"; text: string } | null>(null);

  async function send() {
    setSending(true);
    setSaid(null);
    try {
      const answer = await fetch("/api/open/sign-ups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email }),
      });
      if (answer.ok) {
        setName("");
        setEmail("");
        setSaid({ kind: "note", text: "Thank you. You are on the list." });
      } else {
        // What was typed stays in the form, so the person can send it again.
        const told = await answer.json().catch(() => null);
        setSaid({ kind: "error", text: told?.error ?? "That did not go through. Try again in a minute." });
      }
    } catch {
      setSaid({ kind: "error", text: "That did not go through. Check your connection and try again." });
    }
    setSending(false);
  }

  return (
    <Page title="Info night sign-up">
      <Section>
        <p>Slice Consulting keeps your name and email address to send you the details of info night, and for nothing else.</p>
        <Field label="Name" value={name} onChange={setName} />
        <Field label="Email address" type="email" value={email} onChange={setEmail} />
        {said && <Notice kind={said.kind}>{said.text}</Notice>}
        <Button onClick={send} disabled={sending || !name || !email}>Sign up</Button>
      </Section>
    </Page>
  );
}`;

const OPEN_SERVER = `import { refuse, serve } from "@slice/server";

export default serve({
  data: {
    // Only the app's owners and editors read it, on a member screen, with useData("sign_ups").
    sign_ups: { fields: { name: "text", email: "text" }, see: "managers", add: "managers", change: "managers", remove: "managers" },
  },
  api: {
    "POST /api/open/sign-ups": async ({ data, body }) => {
      const sent = (body ?? {}) as { name?: unknown; email?: unknown };
      if (typeof sent.email !== "string" || !sent.email.includes("@")) throw refuse(400, "Write an email address.");
      await data.sign_ups.add({ name: sent.name, email: sent.email });
      return { ok: true };
    },
  },
});`;

const OPEN_GUIDE = `# Screens for people outside Slice

Every address of an app asks for a Slice sign-in, except its open screens: screens anyone can open from a link or a QR code, such as a sign-up form for an info night. Build them only when the member wants people who are not members to use something. Nobody is identified on an open screen, a member included, and what an open screen collects is kept by the app.

Tell the member, before you build, that a Slice admin has to open the app before anyone outside Slice can use these screens. Only a Slice admin can, on the app's page in Slice OS, under "Open pages"; you cannot ask for it. Until then people outside Slice are asked to sign in. Someone who can open the app can try its open screens first, signed in, and is answered exactly as an outsider will be. Publish as a preview and try them at the app's own address before anything goes live.

## The files

- open/sign-up.tsx is an open screen, at https://<app id>.<Slice's host>/open/sign-up. Every .tsx file directly in open/ is one, at its own name: lower-case letters, digits and hyphens, with a React component as its default export. open/home.tsx, if there is one, is at "/open".
- Anything else under open/, in a folder such as open/parts/ or open/media/, is a piece, a picture or data for the open screens. open/app.css is their stylesheet; the app's own app.css is not loaded there. Use a picture by its address: <img src="/open/media/logo.png" alt="..." />.
- Everything under open/ is served to anyone, so put nothing there that is for members. A file under open/ imports only "react", "@slice/kit" and other files under open/. An app with files under open/ cannot have a member screen named "open".
- Slice OS draws an open screen in a plain frame: Slice's look, no bar, no sections, no link into Slice OS, and one line at the foot saying that a member of Slice Consulting made the page. Do not list open screens in "sections", and do not write a frame or a foot of your own.
- The kit's components, useStored, useScreen, go and Link work on an open screen: <Link to="/open/thanks"> shows another open screen. A link to one of the app's member screens loads that page, which asks for a sign-in.
- useMe, usePerson, useData and track are for members. On an open screen they answer as nobody without asking Slice OS: useMe() and usePerson() give null, useData() gives no rows and the error "This list is for members.", and track() counts nothing. Do not use them there.
- An open screen talks to its app only with fetch("/api/open/..."), which needs server.ts.

## The server code

- In server.ts, an "api" address that starts with /api/open/ is answered for people outside Slice, and only for them. Nothing else is: the lists under /api/data, the app's tools and every other address refuse an outsider. Slice OS marks each such request with the header X-Slice-Outside and says nothing of who sent it, even when a member did.
- There, "outside" is true and "me" is { id: "outside", name: "", manager: false, powers: [] }. The request carries what the page sent and three headers (Content-Type, Accept, Accept-Language): no cookie, no name, no network address. Nothing tells one visitor from another, so do not try to.
- There, data.<list> does what the route asks whatever the list's rules say, because the route is the app deciding what an outsider may do. So decide in the route: check what was sent, add only what the form is for, and return nothing from a list unless every visitor may read it. An entry an outsider adds has "by" { id: "outside", name: "" }.
- Give a list that outsiders fill "see", "add", "change" and "remove" of "managers" (or a power), so that only the right members read it, on a member screen with useData.
- A request that changes something is accepted only from the app's own pages, which a fetch from an open screen is.
- The limits are for the whole app, not for each visitor: ${OPEN_LIMITS.bodyBytes / 1024} KB in one request, ${OPEN_LIMITS.changesAMinute} changes a minute, ${OPEN_LIMITS.readsAMinute} reads a minute and ${thousands(OPEN_LIMITS.changesADay)} changes a day. Past one, Slice OS answers 429 (413 for a request that is too large) with { "error": "..." }, a sentence to show the person.
- Nothing checks that a visitor is a person, so an open form collects some junk. Keep the form short and let the list's fields check what is sent.

## What an open page should say

- Say on the page who is collecting what and why, and ask for no more than the purpose needs.
- Never ask for a password, or for anything that signs a person in anywhere.
- Keep what the person typed when a submission is refused, and say plainly to try again.
- Put anything that is not meant for every visitor behind an ID that cannot be guessed, such as crypto.randomUUID() made in server.ts, since an open address has no other lock.
- Search engines are told not to list open pages. People reach one by its link, so give the member the address to share or to put in a QR code.

## An example

One open screen and the address it sends to. Add a member screen that reads the list with useData("sign_ups") for the people who run the app.

open/sign-up.tsx:

\`\`\`
${OPEN_SCREEN}
\`\`\`

server.ts:

\`\`\`
${OPEN_SERVER}
\`\`\`
`;

const OPEN_OFF = `# Screens for people outside Slice

An app cannot have screens for people outside Slice yet: every address of an app asks for a Slice sign-in. Tell the member so plainly if what they want needs people who are not members to use it, and do not put files under open/.
`;

/**
 * How to build screens people outside Slice can open (docs/member-apps.md, "Pages open to people
 * outside Slice"), for an AI that asks slice_app_guide about them. While open pages are switched
 * off for all of Slice OS, or an app cannot have server code, it says only that there are none.
 */
export function openGuide(options: { enabled: boolean; server: boolean }): string {
  return options.enabled && options.server ? OPEN_GUIDE : OPEN_OFF;
}

// The example's file avoids template literals so it can sit in this file unescaped.
const FILES_SCREEN = `import { useEffect, useState } from "react";
import { Button, Empty, Notice, Page, Section, TextArea, useFile } from "@slice/kit";

export default function Home() {
  const open = useFile();
  const id = open.file ? open.file.id : null;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ kind: "note" | "error"; text: string } | null>(null);
  const [over, setOver] = useState<{ keepCopy(): Promise<unknown>; giveUp(): Promise<void> } | null>(null);

  // Read the file when it is opened, and again only when another file takes its place.
  useEffect(() => {
    if (!id) return;
    open.read().then(
      (bytes) => setText(new TextDecoder().decode(bytes)),
      (error) => setSaid({ kind: "error", text: error.message }),
    );
  }, [id]);

  async function run(work: () => Promise<string>) {
    setBusy(true);
    setSaid(null);
    try {
      const done = await work();
      if (done) setSaid({ kind: "note", text: done });
    } catch (error) {
      // What the person wrote stays on the screen, so they can try again.
      setSaid({ kind: "error", text: (error as Error).message });
    }
    setBusy(false);
  }
  const body = () => new Blob([text], { type: "text/plain" });
  const save = () =>
    run(async () => {
      const result = await open.save(body());
      if (result.saved) return "Saved as version " + result.file.version + ".";
      setOver(result);
      return "";
    });
  const copy = (name: string) =>
    run(async () => "Saved to your Files as " + (await open.saveCopy(name, body())).name + ".");

  if (open.loading) return <Page title="Notes"><Notice>Opening the file…</Notice></Page>;
  return (
    <Page
      title={open.file ? open.file.name : "Notes"}
      actions={
        <>
          {open.canSave && <Button onClick={save} disabled={busy}>Save</Button>}
          <Button kind="secondary" onClick={() => copy(open.file ? open.file.name : "Notes.txt")} disabled={busy}>
            {open.file ? "Save a copy" : "Save to Files"}
          </Button>
        </>
      }
    >
      {open.error && <Notice kind="error">{open.error}</Notice>}
      {said && <Notice kind={said.kind}>{said.text}</Notice>}
      {over && (
        <Notice kind="error">
          Someone saved a newer version while you were working. Your changes are not saved yet.{" "}
          <Button onClick={() => run(async () => { await over.keepCopy(); setOver(null); return "Kept as a copy in your Files."; })}>
            Keep mine as a copy
          </Button>{" "}
          <Button kind="secondary" onClick={() => run(async () => { await over.giveUp(); setOver(null); setText(new TextDecoder().decode(await open.read())); return "This is the newer version."; })}>
            Drop my changes
          </Button>
        </Notice>
      )}
      {!open.file && !open.error && (
        <Empty title="No file is open">
          Open a text file from Files with Open with, or write here and save it to your Files.
        </Empty>
      )}
      <Section>
        <TextArea label="Text" value={text} onChange={setText} />
      </Section>
    </Page>
  );
}`;

const FILES_GUIDE = `# Opening a person's files

Members keep files in Files on Slice OS. An app can open one of them and save it back, when a person chooses it. Read this before building an app that views or edits files.

## How a file reaches an app

- Say what the app opens in app.json: "opens": ["txt", "md"], up to ${FILE_LIMITS.openEndings} endings. An ending is what follows the last full stop of a file's name, in small letters and digits.
- In Files, a file with one of those endings then has "Open with" in its menu, where the person picks the app, and the app opens with that file. An app gets only a file a person chose in Files, or one the app itself made. It cannot list a person's files, search them or open one by name, so do not build a file picker.
- At first only the app's owners and editors are offered it. Other members are offered it only once a Slice admin agrees, on the app's page on Slice OS. You cannot ask for that: the member must ask a Slice admin. An ending added to "opens" later has to be agreed too.
- The app acts as the person. It reads what they can read, and saves a newer version only if they own the file or are an editor of it. It keeps the file for ${FILE_LIMITS.openDays} days after it was last used, and the person can take it away in Files at any time.
- An app opened from its own tile has no file. Show what to do then (open a file from Files, or start a new one here), and make a new file with saveCopy.

## In a screen

useFile() from "@slice/kit" gives { file, loading, error, canSave, read(), save(body), saveCopy(name, body) }. Every screen of the app is given the same file.

- "file" is { id, name, kind, bytes, version, role }, or null: while "loading" is true, when the app was opened without a file, and when the file could not be opened. "error" is then Slice OS's sentence: show it in a Notice.
- read() gives the file's newest bytes as an ArrayBuffer, and a save after it is made from the version that was read. Read when the file's id changes, not each time the screen is drawn, and show the person what was read: never read again over work they have not saved without asking them.
- save(body) saves a Blob as the next version. Offer it only when "canSave" is true. It answers { saved: true, file }, or { saved: false, keepCopy(), giveUp() } when someone else saved a newer version first: nothing is saved over what the person has not seen. Say so, and offer both. keepCopy() keeps their work as a new file of their own, which becomes the open file; giveUp() drops it, and read() then gives the newer version to show in its place, so the person can go on working.
- saveCopy(name, body) makes a new file of the person's own, which becomes the open file. Use it for "Save a copy", for a new file, and for someone who can only read the file.
- save and saveCopy also take onProgress(bytesSent), for a large file. Each fails with an Error whose message is Slice OS's sentence: show it, and keep what the person made on the screen.
- A file can be up to 1 GB, and a person has 5 GB. An open file is held in the page's memory, so say plainly when one is too large for the app to work on.

## Three rules

1. Every file the app saves is an ordinary file that opens outside Slice: a .csv any spreadsheet opens, a .png any viewer shows. Never save a format of the app's own under an ordinary ending.
2. Save over a file only when the app understood everything in it. If it could not read or keep some part (a formula, a layer, a track, formatting), say so before the person changes anything, and save with saveCopy, never over the original.
3. Saving is the person's act. Save when they press Save, never on a timer and never on every change: each save is one of the ${FILE_LIMITS.versions} versions Files keeps of a file, and the oldest is dropped to make room.

## An example

A screen that opens a text file, changes it and saves it, for an app whose app.json says "opens": ["txt", "md"].

screens/home.tsx:

\`\`\`
${FILES_SCREEN}
\`\`\`
`;

const FILES_OFF = `# Opening a person's files

An app cannot open a person's files yet: Open with is not switched on for Slice OS. Tell the member so plainly if what they want is an app that views or edits files kept in Files, and do not use useFile or put "opens" in app.json.
`;

/**
 * How to build an app that opens a person's files (docs/files.md, "Open with"), for an AI that
 * asks slice_app_guide about it. While Open with is switched off it says only that no app can.
 */
export function filesGuide(options: { enabled: boolean }): string {
  return options.enabled ? FILES_GUIDE : FILES_OFF;
}

const TOOLS_SECTION = `## Tools for a member's AI

An app with worker.js can offer tools: things the AI of the people it is shared with can do in the app, such as finding an entry or adding one. Offer them only if the member wants the app used that way; most apps need none.

- List them in "tools" when you publish, up to ${MAX_TOOLS}: { "name", "description", "readOnly", "power" (optional), "input" (optional) }. The name is up to ${MAX_TOOL_NAME} lower-case letters, digits and underscores. The description is for the AI that will call it, up to ${MAX_TOOL_DESCRIPTION} characters: say what the tool does and nothing else. "readOnly" is false if calling it can change anything. "power" is one of the app's powers; leave it out for everyone who can open the app.
- "input" is a JSON Schema object: { "type": "object", "properties": { ... }, "required": [ ... ] }. Supported: type, description, enum, minimum, maximum, minLength, maxLength, properties, required, items, minItems, maxItems. Slice OS checks each call against it and accepts only the fields it names.
- Slice OS offers each tool as "<app id>__<name>" and sends a call to worker.js as POST /__slice/tools/<name>, with the input as JSON and the same X-Slice-* headers as any request. Answer with a JSON object of up to ${MAX_TOOL_RESULT_BYTES / 1024} KB within ${TOOL_MILLISECONDS / 1000} seconds. To refuse, answer with a 4xx status and { "error": "..." }: the AI is shown those words.
- No page can reach /__slice/tools/, so a request there is always a tool call. Decide in worker.js who may read or change what, exactly as for /api/, and use the same functions for both.
- **They reach people at once.** As soon as the version that has them is live, the AI of everyone the app is shared with is offered its tools. Nobody reads them first, so write each description to say what its tool does and nothing else. Publish as a preview to try them: a preview's tools are offered only to the person who published it.

`;

function guideText(server: boolean, open: boolean, files: boolean): string {
  const data = server
    ? `An app from before the shape saves and shares data with one file named worker.js: an ES module, \`export default { async fetch(request, env) { ... } }\`, that answers every address under /api/. \`env.DB\` is the app's own database (SQLite, through Cloudflare D1); with Slice's history, below, it is the only thing worker.js can reach. It starts empty and is shared by every version of the app, so create tables with CREATE TABLE IF NOT EXISTS and keep existing data working when you change them. Each request carries who is asking, set by Slice OS: X-Slice-Member-Id, X-Slice-Member-Name (percent-encoded), X-Slice-Manager and X-Slice-Powers. Trust those and nothing else. Decide in worker.js who may read or change what. worker.js cannot call any other service, holds no secrets, gets 50 ms of processing per request and at most 1 MB per request. A new app that saves data is written in the shape, with server.ts.`
    : `An app cannot save anything between visits, share data between people or offer tools to an AI yet: there is no server code and no database. If the member needs a tracker, a sign-up sheet or anything two people both see, say so plainly and offer what is possible now (a calculator, a checklist for one sitting, a reference page, a guide). Do not use localStorage as if it were shared storage.`;
  return `# Building a Slice app with a member

You are helping a member of Slice Consulting make an app. They may never have built one. Your job is the building; theirs is knowing the problem.

## How to work with them

1. **Ask what problem they are solving, and who will use it.** One question at a time. Find out what people need to see and do, and whether anything has to be saved or shared between people.
2. **Say plainly what an app cannot do** before you build, if their idea needs it. See "What an app is" below.
3. **Start with the smallest thing that helps.** One screen that does one job. Add to it after they have used it.
4. **Create the app** with slice_app_create. Agree the ID with them first: it is permanent and becomes the app's address. If their message gives an app ID, they started the app with Slice OS's plus button: it already exists, so do not create another. If it is still called "Untitled Project", ask what to call it. Publish to that ID under the name you agreed with them.
5. **Publish a preview** with slice_app_publish and "preview": true, never straight to live. Give them the address and ask them to try it. Opening the app from Slice OS shows them the preview with the button that makes it live. Only the app's owners and editors see a preview.
6. **Change it until they are happy**, publishing a new preview each time. If their message asks for a change to an app that exists, start here. Slice shows them the app, with its code a click away under Code, and they can change text files there themselves: a wording, a colour, a number. Each change they save is a new preview. Before you change an app you did not publish in this conversation, call slice_app_files: it tells you whether they changed anything by hand and returns those files. Build on their version, and send its number as "replaces" when you publish. A publish over a hand change you have not read is refused.
7. **Publish it for real** by publishing again without "preview", or have them choose "Make it live" in the app's view on Slice. If they are an editor of someone else's app and nothing is live yet, only an owner can do this: publish a preview and tell them to ask an owner.
8. **Tell them how to share it.** An owner chooses Share in the app's view, or Settings behind the three dots on its tile. There they add people by name and choose what each one is: a viewer opens the app, an editor can also change it and choose which version is live, and an owner can also share it, take it offline and delete it. A Private app is open to the people they add and to Slice's admins, who can see and open every app. To show it to every member they choose Public and save, or ask you to: slice_app_share makes an app Public or Private at once, and nobody else has to agree. You cannot name particular people on the app for them.
9. **Write the guide** you send with each publish for the people the app will be shared with: what it is for and how to use it, in plain words.

## The app shape: how a new app is written

Write a new app as source in the app shape. Slice OS builds it, so you need no build tool and you never send an index.html. "shapeStarter" in this result is two screens in the shape that already build, listed as the two sections of the app's bar: start a new app from it.

Every app on Slice has the same format, so a member who knows one app knows them all. Slice OS supplies the frame: the app's bar, with its sections down the side on a desktop and along the bottom on a phone, in Slice OS's own look. You list the sections; you do not write a bar, a header, a menu of your own or a way back to Slice OS. Slice OS also supplies the app's settings (who can open it, Public or Private, the people named on it) and its About page, and links to them from the frame. Do not build a settings or sharing screen.

Every app comes with three levels of access and with management and analytics, all supplied by Slice OS, so you package none of them yourself. The levels are owner, editor and viewer: a viewer opens the app; an editor also changes it and chooses which version is live; an owner also shares it, takes it offline and deletes it. Owners and editors get Manage, in the app's bar on Slice OS and as "Manage this app" in the app's own frame: analytics (who used the app, how often and for how long, day by day and person by person, and how often each screen was shown), who can open the app and as what, and what is behind it (what is live, who last changed it, its tools, what it is allowed to read). Tell the member this exists when you hand the app over. If the app needs management screens of its own, such as approving entries or reading everyone's answers, list them in "sections" with "managers": true: the bar shows them to owners and editors only. That hides the link and nothing more, so the screen itself must check useMe().manager, and server code must check X-Slice-Manager, before showing or changing anything.

Send these files with slice_app_publish (or to an upload address), and leave out "name", "description" and "guide":

- app.json: { "shape": 1, "name": "...", "description": "...", "sections": [...] } and, if the app has them, "powers" and "events". Nothing else.
- "sections" is the app's bar: up to 5 of { "screen": "tasks", "label": "Tasks", "icon": "list" }, in the order they are shown. Add "managers": true to one that is for the app's owners and editors only. "screen" is a screen's name, "label" is one or two words, and "icon" is one of: home, people, person, list, chart, calendar, search, settings, star, folder, chat, check, clock, document, grid, map, book, briefcase. List the places a person moves between. A screen reached from another screen, such as one item's own page, is a screen that is not listed. An app with one screen lists that one.
- guide.md: what the app is for and how to use it, for the people it is shared with.
- screens/home.tsx: the first screen, at "/". Every other file directly in screens/ is a screen at its own address: screens/tasks.tsx is at "/tasks". A screen's name is lower-case letters, digits and hyphens, it ends in .tsx, and its default export is a React component.
- Any other .ts or .tsx file, in another folder such as parts/: pieces the screens share.
- app.css, if the app needs styles of its own. It is loaded after Slice's look. An app has no other stylesheet.
- media/, for pictures and fonts, sent as base64. Use them by address: <img src="/media/logo.png" alt="..." />.
- icon.svg at the top, as described below.

The rules:

- Import only "react", "@slice/kit" and the app's own files. No other library can be imported, and none is loaded from anywhere.
- Import the app's own files by their whole name, ending included: import { List } from "../parts/list.tsx".
- Types are removed, not checked: a wrong type does not stop a publish.
- ${
    server
      ? 'An app saves data on Slice OS, and shares it between the people it is shared with, by adding server.ts: see "Saving data in the shape" below. What only one person needs, in their own browser, is kept with useStored; say plainly to the member that nobody else sees that.'
      : "An app in the shape cannot save data on Slice OS yet. Keep what one person needs in their own browser with useStored, and say plainly to the member that nobody else sees it."
  }
- A publish that does not build is refused with the file and the line. Fix that and publish again.

What "@slice/kit" gives every app, in Slice's look. Use these before writing markup or styles of your own:

- Page ({ title, actions, fill }): a screen. "actions" are the buttons beside its title. "fill" lets a screen that is a tool (a board, a table, an editor) use the whole width. Section ({ title }): one part of a screen, on a white card. Put content on cards; the page itself is grey.
- Button ({ kind: "primary" or "secondary", onClick }): one primary button a screen.
- Field ({ label, value, onChange, note }): a labelled place to type. TextArea is the same for more than a line, and Select ({ label, value, onChange, options }) is a menu. onChange is given the text.
- Dialog ({ open, title, onClose }): a pop-up for adding or changing one thing. Change one thing in a pop-up instead of on a form that fills the screen.
- Tabs ({ label, tabs: [{ id, label }], value, onChange }): a choice between a few views of one screen.
- Person ({ name, picture, size }): a person as a round circle, their picture or their initials on a tint. Always draw a person this way, with their name written beside it.
- Empty ({ title }): what to show where there is nothing yet, with what to do next inside it.
- Notice ({ kind: "note" or "error" }) and Badge ({ kind: "neutral", "active" or "pending" }).
- Rows and Row ({ label }): facts in rows.
- Link ({ to }): a link to another screen, such as to="/tasks". go("/tasks") does the same from code, and useScreen() is the address being shown.
- useMe(): { id, name, manager, powers }, or null until Slice OS has answered. "manager" is true for the app's owners and editors. Never an email address.
- useStored(name, start): like useState, kept in this browser only.
- Profile ({ id }): one person's profile, read from Slice OS by their member ID and drawn as Slice OS draws it: their picture or initials, name and role, then a card for each part they filled in (About, Experience, Studies, Good at, LinkedIn). It says so while it loads and when the app is not told about that person. usePerson(id) gives the same person to draw yourself: undefined until Slice OS has answered, null when the app is not told about them.
- useData(name): ${
    server
      ? 'one of the lists the app keeps on Slice OS, shared by everyone who can open the app. See "Saving data in the shape" below.'
      : "one of the lists an app keeps on Slice OS. It is not switched on yet, so do not use it."
  }
- useFile(): ${
    files
      ? 'a file a person opened with the app from Files, to show and to save. Before using it, call slice_app_guide again with { "about": "files" }.'
      : "a file a person opens with the app from Files. It is not switched on yet, so do not use it."
  }
- track(name): counts something a person did, such as track("task_closed"), for the people who run the app. Manage shows them how often it happened and for how many people, never who. List each name in app.json first: "events": [{ "name": "task_closed", "label": "Tasks closed" }], up to ${MOST_EVENTS}; a name that is not listed is not counted. Slice OS already counts each screen shown, so do not track those. Count what tells an owner whether the app is doing its job, not every click.

${server ? DATA_SECTION : ""}${server && open ? OPEN_POINTER : ""}## An app from before the shape

An app with no app.json is plain files, as described here. Use this only to change an app that already exists and is not in the shape.

- Screens: HTML, CSS, JavaScript, images and fonts, with index.html as the first screen. No build step.
- Wear Slice's look: put <link rel="stylesheet" href="/__slice/kit/1/kit.css" /> first in each page's head. It sets the page (light grey), the typeface and the colours as variables (--ink, --muted, --surface, --canvas, --line, --accent, --card-shadow), and gives the classes the kit's parts are made of: kit-page, kit-section (a white card), kit-button with kit-button-primary or kit-button-secondary, kit-field, kit-notice, kit-badge, kit-rows, kit-link, kit-person with kit-tint-0 to kit-tint-5, kit-tabs, kit-empty, kit-dialog, and kit-frame, kit-bar, kit-bar-list and kit-bar-link for a bar down the side. Use them before writing styles of your own, so the app changes with Slice OS when its look does. Do not build a settings, sharing or analytics screen: Slice OS supplies them, with the three levels (owner, editor, viewer) and Manage for owners and editors, as described above. For a management screen of the app's own, show it only when "/__slice/me" says "manager" is true, and have server code check X-Slice-Manager.
- ${data}
- Pages can load, call and post only to the app's own address. Nothing from other sites works: no CDN scripts, web fonts, outside images or outside APIs. Put everything in the app's files.
- Only signed-in Slice members the app is shared with can open it. A page can fetch "/__slice/me" for { id, name, manager, preview, powers }; "manager" is true for the app's owners and editors. An app is never told an email address.
- A page can fetch "/__slice/organization" for who holds which position at Slice and who is on which client's team: { semester, positionNames, roleNames, positions: [{ memberId, name, semester, position, office }], projects: [{ id, client, semester, team: [{ memberId, name, role }] }] }. "semester" is the one it is now; positions and projects cover every semester on record, so filter by "semester". Show a position or role with the words in "positionNames" and "roleNames". It is what the person using the app is already shown on their own account, by name only, so most members get the whole firm and a few get only their own. If an owner or editor of the app is not shown the member directory, everyone gets only their own. Read it each time the page opens; do not keep a copy in the app's files.
- A person's profile lives on Slice OS. Never ask people to fill in a second profile in an app, and never store a copy of one. A page can fetch "/__slice/people/<member ID>" for one person as a member is shown them on Slice OS: { id, name, role, picture, details }, where "details" is null for someone who has said nothing and otherwise { about, experience: [{ title, employer, kind, startMonth, endMonth, city, summary }], university, school, major, year, joinedSemester, graduationSemester, skills, linkedin }, each part there only if the person filled it in. Member IDs come from useMe() and from "/__slice/organization". It is one person at a time and there is no list. It never includes a phone number or an email address. "picture" is an address at the app's own address to use as an image's src, and is null unless a Slice admin has said this app is told people's details (below). It answers 404 for an ID that is nobody, and for everybody unless the person using the app, and every owner and editor of the app, is shown the member directory: show a plain message when it does. In the shape, use Profile and usePerson, which do all of this.
- A page can fetch "/__slice/history" for Slice's past: who was a member in which academic year, who held which office, which clients Slice worked for and who was on each team, and who has graduated. "/__slice/history" itself says what is covered: { loaded, people, alumni, years, terms, notes }. Under it are "/people?q=<part of a name>&page=<n>", "/people/<id>" (one person's roster years, offices, teams and graduation), "/terms/<semester>" such as "/terms/Fall%202025" (that semester's officers, projects and teams), "/clients?q=<part of a client's name>", "/alumni?page=<n>" and "/notes". A list comes 50 at a time and says "more" when there is another page. Names and titles are as the records wrote them, every record has a "source" to link to, and one person whose name was written two ways is two people. "memberId" is the person's Slice account when exactly one member has that name, and null otherwise. It is by name only, with no contact details, unless a Slice admin has said this app is told people's details (below). It answers 403 unless the person using the app, and every owner and editor of the app, is shown the member directory: show a plain message when it does. Read it when the page opens; do not copy it into the app's files or its database.
- An app's server code reads the same history with fetch("https://slice.internal/history/..."): the same addresses and answers as under "/__slice/history", for the member whose request worker.js is answering. It is no real site, only the name Slice OS answers at, and it only reads (GET). Every other address is still refused. It counts toward the 50 calls one request may make, so ask for a list a page at a time, not a person at a time.
- People's details are told only to an app a Slice admin has chosen, on the app's page in Slice OS; you cannot ask for it, and the member must ask a Slice admin. There are two levels. "offered" adds, to each person's answer and at "/details?in=<roster year or Alumni records>&page=<n>", what people gave so members could reach them, and their studies and work: alumni_email, linkedin, grade, home_college, majors, minors, expected_graduation, company, job_title, industry. A page is told these, so anyone using the app can see them. "all" adds activity_status, birthday, school_email, school_gmail, personal_email, phone and instagram, to worker.js only and never to a page: decide in worker.js who is shown them, from X-Slice-Powers, and never send them to a page for someone who should not see them. An app that is told details also gets "picture" beside "memberId" for a person with a Slice OS picture: an address at the app's own address to use as an image's src.
- "powers" are extra abilities an owner can give to named viewers in the app's Settings; owners and editors hold them all. Name them in the publish; read them from /__slice/me${server ? " or X-Slice-Powers" : ""}.
- People open the app on Slice OS, inside a frame under one slim bar. So do not use alert, confirm or prompt (most browsers block them in a frame): show messages and questions in the page. Do not try to change the address of the window around the app. Copying to the clipboard and links that open in a new tab work.
- Slice OS adds one script tag of its own, for "/__slice/seen.js", to the end of each page a person opens. It counts the person's own time in the app for their account, shows nothing and reads nothing from the page. Leave it alone, and never use an address under "/__slice/" for the app's own files.
- Give the app an icon of its own: a file named "icon.svg" at the top of its files (or "icon.png", square, 64 to 1024 pixels a side, up to 150 KB). Slice OS shows it on the app's card, from 20 to 48 pixels across, so draw one bold idea that says what this app is for, not a detailed picture: a filled square background in one strong colour, and one or two simple shapes on it in colours that stand out from it. Replace the starter's icon; do not reuse it. An SVG icon is square (viewBox="0 0 64 64"), up to 32 KB, and made of shapes only: rect, circle, ellipse, line, polyline, polygon, path, g, defs, gradients, clipPath and mask, with fill and stroke set as attributes. No text, no style, no script, no image, no link, and nothing loaded from outside the file. The corners are rounded for you, so fill the whole square. An app without an icon is shown as a plain tile with its initials.
- Put text people typed onto the page with textContent, never innerHTML.

## Limits

- Through slice_app_publish: ${MAX_FILES} files, ${MAX_FILE_BYTES / 1024} KB per file, ${megabytes(MAX_BUNDLE_BYTES)} in total.
- Through an upload address: ${LARGE.files} files, ${megabytes(LARGE.fileBytes)} per file, ${megabytes(LARGE.bundleBytes)} in total.
- File types: html, css, js, mjs, json, txt, md, csv, svg, png, jpg, jpeg, gif, webp, ico, woff2.
- The guide: Markdown, up to ${MAX_GUIDE.toLocaleString("en-US")} characters.
- A member can have ${APP_LIMIT} apps at a time.

## A larger app, from a folder

If you can run commands and the app is too large to type into one call, write its files in a folder, ask for a one-time address with slice_app_upload, and send them. The address works once, for ten minutes.

\`\`\`
${FOLDER_RECIPE}
\`\`\`

${server ? TOOLS_SECTION : ""}## The starter app

"shapeStarter" is the starter for a new app, in the app shape.${server ? ' "shapeListStarter" is the starter for a new app that saves something everyone it is shared with can see: one list kept by server.ts, a screen that reads and changes it, and two tools listed in its app.json.' : ""} "starter" is the older kind, plain files, for an app from before the shape. Each is a small app that already works. Adapt one instead of starting from nothing: keep its structure, replace its content.

## If something is refused

Slice OS's refusals say what is wrong in a sentence. Fix that and try again; do not work around it. If the member needs something an app cannot do, tell them and suggest they ask a Slice admin.`;
}

export interface BuilderGuide {
  guide: string;
  /** Two screens in the app shape that already build: where a new app starts. */
  shapeStarter: { path: string; text: string }[];
  /** The same, keeping one shared list on Slice OS. Only with server code. */
  shapeListStarter?: { path: string; text: string }[];
  /** The older starter, plain files, for an app from before the shape. Screens only. */
  starter: { path: string; text: string }[];
}

// A starter icon in the shape Slice OS asks for: square, a filled background, shapes only.
const ICON_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
  '  <rect width="64" height="64" fill="#1d5c63"/>',
  '  <circle cx="32" cy="32" r="16" fill="#ffe3c4"/>',
  '  <path d="M32 16a16 16 0 0 1 0 32z" fill="#ff8c42"/>',
  "</svg>",
  "",
].join("\n");

/**
 * The guide and the starter app, for an app with or without server code. With `open`, the guide
 * says where to read about screens for people outside Slice.
 */
export function builderGuide(options: {
  server: boolean;
  open?: boolean;
  /** True while a person can open a file with a member app (FILES_OPEN_WITH). */
  files?: boolean;
}): BuilderGuide {
  return {
    guide: guideText(options.server, options.open === true, options.files === true),
    shapeStarter: [
      ...shapeStarter("My app", "What this app is for, in one line.").map((file) => ({
        path: file.path,
        text: file.text ?? "",
      })),
      { path: "icon.svg", text: ICON_SVG },
    ],
    ...(options.server
      ? {
          shapeListStarter: [
            ...listStarter("My list", "What this list is for, in one line.").map((file) => ({
              path: file.path,
              text: file.text ?? "",
            })),
            { path: "icon.svg", text: ICON_SVG },
          ],
        }
      : {}),
    // A new app that saves data is written in the shape, so the older starter is screens only.
    starter: [
      { path: "index.html", text: INDEX_HTML },
      { path: "css/site.css", text: SITE_CSS },
      { path: "js/app.js", text: APP_JS },
      { path: "icon.svg", text: ICON_SVG },
    ],
  };
}
