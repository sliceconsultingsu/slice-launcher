import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { describe, expect, it } from "vitest";
import { pagePolicy } from "../platform/security-headers";
import {
  carriedPhoto,
  carryPhoto,
  copyGooglePhoto,
  discardPhoto,
  GOOGLE_PHOTO_FETCH,
  googlePhoto,
  imageType,
  kvPhotos,
  MAX_PHOTO_BYTES,
  memoryPhotos,
  newPhotoKey,
  PHOTO_HOSTS,
  photoAt,
  photoPath,
  storedPhoto,
} from "./photo";

// A person's picture. Every address here is invented.
const picture = "https://lh3.googleusercontent.com/a/ACg8ocInvented-Example_1=s96-c";
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9]);
const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");

describe("which addresses count as a Google account picture", () => {
  it("accepts an https address on one of Google's picture hosts", () => {
    expect(googlePhoto(picture)).toBe(picture);
    for (const host of PHOTO_HOSTS)
      expect(googlePhoto(`https://${host}/a/invented`)).toBe(`https://${host}/a/invented`);
  });

  it("refuses anything else", () => {
    for (const value of [
      undefined,
      null,
      42,
      "",
      "not an address",
      "http://lh3.googleusercontent.com/a/invented",
      "https://lh3.googleusercontent.com/",
      "https://lh3.googleusercontent.com.evil.example/a/invented",
      "https://evil.example/lh3.googleusercontent.com/a/invented",
      "https://user:secret@lh3.googleusercontent.com/a/invented",
      "https://lh3.googleusercontent.com:8443/a/invented",
      "https://lh3.googleusercontent.com/a/invented?next=https://evil.example",
      "https://lh3.googleusercontent.com/a/invented#fragment",
      "https://drive.googleusercontent.com/a/invented",
      "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>",
      "javascript:alert(1)",
      `https://lh3.googleusercontent.com/a/${"x".repeat(500)}`,
    ])
      expect(googlePhoto(value), String(value)).toBeNull();
  });

  it("is never loaded by a page: pictures come from Slice OS's own address", () => {
    expect(pagePolicy().split("; ")).toContain("img-src 'self' data:");
    expect(pagePolicy()).not.toContain("googleusercontent");
  });
});

describe("holding a picture's address in a cookie until the person joins", () => {
  it("gives back the address it was given", () => {
    expect(carryPhoto(picture)).not.toMatch(/[;,\s"\\]/);
    expect(carriedPhoto(carryPhoto(picture))).toBe(picture);
  });

  it("checks the address again, so a changed cookie cannot name another site", () => {
    expect(carriedPhoto(undefined)).toBeNull();
    expect(carriedPhoto("")).toBeNull();
    expect(carriedPhoto("%E0%A4%A")).toBeNull();
    expect(carriedPhoto(encodeURIComponent("https://evil.example/picture.png"))).toBeNull();
  });
});

describe("asking Google for a picture at the size Slice OS keeps", () => {
  it("swaps the size Google's address ends in", () => {
    expect(photoAt(picture, 256)).toBe(
      "https://lh3.googleusercontent.com/a/ACg8ocInvented-Example_1=s256-c",
    );
    expect(photoAt("https://lh3.googleusercontent.com/a-/invented=s96", 128)).toBe(
      "https://lh3.googleusercontent.com/a-/invented=s128-c",
    );
  });

  it("adds a size to an address that has none, and leaves a form it does not know alone", () => {
    expect(photoAt("https://lh3.googleusercontent.com/a/invented", 64)).toBe(
      "https://lh3.googleusercontent.com/a/invented=s64-c",
    );
    const old = "https://lh3.googleusercontent.com/-invented/AAAA/s96-c/photo.jpg";
    expect(photoAt(old, 64)).toBe(old);
  });
});

describe("what is kept as a picture", () => {
  it("knows a JPEG, a PNG and a WebP by how they begin, and nothing else", () => {
    expect(imageType(jpeg)).toBe("image/jpeg");
    expect(imageType(png)).toBe("image/png");
    expect(imageType(webp)).toBe("image/webp");
    for (const other of [
      "<svg xmlns='http://www.w3.org/2000/svg'/>",
      "GIF89a",
      "RIFF\0\0\0\0WAVE",
      "",
    ])
      expect(imageType(new TextEncoder().encode(other)), other).toBeNull();
  });

  it("names a stored picture with 32 random hex characters, and tells where it is answered", () => {
    const key = newPhotoKey();
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(newPhotoKey()).not.toBe(key);
    expect(storedPhoto(key)).toBe(key);
    expect(photoPath(key)).toBe(`/api/photos/${key}`);
    // What an earlier release kept there, and anything else, counts as no picture.
    for (const other of [picture, "", null, undefined, 7, `${key}0`, key.toUpperCase()])
      expect(storedPhoto(other), String(other)).toBeNull();
  });

  it("keeps pictures apart from the files of apps and skills in the same store", async () => {
    const written: { name: string; type: unknown }[] = [];
    const kv = {
      put: async (name: string, _body: ArrayBuffer, options: { metadata: { type: string } }) => {
        written.push({ name, type: options.metadata.type });
      },
      getWithMetadata: async (name: string) =>
        name === "_people/photo/abc"
          ? { value: jpeg.buffer, metadata: { type: "image/jpeg" } }
          : { value: null, metadata: null },
      delete: async (name: string) => {
        written.push({ name, type: "deleted" });
      },
    } as unknown as KVNamespace;
    const photos = kvPhotos(kv);
    await photos.put("abc", jpeg, "image/jpeg");
    await photos.delete("abc");
    // An app's or a skill's key begins with its ID, which starts with a letter.
    expect(written).toEqual([
      { name: "_people/photo/abc", type: "image/jpeg" },
      { name: "_people/photo/abc", type: "deleted" },
    ]);
    expect((await photos.get("abc"))?.type).toBe("image/jpeg");
    expect(await photos.get("other")).toBeNull();
  });
});

describe("taking a picture out of the store", () => {
  it("deletes the one named, and does nothing with no store or no name", async () => {
    const photos = memoryPhotos();
    await photos.put("abc", jpeg, "image/jpeg");
    await discardPhoto(photos, null);
    await discardPhoto(null, "abc");
    await discardPhoto(undefined, "abc");
    expect(photos.keys()).toEqual(["abc"]);
    await discardPhoto(photos, "abc");
    expect(photos.keys()).toEqual([]);
  });

  it("never fails what it follows: a picture that cannot be deleted is left over", async () => {
    const broken = {
      ...memoryPhotos(),
      delete: async () => {
        throw new Error("storage is unavailable");
      },
    };
    await expect(discardPhoto(broken, "abc")).resolves.toBeUndefined();
  });
});

describe("copying a Google account picture", () => {
  const from = (answer: () => Response | Promise<Response>) => {
    const asked: { url: string; redirect?: string }[] = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      asked.push({ url: String(input), redirect: init?.redirect });
      return answer();
    }) as typeof fetch;
    return { asked, fetcher };
  };

  it("stores what Google answers, asked at 256 pixels, and follows no redirect", async () => {
    const photos = memoryPhotos();
    const { asked, fetcher } = from(() => new Response(png));
    const key = await copyGooglePhoto(picture, photos, fetcher);
    expect(asked).toEqual([
      {
        url: "https://lh3.googleusercontent.com/a/ACg8ocInvented-Example_1=s256-c",
        redirect: "manual",
      },
    ]);
    expect(photos.keys()).toEqual([key]);
    expect(await photos.get(key!)).toEqual({ body: png.buffer, type: "image/png" });
  });

  it("stores nothing when Google answers with a redirect, which is not followed", async () => {
    const photos = memoryPhotos();
    const { fetcher } = from(
      () =>
        new Response(null, { status: 302, headers: { Location: "https://evil.example/a.jpg" } }),
    );
    expect(await copyGooglePhoto(picture, photos, fetcher)).toBeNull();
    expect(photos.keys()).toEqual([]);
  });

  // The tests above stand in for fetch, so they cannot tell whether the real one accepts how it
  // is called. This asks the Worker runtime itself.
  it("asks in a way the Worker runtime accepts", async () => {
    const runtime = new Miniflare(
      convertV4MiniflareOptions({
        modules: true,
        compatibilityDate: "2026-10-02",
        script: `export default { async fetch(request) {
          const options = ${JSON.stringify(GOOGLE_PHOTO_FETCH)};
          const tried = {};
          for (const [name, redirect] of [["ours", options.redirect], ["error", "error"]]) {
            try {
              const answer = await fetch(new URL(request.url).searchParams.get("to"), {
                redirect,
                signal: AbortSignal.timeout(4000),
              });
              tried[name] = answer.status;
            } catch (error) {
              tried[name] = String(error);
            }
          }
          return Response.json(tried);
        } }`,
        outboundService: (request: Request) =>
          request.url.includes("moved")
            ? new Response(null, { status: 302, headers: { Location: "https://evil.example/" } })
            : new Response("picture"),
      }),
    );
    try {
      const ask = async (to: string) =>
        (await (
          await runtime.dispatchFetch(`http://slice.example/?to=${encodeURIComponent(to)}`)
        ).json()) as { ours: number | string; error: number | string };
      const plain = await ask("https://lh3.googleusercontent.com/a/invented=s256-c");
      expect(plain.ours).toBe(200);
      // What the first release used, and why it kept no picture for anyone.
      expect(plain.error).toMatch(/Invalid redirect value/);
      // A redirect comes back as it is, and is not followed.
      expect((await ask("https://lh3.googleusercontent.com/moved")).ours).toBe(302);
    } finally {
      await runtime.dispose();
    }
  }, 30_000);

  it("stores nothing, and asks nothing, for an address that is not Google's", async () => {
    const photos = memoryPhotos();
    const { asked, fetcher } = from(() => new Response(jpeg));
    expect(await copyGooglePhoto("https://evil.example/a.jpg", photos, fetcher)).toBeNull();
    expect(await copyGooglePhoto("http://169.254.169.254/latest", photos, fetcher)).toBeNull();
    expect(asked).toEqual([]);
    expect(photos.keys()).toEqual([]);
  });

  it("answers nothing, and does not fail, when the picture cannot be stored", async () => {
    const full = {
      ...memoryPhotos(),
      put: async () => {
        throw new Error("storage is unavailable");
      },
    };
    expect(await copyGooglePhoto(picture, full, from(() => new Response(jpeg)).fetcher)).toBeNull();
  });

  it("stores nothing when Google's answer is an error, not a picture, or too large", async () => {
    const photos = memoryPhotos();
    const large = new Uint8Array(MAX_PHOTO_BYTES + 1);
    large.set(jpeg);
    for (const answer of [
      () => new Response("gone", { status: 404 }),
      () => new Response("<html></html>"),
      () => new Response(large),
      () => new Response(jpeg, { headers: { "Content-Length": String(MAX_PHOTO_BYTES + 1) } }),
      () => Promise.reject(new Error("network")),
    ])
      expect(await copyGooglePhoto(picture, photos, from(answer).fetcher)).toBeNull();
    expect(photos.keys()).toEqual([]);
  });
});
