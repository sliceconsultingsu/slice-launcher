// What a member's connected AI can do with member apps: create one, publish a version, and ask
// where things stand. Every call starts from current membership, and every change goes through
// the same commands and history as a change made in the launcher.
import { iconPath, iconType, readIcon } from "./app-icon";
import { editsApp, managesApp, settingsFor } from "../membership/app-access";
import { MembershipError } from "../membership/contracts";
import type {
  AppToolDeclaration,
  Identity,
  Member,
  MemberApp,
  State,
  VersionRecord,
} from "../membership/contracts";
import { applyCommand, effectivePermissions } from "../membership/domain";
import type { Repository } from "../membership/repository";
import { authorizeMember } from "../platform/access";
import { appAddress } from "../platform/address";
import {
  MAX_TOOL_INPUT_BYTES,
  MAX_TOOL_RESULT_BYTES,
  offeredDescription,
  offeredName,
  TOOL_MILLISECONDS,
  toolsDigest,
} from "./app-tools";
import { setAsking } from "./asking";
import type { AppCloud } from "./cloud";
import { z } from "zod";
import type { AppFiles, StoredFile } from "./files";
import { readUpTo } from "./front-door";
import { liveCommand } from "./live";
import {
  checkPath,
  isText,
  LARGE,
  limits,
  MAX_BUNDLE_BYTES,
  MAX_FILE_BYTES,
  MAX_FILES,
  megabytes,
  readBundle,
  readFile,
  type Bundle,
  type SentFile,
} from "./publish";
import { appsOnly, memberAppDescriptor, shownVersion } from "./registry";
import { isShaped, readShaped, shapedFiles } from "../app-shape/build";
import { SHAPE } from "../app-shape/rules";
import { APP_LIMIT, CREATES_PER_DAY } from "./rules";
import type { Asking } from "../history/for-apps";

export { CREATES_PER_DAY };

export type MemberAppsDeps = {
  repository: Repository;
  files: AppFiles;
  /** The launcher's own address, e.g. "https://sliceos.app". */
  origin: string;
  /** Cloudflare, for an app's server code. Left out while server code is switched off. */
  cloud?: AppCloud;
  /**
   * True while pages open to people outside Slice are switched on for all of Slice OS
   * (OPEN_PAGES_ENABLED). The builder's guide says how to build them only then.
   */
  openPages?: boolean;
  /**
   * True while a person can open a file with a member app (FILES_OPEN_WITH; docs/files.md,
   * "Open with"). The builder's guide says how to build such an app only then.
   */
  openWith?: boolean;
  /** Makes a one-time upload address's token (src/member-apps/uploads.ts). */
  startUpload?: (identity: Identity, appId: string, preview: boolean) => Promise<string>;
  /**
   * The Worker a version's server code was uploaded as, by name. An app's tools are answered by
   * it. Left out while server code is switched off.
   */
  server?: (
    script: string,
    asking: Asking,
  ) => { fetch(request: Request): Promise<Response> } | null;
  /** A saved version record. Records never change, so this may remember them between requests. */
  version?: (appId: string, version: number) => Promise<VersionRecord | null>;
  /** How long a tool has to answer, in milliseconds. Left out except in tests. */
  toolMilliseconds?: number;
};

/** One tool of a member app, as one person's AI is offered it. */
export type OfferedTool = {
  appId: string;
  /** The name the AI calls it by: "<app id>__<tool>". */
  name: string;
  description: string;
  tool: AppToolDeclaration;
};

/** The most member-app tools one person's AI is offered. Apps are taken in order of their IDs. */
export const MAX_OFFERED_TOOLS = 60;

const plainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * How often one member can publish, and create apps. Every one adds a history entry. Slice's admins
 * are held to neither: they publish and create for the whole firm, in batches.
 */
export const PUBLISHES_PER_HOUR = 30;

const meta = () => ({ id: crypto.randomUUID(), now: new Date().toISOString() });

/** An app's server code: what a person calls it, and where a version keeps it in the file store. */
const SERVER_PATH = "worker.js";
const SERVER_STORE = "__server/worker.js";
const SERVER_TYPE = "text/javascript; charset=utf-8";

/** The most text slice_app_files returns in one call, so an answer always fits. */
export const MAX_READ_BYTES = 300_000;

/** How many later versions are read to tell whether someone went back to an earlier one. */
const WENT_BACK_SPAN = 50;

/**
 * The version an app's owners and editors are looking at: its preview, else what is live, else the
 * latest one while it is offline. Null before the first publish.
 */
export const current = (app: MemberApp) =>
  shownVersion(app, true) ?? (app.latest > 0 ? app.latest : null);

/**
 * Refuses a publish over something its sender has not seen. A version a person saved by hand is
 * never published over unread: the sender says which version it has read (`replaces`). The same
 * goes for a version someone went back to in History: an AI that last published a later one would
 * otherwise publish over that choice without knowing it was made. A later version a person saved
 * by hand and then put aside is no such choice.
 */
export async function refuseUnseen(
  repository: Pick<Repository, "version" | "versions">,
  app: MemberApp,
  replaces: number | undefined,
  words: { thing: string; read: string } = { thing: "app", read: "slice_app_files" },
): Promise<void> {
  const shown = current(app);
  const last = shown === null ? null : await repository.version(app.id, shown);
  if (last?.edit && replaces !== last.version) {
    const changed = [
      ...last.edit.paths,
      ...(last.edit.removed ?? []).map((path) => `${path} (removed)`),
    ];
    throw new MembershipError(
      409,
      `Version ${last.version} of this ${words.thing} was changed by hand on Slice (${changed.join(", ")}). Call ${words.read} to read those files, keep the member's changes in what you publish, then publish again with "replaces": ${last.version}.`,
    );
  }
  if (shown !== null && shown < app.latest && replaces !== shown) {
    const span = app.latest - shown;
    const later = await repository.versions(app.id, Math.min(span, WENT_BACK_SPAN));
    if (span > WENT_BACK_SPAN || later.some((record) => !record.edit))
      throw new MembershipError(
        409,
        `This ${words.thing} is showing version ${shown}, not the latest one published (version ${app.latest}): someone went back to it on Slice. Call ${words.read} to read version ${shown}, build on it, then publish again with "replaces": ${shown}.`,
      );
  }
}

/** Where a version's source is kept in the file store: under a key the launcher never serves. */
const SOURCE_STORE = "__source/";

type Listed = {
  path: string;
  type: string;
  size: number | null;
  text: boolean;
  server: boolean;
  /** Where the file is in the version's store, when that is not its own path. */
  key?: string;
};
/**
 * A version's files as a person meets them. For an app in the shape that is its source, which
 * is what they wrote; for any other app, its screens, then its server code if it has any.
 */
const listing = (record: VersionRecord): Listed[] =>
  record.source
    ? record.source.map((file) => ({
        ...file,
        text: isText(file.type),
        server: false,
        key: SOURCE_STORE + file.path,
      }))
    : [
        ...record.files.map((file) => ({ ...file, text: isText(file.type), server: false })),
        ...(record.server
          ? [{ path: SERVER_PATH, type: SERVER_TYPE, size: null, text: true, server: true }]
          : []),
      ];

/** The limits a version is held to: those of an upload if it is already larger than a tool call allows. */
const limitsFor = (files: readonly { size: number }[] | null) =>
  limits(
    files !== null &&
      Math.max(
        files.length / MAX_FILES,
        files.reduce((sum, file) => sum + file.size, 0) / MAX_BUNDLE_BYTES,
        ...files.map((file) => file.size / MAX_FILE_BYTES),
      ) > 1,
  );

/** A member's name for the record of who published a version. */
const nameOf = (state: State, memberId: string) =>
  state.members.find((member) => member.id === memberId)?.name || "A former member";

const paths = z.array(z.string().max(200)).max(LARGE.files).default([]);
/**
 * What a person saves by hand in an app's workspace: the version they started from (0 while
 * nothing has been published), the text files they changed, the files they added from their
 * computer or started new, and the files they removed.
 */
const editInput = z.strictObject({
  base: z.number().int().nonnegative(),
  changes: z
    .array(z.strictObject({ path: z.string().max(200), text: z.string() }))
    .max(LARGE.files)
    .default([]),
  add: z
    .array(
      z.strictObject({
        path: z.string().max(200),
        text: z.string().optional(),
        base64: z.string().optional(),
      }),
    )
    .max(LARGE.files)
    .default([]),
  remove: paths,
});

export class MemberApps {
  constructor(private deps: MemberAppsDeps) {}

  /** Whether an app can include server code (worker.js) and a database of its own. */
  get serverEnabled(): boolean {
    return Boolean(this.deps.cloud);
  }

  /** Whether pages open to people outside Slice are switched on for all of Slice OS. */
  get openEnabled(): boolean {
    return this.deps.openPages === true;
  }

  /** Whether a person can open a file with a member app, for all of Slice OS. */
  get openWithEnabled(): boolean {
    return this.deps.openWith === true;
  }

  /** Current membership, for someone who is an active member right now. */
  private async load(identity: Identity): Promise<State> {
    const state = await this.deps.repository.load();
    authorizeMember(state, identity);
    return state;
  }

  /** Refuses once this member has done this many times since the window began. */
  /** The hour's limit on publishing. Slice's admins are not held to it, as they are not held to the day's. */
  private async pacePublishing(state: State, identity: Identity) {
    if (authorizeMember(state, identity).owner) return;
    await this.pace(state, identity, "memberapp.publish", PUBLISHES_PER_HOUR, 3600_000);
  }

  private async pace(state: State, identity: Identity, action: string, most: number, ms: number) {
    const member = authorizeMember(state, identity);
    const since = new Date(Date.now() - ms).toISOString();
    if ((await this.deps.repository.actionsSince(member.id, action, since)) >= most)
      throw new MembershipError(
        429,
        action === "memberapp.publish"
          ? "You have published many times in the last hour. Try again later."
          : "You have created many apps today. Try again tomorrow.",
      );
  }

  private summary(app: MemberApp) {
    return {
      id: app.id,
      name: app.name,
      address: appAddress(this.deps.origin, app.id),
      page: `${this.deps.origin}/about/${app.id}`,
      live: app.live !== null,
    };
  }

  private find(state: State, id: string): MemberApp {
    return (
      appsOnly(state).find((app) => app.id === id) ??
      (() => {
        throw new MembershipError(404, "There is no app with that ID.");
      })()
    );
  }

  /** Reserves the ID and records the caller as the app's first owner. */
  async create(identity: Identity, input: { id: string; name: string; description: string }) {
    const state = await this.load(identity);
    if (!authorizeMember(state, identity).owner)
      await this.pace(state, identity, "memberapp.create", CREATES_PER_DAY, 86400_000);
    const mutation = applyCommand(
      state,
      identity.subject,
      { type: "memberapp.create", ...input },
      meta(),
    );
    await this.deps.repository.commit(state, mutation);
    return this.summary(this.find(mutation.state, input.id));
  }

  /**
   * Publishes a version and puts it live, or stores it as a preview. A version a person saved by
   * hand in the app's workspace is never published over unseen: the caller says which version it has
   * read (`replaces`), and anything else is refused with what to do.
   */
  async publish(
    identity: Identity,
    id: string,
    value: unknown,
    options: { preview?: boolean; large?: boolean; replaces?: number } = {},
  ) {
    // An app in the shape is sent as source, and built here before anything is saved.
    const bundle = shapedFiles(value)
      ? readShaped(value, { ...limits(options.large === true), server: this.serverEnabled })
      : readBundle(value, { server: this.serverEnabled, large: options.large });
    return this.store(identity, id, bundle, {
      preview: options.preview === true,
      replaces: options.replaces,
    });
  }

  /**
   * Saves a version. The files are stored before the change is saved, so a version is never live
   * without its files. They are stored under a key unique to this publish: if the save is
   * refused (someone else published first), these files are simply never served.
   */
  private async store(
    identity: Identity,
    id: string,
    bundle: Bundle,
    options: {
      preview: boolean;
      replaces?: number;
      edit?: VersionRecord["edit"];
      state?: State;
      /**
       * For a save by hand of a version that is not all the work of the person saving: whose
       * words the tools it carries over are.
       */
      toolsBy?: string;
    },
  ) {
    const { preview } = options;
    const state = options.state ?? (await this.load(identity));
    await this.pacePublishing(state, identity);
    const stamp = meta();
    const digest = await toolsDigest(bundle.tools);
    const tools = digest ? { digest, count: bundle.tools.length } : null;
    // The app's own icon, if its files hold one: refused here, in words, when it will not do.
    const icon = readIcon(bundle.files);
    const apply = (database: string | null) =>
      applyCommand(
        state,
        identity.subject,
        {
          type: "memberapp.publish",
          id,
          name: bundle.name,
          description: bundle.description,
          powers: bundle.powers,
          database,
          preview,
          tools,
          icon,
          opens: bundle.opens ?? [],
        },
        stamp,
      );
    // Refuses anyone who may not change the app, and anything invalid, before Cloudflare is asked
    // for anything.
    apply(null);
    const before = this.find(state, id);
    if (!options.edit) await refuseUnseen(this.deps.repository, before, options.replaces);
    let database = before.database;
    let server: VersionRecord["server"] = null;
    if (bundle.server !== null && this.deps.cloud) {
      // One database per app, made by its first version with server code. One Worker per
      // publish, under a name unique to it, so an earlier version can be put live as it was.
      database ??= await this.deps.cloud.ensureDatabase(id);
      server = { script: `${id}-${stamp.id.replaceAll("-", "").slice(0, 16)}` };
      await this.deps.cloud.uploadServer(server.script, bundle.server, database, id);
    }
    const mutation = apply(server ? database : null);
    const app = this.find(mutation.state, id);
    const version: VersionRecord = {
      appId: id,
      version: app.latest,
      at: stamp.now,
      publishedBy: mutation.audit.actorId,
      store: stamp.id,
      server,
      // What this version calls itself. For a preview the app keeps its live description.
      name: bundle.name,
      description: bundle.description,
      guide: bundle.guide,
      powers: bundle.powers,
      files: bundle.files.map((file) => ({
        path: file.path,
        type: file.type,
        size: file.body.byteLength,
      })),
      ...(tools ? { tools: bundle.tools, toolsDigest: tools.digest } : {}),
      // Set by a save by hand whose version is not all one person's work (see `edit`).
      ...(tools && options.toolsBy ? { toolsBy: options.toolsBy } : {}),
      ...(options.edit ? { edit: options.edit } : {}),
      ...(bundle.events?.length ? { events: bundle.events } : {}),
      ...(bundle.opens?.length ? { opens: bundle.opens } : {}),
      ...(bundle.sections ? { sections: bundle.sections } : {}),
      ...(bundle.source
        ? {
            shape: SHAPE,
            source: bundle.source.map((file) => ({
              path: file.path,
              type: file.type,
              size: file.body.byteLength,
            })),
          }
        : {}),
    };
    await this.deps.files.put(id, version.store, [
      ...bundle.files,
      // What the member wrote, for an app in the shape: kept beside what was built from it.
      ...(bundle.source ?? []).map((file) => ({ ...file, path: SOURCE_STORE + file.path })),
      // Kept with the version for the record, under a key the launcher never serves.
      ...(bundle.server === null
        ? []
        : [
            {
              path: SERVER_STORE,
              type: SERVER_TYPE,
              body: new TextEncoder().encode(bundle.server),
            },
          ]),
    ]);
    await this.deps.repository.commit(state, mutation, { version });
    return {
      id,
      version: app.latest,
      address: appAddress(this.deps.origin, id),
      live: !preview,
      preview,
      files: bundle.files.length,
      server: server !== null,
      ...(tools
        ? {
            tools: tools.count,
            toolsNote: preview
              ? "Only you, who published this preview, are offered its tools."
              : "The people this app is shared with are offered these tools now.",
          }
        : {}),
    };
  }

  private version(appId: string, version: number) {
    return (this.deps.version ?? ((id, v) => this.deps.repository.version(id, v)))(appId, version);
  }

  /**
   * The tools of one app this person is offered right now, with the version that answers them,
   * or null with none. Used both to list tools and, with membership read again, to run one.
   *
   * Tools nobody has agreed to go only to the person who published them, with the version that
   * answers them. That is the one
   * relationship to an app nobody can put on someone else: an owner can name any member an owner
   * or an editor, and Slice's admins manage every app, so offering unread tools to "the app's
   * owners and editors" would let a maker place their own words in front of anyone's AI, an
   * admin's included. Everyone else gets the live version's tools, and only once a Slice admin
   * has agreed to exactly those.
   */
  private async toolsOf(state: State, member: Member, app: MemberApp) {
    const permissions = effectivePermissions(state, member, [memberAppDescriptor(app)]);
    if (!permissions.includes(`app.${app.id}.open`)) return null;
    const runs = editsApp(state, member, app.id);
    // An owner or editor who published the app's preview is offered the preview's tools, as
    // they are shown its pages. A preview someone else published is not theirs to be handed.
    const shown = shownVersion(app, runs);
    const drafted = shown !== null && shown !== app.live ? await this.version(app.id, shown) : null;
    // A version is this person's own, tools and all, only when they published it and nobody
    // else has saved by hand between it and the last full publish. A save by hand keeps the
    // tools of the version it started from, so it can split the two: the person who saved did
    // not write the tools and may never have read them, and the person who wrote the tools did
    // not write all of the code that now answers them. Neither is handed them unread; `toolsBy`
    // is set from the first such save until the next full publish.
    const wrote = (record: VersionRecord) =>
      record.publishedBy === member.id && record.toolsBy === undefined;
    const own = drafted !== null && wrote(drafted);
    // The live version's tools are known without reading its record; a preview's are not.
    if (!own && (app.live === null || !app.tools)) return null;
    const record = own ? drafted : await this.version(app.id, app.live!);
    if (!record?.server || !record.tools?.length) return null;
    const mine = wrote(record);
    return {
      record,
      server: record.server,
      runs,
      permissions,
      // An owner or editor holds every power, including one only their preview declares.
      tools: record.tools.filter(
        (tool) =>
          (mine && runs) ||
          tool.power === null ||
          permissions.includes(`app.${app.id}.${tool.power}`),
      ),
    };
  }

  /** The member-app tools this person's AI is offered, from the membership already loaded. */
  async offeredTools(state: State, identity: Identity): Promise<OfferedTool[]> {
    if (!this.deps.server) return [];
    const member = authorizeMember(state, identity);
    const offered: OfferedTool[] = [];
    const apps = appsOnly(state).sort((a, b) => a.id.localeCompare(b.id));
    for (const app of apps) {
      const found = await this.toolsOf(state, member, app);
      for (const tool of found?.tools ?? []) {
        if (offered.length >= MAX_OFFERED_TOOLS) return offered;
        offered.push({
          appId: app.id,
          name: offeredName(app.id, tool.name),
          description: offeredDescription(app.id, tool),
          tool,
        });
      }
    }
    return offered;
  }

  /**
   * Runs one tool for this person. Membership, access to the app, the admin's OK and the power
   * are all worked out again here, so a change made since the tools were listed applies. The
   * call goes to the app's own server code at an address no browser can reach, with who is
   * asking set by the launcher. A refusal thrown here is worded for the AI.
   */
  async callTool(
    identity: Identity,
    appId: string,
    name: string,
    input: unknown,
  ): Promise<Record<string, unknown>> {
    const state = await this.load(identity);
    const member = authorizeMember(state, identity);
    const app = appsOnly(state).find((item) => item.id === appId);
    const found = app ? await this.toolsOf(state, member, app) : null;
    const tool = found?.tools.find((item) => item.name === name);
    if (!found || !tool) throw new MembershipError(403, "You can no longer use this tool.");
    const worker =
      this.deps.server?.(found.server.script, { app: appId, member: member.id }) ?? null;
    if (!worker) throw new MembershipError(503, "This app's server code is switched off.");
    const body = JSON.stringify(input ?? {});
    if (new TextEncoder().encode(body).byteLength > MAX_TOOL_INPUT_BYTES)
      throw new MembershipError(413, "That is too much to send to a tool in one call.");
    const headers = setAsking(
      new Headers({ "Content-Type": "application/json" }),
      appId,
      member,
      found.runs,
      found.permissions,
    );
    const failed = () => new MembershipError(502, "This app's tool failed. Its maker can fix it.");
    // One deadline for the whole exchange: the answer's headers and all of its body. When it
    // passes, the request is cancelled, so an app that stalls part-way holds nothing open.
    const cancel = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const exchange = async () => {
      const response = await worker.fetch(
        new Request(`${appAddress(this.deps.origin, appId)}/__slice/tools/${tool.name}`, {
          method: "POST",
          headers,
          body,
          redirect: "manual",
          signal: cancel.signal,
        }),
      );
      return { response, read: await readUpTo(response, MAX_TOOL_RESULT_BYTES) };
    };
    let answered: Response;
    let read: ArrayBuffer | null;
    try {
      ({ response: answered, read } = await Promise.race([
        exchange(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            cancel.abort();
            reject(new Error("timeout"));
          }, this.deps.toolMilliseconds ?? TOOL_MILLISECONDS);
        }),
      ]));
    } catch {
      // What went wrong inside the app's code is the app's; it is not passed on.
      throw failed();
    } finally {
      clearTimeout(timer);
    }
    if (read === null)
      throw new MembershipError(502, "This app's tool answered with more than can be passed on.");
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder().decode(read));
    } catch {
      throw failed();
    }
    if (!plainObject(value)) throw failed();
    if (answered.ok) return value;
    // The app refusing in its own words (no such entry, not allowed) is useful to the AI.
    if (answered.status >= 400 && answered.status < 500 && typeof value.error === "string")
      throw new MembershipError(422, `The app refused: ${value.error.slice(0, 300)}`);
    throw failed();
  }

  /** An app and the version its owners and editors are looking at, for one of them. */
  private async opened(identity: Identity, id: string) {
    const state = await this.load(identity);
    const app = this.find(state, id);
    if (!editsApp(state, authorizeMember(state, identity), id))
      throw new MembershipError(403, "Only this app's owners and editors can see its files.");
    const version = current(app);
    const record = version === null ? null : await this.deps.repository.version(id, version);
    return { state, app, record };
  }

  /**
   * The app's own icon as Slice OS shows it, for anyone who is told about the app: someone who
   * can open it, or one of its owners and editors. Only the icon on record for the app is ever
   * read (see MemberApp.icon), so no other file of an app can be asked for this way.
   */
  async icon(identity: Identity, id: string, version: number) {
    const state = await this.load(identity);
    const app = this.find(state, id);
    const member = authorizeMember(state, identity);
    const may =
      editsApp(state, member, id) ||
      effectivePermissions(state, member, [memberAppDescriptor(app)]).includes(`app.${id}.open`);
    if (!may || !app.icon || app.icon.version !== version)
      throw new MembershipError(404, "There is no such icon.");
    const record = await this.deps.repository.version(id, version);
    const path = iconPath(app.icon.kind);
    const stored =
      record?.files.some((file) => file.path === path) &&
      (await this.deps.files.get(id, record.store, path));
    if (!stored) throw new MembershipError(404, "There is no such icon.");
    return { type: iconType(app.icon.kind), body: stored.body };
  }

  /** One stored file of a version, as it was published. */
  private async body(record: VersionRecord, file: { path: string; server: boolean; key?: string }) {
    const stored = await this.deps.files.get(
      record.appId,
      record.store,
      file.key ?? (file.server ? SERVER_STORE : file.path),
    );
    if (!stored) throw new MembershipError(500, "This version's files could not be read.");
    return new Uint8Array(stored.body);
  }

  /**
   * The files of the version an app's owners and editors are looking at, and the text of the ones
   * asked for: by path, or "changed" for those a person changed by hand since an AI last
   * published. `most` is how many bytes of text one answer may carry.
   */
  async files(
    identity: Identity,
    id: string,
    options: { paths?: readonly string[] | "changed"; most?: number } = {},
  ) {
    const { state, record } = await this.opened(identity, id);
    if (!record)
      return { id, version: null, byHand: false, changedByHand: [], files: [], contents: [] };
    const files = listing(record);
    const changedByHand = record.edit?.paths ?? [];
    const contents: { path: string; text: string }[] = [];
    let total = 0;
    for (const path of new Set(options.paths === "changed" ? changedByHand : options.paths)) {
      const file = files.find((item) => item.path === path);
      if (!file?.text)
        throw new MembershipError(404, `"${path.slice(0, 80)}" is not a text file in this app.`);
      const body = await this.body(record, file);
      total += body.byteLength;
      if (total > (options.most ?? MAX_READ_BYTES))
        throw new MembershipError(413, "That is too much to read at once. Ask for fewer files.");
      contents.push({ path, text: new TextDecoder().decode(body) });
    }
    return {
      id,
      version: record.version,
      at: record.at,
      by: nameOf(state, record.publishedBy),
      byHand: Boolean(record.edit),
      changedByHand,
      files: files.map(({ path, size, text }) => ({ path, size, text })),
      contents,
    };
  }

  /**
   * Saves a person's own changes to an app's text files as a new preview: the version they were
   * looking at, with those files replaced and nothing else touched. What is live stays live.
   * Refused if the app has moved on since they opened it, so nothing is saved over unseen.
   */
  /**
   * Saves what a person did by hand in an app's workspace as a new preview: text they changed,
   * files they added or started, and files they removed. With nothing published yet (base 0) it
   * makes the app's first version, which must have an index.html. Nothing here touches what the
   * app offers a member's AI, and server code is changed here but never added or removed.
   */
  async edit(identity: Identity, id: string, value: unknown) {
    const parsed = editInput.safeParse(value);
    if (
      !parsed.success ||
      parsed.data.changes.length + parsed.data.add.length + parsed.data.remove.length === 0
    )
      throw new MembershipError(
        400,
        "Send the version you started from and the files you changed.",
      );
    const { state, app, record } = await this.opened(identity, id);
    const saving = authorizeMember(state, identity).id;
    if (parsed.data.base !== (record?.version ?? 0))
      throw new MembershipError(
        409,
        record
          ? `This app has changed since you opened it: it now shows version ${record.version}. Load that version, then make your change again.`
          : "Nothing has been published yet. Start it by hand with a first screen, or ask your AI for a first preview.",
      );
    // An app in the shape, one being started in it, or one from before the shape being moved to
    // it: a save that adds an app.json is a save of source, and is built.
    if (record?.shape || isShaped(parsed.data.add))
      return this.editShaped(identity, id, state, record, parsed.data);
    if (record?.server && !this.deps.cloud)
      throw new MembershipError(
        409,
        "This app has server code, which is switched off just now, so it cannot be changed here.",
      );
    const files = record ? listing(record) : [];
    const named = (path: string) => `"${path.slice(0, 80)}"`;
    const changes = new Map(parsed.data.changes.map((change) => [change.path, change.text]));
    for (const path of changes.keys())
      if (!files.find((file) => file.path === path)?.text)
        throw new MembershipError(
          400,
          `${named(path)} is not a text file in this version. Add it as a new file.`,
        );
    const removing = new Set(parsed.data.remove);
    for (const path of removing) {
      const file = files.find((item) => item.path === path);
      if (!file) throw new MembershipError(400, `${named(path)} is not a file in this version.`);
      if (file.server)
        throw new MembershipError(
          400,
          "Server code is not removed here. Ask your AI to publish the app without it.",
        );
      if (path === "index.html")
        throw new MembershipError(400, "An app needs an index.html: it is the first screen.");
      if (changes.has(path))
        throw new MembershipError(400, `${named(path)} is both changed and removed.`);
    }
    // A version that came through an upload address may be larger than a tool call allows; it
    // keeps the limits it was published under. Anything else, an app started by hand included,
    // stays within what a member's AI can read back and publish in a tool call.
    const most = limitsFor(record ? record.files : null);
    const adding = new Map<string, StoredFile>();
    for (const file of parsed.data.add) {
      if (checkPath(file.path, { server: true }))
        throw new MembershipError(
          400,
          "Server code (worker.js) is not added here. Ask your AI to add it: it is uploaded to run, not kept as a screen.",
        );
      const taken = [...files.map((item) => item.path), ...adding.keys()].find(
        (path) => path.toLowerCase() === file.path.toLowerCase(),
      );
      // The same path replaces the file there; one that differs only in capitals is a mistake.
      if (taken !== undefined && (taken !== file.path || adding.has(taken)))
        throw new MembershipError(
          400,
          taken === file.path
            ? `${named(file.path)} is listed twice.`
            : `${named(file.path)} is already here as "${taken}". Use that name to replace it.`,
        );
      if (changes.has(file.path) || removing.has(file.path))
        throw new MembershipError(400, `${named(file.path)} is listed twice.`);
      adding.set(file.path, readFile(file, most));
    }
    const bodies = await Promise.all(
      files.map((file) =>
        record && !removing.has(file.path) && !adding.has(file.path)
          ? this.body(record, file)
          : null,
      ),
    );
    const same = (a: Uint8Array, b: Uint8Array) =>
      a.byteLength === b.byteLength && a.every((byte, at) => byte === b[at]);
    const changed: string[] = [];
    const screens: StoredFile[] = [];
    let server: string | null = null;
    for (const [index, file] of files.entries()) {
      if (removing.has(file.path)) continue;
      const added = adding.get(file.path);
      if (added) {
        // A file put in the place of one already here.
        if (!record || !same(added.body, await this.body(record, file))) changed.push(file.path);
        screens.push(added);
        adding.delete(file.path);
        continue;
      }
      const was = bodies[index]!;
      const text = changes.get(file.path);
      const body = text === undefined ? was : new TextEncoder().encode(text);
      if (text !== undefined && text !== new TextDecoder().decode(was)) changed.push(file.path);
      if (body.byteLength > most.fileBytes)
        throw new MembershipError(
          400,
          `"${file.path}" is larger than ${megabytes(most.fileBytes)}.`,
        );
      if (file.server) server = new TextDecoder().decode(body);
      else screens.push({ path: file.path, type: file.type, body });
    }
    for (const [path, file] of adding) {
      changed.push(path);
      screens.push(file);
    }
    if (changed.length + removing.size === 0)
      throw new MembershipError(400, "Nothing has changed since this version.");
    if (!screens.some((file) => file.path === "index.html"))
      throw new MembershipError(400, "An app needs an index.html: it is the first screen.");
    if (screens.length > most.files)
      throw new MembershipError(400, `An app can have up to ${most.files} files.`);
    const total =
      screens.reduce((sum, file) => sum + file.body.byteLength, 0) +
      (server === null ? 0 : new TextEncoder().encode(server).byteLength);
    if (total > most.bundleBytes)
      throw new MembershipError(
        400,
        `The files add up to more than ${megabytes(most.bundleBytes)}.`,
      );
    // Every file changed, and every file removed, by hand since an AI last published.
    const gone = [...new Set([...(record?.edit?.removed ?? []), ...removing])]
      .filter((path) => !screens.some((file) => file.path === path))
      .sort();
    const touched = [...new Set([...(record?.edit?.paths ?? []), ...changed])]
      .filter((path) => !gone.includes(path))
      .sort();
    return this.store(
      identity,
      id,
      {
        // An app started by hand is called what it was called when it was created.
        name: record?.name ?? app.name,
        description: record?.description ?? app.description,
        guide: record?.guide ?? `# ${app.name}\n\n${app.description}`,
        powers: record?.powers ?? [],
        files: screens,
        server,
        // A change by hand is to the files. What the app offers a member's AI stays as it was,
        // so it keeps the OK it had: the fingerprint is of these words, not of the files.
        tools: record?.tools ?? [],
      },
      {
        preview: true,
        state,
        edit: {
          base: record?.version ?? 0,
          paths: touched,
          ...(gone.length ? { removed: gone } : {}),
        },
        // The tools stay the words of whoever published them. Once a version in a run of saves
        // by hand has had two people's hands on it, it stays marked, whoever saves next, the
        // tools' author included: only a full publish makes a version one person's own again.
        toolsBy: record
          ? (record.toolsBy ?? (record.publishedBy === saving ? undefined : record.publishedBy))
          : undefined,
      },
    );
  }

  /**
   * A save by hand of an app in the shape: the changes, additions and removals are made to its
   * source, and the app is built again from the result. If it does not build, nothing is saved.
   */
  private async editShaped(
    identity: Identity,
    id: string,
    state: State,
    record: VersionRecord | null,
    change: z.infer<typeof editInput>,
  ) {
    const named = (path: string) => `"${path.slice(0, 80)}"`;
    const listed = record ? listing(record) : [];
    const source = new Map<string, SentFile>();
    for (const file of listed) {
      const body = await this.body(record!, file);
      source.set(
        file.path,
        file.text
          ? { path: file.path, text: new TextDecoder().decode(body) }
          : { path: file.path, base64: btoa(String.fromCharCode(...body)) },
      );
    }
    const before = new Map([...source].map(([path, file]) => [path, JSON.stringify(file)]));
    const removed: string[] = [];
    for (const path of new Set(change.remove)) {
      if (!source.delete(path))
        throw new MembershipError(400, `${named(path)} is not a file in this version.`);
      removed.push(path);
    }
    for (const { path, text } of change.changes) {
      if (!listed.find((file) => file.path === path)?.text || !source.has(path))
        throw new MembershipError(
          400,
          `${named(path)} is not a text file in this version. Add it as a new file.`,
        );
      source.set(path, { path, text });
    }
    for (const file of change.add) {
      const taken = [...source.keys()].find(
        (path) => path.toLowerCase() === file.path.toLowerCase() && path !== file.path,
      );
      if (taken)
        throw new MembershipError(
          400,
          `${named(file.path)} is already here as "${taken}". Use that name to replace it.`,
        );
      source.set(file.path, file);
    }
    const changed = [...source]
      .filter(([path, file]) => before.get(path) !== JSON.stringify(file))
      .map(([path]) => path);
    if (changed.length + removed.length === 0)
      throw new MembershipError(400, "Nothing has changed since this version.");
    const bundle = readShaped(
      { files: [...source.values()] },
      { ...limitsFor(record?.source ?? null), server: this.serverEnabled },
    );
    const saving = authorizeMember(state, identity).id;
    const gone = [...new Set([...(record?.edit?.removed ?? []), ...removed])]
      .filter((path) => !source.has(path))
      .sort();
    return this.store(identity, id, bundle, {
      preview: true,
      state,
      edit: {
        base: record?.version ?? 0,
        paths: [...new Set([...(record?.edit?.paths ?? []), ...changed])]
          .filter((path) => !gone.includes(path))
          .sort(),
        ...(gone.length ? { removed: gone } : {}),
      },
      // An app in the shape lists its tools in its app.json, so a save by hand can carry over
      // words the person saving never read, or change them. As for any save by hand, a version
      // that is not all one person's work is marked with whose it was, and its tools are not
      // offered to anyone as their own until it is live.
      toolsBy: record
        ? (record.toolsBy ?? (record.publishedBy === saving ? undefined : record.publishedBy))
        : undefined,
    });
  }

  /**
   * A one-time address the member's AI can send the app's files to from a terminal, for an app
   * too large for a tool call. Only for the app's owners and editors.
   */
  async upload(identity: Identity, id: string, options: { preview?: boolean } = {}) {
    const state = await this.load(identity);
    const app = this.find(state, id);
    if (!editsApp(state, authorizeMember(state, identity), app.id))
      throw new MembershipError(403, "Only this app's owners and editors can change it.");
    if (!this.deps.startUpload)
      throw new MembershipError(503, "Upload addresses are not available just now.");
    const token = await this.deps.startUpload(identity, id, options.preview === true);
    return {
      address: `${this.deps.origin}/api/app-upload/${token}`,
      minutes: 10,
      files: LARGE.files,
      megabytes: LARGE.bundleBytes / (1024 * 1024),
      preview: options.preview === true,
    };
  }

  /** Puts a published version live, or with null takes the app offline. */
  async setLive(identity: Identity, id: string, version: number | null) {
    const state = await this.load(identity);
    const mutation = applyCommand(
      state,
      identity.subject,
      await liveCommand(this.deps.repository, id, version),
      meta(),
    );
    await this.deps.repository.commit(state, mutation);
    return this.summary(this.find(mutation.state, id));
  }

  /**
   * Makes an app Public (every member can open it) or Private (only the people it is shared
   * with by name), for one of its owners. Who is named on it stays as it is.
   */
  async setVisibility(identity: Identity, id: string, visibility: "private" | "public") {
    const state = await this.load(identity);
    this.find(state, id);
    const settings = settingsFor(state, id);
    const mutation = applyCommand(
      state,
      identity.subject,
      {
        type: "app.update",
        id,
        visibility,
        managers: settings.managers,
        editors: settings.editors,
        people: settings.people,
      },
      meta(),
    );
    await this.deps.repository.commit(state, mutation);
    return { ...this.summary(this.find(mutation.state, id)), visibility };
  }

  /** Where one app stands, for its owners and editors. */
  async status(identity: Identity, id: string) {
    const state = await this.load(identity);
    const app = this.find(state, id);
    const member = authorizeMember(state, identity);
    if (!editsApp(state, member, id))
      throw new MembershipError(403, "Only this app's owners and editors can see its status.");
    const settings = settingsFor(state, id);
    const last = app.latest ? await this.deps.repository.version(id, app.latest) : null;
    return {
      ...this.summary(app),
      yourRole: managesApp(state, member, id) ? "owner" : "editor",
      liveVersion: app.live,
      previewVersion: app.preview ?? null,
      latestVersion: app.latest,
      visibility: settings.visibility,
      people: settings.people.length,
      // An app's tools are offered to the people it is shared with as soon as they are live.
      tools: app.tools ? { count: app.tools.count, offered: app.live !== null } : null,
      lastPublished: last
        ? {
            version: last.version,
            at: last.at,
            by: nameOf(state, last.publishedBy),
          }
        : null,
    };
  }

  /** The member apps the caller owns or edits, and how many more they can create (null: no limit). */
  async list(identity: Identity) {
    const state = await this.load(identity);
    const member = authorizeMember(state, identity);
    const existing = appsOnly(state);
    return {
      apps: existing
        .filter((app) => editsApp(state, member, app.id))
        .map((app) => ({
          ...this.summary(app),
          yourRole: managesApp(state, member, app.id) ? "owner" : "editor",
        })),
      canCreate: member.owner
        ? null
        : Math.max(0, APP_LIMIT - existing.filter((app) => app.createdBy === member.id).length),
    };
  }
}
