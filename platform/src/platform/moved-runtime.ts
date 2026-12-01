import { env } from "cloudflare:workers";
import { parseMoved } from "./moved";

/** The built-in apps that have moved, as the MOVED_APPS setting names them. */
export const movedApps = (source: { MOVED_APPS?: unknown } = env as { MOVED_APPS?: unknown }) =>
  parseMoved(source.MOVED_APPS);
