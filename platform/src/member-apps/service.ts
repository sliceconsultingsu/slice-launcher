// What a member's connected AI can do with member apps: create one, publish a version, and ask
// where things stand. Every call starts from current membership, and every change goes through
// the same commands and history as a change made in the launcher.
import { editsApp, managesApp, settingsFor } from "../membership/app-access";
import { MembershipError } from "../membership/contracts";
import type { Identity, MemberApp, State, VersionRecord } from "../membership/contracts";
import { applyCommand } from "../membership/domain";
import type { Repository } from "../membership/repository";
import { authorizeMember } from "../platform/access";
import { appAddress } from "../platform/address";
import type { AppCloud } from "./cloud";
import { z } from "zod";
import type { AppFiles, StoredFile } from "./files";
import { liveCommand } from "./live";
import {
  isText,
  LARGE,
  limits,
  MAX_BUNDLE_BYTES,
  MAX_FILE_BYTES,
  MAX_FILES,
  megabytes,
  readBundle,
  type Bundle,
} from "./publish";
import { memberApps, shownVersion } from "./registry";
import { APP_LIMIT, CREATES_PER_DAY } from "./rules";

export { CREATES_PER_DAY };

export type MemberAppsDeps = {
  repository: Repository;
  files: AppFiles;
  /** The launcher's own address, e.g. "https://sliceos.app". */
  origin: string;
  /** Cloudflare, for an app's server code. Left out while server code is switched off. */
  cloud?: AppCloud;
  /** Makes a one-time upload address's token (src/member-apps/uploads.ts). */
  startUpload?: (identity: Identity, appId: string, preview: boolean) => Promise<string>;
};

/** How often one member can publish, and create apps. Every one adds a history entry. */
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
const current = (app: MemberApp) => shownVersion(app, true) ?? (app.latest > 0 ? app.latest : null);

/** A version's files as a person meets them: its screens, then its server code if it has any. */
const listing = (record: VersionRecord) => [
  ...record.files.map((file) => ({ ...file, text: isText(file.type), server: false })),
  ...(record.server
    ? [{ path: SERVER_PATH, type: SERVER_TYPE, size: null, text: true, server: true }]
    : []),
];

/** A member's name for the record of who published a version. */
const nameOf = (state: State, memberId: string) =>
  state.members.find((member) => member.id === memberId)?.name || "A former member";

const editInput = z.strictObject({
  base: z.number().int().positive(),
  changes: z
    .array(z.strictObject({ path: z.string().max(200), text: z.string() }))
    .min(1)
    .max(LARGE.files),
});

export class MemberApps {
  constructor(private deps: MemberAppsDeps) {}

  /** Whether an app can include server code (worker.js) and a database of its own. */
  get serverEnabled(): boolean {
    return Boolean(this.deps.cloud);
  }

  /** Current membership, for someone who is an active member right now. */
  private async load(identity: Identity): Promise<State> {
    const state = await this.deps.repository.load();
    authorizeMember(state, identity);
    return state;
  }

  /** Refuses once this member has done this many times since the window began. */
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
      memberApps(state).find((app) => app.id === id) ??
      (() => {
        throw new MembershipError(404, "There is no app with that ID.");
      })()
    );
  }

  /** Reserves the ID and records the caller as the app's first owner. */
  async create(identity: Identity, input: { id: string; name: string; description: string }) {
    const state = await this.load(identity);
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
    const bundle = readBundle(value, { server: this.serverEnabled, large: options.large });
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
    options: { preview: boolean; replaces?: number; edit?: VersionRecord["edit"]; state?: State },
  ) {
    const { preview } = options;
    const state = options.state ?? (await this.load(identity));
    await this.pace(state, identity, "memberapp.publish", PUBLISHES_PER_HOUR, 3600_000);
    const stamp = meta();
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
        },
        stamp,
      );
    // Refuses anyone who may not change the app, and anything invalid, before Cloudflare is asked
    // for anything.
    apply(null);
    const before = this.find(state, id);
    if (!options.edit) {
      const shown = current(before);
      const last = shown === null ? null : await this.deps.repository.version(id, shown);
      if (last?.edit && options.replaces !== last.version)
        throw new MembershipError(
          409,
          `Version ${last.version} of this app was changed by hand on Slice (${last.edit.paths.join(", ")}). Call slice_app_files to read those files, keep the member's changes in what you publish, then publish again with "replaces": ${last.version}.`,
        );
      // Someone went back to an earlier version on Slice, in the app's History. An AI that
      // published a later one would otherwise publish over that choice without knowing it was
      // made. A later version a person saved by hand and then put aside is no such choice.
      if (shown !== null && shown < before.latest && options.replaces !== shown) {
        const span = before.latest - shown;
        const later = await this.deps.repository.versions(id, Math.min(span, WENT_BACK_SPAN));
        if (span > WENT_BACK_SPAN || later.some((record) => !record.edit))
          throw new MembershipError(
            409,
            `This app is showing version ${shown}, not the latest one published (version ${before.latest}): someone went back to it on Slice. Call slice_app_files to read version ${shown}, build on it, then publish again with "replaces": ${shown}.`,
          );
      }
    }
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
      ...(options.edit ? { edit: options.edit } : {}),
    };
    await this.deps.files.put(id, version.store, [
      ...bundle.files,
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
    };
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

  /** One stored file of a version, as it was published. */
  private async body(record: VersionRecord, file: { path: string; server: boolean }) {
    const stored = await this.deps.files.get(
      record.appId,
      record.store,
      file.server ? SERVER_STORE : file.path,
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
  async edit(identity: Identity, id: string, value: unknown) {
    const parsed = editInput.safeParse(value);
    if (!parsed.success)
      throw new MembershipError(
        400,
        "Send the version you started from and the files you changed.",
      );
    const { state, record } = await this.opened(identity, id);
    if (!record)
      throw new MembershipError(
        409,
        "Nothing has been published yet. Ask your AI for a first preview.",
      );
    if (parsed.data.base !== record.version)
      throw new MembershipError(
        409,
        `This app has changed since you opened it: it now shows version ${record.version}. Load that version, then make your change again.`,
      );
    if (record.server && !this.deps.cloud)
      throw new MembershipError(
        409,
        "This app has server code, which is switched off just now, so it cannot be changed here.",
      );
    const files = listing(record);
    const changes = new Map(parsed.data.changes.map((change) => [change.path, change.text]));
    for (const path of changes.keys())
      if (!files.find((file) => file.path === path)?.text)
        throw new MembershipError(
          400,
          `"${path.slice(0, 80)}" is not a text file in this version. Ask your AI to add or rename files.`,
        );
    // A version that came through an upload address may be larger than a tool call allows; it
    // keeps the limits it was published under.
    const most = limits(
      Math.max(
        record.files.length / MAX_FILES,
        record.files.reduce((sum, file) => sum + file.size, 0) / MAX_BUNDLE_BYTES,
        ...record.files.map((file) => file.size / MAX_FILE_BYTES),
      ) > 1,
    );
    const bodies = await Promise.all(files.map((file) => this.body(record, file)));
    const changed: string[] = [];
    const screens: StoredFile[] = [];
    let server: string | null = null;
    let total = 0;
    for (const [index, file] of files.entries()) {
      const text = changes.get(file.path);
      const body = text === undefined ? bodies[index] : new TextEncoder().encode(text);
      if (text !== undefined && text !== new TextDecoder().decode(bodies[index]))
        changed.push(file.path);
      if (body.byteLength > most.fileBytes)
        throw new MembershipError(
          400,
          `"${file.path}" is larger than ${megabytes(most.fileBytes)}.`,
        );
      total += body.byteLength;
      if (file.server) server = new TextDecoder().decode(body);
      else screens.push({ path: file.path, type: file.type, body });
    }
    if (changed.length === 0)
      throw new MembershipError(400, "Nothing has changed since this version.");
    if (total > most.bundleBytes)
      throw new MembershipError(
        400,
        `The files add up to more than ${megabytes(most.bundleBytes)}.`,
      );
    return this.store(
      identity,
      id,
      {
        name: record.name,
        description: record.description,
        guide: record.guide,
        powers: record.powers,
        files: screens,
        server,
      },
      {
        preview: true,
        state,
        edit: {
          base: record.version,
          paths: [...new Set([...(record.edit?.paths ?? []), ...changed])].sort(),
        },
      },
    );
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
      waitingForAdmin: app.publicRequestedBy !== null,
      people: settings.people.length,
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
    const existing = memberApps(state);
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
