import { describe, expect, it } from "vitest";
import { kvSkillStore, memorySkillStore } from "./store";

const bytes = (text: string) => new TextEncoder().encode(text);
const read = (found: { body: ArrayBuffer } | null) => new TextDecoder().decode(found!.body);

describe("a skill's files", () => {
  it("are stored once for the same bytes, and given back", async () => {
    const store = memorySkillStore();
    const a = await store.put("s", bytes("hello"), "text/plain; charset=utf-8");
    const b = await store.put("s", bytes("hello"), "text/plain; charset=utf-8");
    expect(a).toBe(b);
    expect(a).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
    expect(store.writes).toBe(1);
    const found = await store.get("s", a);
    expect(read(found)).toBe("hello");
    expect(found!.type).toBe("text/plain; charset=utf-8");
  });

  it("are kept apart per skill, and different bytes apart", async () => {
    const store = memorySkillStore();
    const a = await store.put("s", bytes("hello"), "text/plain; charset=utf-8");
    expect(await store.get("other", a)).toBeNull();
    expect(await store.put("s", bytes("hello!"), "text/plain; charset=utf-8")).not.toBe(a);
    expect(store.writes).toBe(2);
  });

  it("go to KV under the skill and the fingerprint, and are not written twice", async () => {
    const stored = new Map<string, { value: ArrayBuffer; metadata: unknown }>();
    let writes = 0;
    const kv = {
      async put(key: string, value: ArrayBuffer, options: { metadata: unknown }) {
        writes += 1;
        stored.set(key, { value, metadata: options.metadata });
      },
      async getWithMetadata(key: string) {
        const found = stored.get(key);
        return { value: found?.value ?? null, metadata: found?.metadata ?? null };
      },
      async list({ prefix }: { prefix: string }) {
        return {
          keys: [...stored.keys()]
            .filter((key) => key.startsWith(prefix))
            .map((name) => ({ name })),
        };
      },
    } as unknown as KVNamespace;
    const store = kvSkillStore(kv);
    const hash = await store.put("slides", bytes("hello"), "text/markdown; charset=utf-8");
    await store.put("slides", bytes("hello"), "text/markdown; charset=utf-8");
    expect([...stored.keys()]).toEqual([`slides/blob/${hash}`]);
    expect(writes).toBe(1);
    const found = await store.get("slides", hash);
    expect(read(found)).toBe("hello");
    expect(found!.type).toBe("text/markdown; charset=utf-8");
    expect(await store.get("slides", "0".repeat(64))).toBeNull();
  });
});

describe("bytes that are a window onto a larger buffer", () => {
  it("are stored as themselves, not as the buffer they sit in", async () => {
    // Node hands out small Buffers as windows onto one shared pool.
    const window = Buffer.from("hello");
    expect(window.buffer.byteLength).toBeGreaterThan(window.byteLength);
    const store = memorySkillStore();
    const hash = await store.put("s", window, "text/plain; charset=utf-8");
    expect(hash).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
    expect(new TextDecoder().decode((await store.get("s", hash))!.body)).toBe("hello");
  });
});
