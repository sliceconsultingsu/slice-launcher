// Reading a table of comma- or tab-separated values for the page to draw (docs/files.md): fields
// in double quotes may hold the separator, a line break, or a quote written twice.

/** The first `most` rows of a table, and whether it has more. */
export function rows(
  text: string,
  separator: "," | "\t",
  most: number,
): { rows: string[][]; more: boolean } {
  const found: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let started = false;
  const endRow = () => {
    row.push(field);
    found.push(row);
    row = [];
    field = "";
    started = false;
  };
  for (let at = 0; at < text.length; at++) {
    const character = text[at];
    if (quoted) {
      if (character !== '"') field += character;
      else if (text[at + 1] === '"') {
        field += '"';
        at++;
      } else quoted = false;
      continue;
    }
    if (character === '"' && field === "") {
      quoted = true;
      started = true;
    } else if (character === separator) {
      row.push(field);
      field = "";
      started = true;
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[at + 1] === "\n") at++;
      endRow();
      if (found.length > most) break;
    } else {
      field += character;
      started = true;
    }
  }
  if (started || field !== "" || row.length > 0) endRow();
  return { rows: found.slice(0, most), more: found.length > most };
}
