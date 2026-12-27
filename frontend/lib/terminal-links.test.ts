import { describe, expect, it } from "vitest";
import { parseTerminalColors } from "./terminal-colors";
import { linkifyTerminalText, type LineBreaks } from "./terminal-links";

function linksIn(output: string, breaks?: LineBreaks): [string, string | undefined][] {
  return linkifyTerminalText(parseTerminalColors(output), breaks)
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

  it.each([
    ["over three rows", "go https://example.com/a\nbc/d\nef. end", [0, 1],
      ["https://example.com/a", "bc/d", "ef"], "https://example.com/abc/def"],
    ["inside the scheme", "go htt\nps://example.com/a", [0], ["htt", "ps://example.com/a"], "https://example.com/a"],
    ["with a color change", "https://example.com/\x1b[31ma\nb\x1b[32mc", [0],
      ["https://example.com/", "a", "b", "c"], "https://example.com/abc"],
    ["before trailing punctuation", "(https://example.com/a\n).", [0],
      ["https://example.com/a"], "https://example.com/a"],
    ["after an OSC 8 link with a line break", "\x1b]8;;https://example.com/x\x1b\\x\ny\x1b]8;;\x1b\\ https://example.com/a\nb", [1],
      ["x\ny", "https://example.com/a", "b"], "https://example.com/ab"],
  ])("links every row of a URL wrapped by the terminal %s", (_name, output, softWraps, texts, href) => {
    const links = linksIn(output, { softWraps });
    expect(links.map(([text]) => text)).toEqual(texts);
    for (const [text, target] of links) {
      expect(target).toBe(text === "x\ny" ? "https://example.com/x" : href);
    }
  });

  it.each([
    ["https://example.com/a\n  ?b=1&c=2) end", ["https://example.com/a", "?b=1&c=2"], "https://example.com/a?b=1&c=2"],
    ["https://example.com/a?b=1\n  2&c=3", ["https://example.com/a?b=1", "2&c=3"], "https://example.com/a?b=12&c=3"],
    ["https://example.com/a\n  %E3%81%82", ["https://example.com/a", "%E3%81%82"], "https://example.com/a%E3%81%82"],
    ["https://example.com/a?b=1\n  &c=2\n  &d=3", ["https://example.com/a?b=1", "&c=2", "&d=3"], "https://example.com/a?b=1&c=2&d=3"],
    ["https://example.com/a\n  ?b=https://example.com/c", ["https://example.com/a", "?b=https://example.com/c"],
      "https://example.com/a?b=https://example.com/c"],
  ])("continues a URL that an application broke at the right edge: %j", (output, texts, href) => {
    expect(linksIn(output, { fullLines: [0, 1] })).toEqual(texts.map((text) => [text, href]));
  });

  it.each([
    ["a plain word", "https://example.com/a\n  next", [0]],
    ["a hash", "https://example.com/a\n  0a1b2c", [0]],
    ["a path", "https://example.com/a\n  src/page.tsx", [0]],
    ["an assignment when the URL has no query", "https://example.com/a\n  KEY=value", [0]],
    ["an unindented line", "https://example.com/a\n?b=1", [0]],
    ["a line after a break before the right edge", "https://example.com/a\n  ?b=1", []],
    ["a line after closing punctuation", "https://example.com/a.\n  ?b=1", [0]],
    ["a line after other text", "https://example.com/a x\n  ?b=1", [0]],
  ])("does not continue a URL with %s", (_name, output, fullLines) => {
    expect(linksIn(output, { fullLines })).toEqual([["https://example.com/a", "https://example.com/a"]]);
  });

  it("does not merge a separate URL on the next line", () => {
    const urls = ["https://example.com/a?b=1", "https://example.com/c?d=%20"];
    expect(linksIn(urls.join("\n  "), { fullLines: [0] })).toEqual(urls.map((url) => [url, url]));
  });

  it("keeps the visible text and unique offsets when a URL spans lines", () => {
    const output = "a https://example.com/1\n2 b\nhttps://example.com/3\n  ?c=4 d";
    const segments = linkifyTerminalText(parseTerminalColors(output), { softWraps: [0], fullLines: [2] });

    expect(segments.map(({ text }) => text).join("")).toBe(output);
    expect(new Set(segments.map(({ offset }) => offset)).size).toBe(segments.length);
  });

  it("ends a plain URL at a line break of unknown origin", () => {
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
