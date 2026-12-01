// Where a skill's files are kept (docs/skills.md). An app's files are stored again for every
// version. A skill holds pictures, and every version is kept, so each file is stored once under a
// fingerprint of its bytes, and a version is a list of paths and fingerprints
// (VersionRecord.files[].hash). Thirty versions that share a picture cost one picture.

export interface SkillStore {
  /** Stores the bytes unless they are already there, and answers their SHA-256 in hex. */
  put(skillId: string, body: Uint8Array, type: string): Promise<string>;
  get(skillId: string, hash: string): Promise<{ body: ArrayBuffer; type: string } | null>;
}

/**
 * The bytes as a buffer of their own. A Uint8Array can be a window onto a larger buffer, and some
 * kinds (a Node Buffer) answer `slice` with another window, so the copy is made explicitly.
 */
const copyOf = (body: Uint8Array) => new Uint8Array(body).buffer as ArrayBuffer;

async function fingerprint(body: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", copyOf(body));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Skill IDs and fingerprints cannot contain "/", so one skill's keys never run into another's,
// and "blob" is not a store key an app's publish can have (those are UUIDs).
const key = (skillId: string, hash: string) => `${skillId}/blob/${hash}`;

/** The store in production: one Cloudflare KV entry per distinct file of a skill. */
export function kvSkillStore(kv: KVNamespace): SkillStore {
  return {
    async put(skillId, body, type) {
      const hash = await fingerprint(body);
      const name = key(skillId, hash);
      const existing = await kv.list({ prefix: name, limit: 1 });
      if (!existing.keys.some((found) => found.name === name))
        await kv.put(name, copyOf(body), { metadata: { type } });
      return hash;
    },
    async get(skillId, hash) {
      const found = await kv.getWithMetadata<{ type: string }>(key(skillId, hash), "arrayBuffer");
      if (!found.value) return null;
      return { body: found.value, type: found.metadata?.type ?? "application/octet-stream" };
    },
  };
}

/** A store in memory, for tests. `writes` counts the files actually stored. */
export function memorySkillStore(): SkillStore & { writes: number } {
  const stored = new Map<string, { body: ArrayBuffer; type: string }>();
  const store = {
    writes: 0,
    async put(skillId: string, body: Uint8Array, type: string) {
      const hash = await fingerprint(body);
      if (!stored.has(key(skillId, hash))) {
        stored.set(key(skillId, hash), { body: copyOf(body), type });
        store.writes += 1;
      }
      return hash;
    },
    async get(skillId: string, hash: string) {
      return stored.get(key(skillId, hash)) ?? null;
    },
  };
  return store;
}
