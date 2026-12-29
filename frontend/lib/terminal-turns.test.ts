import { expect, it } from "vitest";
import { turnOffsets, turnTarget } from "./terminal-turns";

it("locates submitted prompts in raw ANSI text and skips editors and menus", () => {
  const output = [
    "\x1b[32m❯\x1b[0m inspect", " ❯ menu", "❯\u00a0draft",
    "\x1b[1;2m›\x1b[0m review", "  › menu", "\x1b[1m› placeholder",
    "\x1b[38;2;2;3;4m› draft", "\x1b[0m────", "\x1b[33m> build\x1b[m", "",
    "> quote", "────", "\x1b[1m> draft", "────", "> more", "lines", "────",
  ].join("\n");
  expect(turnOffsets(output)).toEqual([output.indexOf("❯"), output.indexOf("›"), output.indexOf("> build")]);
});

it("excludes the last plain Codex editor, continuations, shells and quotes", () => {
  const text = "› first\n❯ wrapped\n$ cmd\n% cmd\n# cmd\n➜ cmd\n> quote\n› last";
  expect(turnOffsets(text, [0])).toEqual([0]);
  expect(turnOffsets("❯ a\n❯ b\n❯ ")).toEqual([0, 4]);
  expect(turnOffsets("\x1b[1m› one\n› two")).toEqual([]);
  expect(turnOffsets("\x1b[2m› sent")).toEqual([4]);
});

it("steps strictly between reachable positions without cycling", () => {
  const positions = [-2, 100, 300, 350];
  expect(turnTarget([], 0, "next", 200)).toBeNull();
  expect(turnTarget(positions, 0, "previous", 200)).toBeNull();
  expect(turnTarget(positions, 0, "next", 200)).toBe(100);
  expect(turnTarget(positions, 100, "next", 200)).toBe(200);
  expect(turnTarget(positions, 200, "next", 200)).toBeNull();
  expect(turnTarget(positions, 200, "previous", 200)).toBe(100);
});
