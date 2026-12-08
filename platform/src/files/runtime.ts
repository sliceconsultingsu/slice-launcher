// Production wiring for Files (docs/files.md): whether it is switched on.
import { env } from "cloudflare:workers";

type FilesEnv = {
  FILES_ENABLED?: string;
  /** The bucket that holds every file's bytes. Bound when Files is switched on. */
  FILES?: unknown;
};

/** On only when the setting is exactly "true" and the bucket is bound. */
export function filesEnabled(source: FilesEnv = env as unknown as FilesEnv) {
  return String(source.FILES_ENABLED) === "true" && Boolean(source.FILES);
}
