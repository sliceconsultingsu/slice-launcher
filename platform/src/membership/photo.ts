// A person's picture: the one on their Google account, as Google gives its address at sign-in.
// Slice OS keeps the address, never the picture itself, and a browser loads it from Google.
// Kept apart from everything else here so the server and the pages can both use it.

/** Google serves account pictures from these hosts and no others. The page policy allows them. */
export const PHOTO_HOSTS = [
  "lh3.googleusercontent.com",
  "lh4.googleusercontent.com",
  "lh5.googleusercontent.com",
  "lh6.googleusercontent.com",
] as const;

/**
 * Holds the picture's address from sign-in until the person's record exists: someone new, or
 * someone invited, has no record to put it on until they ask to join. It lasts as long as a
 * session does. The person could change it, but only to another picture Google hosts, which is
 * what changing the picture on their Google account already does.
 */
export const PHOTO_COOKIE = "__Host-slice_photo";

/**
 * The address of a Google account picture, or null for anything else. Only an https address on
 * one of Google's picture hosts, with no sign-in details, port, query or fragment, is kept.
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
 * The address of the same picture at `pixels` square. Google's addresses end in the size they
 * were asked at ("=s96-c"); one in a form this does not recognize is returned as it is.
 */
export function photoAt(photo: string, pixels: number): string {
  const sized = /=s\d+(-[a-z]+)*$/;
  if (sized.test(photo)) return photo.replace(sized, `=s${pixels}-c`);
  return /googleusercontent\.com\/a-?\/[^=]+$/.test(photo) ? `${photo}=s${pixels}-c` : photo;
}
