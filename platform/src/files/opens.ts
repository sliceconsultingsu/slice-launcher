// Open with (docs/files.md, "Opening a file with an app"): a person hands one file in Files to
// one member app, and that app's page may then read it and save a newer version, as that person
// and nothing more. Every rule about which app is offered, handed and allowed what is here. It
// sits in front of src/files/service.ts and never goes round it: what a person may do with a
// file is still decided there, on every request.
//
// An app's code is written by the people who run it and read by nobody first. So an app is given
// a file only when a person chooses it for that file, it is offered to anyone but the people who
// run it only once a Slice admin has agreed, and a Slice admin's own reach into other members'
// files is never passed on.
import { editsApp } from "../membership/app-access";
import { MembershipError, type Member, type MemberApp, type State } from "../membership/contracts";
import { effectivePermissions } from "../membership/domain";
import { appsOnly, memberAppDescriptor } from "../member-apps/registry";
import type { OpenRecords } from "./open-records";
import { endingOf, FILE_LIMITS, type FileKind } from "./rules";
import type { FileRole, Files, FileView } from "./service";

/** A file as an app's page is told about it: not its owner, its shares or its earlier versions. */
export type AppFile = {
  id: string;
  name: string;
  kind: FileKind;
  bytes: number;
  version: number;
  /** What the person using the app is on it. */
  role: FileRole;
};
/**
 * An app in a file's Open with list. `canOpen` is whether this person can hand it the file just
 * now. `until` is set while the app holds that file, and such an app is listed whether or not it
 * can be handed the file again, so that whatever an app has can be seen and taken away.
 */
export type Offered = { id: string; name: string; until: string | null; canOpen: boolean };
/** How many handed files the list of files is told of at once. */
const MOST_HELD = 1000;

const DAY = 86_400_000;
const noFile = () => new MembershipError(404, "There is no file here.");
const noApp = () => new MembershipError(404, "There is no app here.");
const noUpload = () => new MembershipError(404, "There is no upload here.");
const notHanded = () =>
  new MembershipError(404, "This app was not given that file. Open it from Files.");
const noSay = () => new MembershipError(403, "A Slice admin has not said this app may open files.");
const cannotChange = () => new MembershipError(403, "You can open this file, but not change it.");

/** What an app's page is told of a file Files answered with. */
const told = (file: FileView): AppFile => ({
  id: file.id,
  name: file.name,
  kind: file.kind,
  bytes: file.bytes,
  version: file.version,
  role: file.role,
});

/** Whether this person may open this app just now: it is live, and shared with them. */
function opensApp(state: State, me: Member, app: MemberApp): boolean {
  return (
    app.live !== null &&
    effectivePermissions(state, me, [memberAppDescriptor(app)]).includes(`app.${app.id}.open`)
  );
}

/**
 * Why this person is not offered this app for this ending: they cannot open the app at all, it
 * does not open that kind, or no Slice admin has agreed to it for that kind and they do not run
 * it. Null when they are offered it.
 */
function notOffered(
  state: State,
  me: Member,
  app: MemberApp,
  ending: string,
): "no app" | "wrong kind" | "no say" | null {
  if (!opensApp(state, me, app)) return "no app";
  if (!(app.opens ?? []).includes(ending)) return "wrong kind";
  if (editsApp(state, me, app.id) || app.filesAllowed?.opens.includes(ending)) return null;
  return "no say";
}

export class FileOpens {
  private readonly files: Files;
  private readonly records: OpenRecords;
  private readonly now: () => Date;

  constructor(deps: { files: Files; records: OpenRecords; now?: () => Date }) {
    this.files = deps.files;
    this.records = deps.records;
    this.now = deps.now ?? (() => new Date());
  }

  /** The earliest last use that still counts: anything used before it has lapsed. */
  private since(): string {
    return new Date(this.now().getTime() - FILE_LIMITS.openDays * DAY).toISOString();
  }

  /**
   * The endings for which this person is offered at least one app, in order. It reads no table,
   * so the list of files can say which menus offer Open with at no cost.
   */
  endings(me: Member, state: State): string[] {
    const found = new Set<string>();
    for (const app of appsOnly(state))
      for (const ending of app.opens ?? [])
        if (notOffered(state, me, app, ending) === null) found.add(ending);
    return [...found].sort();
  }

  /**
   * The apps in this file's Open with list, by name: each app this person is offered for it,
   * and each app that holds it for them, offered or not. An app can hold a file it would not be
   * offered for today: its list of endings changed, a Slice admin's say did, or it made the
   * file itself. It is listed all the same, because the list is where it is taken away.
   */
  async offered(me: Member, state: State, fileId: string): Promise<Offered[]> {
    const file = await this.files.inUse(me, fileId);
    if (!file) throw noFile();
    const ending = endingOf(file.name);
    const held = await this.records.heldBy(fileId, me.id, this.since());
    return (
      appsOnly(state)
        // An app this person cannot open is answered nothing at its address, and is not shown.
        .filter((app) => opensApp(state, me, app))
        .map((app) => {
          const row = held.find((item) => item.app === app.id);
          return {
            id: app.id,
            name: app.name,
            until: row
              ? new Date(Date.parse(row.usedAt) + FILE_LIMITS.openDays * DAY).toISOString()
              : null,
            canOpen: notOffered(state, me, app, ending) === null,
          };
        })
        .filter((app) => app.canOpen || app.until !== null)
        .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    );
  }

  /**
   * The files this person has handed to an app they can still open, so the list of files can
   * offer Open with on each of them, whatever its kind: that is where an app is taken off a file.
   */
  async heldFiles(me: Member, state: State): Promise<string[]> {
    const apps = new Set(
      appsOnly(state)
        .filter((app) => opensApp(state, me, app))
        .map((app) => app.id),
    );
    if (!apps.size) return [];
    const rows = await this.records.heldFor(me.id, this.since(), MOST_HELD);
    return [...new Set(rows.filter((row) => apps.has(row.app)).map((row) => row.fileId))];
  }

  /**
   * Hands the file to the app for this person, and answers where the app opens with it. The app
   * is then told of this one file, for 30 days from the last time it uses it.
   */
  async hand(me: Member, state: State, fileId: string, appId: string): Promise<{ open: string }> {
    const file = await this.files.inUse(me, fileId);
    if (!file) throw noFile();
    const app = appsOnly(state).find((item) => item.id === appId);
    const why = app ? notOffered(state, me, app, endingOf(file.name)) : "no app";
    if (!app || why === "no app") throw noApp();
    if (why === "wrong kind")
      throw new MembershipError(400, `${app.name} does not open this kind of file.`);
    if (why === "no say") throw noSay();
    const at = this.now().toISOString();
    await this.records.hand({ fileId, app: app.id, member: me.id, at, usedAt: at });
    // IDs only: no name of a person, an app or a file.
    console.info(
      JSON.stringify({ event: "files.app_handed", app: app.id, member: me.id, file: fileId }),
    );
    // Clears up a little while it is here. A failure leaves it for the next time.
    await this.records
      .sweep(this.since(), new Date(this.now().getTime() - DAY).toISOString(), FILE_LIMITS.sweep)
      .catch(() => undefined);
    return { open: `/build/${app.id}?file=${encodeURIComponent(fileId)}` };
  }

  /** Takes back what this person handed to the app. Nobody else's is touched. */
  async take(me: Member, fileId: string, appId: string): Promise<void> {
    await this.records.take(fileId, appId, me.id);
  }

  /**
   * What one app's page may do for the person using it. `opens` is the list of the version that
   * person is shown, which for the people who run the app may be a preview's.
   *
   * The app may touch files at all only when that version opens something and either the person
   * runs the app or a Slice admin has agreed to it. After that, a file it did not make is one
   * this person handed it, used within 30 days, and still theirs to open without an admin's
   * reach; anything else is answered exactly like a file that is not there.
   */
  forApp(asking: { me: Member; state: State; app: MemberApp; opens: readonly string[] }) {
    const { me, state, app } = asking;
    const { files, records } = this;
    const allowed =
      asking.opens.length > 0 && (editsApp(state, me, app.id) || Boolean(app.filesAllowed));
    const check = () => {
      if (!allowed) throw noSay();
    };
    /** The file, if the app holds it for this person just now. Its use is noted, once a day. */
    const holding = async (fileId: string): Promise<AppFile> => {
      const [row, file] = await Promise.all([
        records.held(fileId, app.id, me.id, this.since()),
        files.inUse(me, fileId),
      ]);
      if (!row || !file) throw notHanded();
      const now = this.now();
      await records
        .touch(
          fileId,
          app.id,
          me.id,
          now.toISOString(),
          new Date(now.getTime() - DAY).toISOString(),
        )
        .catch(() => undefined);
      return { id: fileId, ...file };
    };
    /** Refuses an upload this app did not start for this person. */
    const mine = async (upload: string) => {
      if (!(await records.started(upload, app.id, me.id))) throw noUpload();
    };
    const handOver = async (fileId: string) => {
      const at = this.now().toISOString();
      await records.hand({ fileId, app: app.id, member: me.id, at, usedAt: at });
    };

    return {
      /** A little about a file the app was handed. */
      about: async (fileId: string): Promise<AppFile> => {
        check();
        return holding(fileId);
      },

      /** Its newest bytes, always as a download, never an earlier version. */
      content: async (fileId: string, range: string | null) => {
        check();
        await holding(fileId);
        return files.content(me, fileId, { range, download: true });
      },

      /**
       * Begins a save: a newer version of a file the app holds, for someone who may change it,
       * or a new file that will be the person's own.
       */
      start: async (input: { name: unknown; bytes: unknown; replaces?: unknown }) => {
        check();
        const replaces = input.replaces;
        if (replaces !== undefined && replaces !== null) {
          const id = typeof replaces === "object" ? (replaces as { id?: unknown }).id : undefined;
          if (typeof id !== "string")
            throw new MembershipError(400, "Say which file this replaces, and from which version.");
          if ((await holding(id)).role === "viewer") throw cannotChange();
        }
        const started = await files.start(me, {
          name: input.name,
          bytes: input.bytes,
          replaces: (replaces ?? undefined) as never,
        });
        try {
          await records.startedBy(started.upload, app.id, me.id, this.now().toISOString());
        } catch (error) {
          // An upload nobody could finish would hold room against the person for a day.
          await files.cancel(me, started.upload).catch(() => undefined);
          throw error;
        }
        return started;
      },

      piece: async (upload: string, index: number, body: ArrayBuffer) => {
        check();
        await mine(upload);
        return files.piece(me, upload, index, body);
      },

      /**
       * Finishes a save. When someone saved a newer version first, Files refuses and keeps the
       * upload, and so does this: asked again with `copy`, the work becomes a file of the
       * person's own. A file this makes is recorded as the app's work and handed to it.
       *
       * A newer version is saved only into a file the app still holds. A save can be begun,
       * and the file taken back before it is finished: that save is refused and its upload
       * kept, so the person can hand the file over again or keep the work as a copy.
       */
      done: async (upload: string, options: { copy?: boolean }): Promise<AppFile> => {
        check();
        await mine(upload);
        const copy = options.copy === true;
        const over = copy ? null : await files.replacing(me, upload);
        if (over !== null) await holding(over);
        const saved = await files.done(me, state, upload, { copy, madeBy: app.id });
        // The file is saved whatever happens next. A file this made is handed to the app: if
        // that fails, the person hands it over from Files. A file saved over is one the app
        // already holds, and is never handed over here, so taking it back is not undone by a
        // save that was finishing at the same moment.
        if (over === null) await handOver(saved.id).catch(() => undefined);
        await records.ended(upload).catch(() => undefined);
        return told(saved);
      },

      cancel: async (upload: string): Promise<void> => {
        check();
        await mine(upload);
        await files.cancel(me, upload);
        await records.ended(upload).catch(() => undefined);
      },
    };
  }
}
