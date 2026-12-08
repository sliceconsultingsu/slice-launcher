import { describe, expect, it } from "vitest";
import { rows } from "./table-text";

describe("reading a table of comma- or tab-separated values", () => {
  it("splits plain rows and fields", () => {
    expect(rows("a,b\n1,2\n", ",", 10)).toEqual({
      rows: [
        ["a", "b"],
        ["1", "2"],
      ],
      more: false,
    });
    expect(rows("a\tb\r\n1\t2\r\n", "\t", 10)).toEqual({
      rows: [
        ["a", "b"],
        ["1", "2"],
      ],
      more: false,
    });
  });

  it("keeps a separator, a doubled quote and a line break inside quotes", () => {
    expect(rows('name,note\n"Reyes, Ana","said ""hi""\nthen left"\n', ",", 10).rows).toEqual([
      ["name", "note"],
      ["Reyes, Ana", 'said "hi"\nthen left'],
    ]);
  });

  it("reads a last line with no ending, and empty fields", () => {
    expect(rows("a,b\n1,", ",", 10).rows).toEqual([
      ["a", "b"],
      ["1", ""],
    ]);
  });

  it("finds nothing in an empty file", () => {
    expect(rows("", ",", 10)).toEqual({ rows: [], more: false });
  });

  it("stops at the most it is asked for, and says there is more", () => {
    expect(rows("h\n1\n2\n3\n", ",", 3)).toEqual({ rows: [["h"], ["1"], ["2"]], more: true });
    expect(rows("h\n1\n2\n", ",", 3)).toEqual({ rows: [["h"], ["1"], ["2"]], more: false });
  });
});
