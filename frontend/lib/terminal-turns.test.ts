import { expect, it } from "vitest";
import { followTurn, selectTurn, turnHeadings, turnOffsets } from "./terminal-turns";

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

it("steps one turn at a time from the selected turn and stops at the ends", () => {
  const positions = [0, 100, 300, 350];
  const at = (selected: number) => ({ selected, scrollTop: 200, maximum: 200 });
  expect(selectTurn(positions, at(1), "next")).toBe(2);
  expect(selectTurn(positions, at(2), "next")).toBe(3);
  expect(selectTurn(positions, at(3), "next")).toBeNull();
  expect(selectTurn(positions, at(3), "previous")).toBe(2);
  expect(selectTurn(positions, at(0), "previous")).toBeNull();
});

it.each([
  { place: "the bottom with the latest start on screen", positions: [0, 100, 250], scrollTop: 199.4, previous: 1, next: null },
  { place: "the bottom below the latest start", positions: [0, 50, 100], scrollTop: 200, previous: 2, next: null },
  { place: "the bottom with a single turn on screen", positions: [250], scrollTop: 200, previous: null, next: null },
  { place: "the middle", positions: [0, 100, 250], scrollTop: 50, previous: 0, next: 1 },
  { place: "a turn start", positions: [0, 100, 250], scrollTop: 100, previous: 0, next: 2 },
  { place: "above the first turn", positions: [40, 100, 250], scrollTop: 0, previous: null, next: 0 },
  { place: "an output without turns", positions: [], scrollTop: 0, previous: null, next: null },
])("starts from the scroll position at $place", ({ positions, scrollTop, previous, next }) => {
  const from = { selected: null, scrollTop, maximum: 200 };
  expect(selectTurn(positions, from, "previous")).toBe(previous);
  expect(selectTurn(positions, from, "next")).toBe(next);
});

it("reads turn headings without control sequences", () => {
  const output = "log\n\x1b[32m❯ a\x1b[0m b\ntext\n❯ last";
  expect(turnHeadings(output, turnOffsets(output))).toEqual(["❯ a b", "❯ last"]);
});

it.each([
  { change: "nothing", after: ["a", "b", "c"], turn: 1, expected: 1 },
  { change: "a new turn", after: ["a", "b", "c", "d"], turn: 1, expected: 1 },
  { change: "a dropped turn and a new one", after: ["b", "c", "d"], turn: 1, expected: 0 },
  { change: "the selected turn dropped", after: ["c"], turn: 1, expected: null },
  { change: "a cleared output", after: ["x"], turn: 2, expected: null },
])("follows a turn after $change", ({ after, turn, expected }) => {
  expect(followTurn(["a", "b", "c"], after, turn)).toBe(expected);
});
