import { describe, expect, it } from "vitest";
import { zip } from "./zip";

const bytes = (text: string) => new TextEncoder().encode(text);

/** Reads a zip's central directory: each entry's name, sizes, checksum and where its data is. */
function entries(out: Uint8Array) {
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  const end = out.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const found = [];
  for (let n = 0; n < count; n += 1) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(out.subarray(at + 46, at + 46 + nameLength));
    const size = view.getUint32(at + 24, true);
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    const dataAt = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    found.push({
      name,
      method: view.getUint16(at + 10, true),
      crc: view.getUint32(at + 16, true),
      data: out.subarray(dataAt, dataAt + size),
    });
    at += 46 + nameLength;
  }
  return found;
}

describe("a zip of a skill", () => {
  it("holds each file, stored as it is, with its checksum", () => {
    const out = zip([
      { path: "s/SKILL.md", body: bytes("hello") },
      { path: "s/media/é.png", body: new Uint8Array([1, 2, 3]) },
      { path: "s/empty.txt", body: new Uint8Array() },
    ]);
    const found = entries(out);
    expect(found.map((entry) => entry.name)).toEqual([
      "s/SKILL.md",
      "s/media/é.png",
      "s/empty.txt",
    ]);
    expect(found.every((entry) => entry.method === 0)).toBe(true);
    expect(new TextDecoder().decode(found[0].data)).toBe("hello");
    // The CRC-32 of "hello", as every zip reader computes it.
    expect(found[0].crc).toBe(0x3610a686);
    expect([...found[1].data]).toEqual([1, 2, 3]);
    expect(found[2].crc).toBe(0);
  });

  it("is a valid archive with nothing in it", () => {
    expect(entries(zip([]))).toEqual([]);
  });
});
