// Production wiring for Files (docs/files.md): whether it is switched on, and what its
// addresses are given.
import { env } from "cloudflare:workers";
import { Repository } from "../membership/repository";
import type { FilesDeps } from "./api";
import { r2Bytes } from "./bytes";
import { OpenRecords } from "./open-records";
import { FileOpens } from "./opens";
import { FileRecords } from "./records";
import { Files } from "./service";

type FilesEnv = {
  FILES_ENABLED?: string;
  /** Whether a person can hand a file to a member app. Only "true" turns it on. */
  FILES_OPEN_WITH?: string;
  /** The bucket that holds every file's bytes. Bound when Files is switched on. */
  FILES?: unknown;
};
type FilesBindings = FilesEnv & {
  MEMBERSHIP_DB: D1Database;
  /** Per person: how many changes to their files they may make in a minute. */
  FILE_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
};

/** On only when the setting is exactly "true" and the bucket is bound. */
export function filesEnabled(source: FilesEnv = env as unknown as FilesEnv) {
  return String(source.FILES_ENABLED) === "true" && Boolean(source.FILES);
}

/** On only when its setting is exactly "true" and Files itself is on. */
export function openWithEnabled(source: FilesEnv = env as unknown as FilesEnv) {
  return String(source.FILES_OPEN_WITH) === "true" && filesEnabled(source);
}

/**
 * What the addresses under /api/files are given. While Files is switched off they are given no
 * Files at all, so nothing reads the bucket or the tables. Where no limit is bound, as on a
 * developer's computer, there is no pace; where one is bound and cannot be asked, the request
 * fails.
 */
export function filesDeps(source: FilesBindings = env as unknown as FilesBindings): FilesDeps {
  const limiter = source.FILE_LIMITER;
  const files = filesEnabled(source)
    ? new Files({
        records: new FileRecords(source.MEMBERSHIP_DB),
        bytes: r2Bytes(source.FILES as R2Bucket),
      })
    : undefined;
  return {
    load: () => new Repository(source.MEMBERSHIP_DB).load(),
    files,
    // Open with has its own switch, and nothing of it is there while that is off.
    opens:
      files && openWithEnabled(source)
        ? new FileOpens({ files, records: new OpenRecords(source.MEMBERSHIP_DB) })
        : undefined,
    allow: limiter
      ? async (subject) => (await limiter.limit({ key: `files:${subject}` })).success
      : undefined,
  };
}
