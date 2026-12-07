import { describe, expect, it } from "vitest";
import { setOutside } from "./asking";

describe("what an app's server code is told when nobody is identified", () => {
  const sent = () =>
    new Headers({
      "Content-Type": "application/json",
      Accept: "application/json",
      "Accept-Language": "en-GB",
      Cookie: "session=abc",
      Authorization: "Bearer made-up",
      "CF-Connecting-IP": "203.0.113.9",
      "X-Forwarded-For": "203.0.113.9",
      "X-Real-IP": "203.0.113.9",
      "CF-IPCountry": "GB",
      Referer: "https://notes.slice.example/open/form",
      Origin: "https://notes.slice.example",
      "X-Slice-Member-Id": "ana-member",
      "X-Slice-Member-Name": "Ana",
      "X-Slice-Manager": "true",
      "X-Slice-Powers": "edit",
      "X-Slice-Outside": "false",
    });

  it("passes on three headers and says the request is from outside", () => {
    expect(Object.fromEntries(setOutside(sent()))).toEqual({
      "content-type": "application/json",
      accept: "application/json",
      "accept-language": "en-GB",
      "x-slice-outside": "true",
    });
  });

  it("says so even when the browser sent nothing else", () => {
    expect(Object.fromEntries(setOutside(new Headers()))).toEqual({ "x-slice-outside": "true" });
  });

  it("leaves the request it was given as it was", () => {
    const from = sent();
    setOutside(from);
    expect(from.get("Cookie")).toBe("session=abc");
    expect(from.get("X-Slice-Outside")).toBe("false");
  });
});
