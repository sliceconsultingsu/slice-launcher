// One-time download addresses for a skill's files (docs/skills.md). A document, or a picture too
// large to send in an answer, cannot reach an AI through a tool's result. An AI that can run
// commands is given an address to fetch it from instead, from a terminal, where there is no
// browser session. The address stands for one file and one member, for ten minutes; membership
// and access to the skill are still checked when it is used.
//
// A ticket is kept in the file store under a hash of its token, with an expiry, so no database
// table is needed. It is deleted when it is used.
import { secret } from "../membership/session";

export type DownloadTicket = { skillId: string; path: string; subject: string; email: string };

export interface Downloads {
  /** A new address's token for this file and member. Only its hash is kept, for ten minutes. */
  issue(ticket: DownloadTicket): Promise<string>;
  /** What a token stands for, using it up. Null if it is unknown, used or expired. */
  take(token: string): Promise<DownloadTicket | null>;
}

/** How long an address works. */
export const DOWNLOAD_SECONDS = 600;

async function hashOf(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// An app's or a skill's ID starts with a letter, so no file's key can start with an underscore.
const key = async (token: string) => `_downloads/${await hashOf(token)}`;

function read(value: string | null): DownloadTicket | null {
  if (!value) return null;
  try {
    const ticket = JSON.parse(value) as Partial<DownloadTicket> | null;
    return ticket &&
      typeof ticket.skillId === "string" &&
      typeof ticket.path === "string" &&
      typeof ticket.subject === "string" &&
      typeof ticket.email === "string"
      ? { skillId: ticket.skillId, path: ticket.path, subject: ticket.subject, email: ticket.email }
      : null;
  } catch {
    return null;
  }
}

/** Tickets in production: one Cloudflare KV entry each, which KV removes after ten minutes. */
export function kvDownloads(kv: KVNamespace): Downloads {
  return {
    async issue(ticket) {
      const token = secret();
      await kv.put(await key(token), JSON.stringify(ticket), { expirationTtl: DOWNLOAD_SECONDS });
      return token;
    },
    async take(token) {
      if (token.length !== 43) return null;
      const name = await key(token);
      const ticket = read(await kv.get(name));
      // Deleted whether or not it could be read, so a token is never tried twice.
      await kv.delete(name);
      return ticket;
    },
  };
}

/** Tickets in memory, for tests. `now` is the clock, in milliseconds. */
export function memoryDownloads(now: () => number = Date.now): Downloads {
  const kept = new Map<string, { ticket: DownloadTicket; until: number }>();
  return {
    async issue(ticket) {
      const token = secret();
      kept.set(await key(token), { ticket, until: now() + DOWNLOAD_SECONDS * 1000 });
      return token;
    },
    async take(token) {
      if (token.length !== 43) return null;
      const name = await key(token);
      const found = kept.get(name);
      kept.delete(name);
      return found && found.until > now() ? found.ticket : null;
    },
  };
}
