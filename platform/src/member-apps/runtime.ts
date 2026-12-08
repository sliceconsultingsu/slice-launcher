// Production wiring for member apps: whether they are switched on, and where things live.
import { env } from "cloudflare:workers";
import type { VersionRecord } from "../membership/contracts";
import { Repository } from "../membership/repository";
import { cloudflareApps, type AppCloud } from "./cloud";
import { kvFiles, type AppFiles } from "./files";
import { createFrontDoor, type FrontDoorDeps } from "./front-door";
import { recordOpenChange } from "./open";
import { recordCount, recordOpen, recordSeen } from "../usage/usage";
import type { PassDeps } from "./pass-route";
import { MemberApps } from "./service";
import { startUpload } from "./uploads";
import { Skills } from "../skills/service";
import { kvDownloads } from "../skills/downloads";
import { kvSkillStore } from "../skills/store";
import { answerHistory } from "../history/history";
import { detectorForServer } from "../detector/for-apps";
import { historyForServer, type Asking } from "../history/for-apps";
import { modelForServer } from "../models/for-apps";
import { kvPhotos } from "../membership/photo";
import { photoFile } from "../membership/photo-api";
import { appFilesRequest } from "../files/for-apps";
import { appFilesDeps, openWithEnabled, type FilesBindings } from "../files/runtime";

// Files' own settings and bindings are read here too, for what an app's page may ask about a
// file it was handed (handedFiles, below).
type MemberAppsEnv = FilesBindings & {
  MEMBER_APPS_ENABLED?: string;
  LAUNCHER_ORIGIN?: string;
  /** The launcher's file store. Bound when member apps are switched on. */
  APP_FILES?: KVNamespace;
  /** The launcher's own static files, where the kit for apps in the shape is kept. */
  ASSETS?: { fetch(request: Request): Promise<Response> };
  MEMBERSHIP_DB: D1Database;
  /**
   * Server code for member apps: the dispatch namespace their Workers live in, and the two
   * secrets the launcher uses to upload them (wrangler secret put; never in wrangler.jsonc).
   * All three are set when server code is switched on.
   */
  APPS?: DispatchNamespace;
  APPS_ACCOUNT_ID?: string;
  APPS_API_TOKEN?: string;
  /**
   * The outside model a chosen app's server code may ask (docs/models.md): the provider's key,
   * a secret (wrangler secret put; never in wrangler.jsonc), which model answers, and the limit
   * on how often one app may ask. Without the key no app can ask, whatever it was allowed.
   */
  OPENAI_API_KEY?: string;
  APP_MODEL?: string;
  MODEL_LIMITER?: RateLimit;
  /**
   * Pages open to people outside Slice (docs/member-apps.md, "Pages open to people outside
   * Slice"): the one switch for all of Slice OS, and the two limits on what one app's open
   * addresses take in a minute.
   */
  OPEN_PAGES_ENABLED?: string;
  OPEN_CHANGE_LIMITER?: RateLimit;
  OPEN_READ_LIMITER?: RateLimit;
  /**
   * Slice's own detector, which a listed app's server code may ask (docs/detector.md): the
   * binding to its Worker (slice-detector, which has no address of its own), the IDs of the apps
   * that may use it, with commas between, and the limit on how often one app may ask. Without
   * the binding no app can ask, whatever the list says.
   */
  DETECTOR?: Fetcher;
  DETECTOR_APPS?: string;
  DETECTOR_LIMITER?: RateLimit;
};

/** The dispatch namespace's name. It must match the APPS binding in platform/wrangler.jsonc. */
const APPS_NAMESPACE = "slice-apps";
/** What one request to an app's server code may use. */
const SERVER_LIMITS = { cpuMs: 50, subRequests: 50 };

/** Cloudflare, for uploading an app's server code, or undefined while that is switched off. */
function appCloud(source: MemberAppsEnv): AppCloud | undefined {
  if (!source.APPS || !source.APPS_ACCOUNT_ID || !source.APPS_API_TOKEN) return undefined;
  return cloudflareApps({
    accountId: source.APPS_ACCOUNT_ID,
    token: source.APPS_API_TOKEN,
    namespace: APPS_NAMESPACE,
  });
}

/** Whether an app can include server code and a database of its own: the second switch. */
export function memberAppServerEnabled(source: MemberAppsEnv = env as unknown as MemberAppsEnv) {
  return memberAppsEnabled(source) && appCloud(source) !== undefined;
}

/** On only when the setting is exactly "true" and the file store is bound. */
export function memberAppsEnabled(source: MemberAppsEnv = env as unknown as MemberAppsEnv) {
  return String(source.MEMBER_APPS_ENABLED) === "true" && Boolean(source.APP_FILES);
}

/**
 * Whether any app can have pages open to people outside Slice: on only when member apps are on
 * and the setting is exactly "true". A Slice admin still opens each app, one at a time.
 */
export function openPagesEnabled(source: MemberAppsEnv = env as unknown as MemberAppsEnv) {
  return memberAppsEnabled(source) && String(source.OPEN_PAGES_ENABLED) === "true";
}

/**
 * The switch and the limits the front door is given for open pages. Each limit is one app's, by
 * its ID. Where a limit is not bound, as on a developer's computer, there is no pace; where one
 * is bound and cannot be asked, the request is refused.
 */
export function openLimits(source: MemberAppsEnv): NonNullable<FrontDoorDeps["open"]> {
  return {
    enabled: openPagesEnabled(source),
    pace: async (appId, what) => {
      const limiter = what === "change" ? source.OPEN_CHANGE_LIMITER : source.OPEN_READ_LIMITER;
      if (!limiter) return true;
      try {
        return (await limiter.limit({ key: `open:${appId}` })).success;
      } catch (error) {
        console.error(
          JSON.stringify({
            event: "open_pace_not_asked",
            error: error instanceof Error ? error.name : "unknown",
          }),
        );
        return false;
      }
    },
    today: (appId) => recordOpenChange(source.MEMBERSHIP_DB, appId),
  };
}

/** The launcher's file store, or null while member apps are switched off. */
export function appFiles(source: MemberAppsEnv = env as unknown as MemberAppsEnv): AppFiles | null {
  return memberAppsEnabled(source) && source.APP_FILES ? kvFiles(source.APP_FILES) : null;
}

/** The launcher's configured address, or the address this request came to. */
export function launcherOrigin(
  request: Request,
  source: MemberAppsEnv = env as unknown as MemberAppsEnv,
): string {
  try {
    const url = new URL(String(source.LAUNCHER_ORIGIN));
    if (url.protocol === "https:" && url.origin === source.LAUNCHER_ORIGIN) return url.origin;
  } catch {
    // Not configured: fall through.
  }
  return new URL(request.url).origin;
}

export function passDeps(request: Request): PassDeps {
  const source = env as unknown as MemberAppsEnv;
  return {
    db: source.MEMBERSHIP_DB,
    loadState: () => new Repository(source.MEMBERSHIP_DB).load(),
    origin: launcherOrigin(request, source),
    enabled: memberAppsEnabled(source),
  };
}

/** Each version's server code is its own Worker in the dispatch namespace, found by name. */
const serverCode = (source: MemberAppsEnv) =>
  source.APPS
    ? {
        // "asking" travels with every call the code makes to the outbound Worker, which is how
        // Slice OS knows which app, and for whom, is asking for Slice's history.
        server: (script: string, asking: Asking) =>
          source.APPS!.get(script, {}, { limits: SERVER_LIMITS, outbound: { asking } }),
      }
    : {};

/**
 * What the front door is given for a file a person handed to an app (docs/files.md, "Open
 * with"): Files' own addresses for apps, or nothing at all while Open with is switched off.
 */
export function handedFiles(source: MemberAppsEnv): Pick<FrontDoorDeps, "handed"> {
  const deps = appFilesDeps(source);
  return deps
    ? { handed: (request, path, asking) => appFilesRequest(request, path, asking, deps) }
    : {};
}

/** Version records never change once saved, so the ones tools were read from are remembered. */
const records = new Map<string, VersionRecord>();
async function remembered(repository: Repository, appId: string, version: number) {
  const key = `${appId}:${version}`;
  const known = records.get(key);
  if (known) return known;
  const loaded = await repository.version(appId, version);
  if (loaded) {
    if (records.size >= 500) records.clear();
    records.set(key, loaded);
  }
  return loaded;
}

let door: ReturnType<typeof createFrontDoor> | undefined;
/**
 * Answers a request to a member app's address, or null while member apps are switched off.
 * The Worker entry calls this with the request it was given, for any path at that address.
 */
export function memberAppRequest(
  request: Request,
  source: MemberAppsEnv,
  appId: string,
): Promise<Response> | null {
  const files = appFiles(source);
  if (!files) return null;
  const repository = new Repository(source.MEMBERSHIP_DB);
  door ??= createFrontDoor({
    db: source.MEMBERSHIP_DB,
    loadState: () => repository.load(),
    version: (id, version) => repository.version(id, version),
    files,
    origin: launcherOrigin(request, source),
    // React, the kit and Slice's look are static files of the launcher (public/slice-kit/1).
    kit: async (name) => {
      // The typeface is Slice OS's own copy of it, so there is one to keep up to date.
      const font = name.endsWith(".woff2");
      const answer = await source.ASSETS?.fetch(
        new Request(
          `${launcherOrigin(request, source)}/${font ? "fonts/dm-sans" : "slice-kit/1"}/${name}`,
        ),
      );
      if (!answer?.ok) return null;
      return {
        body: await answer.arrayBuffer(),
        type: font
          ? "font/woff2"
          : name.endsWith(".css")
            ? "text/css; charset=utf-8"
            : "text/javascript; charset=utf-8",
      };
    },
    history: (ask, reader) => answerHistory(source.MEMBERSHIP_DB, ask, reader),
    picture: (key) => photoFile(key, { photos: kvPhotos(source.APP_FILES!) }),
    usage: {
      open: (memberId, id) => recordOpen(source.MEMBERSHIP_DB, memberId, id),
      seen: (memberId, id) => recordSeen(source.MEMBERSHIP_DB, memberId, id),
      count: (memberId, id, kind, name) =>
        recordCount(source.MEMBERSHIP_DB, memberId, id, kind, name),
    },
    open: openLimits(source),
    ...handedFiles(source),
    // Every call an app's server code makes to anywhere else goes to the outbound Worker bound
    // to the namespace, which refuses.
    ...serverCode(source),
  });
  return door(request, appId);
}

/**
 * What the AI tools and the skill's page use for skills (docs/skills.md), or undefined while
 * member apps are off. A skill's files are in the same store as app files, under keys of their own.
 */
export function skillsService(request: Request, source: MemberAppsEnv): Skills | undefined {
  if (!memberAppsEnabled(source) || !source.APP_FILES) return undefined;
  return new Skills({
    repository: new Repository(source.MEMBERSHIP_DB),
    store: kvSkillStore(source.APP_FILES),
    downloads: kvDownloads(source.APP_FILES),
    origin: launcherOrigin(request, source),
    startUpload: (identity, skillId, preview) =>
      startUpload(source.MEMBERSHIP_DB, identity, skillId, preview),
  });
}

/** What the AI tools use to create and publish apps, or undefined while member apps are off. */
export function memberAppsService(request: Request, source: MemberAppsEnv): MemberApps | undefined {
  const files = appFiles(source);
  if (!files) return undefined;
  const repository = new Repository(source.MEMBERSHIP_DB);
  return new MemberApps({
    repository,
    files,
    // An app's tools are answered by the same server code as its pages' calls.
    ...serverCode(source),
    version: (appId, version) => remembered(repository, appId, version),
    origin: launcherOrigin(request, source),
    cloud: appCloud(source),
    openPages: openPagesEnabled(source),
    openWith: openWithEnabled(source),
    startUpload: (identity, appId, preview) =>
      startUpload(source.MEMBERSHIP_DB, identity, appId, preview),
  });
}

/**
 * Answers an app's server code asking the outside model (src/models/for-apps.ts). Reached the
 * same way as the history below: only through the outbound Worker and the private entry.
 */
export const serverModel = (source: MemberAppsEnv, asking: unknown, body: unknown) =>
  modelForServer(
    {
      loadState: () => new Repository(source.MEMBERSHIP_DB).load(),
      key: source.OPENAI_API_KEY,
      model: source.APP_MODEL,
      limiter: source.MODEL_LIMITER,
      fetch: (input, init) => fetch(input, init),
    },
    asking,
    body,
  );

/**
 * Answers an app's server code asking Slice's detector about a text (src/detector/for-apps.ts).
 * Reached the same way as the model above.
 */
export const serverDetector = (source: MemberAppsEnv, asking: unknown, body: unknown) =>
  detectorForServer(
    {
      loadState: () => new Repository(source.MEMBERSHIP_DB).load(),
      allowed: source.DETECTOR_APPS,
      service: source.DETECTOR,
      limiter: source.DETECTOR_LIMITER,
    },
    asking,
    body,
  );

/**
 * Answers an app's server code asking for Slice's history (src/history/for-apps.ts). The
 * outbound Worker calls this through the Worker's private entry (worker/index.ts), with what
 * Slice OS itself said about the request the code is answering.
 */
export const serverHistory = (
  source: MemberAppsEnv,
  asking: unknown,
  path: string,
  search: string,
) =>
  historyForServer(
    { db: source.MEMBERSHIP_DB, loadState: () => new Repository(source.MEMBERSHIP_DB).load() },
    asking,
    path,
    search,
  );
