import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bucket } from "../../tests/database";
import { memoryBytes, r2Bytes, type FileBytes } from "./bytes";

const MIB = 1024 ** 2;
const filled = (bytes: number, value: number) => new Uint8Array(bytes).fill(value).buffer;
const read = async (stream: ReadableStream<Uint8Array>) =>
  new Uint8Array(await new Response(stream).arrayBuffer());

function behaves(name: string, make: () => FileBytes | Promise<FileBytes>) {
  describe(`a file's bytes, kept ${name}`, () => {
    let store: FileBytes;
    beforeAll(async () => {
      store = await make();
    });

    it("joins the pieces of an upload into one object and reads it back whole", async () => {
      const upload = await store.start("files/a/one");
      const pieces = [
        await store.piece("files/a/one", upload, 1, filled(5 * MIB, 1)),
        await store.piece("files/a/one", upload, 2, filled(5 * MIB, 2)),
        await store.piece("files/a/one", upload, 3, new Uint8Array([7, 8, 9]).buffer),
      ];
      expect(pieces.map((piece) => [piece.n, piece.bytes])).toEqual([
        [1, 5 * MIB],
        [2, 5 * MIB],
        [3, 3],
      ]);
      expect(await store.finish("files/a/one", upload, pieces)).toBe(10 * MIB + 3);
      const whole = await store.get("files/a/one");
      expect(whole?.bytes).toBe(10 * MIB + 3);
      const body = await read(whole!.body);
      expect(body.byteLength).toBe(10 * MIB + 3);
      expect([body[0], body[5 * MIB - 1], body[5 * MIB], body[10 * MIB - 1]]).toEqual([1, 1, 2, 2]);
      expect([...body.slice(-3)]).toEqual([7, 8, 9]);
    });

    it("reads exactly the part asked for, and still says how large the whole is", async () => {
      const part = await store.get("files/a/one", { offset: 10 * MIB, length: 3 });
      expect(part?.bytes).toBe(10 * MIB + 3);
      expect([...(await read(part!.body))]).toEqual([7, 8, 9]);
    });

    it("has nothing under a name that was never finished", async () => {
      expect(await store.get("files/a/missing")).toBeNull();
    });

    it("leaves nothing behind when an upload is given up, however often that is asked", async () => {
      const upload = await store.start("files/b/gone");
      await store.piece("files/b/gone", upload, 1, filled(10, 1));
      await store.abort("files/b/gone", upload);
      await store.abort("files/b/gone", upload);
      expect(await store.get("files/b/gone")).toBeNull();
    });

    it("refuses to finish an upload with a piece it was never sent", async () => {
      const upload = await store.start("files/b/short");
      const piece = await store.piece("files/b/short", upload, 1, filled(10, 1));
      await expect(
        store.finish("files/b/short", upload, [piece, { n: 2, etag: "made-up", bytes: 10 }]),
      ).rejects.toThrow();
      await store.abort("files/b/short", upload);
      expect(await store.get("files/b/short")).toBeNull();
    });

    it("keeps one small object whole, and forgets what it is told to", async () => {
      await store.put("thumbs/c", new Uint8Array([1, 2, 3]).buffer);
      expect([...(await read((await store.get("thumbs/c"))!.body))]).toEqual([1, 2, 3]);
      await store.delete(["thumbs/c", "files/a/one", "files/never"]);
      await store.delete([]);
      expect(await store.get("thumbs/c")).toBeNull();
      expect(await store.get("files/a/one")).toBeNull();
    });
  });
}

behaves("in memory", () => memoryBytes());

let runtime: Awaited<ReturnType<typeof bucket>>["runtime"] | undefined;
afterAll(async () => {
  await runtime?.dispose();
});
behaves("in the bucket", async () => {
  const made = await bucket();
  runtime = made.runtime;
  return r2Bytes(made.bucket);
});

it("lists what memory holds, for tests that check nothing is left behind", async () => {
  const store = memoryBytes();
  await store.put("b", new ArrayBuffer(1));
  await store.put("a", new ArrayBuffer(1));
  expect(store.keys()).toEqual(["a", "b"]);
});
