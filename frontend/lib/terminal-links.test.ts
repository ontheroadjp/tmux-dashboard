import { describe, expect, it } from "vitest";
import { parseTerminalColors } from "./terminal-colors";
import { linkifyTerminalText } from "./terminal-links";

function linksIn(output: string): [string, string | undefined][] {
  return linkifyTerminalText(parseTerminalColors(output))
    .filter(({ href }) => href !== undefined)
    .map(({ text, href }) => [text, href]);
}

describe("linkifyTerminalText", () => {
  it.each([
    ["see http://example.com/a?x=1&y=[2]#z ok", "http://example.com/a?x=1&y=[2]#z"],
    ["詳細はhttps://example.com/a、参照", "https://example.com/a"],
    ["(https://example.com/a).", "https://example.com/a"],
    ["[doc](https://example.com/a)", "https://example.com/a"],
    ["**https://example.com/a**", "https://example.com/a"],
    ["https://example.com/wiki/A_(b)", "https://example.com/wiki/A_(b)"],
    ["\"https://example.com/a\",", "https://example.com/a"],
  ])("links only the URL in %j", (output, url) => {
    expect(linksIn(output)).toEqual([[url, url]]);
  });

  it.each(["javascript:alert(1)", "ftp://example.com/a", "file:///etc/passwd", "https://)", "no url"])(
    "leaves %j as plain text",
    (output) => {
      expect(linksIn(output)).toEqual([]);
    }
  );

  it("links every URL in the text and keeps the visible text and unique offsets", () => {
    const output = "a https://example.com/1 b\nhttps://example.com/2 c";
    const segments = linkifyTerminalText(parseTerminalColors(output));

    expect(segments.map(({ text }) => text).join("")).toBe(output);
    expect(new Set(segments.map(({ offset }) => offset)).size).toBe(segments.length);
    expect(linksIn(output).map(([text]) => text)).toEqual(["https://example.com/1", "https://example.com/2"]);
  });

  it("links each colored part of a URL to the whole URL and keeps the colors", () => {
    const segments = linkifyTerminalText(parseTerminalColors("\x1b[31mgo https://exam\x1b[32mple.com/a now"));

    expect(segments.map(({ text, href, style }) => [text, href, style.color])).toEqual([
      ["go ", undefined, "#cd0000"],
      ["https://exam", "https://example.com/a", "#cd0000"],
      ["ple.com/a", "https://example.com/a", "#00cd00"],
      [" now", undefined, "#00cd00"],
    ]);
  });

  it("ends a plain URL at a line break", () => {
    expect(linksIn("https://example.com/lo\nng")).toEqual([["https://example.com/lo", "https://example.com/lo"]]);
  });

  it("keeps an OSC 8 target and does not join its text with the surrounding text", () => {
    expect(linksIn("\x1b]8;;https://example.com/full\x1b\\https://example.com/f\x1b]8;;\x1b\\oo")).toEqual([
      ["https://example.com/f", "https://example.com/full"],
    ]);
  });

  it("links a visible URL to itself when its OSC 8 target is not http or https", () => {
    expect(linksIn("\x1b]8;;javascript:alert(1)\x07https://example.com/a\x1b]8;;\x07")).toEqual([
      ["https://example.com/a", "https://example.com/a"],
    ]);
  });
});
