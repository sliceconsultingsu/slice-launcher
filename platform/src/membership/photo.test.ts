import { describe, expect, it } from "vitest";
import { pagePolicy } from "../platform/security-headers";
import { carriedPhoto, carryPhoto, googlePhoto, PHOTO_HOSTS, photoAt } from "./photo";

// A person's picture is an address on Google's picture hosts. Every address here is invented.
const picture = "https://lh3.googleusercontent.com/a/ACg8ocInvented-Example_1=s96-c";

describe("which addresses count as a Google account picture", () => {
  it("keeps an https address on one of Google's picture hosts", () => {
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

  it("allows a page to load pictures from exactly those hosts", () => {
    const images = pagePolicy()
      .split("; ")
      .find((part) => part.startsWith("img-src "));
    expect(images).toBe(
      `img-src 'self' data: ${PHOTO_HOSTS.map((host) => `https://${host}`).join(" ")}`,
    );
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

describe("asking for a picture at the size it is drawn", () => {
  it("swaps the size Google's address ends in", () => {
    expect(photoAt(picture, 64)).toBe(
      "https://lh3.googleusercontent.com/a/ACg8ocInvented-Example_1=s64-c",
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
