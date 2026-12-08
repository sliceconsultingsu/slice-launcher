// Where a file's bytes are kept (docs/files.md): a storage bucket, reached only through this
// small interface. A large file arrives in pieces, which the bucket joins when the upload is
// finished. Nothing here knows whose a file is; src/files/service.ts decides that before it
// asks. The store in memory is for tests, and follows the bucket's rules.

/** One piece of an upload, as the bucket acknowledged it. */
export type Piece = { n: number; etag: string; bytes: number };

export interface FileBytes {
  /** A whole small object in one go: a file's small picture. */
  put(key: string, body: ArrayBuffer): Promise<void>;
  /** Begins an upload in pieces, and returns the bucket's name for it. */
  start(key: string): Promise<string>;
  piece(key: string, upload: string, n: number, body: ArrayBuffer): Promise<Piece>;
  /** Joins the pieces into the object, and returns its size. Fails if a piece is missing. */
  finish(key: string, upload: string, pieces: readonly Piece[]): Promise<number>;
  /** Gives an upload up. Asking again, or for an upload that is gone, is not an error. */
  abort(key: string, upload: string): Promise<void>;
  /** The object, or the part of it asked for; `bytes` is always the size of the whole. */
  get(
    key: string,
    range?: { offset: number; length: number },
  ): Promise<{ body: ReadableStream<Uint8Array>; bytes: number } | null>;
  /** Removes objects. One that is not there is not an error. */
  delete(keys: readonly string[]): Promise<void>;
}

/** The bucket refuses to join an upload whose pieces, the last aside, are smaller than this. */
const SMALLEST_PIECE = 5 * 1024 ** 2;

export function r2Bytes(bucket: R2Bucket): FileBytes {
  return {
    async put(key, body) {
      await bucket.put(key, body);
    },
    async start(key) {
      return (await bucket.createMultipartUpload(key)).uploadId;
    },
    async piece(key, upload, n, body) {
      const part = await bucket.resumeMultipartUpload(key, upload).uploadPart(n, body);
      return { n, etag: part.etag, bytes: body.byteLength };
    },
    async finish(key, upload, pieces) {
      const object = await bucket
        .resumeMultipartUpload(key, upload)
        .complete(pieces.map((piece) => ({ partNumber: piece.n, etag: piece.etag })));
      return object.size;
    },
    async abort(key, upload) {
      try {
        await bucket.resumeMultipartUpload(key, upload).abort();
      } catch (error) {
        // An upload that was already given up, or finished, has nothing left to give up.
        if (!/does not exist|NoSuchUpload|10024/i.test(String(error))) throw error;
      }
    },
    async get(key, range) {
      const object = await bucket.get(key, range ? { range } : undefined);
      return object ? { body: object.body, bytes: object.size } : null;
    },
    async delete(keys) {
      if (keys.length) await bucket.delete([...keys]);
    },
  };
}

export function memoryBytes(): FileBytes & { keys(): string[] } {
  const objects = new Map<string, Uint8Array>();
  const uploads = new Map<string, { key: string; pieces: Map<number, Uint8Array> }>();
  let made = 0;
  const open = (key: string, upload: string) => {
    const found = uploads.get(upload);
    if (!found || found.key !== key) throw new Error("The specified upload does not exist.");
    return found;
  };
  return {
    async put(key, body) {
      objects.set(key, new Uint8Array(body.slice(0)));
    },
    async start(key) {
      const upload = `upload-${++made}`;
      uploads.set(upload, { key, pieces: new Map() });
      return upload;
    },
    async piece(key, upload, n, body) {
      open(key, upload).pieces.set(n, new Uint8Array(body.slice(0)));
      return { n, etag: `${upload}-${n}-${body.byteLength}`, bytes: body.byteLength };
    },
    async finish(key, upload, pieces) {
      const held = open(key, upload).pieces;
      const parts = pieces.map((piece, at) => {
        const part = held.get(piece.n);
        if (!part || piece.etag !== `${upload}-${piece.n}-${part.byteLength}`)
          throw new Error("One or more of the specified parts could not be found.");
        if (at < pieces.length - 1 && part.byteLength < SMALLEST_PIECE)
          throw new Error("Your proposed upload is smaller than the minimum allowed object size.");
        return part;
      });
      const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
      let at = 0;
      for (const part of parts) {
        whole.set(part, at);
        at += part.byteLength;
      }
      objects.set(key, whole);
      uploads.delete(upload);
      return whole.byteLength;
    },
    async abort(_key, upload) {
      uploads.delete(upload);
    },
    async get(key, range) {
      const whole = objects.get(key);
      if (!whole) return null;
      const part = range ? whole.slice(range.offset, range.offset + range.length) : whole;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(part);
          controller.close();
        },
      });
      return { body, bytes: whole.byteLength };
    },
    async delete(keys) {
      for (const key of keys) objects.delete(key);
    },
    keys: () => [...objects.keys()].sort(),
  };
}
