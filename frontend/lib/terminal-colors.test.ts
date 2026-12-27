import { describe, expect, it } from "vitest";
import {
  parseTerminalColors,
  terminalDefaults,
  type TerminalPalette,
} from "./terminal-colors";

const customPalette: TerminalPalette = {
  foreground: "#f8f8f2",
  background: "#282a36",
  ansi: [
    "#21222c", "#ff5555", "#50fa7b", "#f1fa8c",
    "#bd93f9", "#ff79c6", "#8be9fd", "#f8f8f2",
    "#6272a4", "#ff6e6e", "#69ff94", "#ffffa5",
    "#d6acff", "#ff92df", "#a4ffff", "#ffffff",
  ],
};

describe("terminalDefaults", () => {
  it("returns fallback colors when palette is omitted", () => {
    expect(terminalDefaults()).toEqual({
      color: "#e5e5e5",
      backgroundColor: "#000000",
    });
  });

  it("returns palette colors when palette is provided", () => {
    expect(terminalDefaults(customPalette)).toEqual({
      color: "#f8f8f2",
      backgroundColor: "#282a36",
    });
  });
});

describe("parseTerminalColors", () => {
  it("returns empty array for empty input", () => {
    expect(parseTerminalColors("")).toEqual([]);
  });

  it("returns single unstyled segment for plain text", () => {
    expect(parseTerminalColors("hello world")).toEqual([
      {
        offset: 0,
        text: "hello world",
        style: { color: undefined, backgroundColor: undefined },
      },
    ]);
  });

  it("parses standard and bright ANSI foreground and background colors", () => {
    const input = "\x1b[31mred\x1b[42;93mbright\x1b[104mbg\x1b[0mplain";
    expect(parseTerminalColors(input)).toEqual([
      { offset: 5, text: "red", style: { color: "#cd0000", backgroundColor: undefined } },
      { offset: 16, text: "bright", style: { color: "#ffff00", backgroundColor: "#00cd00" } },
      { offset: 28, text: "bg", style: { color: "#ffff00", backgroundColor: "#5c5cff" } },
      { offset: 34, text: "plain", style: { color: undefined, backgroundColor: undefined } },
    ]);
  });

  it("uses custom palette ANSI colors when provided", () => {
    const input = "\x1b[31;44mstyled\x1b[0m";
    expect(parseTerminalColors(input, customPalette)).toEqual([
      { offset: 8, text: "styled", style: { color: "#ff5555", backgroundColor: "#bd93f9" } },
    ]);
  });

  it("handles default foreground (39) and background (49) resets independently", () => {
    const input = "\x1b[31;42mboth\x1b[39mbg-only\x1b[49mnone";
    expect(parseTerminalColors(input)).toEqual([
      { offset: 8, text: "both", style: { color: "#cd0000", backgroundColor: "#00cd00" } },
      { offset: 17, text: "bg-only", style: { color: undefined, backgroundColor: "#00cd00" } },
      { offset: 29, text: "none", style: { color: undefined, backgroundColor: undefined } },
    ]);
  });

  it("swaps colors on reverse video (7) and restores on 27", () => {
    const input = "\x1b[7mrev-default\x1b[31mrev-red\x1b[27mnormal-red";
    expect(parseTerminalColors(input, customPalette)).toEqual([
      {
        offset: 4,
        text: "rev-default",
        style: { color: "#282a36", backgroundColor: "#f8f8f2" },
      },
      {
        offset: 20,
        text: "rev-red",
        style: { color: "#282a36", backgroundColor: "#ff5555" },
      },
      {
        offset: 32,
        text: "normal-red",
        style: { color: "#ff5555", backgroundColor: undefined },
      },
    ]);
  });

  it("parses 256-color indexed sequences across cube and grayscale ranges", () => {
    const input = "\x1b[38;5;196mcube\x1b[48;5;232mgray\x1b[38;5;999minvalid";
    expect(parseTerminalColors(input)).toEqual([
      { offset: 11, text: "cube", style: { color: "rgb(255, 0, 0)", backgroundColor: undefined } },
      { offset: 26, text: "gray", style: { color: "rgb(255, 0, 0)", backgroundColor: "rgb(8, 8, 8)" } },
      { offset: 41, text: "invalid", style: { color: "rgb(255, 0, 0)", backgroundColor: "rgb(8, 8, 8)" } },
    ]);
  });

  it("parses 24-bit truecolor sequences and ignores invalid RGB channels", () => {
    const input = "\x1b[38;2;10;20;30mrgb\x1b[48;2;300;0;0mkeep\x1b[48;2;1;2;3mbg";
    expect(parseTerminalColors(input)).toEqual([
      { offset: 16, text: "rgb", style: { color: "rgb(10, 20, 30)", backgroundColor: undefined } },
      { offset: 34, text: "keep", style: { color: "rgb(10, 20, 30)", backgroundColor: undefined } },
      { offset: 51, text: "bg", style: { color: "rgb(10, 20, 30)", backgroundColor: "rgb(1, 2, 3)" } },
    ]);
  });

  it("strips non-SGR CSI sequences without losing active colors", () => {
    const input = "\x1b[32mok\x1b[2Kstill-green";
    expect(parseTerminalColors(input)).toEqual([
      { offset: 5, text: "ok", style: { color: "#00cd00", backgroundColor: undefined } },
      { offset: 11, text: "still-green", style: { color: "#00cd00", backgroundColor: undefined } },
    ]);
  });

  it.each([
    ["ST", "\x1b\\"],
    ["BEL", "\x07"],
  ])("turns OSC 8 terminated by %s into a link target that survives color changes", (_name, end) => {
    const input = `\x1b[34msee \x1b]8;id=qy45y7;https://example.com/a;b${end}PR \x1b[31m#1\x1b]8;;${end} end`;
    expect(parseTerminalColors(input).map(({ text, href, style }) => [text, href, style.color])).toEqual([
      ["see ", undefined, "#0000ee"],
      ["PR ", "https://example.com/a;b", "#0000ee"],
      ["#1", "https://example.com/a;b", "#cd0000"],
      [" end", undefined, "#cd0000"],
    ]);
  });

  it("keeps the OSC 8 target on every line of a wrapped link", () => {
    const input = "\x1b]8;;https://example.com/long\x1b\\https://example\n\x1b[31m.com/long\x1b]8;;\x1b\\";
    expect(parseTerminalColors(input).map(({ text, href }) => [text, href])).toEqual([
      ["https://example\n", "https://example.com/long"],
      [".com/long", "https://example.com/long"],
    ]);
  });

  it.each(["javascript:alert(1)", "file:///etc/passwd", "not a url"])(
    "hides the OSC 8 sequence but ignores the target %j",
    (target) => {
      const segments = parseTerminalColors(`\x1b]8;;${target}\x1b\\text\x1b]8;;\x1b\\`);
      expect(segments.map(({ text, href }) => [text, href])).toEqual([["text", undefined]]);
    }
  );

  it("hides other OSC sequences and SO/SI", () => {
    const segments = parseTerminalColors("\x1b[1m\x0elqqk\x0f \x1b]0;title\x07ok");
    expect(segments.map(({ text }) => text).join("")).toBe("lqqk ok");
  });
});
