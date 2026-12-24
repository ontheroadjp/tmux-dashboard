import { describe, expect, it } from "vitest";
import {
  isPanePinned,
  loadPinnedPanes,
  parsePinnedPanes,
  PINNED_PANES_STORAGE_KEY,
  savePinnedPanes,
  togglePinnedPane,
  type PinnedPane,
} from "./pinned-panes";

const vim: PinnedPane = { paneId: "%1", pid: "100", sessionName: "dev", title: "page.tsx" };
const tail: PinnedPane = { paneId: "%3", pid: "200", sessionName: "dev", title: "server.log" };

describe("parsePinnedPanes", () => {
  it("parses valid entries, dropping duplicates and unknown fields", () => {
    expect(parsePinnedPanes(JSON.stringify([{ ...vim, extra: 1 }, tail, vim]))).toEqual([vim, tail]);
  });

  it("keeps window labels and still accepts pins saved without them", () => {
    const labelled = { ...tail, windowLabel: "#1 logs" };
    expect(parsePinnedPanes(JSON.stringify([vim, labelled]))).toEqual([vim, labelled]);
  });

  it.each([
    ["missing data", null],
    ["invalid JSON", "{broken"],
    ["a non-array", "{}"],
    ["a null entry", "[null]"],
    ["an entry without a pid", JSON.stringify([{ paneId: "%1", sessionName: "dev", title: "" }])],
    ["a non-string window label", JSON.stringify([{ ...vim, windowLabel: 1 }])],
    ["an empty pane ID", JSON.stringify([{ ...vim, paneId: "" }])],
  ])("rejects %s", (_label, raw) => {
    expect(parsePinnedPanes(raw)).toBeNull();
  });
});

describe("loadPinnedPanes / savePinnedPanes", () => {
  it("round-trips pins in order", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };
    expect(savePinnedPanes([tail, vim], storage)).toBe(true);
    expect(store.has(PINNED_PANES_STORAGE_KEY)).toBe(true);
    expect(loadPinnedPanes(storage)).toEqual([tail, vim]);
  });

  it("handles unavailable or throwing storage", () => {
    const deny = () => {
      throw new Error("denied");
    };
    expect(loadPinnedPanes(null)).toEqual([]);
    expect(loadPinnedPanes({ getItem: deny })).toEqual([]);
    expect(savePinnedPanes([vim], null)).toBe(false);
    expect(savePinnedPanes([vim], { setItem: deny })).toBe(false);
  });
});

describe("togglePinnedPane", () => {
  it("appends a new pin and removes an existing one", () => {
    expect(togglePinnedPane([vim], tail)).toEqual([vim, tail]);
    expect(togglePinnedPane([vim, tail], { ...vim, title: "renamed" })).toEqual([tail]);
  });

  it("treats a reused pane ID with another pid as a different pane", () => {
    const reused = { ...vim, pid: "999" };
    expect(isPanePinned([vim], reused)).toBe(false);
    expect(togglePinnedPane([vim], reused)).toEqual([vim, reused]);
  });
});
