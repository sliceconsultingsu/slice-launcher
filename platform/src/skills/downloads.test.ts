import { describe, expect, it } from "vitest";
import { DOWNLOAD_SECONDS, kvDownloads, memoryDownloads } from "./downloads";

const ticket = {
  skillId: "slides",
  path: "media/deck.pptx",
  subject: "ana-sub",
  email: "ana@example.test",
};

describe("a one-time download address", () => {
  it("stands for one file and one member, and works once", async () => {
    const downloads = memoryDownloads();
    const token = await downloads.issue(ticket);
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(await downloads.take(token)).toEqual(ticket);
    expect(await downloads.take(token)).toBeNull();
    expect(await downloads.take("x".repeat(43))).toBeNull();
    expect(await downloads.take("short")).toBeNull();
  });

  it("stops working after ten minutes", async () => {
    let now = 1_000_000;
    const downloads = memoryDownloads(() => now);
    const token = await downloads.issue(ticket);
    now += DOWNLOAD_SECONDS * 1000 - 1;
    const second = await downloads.issue(ticket);
    expect(await downloads.take(token)).toEqual(ticket);
    now += 2;
    expect(DOWNLOAD_SECONDS).toBe(600);
    const late = await downloads.issue(ticket);
    now += DOWNLOAD_SECONDS * 1000 + 1;
    expect(await downloads.take(late)).toBeNull();
    expect(await downloads.take(second)).toBeNull();
  });

  it("is kept in the file store under a hash of its token, and expires there", async () => {
    const stored = new Map<string, string>();
    const puts: { key: string; ttl: number | undefined }[] = [];
    const kv = {
      async put(key: string, value: string, options?: { expirationTtl?: number }) {
        puts.push({ key, ttl: options?.expirationTtl });
        stored.set(key, value);
      },
      async get(key: string) {
        return stored.get(key) ?? null;
      },
      async delete(key: string) {
        stored.delete(key);
      },
    } as unknown as KVNamespace;
    const downloads = kvDownloads(kv);
    const token = await downloads.issue(ticket);
    expect(puts).toHaveLength(1);
    expect(puts[0].key).toMatch(/^_downloads\/[0-9a-f]{64}$/);
    expect(puts[0].key).not.toContain(token);
    expect(puts[0].ttl).toBe(600);
    expect(await downloads.take(token)).toEqual(ticket);
    expect(stored.size).toBe(0);
    expect(await downloads.take(token)).toBeNull();
    // Something else under that key is not a ticket.
    stored.set(puts[0].key, "not json");
    expect(await downloads.take(token)).toBeNull();
  });
});
