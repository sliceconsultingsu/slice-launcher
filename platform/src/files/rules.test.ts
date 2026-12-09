import { describe, expect, it } from "vitest";
import {
  ENDING,
  FILE_LIMITS,
  KINDS,
  byteHeaders,
  cleanName,
  disposition,
  endingOf,
  kindOf,
  parseRange,
  served,
  showBytes,
} from "./rules";

describe("what a file is, from its name alone", () => {
  it("lists the kinds in the order the page shows them", () => {
    expect(KINDS.map((kind) => kind.many)).toEqual([
      "Documents",
      "Sheets",
      "Slides",
      "Pictures",
      "Vector",
      "Video",
      "Sound",
      "PDF",
      "Other",
    ]);
  });

  it("reads the ending of a name in small letters, and none where there is no full stop", () => {
    expect(endingOf("Q3 Plan.XLSX")).toBe("xlsx");
    expect(endingOf("notes")).toBe("");
    expect(endingOf("archive.tar.gz")).toBe("gz");
  });

  it("knows what an ending an app may name looks like", () => {
    expect(ENDING.test("csv")).toBe(true);
    expect(ENDING.test("mp4")).toBe(true);
    expect(ENDING.test("CSV")).toBe(false);
    expect(ENDING.test(".csv")).toBe(false);
    expect(ENDING.test("")).toBe(false);
    expect(ENDING.test("abcdefghijk")).toBe(false);
    expect(FILE_LIMITS.openDays).toBe(30);
    expect(FILE_LIMITS.openEndings).toBe(20);
  });

  it("takes a file's kind from the ending of its name, whatever its case", () => {
    expect(kindOf("Q3 Review.PPTX")).toBe("slides");
    expect(kindOf("data.csv")).toBe("sheet");
    expect(kindOf("logo.svg")).toBe("vector");
    expect(kindOf("archive.tar.gz")).toBe("other");
    expect(kindOf("no ending")).toBe("other");
  });

  it("knows every ending the design names", () => {
    const endings = {
      document: "docx doc odt rtf md markdown txt tex",
      sheet: "xlsx xls ods csv tsv",
      slides: "pptx ppt pps odp",
      picture: "png jpg jpeg webp gif avif tif tiff bmp heic psd",
      vector: "svg ai eps",
      video: "mp4 m4v mov webm mkv",
      sound: "mp3 wav m4a ogg flac aac",
      pdf: "pdf",
    };
    for (const [kind, list] of Object.entries(endings))
      for (const ending of list.split(" ")) expect(kindOf(`a.${ending}`), ending).toBe(kind);
  });

  it("never serves a page as a page", () => {
    for (const name of ["report.html", "a.png.html", "x.htm", "y.xhtml", "z.js", "w.xml"])
      expect(served(name)).toEqual({ type: "application/octet-stream", inline: false, draw: null });
    expect(served("logo.svg")).toEqual({ type: "image/svg+xml", inline: true, draw: "picture" });
    expect(served("notes.md")).toEqual({
      type: "text/plain; charset=utf-8",
      inline: true,
      draw: "text",
    });
    expect(served("data.csv").draw).toBe("table");
    expect(served("deck.pptx").inline).toBe(false);
    expect(served("paper.pdf").inline).toBe(false);
  });

  it("draws only what the design says a browser can draw", () => {
    const drawn = {
      text: "md markdown txt tex",
      table: "csv tsv",
      picture: "png jpg jpeg webp gif avif svg",
      video: "mp4 m4v mov webm",
      sound: "mp3 wav m4a ogg flac aac",
    };
    for (const [draw, list] of Object.entries(drawn))
      for (const ending of list.split(" ")) {
        expect(served(`a.${ending.toUpperCase()}`).draw, ending).toBe(draw);
        expect(served(`a.${ending}`).inline, ending).toBe(true);
      }
    for (const ending of "docx xlsx pptx tif tiff bmp heic psd ai eps mkv pdf zip".split(" "))
      expect(served(`a.${ending}`), ending).toEqual({
        type: "application/octet-stream",
        inline: false,
        draw: null,
      });
  });

  it("never serves anything as a type a browser would run", () => {
    const all =
      "docx doc odt rtf md markdown txt tex xlsx xls ods csv tsv pptx ppt pps odp png jpg jpeg webp gif avif tif tiff bmp heic psd svg ai eps mp4 m4v mov webm mkv mp3 wav m4a ogg flac aac pdf html js";
    for (const ending of all.split(" "))
      expect(served(`a.${ending}`).type).not.toMatch(
        /html|javascript|xml(?!$)|^application\/(?!octet-stream)/,
      );
  });
});

describe("a file's name", () => {
  it("refuses a name that could be a path or break a header", () => {
    for (const bad of [
      "",
      "   ",
      "a/b.txt",
      "a\\b.txt",
      "a\nb.txt",
      "a\u0000b",
      "x".repeat(201),
      7,
    ])
      expect(() => cleanName(bad)).toThrow(/up to 200 characters/);
    expect(cleanName("  Trial memo.docx ")).toBe("Trial memo.docx");
  });

  it("takes a name of exactly 200 characters, and other line breaks are refused too", () => {
    expect(cleanName("x".repeat(200))).toHaveLength(200);
    for (const bad of ["a\rb", "a\u2028b", "a\u2029b", "a\u0085b", "a\tb", "a\u007fb"])
      expect(() => cleanName(bad), JSON.stringify(bad)).toThrow(/up to 200 characters/);
  });

  it("refuses a name with a character that reorders or hides what is read", () => {
    // Such a character can make "invoice[...]fdp.exe" read as "invoiceexe.pdf".
    for (const bad of [
      "invoice\u202efdp.exe",
      "invoice\u202afdp.exe",
      "invoice\u2066fdp.exe",
      "invoice\u2069fdp.exe",
      "invoice\u200efdp.exe",
      "invoice\u200ffdp.exe",
      "invoice\u061cfdp.exe",
      "invoice\ufefffdp.exe",
      "invoice\u2060fdp.exe",
    ])
      expect(() => cleanName(bad), JSON.stringify(bad)).toThrow(/up to 200 characters/);
    // Joiners that some scripts and many emoji need are kept.
    expect(cleanName("a\u200db.txt")).toBe("a\u200db.txt");
    expect(cleanName("a\u200cb.txt")).toBe("a\u200cb.txt");
  });

  it("answers a bad name as a mistake in the request", () => {
    expect(() => cleanName("a/b")).toThrow(
      expect.objectContaining({
        status: 400,
        message: "Give the file a name of up to 200 characters, without slashes or line breaks.",
      }),
    );
  });

  it("names a download so that no character can add to the headers", () => {
    expect(disposition('a"b\r\nSet-Cookie: x.txt', false)).toBe(
      "attachment; filename=\"a_b__Set-Cookie_ x.txt\"; filename*=UTF-8''a%22b%0D%0ASet-Cookie%3A%20x.txt",
    );
    expect(disposition("résumé.pdf", true)).toMatch(
      /^inline; filename="r_sum_.pdf"; filename\*=UTF-8''r%C3%A9sum%C3%A9\.pdf$/,
    );
  });

  it("leaves no quote, bracket or star unescaped in the full name", () => {
    expect(disposition("it's (1)*.txt", false)).toBe(
      "attachment; filename=\"it_s (1)_.txt\"; filename*=UTF-8''it%27s%20%281%29%2A.txt",
    );
  });

  it("still names a download whose name has half of a character pair in it", () => {
    expect(disposition("a\ud800b.txt", false)).toMatch(
      /^attachment; filename="a_b.txt"; filename\*=UTF-8''a.*b\.txt$/,
    );
  });
});

describe("the headers of an answer that carries a file", () => {
  it("lock the content down whatever it is, and never let a name break them", () => {
    const headers = byteHeaders('a"b\r\nSet-Cookie: x.html', "files/a/one");
    expect(headers).toEqual({
      "Content-Type": "application/octet-stream",
      "Content-Disposition": expect.stringMatching(
        /^attachment; filename="a_b__Set-Cookie_ x.html"; /,
      ),
      "Accept-Ranges": "bytes",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Cache-Control": "private, no-cache",
      Vary: "Cookie",
      ETag: '"files/a/one"',
    });
    for (const value of Object.values(headers)) expect(value).not.toMatch(/[\r\n]/);
  });

  it("show a drawing in place only when a download was not asked for", () => {
    expect(byteHeaders("logo.svg", "x")).toMatchObject({
      "Content-Type": "image/svg+xml",
      "Content-Disposition": expect.stringMatching(/^inline; /),
      "Content-Security-Policy": expect.stringContaining("sandbox"),
      "X-Content-Type-Options": "nosniff",
    });
    expect(byteHeaders("logo.svg", "x", true)["Content-Disposition"]).toMatch(/^attachment; /);
  });
});

describe("part of a file", () => {
  it("reads one range and nothing cleverer", () => {
    expect(parseRange(null, 100)).toBe("all");
    expect(parseRange("bytes=0-9", 100)).toEqual({ offset: 0, length: 10 });
    expect(parseRange("bytes=90-", 100)).toEqual({ offset: 90, length: 10 });
    expect(parseRange("bytes=-10", 100)).toEqual({ offset: 90, length: 10 });
    expect(parseRange("bytes=50-500", 100)).toEqual({ offset: 50, length: 50 });
    expect(parseRange("bytes=100-", 100)).toBe("none");
    expect(parseRange("bytes=0-1,5-6", 100)).toBe("all");
    expect(parseRange("lines=1-2", 100)).toBe("all");
  });

  it("treats a range that makes no sense as no range, and one past the end as none", () => {
    expect(parseRange("bytes=9-2", 100)).toBe("all");
    expect(parseRange("bytes=-", 100)).toBe("all");
    expect(parseRange("bytes=a-b", 100)).toBe("all");
    expect(parseRange("bytes=-0", 100)).toBe("none");
    expect(parseRange("bytes=-500", 100)).toEqual({ offset: 0, length: 100 });
    expect(parseRange("bytes=0-", 0)).toBe("none");
    expect(parseRange("bytes=0-99999999999999999999", 100)).toEqual({ offset: 0, length: 100 });
  });
});

describe("sizes", () => {
  it("shows sizes the way the page does", () => {
    expect([0, 831488, 4404019, 1024 ** 3].map(showBytes)).toEqual([
      "0 KB",
      "812 KB",
      "4.2 MB",
      "1.0 GB",
    ]);
  });

  it("never shows a file that has something in it as nothing, or 1024 of a unit", () => {
    expect([1, 1024 ** 2 - 1, 1024 ** 3 - 1, 5 * 1024 ** 3].map(showBytes)).toEqual([
      "1 KB",
      "1.0 MB",
      "1.0 GB",
      "5.0 GB",
    ]);
  });

  it("holds the limits the design sets", () => {
    expect(FILE_LIMITS).toEqual({
      fileBytes: 1024 ** 3,
      personBytes: 5 * 1024 ** 3,
      pieceBytes: 8 * 1024 ** 2,
      versions: 10,
      versionsLarge: 2,
      largeBytes: 100 * 1024 ** 2,
      binDays: 30,
      uploadHours: 24,
      openUploads: 20,
      nameChars: 200,
      page: 200,
      sweep: 20,
      thumbBytes: 200 * 1024,
      previewRows: 200,
      previewBytes: 512 * 1024,
      openDays: 30,
      openEndings: 20,
    });
  });
});
