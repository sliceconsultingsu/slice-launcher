// A person's picture. Slice OS keeps its own copy: the picture on their Google account the first
// time they sign in, and after that whatever they choose themselves. Pictures are answered from
// Slice OS's own address (src/membership/photo-api.ts), so a page loads nothing from Google.
// Kept apart from everything else here so the server and the pages can both use it.

/** Google serves account pictures from these hosts and no others. The server fetches from them. */
export const PHOTO_HOSTS = [
  "lh3.googleusercontent.com",
  "lh4.googleusercontent.com",
  "lh5.googleusercontent.com",
  "lh6.googleusercontent.com",
] as const;

/**
 * Holds the Google picture's address from sign-in until the person's record exists: someone new,
 * or someone invited, has no record to put a picture on until they ask to join. It lasts as long
 * as a session does. The person could change it, but only to another picture Google hosts, which
 * is what changing the picture on their Google account already does.
 */
export const PHOTO_COOKIE = "__Host-slice_photo";

/** A stored picture's name: 32 hex characters chosen at random, which is what keeps it private. */
export const PHOTO_KEY = /^[0-9a-f]{32}$/;
/** The largest picture kept. The page sends one far smaller (PHOTO_PIXELS square). */
export const MAX_PHOTO_BYTES = 512 * 1024;
/** How wide and tall a picture is asked of Google, and made by the page before it is sent. */
export const PHOTO_PIXELS = 256;
/** The kinds of picture kept. Never SVG, which can hold script. */
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];

/** Where a stored picture is answered from. */
export const photoPath = (key: string) => `/api/photos/${key}`;

/**
 * The name of the picture on a member's record, or null. A record written before pictures were
 * copied holds Google's address there instead; that counts as no picture.
 */
export const storedPhoto = (photo: unknown): string | null =>
  typeof photo === "string" && PHOTO_KEY.test(photo) ? photo : null;

/**
 * The address of a Google account picture, or null for anything else. Only an https address on
 * one of Google's picture hosts, with no sign-in details, port, query or fragment, is accepted.
 */
export function googlePhoto(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !(PHOTO_HOSTS as readonly string[]).includes(url.hostname))
    return null;
  if (url.username || url.password || url.port || url.search || url.hash) return null;
  return url.pathname.length > 1 ? url.href : null;
}

/** The picture's address as a cookie holds it. */
export const carryPhoto = (photo: string) => encodeURIComponent(photo);

/** The picture's address a cookie held, checked again, or null. */
export function carriedPhoto(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return googlePhoto(decodeURIComponent(value));
  } catch {
    return null;
  }
}

/**
 * The address of the same Google picture at `pixels` square. Google's addresses end in the size
 * they were asked at ("=s96-c"); one in a form this does not recognize is returned as it is.
 */
export function photoAt(photo: string, pixels: number): string {
  const sized = /=s\d+(-[a-z]+)*$/;
  if (sized.test(photo)) return photo.replace(sized, `=s${pixels}-c`);
  return /googleusercontent\.com\/a-?\/[^=]+$/.test(photo) ? `${photo}=s${pixels}-c` : photo;
}

/** What kind of picture these bytes are, from how they begin, or null for anything else. */
export function imageType(bytes: Uint8Array): PhotoType | null {
  const starts = (...values: number[]) => values.every((value, at) => bytes[at] === value);
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  // "RIFF", four bytes of length, then "WEBP".
  if (starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP")
    return "image/webp";
  return null;
}

/** Where pictures are kept. */
export interface PhotoStore {
  put(key: string, body: Uint8Array, type: PhotoType): Promise<void>;
  get(key: string): Promise<{ body: ArrayBuffer; type: string } | null>;
  delete(key: string): Promise<void>;
}

// The namespace also holds the files of member apps and skills, whose keys begin with an app's ID
// (src/member-apps/files.ts). An ID starts with a letter, so nothing of theirs begins with "_".
const name = (key: string) => `_people/photo/${key}`;
const copyOf = (body: Uint8Array) => new Uint8Array(body).buffer as ArrayBuffer;

/** The store in production: one Cloudflare KV entry per picture. */
export function kvPhotos(kv: KVNamespace): PhotoStore {
  return {
    async put(key, body, type) {
      await kv.put(name(key), copyOf(body), { metadata: { type } });
    },
    async get(key) {
      const found = await kv.getWithMetadata<{ type: string }>(name(key), "arrayBuffer");
      if (!found.value) return null;
      return { body: found.value, type: found.metadata?.type ?? "application/octet-stream" };
    },
    async delete(key) {
      await kv.delete(name(key));
    },
  };
}

/** A store in memory, for tests. */
export function memoryPhotos(): PhotoStore & { keys(): string[] } {
  const stored = new Map<string, { body: ArrayBuffer; type: string }>();
  return {
    async put(key, body, type) {
      stored.set(key, { body: copyOf(body), type });
    },
    async get(key) {
      return stored.get(key) ?? null;
    },
    async delete(key) {
      stored.delete(key);
    },
    keys: () => [...stored.keys()],
  };
}

/** A new picture's name. */
export function newPhotoKey(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * How a Google picture is asked for: no redirect is followed, so the request never leaves
 * Google's picture hosts. It is "manual" and not "error" because the Worker runtime refuses
 * "error" outright, which once left every sign-in without a picture.
 */
export const GOOGLE_PHOTO_FETCH = { redirect: "manual" } as const;

/**
 * Copies a Google account picture into the store and answers its name, or null when it could not
 * be had: Google did not answer in time, or answered with something that is not a picture, or
 * with one too large, or it could not be stored. Never throws; a person without a picture is
 * shown their letter.
 */
export async function copyGooglePhoto(
  address: string,
  store: PhotoStore,
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  const from = googlePhoto(address);
  if (!from) return null;
  let bytes: Uint8Array;
  try {
    const response = await fetcher(photoAt(from, PHOTO_PIXELS), {
      ...GOOGLE_PHOTO_FETCH,
      signal: AbortSignal.timeout(4000),
    });
    // A redirect is not followed, so it arrives as an answer that is not a picture.
    if (!response.ok) return null;
    if (Number(response.headers.get("Content-Length") ?? 0) > MAX_PHOTO_BYTES) return null;
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch {
    return null;
  }
  const type = imageType(bytes);
  if (!type || bytes.byteLength > MAX_PHOTO_BYTES) return null;
  const key = newPhotoKey();
  try {
    await store.put(key, bytes, type);
  } catch {
    return null;
  }
  return key;
}

/**
 * Takes a picture out of the store, if there is one to take. A picture that cannot be deleted
 * just now is only left over where nobody is told of it, so this never throws.
 */
export async function discardPhoto(
  store: PhotoStore | null | undefined,
  key: string | null,
): Promise<void> {
  if (!store || !key) return;
  try {
    await store.delete(key);
  } catch {
    // Left over; nothing names it any more.
  }
}
