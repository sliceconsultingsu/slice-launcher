// The tools a member's connected AI uses to make an app (docs/member-apps.md). Their
// descriptions are the instructions the AI works from, so they say exactly what an app can be.
// A member's AI can do what the member can: make an app, publish it, put a version live or take
// it offline, and make it Public or Private. Naming the particular people an app is shared with
// is still done on the app's page, where the member list is.
// The tools an app itself offers to a member's AI are in app-tools.ts and service.ts.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { MembershipError } from "../membership/contracts";
import type { Identity } from "../membership/contracts";
import { MAX_TOOL_DESCRIPTION, MAX_TOOL_NAME, MAX_TOOLS } from "./app-tools";
import { builderGuide, filesGuide, openGuide } from "./guide";
import { LARGE, MAX_GUIDE } from "./publish";
import { MAX_READ_BYTES, type MemberApps } from "./service";

/** The largest request the AI connection reads when member apps are on: one publish. */
export const MAX_PUBLISH_REQUEST_BYTES = 2_000_000;

const GUIDE = `Read this first when a member asks for an app. It returns the builder's guide (how to work with someone who has never built an app, what a Slice app can and cannot be, the limits, and how to send a larger app from a folder) and a small starter app to adapt. It changes nothing.

Called with { "about": "open" } it returns instead how to build screens that people outside Slice can open without signing in, such as a sign-up form behind a QR code. Read that before building one.

Called with { "about": "files" } it returns instead how to build an app that opens a file a member keeps in Files and saves it back, such as a viewer or an editor. Read that before building one.`;

const UPLOAD = `For an AI that can run commands: a one-time address to send an app's files to from a terminal, for an app too large to type into slice_app_publish (up to ${LARGE.files} files and ${LARGE.bundleBytes / (1024 * 1024)} MB). POST the same JSON as slice_app_publish, without "id" (and with "replaces" if the member changed the app by hand), to the address within ten minutes. It works once. slice_app_guide has a recipe that builds the JSON from a folder. If you cannot run commands, use slice_app_publish.`;

const CREATE = `Create a new Slice app for the signed-in member, who becomes its owner. Call this once, before publishing, unless the member gives you the ID of an app they already started with Slice OS's plus button: that app exists, so publish to it instead. The app is private to them until it is shared: slice_app_share makes it Public, and they name particular people on its page in Slice OS. Slice's admins can see and open every app, private ones included, so say so if they ask who can see it.

The ID is permanent and becomes the app's address (https://<id>.<Slice's host>): 3 to 32 lower-case letters, digits and single hyphens, starting with a letter. Ask the member what to call the app if they have not said. Then call slice_app_publish.

If you have not read slice_app_guide in this conversation, call it first.`;

const SCREENS_ONLY = `- Screens only: HTML, CSS, JavaScript and images, sent here as files. There is no server code and no database yet, so an app cannot save anything between visits or share data between people. Do not use localStorage as if it were shared storage, and tell the member plainly if what they want needs saved data.`;

const WITH_SERVER = `- A new app that saves or shares data is written in the app shape with one more file, server.ts, and lists any tools it offers in its app.json: slice_app_guide describes both, with a starter. The rest of this list is for an app from before the shape, which is plain files.
- Screens (HTML, CSS, JavaScript and images, sent here as files) and, when the app needs to save or share data, server code: one extra file named worker.js.
- worker.js is an ES module: export default { async fetch(request, env) { ... } }. It answers every address under /api/; Slice OS answers everything else from the app's files. Pages call it with fetch("/api/...").
- env.DB is the app's own database, and with Slice's history (below) the only thing worker.js can reach. It is SQLite (Cloudflare D1): await env.DB.prepare("SELECT ... WHERE id = ?").bind(id).all(), .first() or .run(). It starts empty and is shared by every version of the app, so create tables with CREATE TABLE IF NOT EXISTS before using them, and keep existing data working when you change them.
- Every request to worker.js carries who is asking, set by Slice OS: X-Slice-Member-Id, X-Slice-Member-Name (percent-encoded), X-Slice-Manager ("true" for the app's owners and editors, otherwise "false") and X-Slice-Powers (comma-separated). Trust these and nothing else; there are no cookies. Decide in worker.js who may read or change what, and check it there, not only on the page.
- worker.js cannot call any other service (fetch to another address is refused, except https://slice.internal/history/... for Slice's history; slice_app_guide gives its shape), holds no secrets, gets 50 ms of processing per request, and receives at most 1 MB per request. Changes (POST, PUT, DELETE) are accepted only from the app's own pages.
- An app with nothing to save needs no worker.js. Do not use localStorage as if it were shared storage.
- An app with worker.js can also offer tools to the AI of the people it is shared with: list them in "tools" (up to ${MAX_TOOLS}). Slice OS offers each as "<app id>__<name>" and sends a call to worker.js as POST /__slice/tools/<name>, with the input as JSON and the same X-Slice-* headers; answer with a JSON object, or with a 4xx status and { "error": "..." } to refuse in words the AI will see. No page can reach /__slice/tools/, so a request there is always a tool call. Check in worker.js who may do what, exactly as for /api/.
- An app's tools are offered to the people it is shared with as soon as the version that has them is live. slice_app_guide says how to describe them.`;

const publish = (
  server: boolean,
) => `Publish a version of an app the member owns or edits. It goes live at once, at the app's own address, for the people it is shared with. Every version is kept, and publishing again replaces what is live.

Write a new app in the app shape, which slice_app_guide describes: send its source (app.json, guide.md, screens/home.tsx and the rest) as "files", leave out "name", "description" and "guide", and Slice OS builds it. A publish that does not build is refused with the file and the line.

An editor can replace what is live, but only an owner can put an app live while nothing is: before its first version has gone live, or after an owner took it offline. A publish from an editor is then refused unless it is a preview, and an owner makes it live.

Prefer "preview": true while the member is still deciding. A preview is shown only to the app's owners and editors, at the same address; everyone else keeps what is live (or sees nothing, if nothing is live yet). Ask the member to open the app from Slice OS and try it, then publish again without "preview", or have them choose "Make it live" there.

What an app is, in this release:
${server ? WITH_SERVER : SCREENS_ONLY}
- index.html is required and is the first screen. Folders are fine ("css/site.css"); "folder/" serves "folder/index.html".
- Allowed file types: html, css, js, mjs, json, txt, md, csv, svg, png, jpg, jpeg, gif, webp, ico, woff2. Send text files as "text" and images or fonts as "base64".
- Limits: 50 files, 512 KB per file, 1 MB in total.
- Pages can load, call and post only to the app's own address. Nothing from other sites works: no CDN scripts, web fonts, outside images or outside APIs. Put everything the app needs in its files.
- Only signed-in Slice members the member has shared the app with can open it. A page can fetch "/__slice/me" to learn who is using it: { id, name, manager, powers }, where "manager" is true for the app's owners and editors. It never gets an email address.
- A page can fetch "/__slice/organization" for who holds which position at Slice and who is on which client's team, by name only, as the person using the app is already shown them. slice_app_guide gives its shape.
- A page can fetch "/__slice/history" for Slice's past members, officers, clients and teams, by name only, with where each record came from. slice_app_guide gives its shape.
- "powers" are optional extra abilities an owner can give to named viewers in the app's Settings (for example { "id": "edit", "label": "Edit entries" }); they appear in /__slice/me.

The member can also change the app's text files by hand on Slice, under Code, and go back to an earlier version there, under History. A publish over a version they changed by hand, or over an earlier version they went back to, is refused until you have read it with slice_app_files and sent its number as "replaces"; build on what they chose and keep their changes in what you publish.

"guide" is Markdown shown on the app's page in Slice OS: what the app is for and how to use it, written for the people it will be shared with.

slice_app_guide has a starter app and the way to work with the member; read it before the first publish.`;

const STATUS = `Where one app stands, for a member who owns or edits it: whether they are its owner or an editor, whether it is live, its address, its versions, who it is shared with in numbers, and whether it is waiting for a Slice admin's OK to be shown to every member.`;

const FILES = `The files of an app the member owns or edits, as its owners and editors see it now. The member can change an app's text files by hand on Slice, or go back to an earlier version, so call this before changing an app you did not publish in this conversation, and whenever slice_app_publish says the app was changed by hand or is showing an earlier version. With no "paths" it lists every file and returns the text of those changed by hand since an AI last published; give "paths" for the text of others, up to ${MAX_READ_BYTES / 1000} KB a call. Build on what it returns, then publish with "replaces" set to its "version". It changes nothing.`;

const SHARE = `Make an app the member owns Public or Private. Public: every Slice member can open it from Slice OS. Private: only the people the member has named on its page. It takes effect at once; no one else has to agree. Do this when the member asks you to, and tell them which it now is. You cannot name particular people here: the member does that under Share on the app's page.`;

const LIVE = `Put one of an app's published versions live for the people it is shared with, or take the app offline. Give "version" a number slice_app_status lists to make it live (a preview becomes what everyone gets), or null to take the app offline, which keeps every version. An editor can change which version is live; only an owner can put an app live when nothing is, or take it offline.`;

const LIST = `The Slice apps the signed-in member owns or edits, with their addresses and whether the member is an owner or an editor of each, and how many more they can create.`;

const file = z
  .object({
    path: z.string().describe('Relative path, for example "index.html" or "css/site.css".'),
    text: z.string().optional().describe("The file's contents, for text files."),
    base64: z.string().optional().describe("The file's contents in base64, for images and fonts."),
  })
  .strict();

/** Runs one tool call. A refusal Slice OS worded for the AI is passed on; nothing else is. */
export async function runTool(work: () => Promise<Record<string, unknown>>) {
  try {
    const value = await work();
    return {
      content: [{ type: "text" as const, text: JSON.stringify(value) }],
      structuredContent: value,
    };
  } catch (error) {
    return toolFailure(error);
  }
}

/** What an AI is told when a tool call fails: Slice OS's own sentence, or nothing of the cause. */
export function toolFailure(error: unknown) {
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text:
          error instanceof MembershipError
            ? error.message
            : "Slice OS could not do this just now. Try again in a moment.",
      },
    ],
  };
}

/** What a tool tells an AI program about itself: whether calling it can change anything. */
export const TOOL_HINTS = {
  writes: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  reads: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
};

export function registerMemberAppTools(server: McpServer, service: MemberApps, identity: Identity) {
  const run = runTool;
  const { writes, reads } = TOOL_HINTS;
  server.registerTool(
    "slice_app_guide",
    {
      description: GUIDE,
      inputSchema: z
        .object({
          about: z
            .enum(["open", "files"])
            .optional()
            .describe(
              'Leave out for the builder\'s guide. "open" for screens people outside Slice can open. "files" for an app that opens a member\'s files.',
            ),
        })
        .strict(),
      annotations: reads,
    },
    ({ about }) =>
      run(async () =>
        about === "open"
          ? { guide: openGuide({ enabled: service.openEnabled, server: service.serverEnabled }) }
          : about === "files"
            ? { guide: filesGuide({ enabled: service.openWithEnabled }) }
            : {
                ...builderGuide({
                  server: service.serverEnabled,
                  open: service.openEnabled,
                  files: service.openWithEnabled,
                }),
              },
      ),
  );
  server.registerTool(
    "slice_app_upload",
    {
      description: UPLOAD,
      inputSchema: z
        .object({
          id: z.string().describe("The ID of an app the member owns or edits."),
          preview: z.boolean().optional().describe("true: publish what is sent as a preview."),
        })
        .strict(),
      annotations: writes,
    },
    ({ id, preview }) => run(() => service.upload(identity, id, { preview })),
  );
  server.registerTool(
    "slice_app_create",
    {
      description: CREATE,
      inputSchema: z
        .object({
          id: z.string().describe("The app's permanent ID and address, for example team-tracker."),
          name: z.string().describe("The app's name, up to 80 characters."),
          description: z.string().describe("One line on what it is for, up to 200 characters."),
        })
        .strict(),
      annotations: writes,
    },
    (input) => run(() => service.create(identity, input)),
  );
  server.registerTool(
    "slice_app_publish",
    {
      description: publish(service.serverEnabled),
      inputSchema: z
        .object({
          id: z.string().describe("The ID of an app the member owns or edits."),
          name: z
            .string()
            .optional()
            .describe("Left out for an app in the app shape, which says its name in app.json."),
          description: z
            .string()
            .optional()
            .describe("Left out for an app in the app shape, which says it in app.json."),
          guide: z
            .string()
            .optional()
            .describe(
              `Markdown, up to ${MAX_GUIDE} characters. Left out for an app in the app shape, whose guide is its guide.md.`,
            ),
          powers: z.array(z.object({ id: z.string(), label: z.string() }).strict()).optional(),
          tools: z
            .array(
              z
                .object({
                  name: z
                    .string()
                    .describe(
                      `Up to ${MAX_TOOL_NAME} lower-case letters, digits and underscores, like find_entry.`,
                    ),
                  description: z
                    .string()
                    .describe(
                      `What it does, for the AI that will call it. Up to ${MAX_TOOL_DESCRIPTION} characters.`,
                    ),
                  readOnly: z.boolean().describe("false if calling it can change anything."),
                  power: z
                    .string()
                    .optional()
                    .describe(
                      'The ID of one of "powers" a person needs to be offered this tool. Leave out for everyone who can open the app.',
                    ),
                  input: z
                    .record(z.string(), z.unknown())
                    .optional()
                    .describe(
                      'A JSON Schema object for the input: { "type": "object", "properties": { ... }, "required": [ ... ] }. Supported: type, description, enum, minimum, maximum, minLength, maxLength, properties, required, items, minItems, maxItems.',
                    ),
                })
                .strict(),
            )
            .optional()
            .describe(
              "Tools the app offers to the AI of the people it is shared with, for an app with worker.js. An app in the app shape lists them in its app.json and leaves this out.",
            ),
          files: z.array(file),
          replaces: z
            .number()
            .int()
            .positive()
            .optional()
            .describe(
              'The "version" slice_app_files returned, when the member changed the app by hand.',
            ),
          preview: z
            .boolean()
            .optional()
            .describe(
              "true: store this version as a preview. Only the app's owners and editors see it; everyone else keeps what is live.",
            ),
        })
        .strict(),
      annotations: writes,
    },
    ({ id, preview, replaces, ...bundle }) =>
      run(() => service.publish(identity, id, bundle, { preview, replaces })),
  );
  server.registerTool(
    "slice_app_files",
    {
      description: FILES,
      inputSchema: z
        .object({
          id: z.string().describe("The ID of an app the member owns or edits."),
          paths: z
            .array(z.string())
            .max(50)
            .optional()
            .describe('Text files to return, for example ["index.html"]. Leave out to start.'),
        })
        .strict(),
      annotations: reads,
    },
    ({ id, paths }) => run(() => service.files(identity, id, { paths: paths ?? "changed" })),
  );
  server.registerTool(
    "slice_app_status",
    {
      description: STATUS,
      inputSchema: z.object({ id: z.string() }).strict(),
      annotations: reads,
    },
    ({ id }) => run(() => service.status(identity, id)),
  );
  server.registerTool(
    "slice_app_share",
    {
      description: SHARE,
      inputSchema: z
        .object({
          id: z.string().describe("The ID of an app the member owns."),
          visibility: z.enum(["private", "public"]),
        })
        .strict(),
      annotations: writes,
    },
    ({ id, visibility }) => run(() => service.setVisibility(identity, id, visibility)),
  );
  server.registerTool(
    "slice_app_live",
    {
      description: LIVE,
      inputSchema: z
        .object({
          id: z.string().describe("The ID of an app the member owns or edits."),
          version: z
            .number()
            .int()
            .positive()
            .nullable()
            .describe("The version to make live, or null to take the app offline."),
        })
        .strict(),
      annotations: writes,
    },
    ({ id, version }) => run(() => service.setLive(identity, id, version)),
  );
  server.registerTool(
    "slice_app_list",
    { description: LIST, inputSchema: z.object({}).strict(), annotations: reads },
    () => run(() => service.list(identity)),
  );
}
