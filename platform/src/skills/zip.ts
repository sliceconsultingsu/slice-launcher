// A zip file with nothing compressed, for a skill's Download (docs/skills.md). A skill is at most
// 25 MB and mostly pictures, which are compressed already, so storing each file as it is costs
// little and needs no library.

const TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** The files as one zip archive, in the order given. `at` is the date every entry carries. */
export function zip(
  files: readonly { path: string; body: Uint8Array }[],
  at: Date = new Date(),
): Uint8Array {
  // MS-DOS date and time, which is what a zip entry holds. Years before 1980 cannot be said.
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1);
  const date =
    ((Math.max(1980, at.getUTCFullYear()) - 1980) << 9) |
    ((at.getUTCMonth() + 1) << 5) |
    at.getUTCDate();
  const entries = files.map((file) => ({
    name: new TextEncoder().encode(file.path),
    body: file.body,
    crc: crc32(file.body),
  }));
  const size =
    entries.reduce((sum, entry) => sum + 30 + 46 + 2 * entry.name.length + entry.body.length, 0) +
    22;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let at_ = 0;
  // What the local header and the central directory say alike about one entry.
  const describe = (entry: (typeof entries)[number]) => {
    view.setUint16(at_, 20, true); // The version needed to read it.
    view.setUint16(at_ + 2, 0x0800, true); // Names are UTF-8.
    view.setUint16(at_ + 4, 0, true); // Stored, not compressed.
    view.setUint16(at_ + 6, time, true);
    view.setUint16(at_ + 8, date, true);
    view.setUint32(at_ + 10, entry.crc, true);
    view.setUint32(at_ + 14, entry.body.length, true);
    view.setUint32(at_ + 18, entry.body.length, true);
    view.setUint16(at_ + 22, entry.name.length, true);
    at_ += 26; // Then two bytes for the length of extra fields, of which there are none.
  };
  const offsets: number[] = [];
  for (const entry of entries) {
    offsets.push(at_);
    view.setUint32(at_, 0x04034b50, true);
    at_ += 4;
    describe(entry);
    out.set(entry.name, at_);
    out.set(entry.body, at_ + entry.name.length);
    at_ += entry.name.length + entry.body.length;
  }
  const directory = at_;
  entries.forEach((entry, index) => {
    view.setUint32(at_, 0x02014b50, true);
    view.setUint16(at_ + 4, 20, true); // The version that made it.
    at_ += 6;
    describe(entry);
    // No comment, one disk, and no file attributes: ten bytes of zero, then where the entry is.
    view.setUint32(at_ + 10, offsets[index], true);
    at_ += 14;
    out.set(entry.name, at_);
    at_ += entry.name.length;
  });
  view.setUint32(at_, 0x06054b50, true);
  view.setUint16(at_ + 8, entries.length, true);
  view.setUint16(at_ + 10, entries.length, true);
  view.setUint32(at_ + 12, at_ - directory, true);
  view.setUint32(at_ + 16, directory, true);
  return out;
}
