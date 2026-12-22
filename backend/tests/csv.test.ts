import { describe, expect, test } from "bun:test";
import { parseCsv } from "../src/services/import";

describe("parseCsv", () => {
  test("handles quotes, escaped quotes, commas and newlines inside fields", () => {
    const rows = parseCsv('name,note\n"Initech, Inc","said ""hi""\nthen left"\nPlain,x\r\n');
    expect(rows).toEqual([
      ["name", "note"],
      ["Initech, Inc", 'said "hi"\nthen left'],
      ["Plain", "x"],
    ]);
  });

  test("skips blank lines and a byte-order mark", () => {
    expect(parseCsv("\uFEFFa,b\n\n1,2\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
});
