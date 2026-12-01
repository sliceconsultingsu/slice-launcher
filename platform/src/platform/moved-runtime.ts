import { env } from "cloudflare:workers";
import { notServed, parseHidden, parseMoved } from "./moved";

type Settings = { MOVED_APPS?: unknown; HIDDEN_APPS?: unknown };

/** The built-in apps that have moved, as the MOVED_APPS setting names them. */
export const movedApps = (source: Settings = env as Settings) => parseMoved(source.MOVED_APPS);

/** Every built-in app Slice OS does not serve here: moved ones, and ones switched off. */
export const unservedApps = (source: Settings = env as Settings) =>
  notServed(parseMoved(source.MOVED_APPS), parseHidden(source.HIDDEN_APPS));
