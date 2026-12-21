import { describe, expect, it } from "vitest";
import {
  addCommandTab,
  addCommandToTab,
  COMMAND_PRESETS_STORAGE_KEY,
  createDefaultCommandTabs,
  deleteCommandFromTab,
  deleteCommandTab,
  loadCommandTabs,
  moveCommandInTab,
  parseCommandTabs,
  saveCommandTabs,
  type CommandTab,
} from "./command-presets";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    dump: () => Object.fromEntries(store.entries()),
  };
}

describe("createDefaultCommandTabs", () => {
  it("returns default AI and zsh tabs as fresh copies", () => {
    const first = createDefaultCommandTabs();
    const second = createDefaultCommandTabs();

    expect(first.map((tab) => tab.id)).toEqual(["ai", "zsh"]);
    expect(first[0]?.label).toBe("AIエージェント");
    expect(first[0]?.commands.length).toBeGreaterThan(0);
    expect(first[1]?.commands.map((cmd) => cmd.text)).toEqual(["ls", "cd", "pwd"]);

    first[0]?.commands.push({ id: "extra", text: "/extra" });
    expect(second[0]?.commands.some((cmd) => cmd.id === "extra")).toBe(false);
  });
});

describe("parseCommandTabs", () => {
  it("parses valid JSON and trims whitespace", () => {
    const raw = JSON.stringify([
      {
        id: " tab-1 ",
        label: " Git ",
        commands: [{ id: " cmd-1 ", text: " git status " }],
      },
    ]);

    expect(parseCommandTabs(raw)).toEqual([
      {
        id: "tab-1",
        label: "Git",
        commands: [{ id: "cmd-1", text: "git status" }],
      },
    ]);
  });

  it("returns null for null, invalid JSON, or non-array payloads", () => {
    expect(parseCommandTabs(null)).toBeNull();
    expect(parseCommandTabs("{bad json")).toBeNull();
    expect(parseCommandTabs(JSON.stringify({ id: "a" }))).toBeNull();
  });

  it("returns null for duplicate IDs or blank fields", () => {
    const duplicateTabs = JSON.stringify([
      { id: "dup", label: "One", commands: [] },
      { id: "dup", label: "Two", commands: [] },
    ]);
    const duplicateCommands = JSON.stringify([
      {
        id: "tab-1",
        label: "One",
        commands: [
          { id: "c1", text: "ls" },
          { id: "c1", text: "pwd" },
        ],
      },
    ]);
    const blankCommand = JSON.stringify([
      { id: "tab-1", label: "One", commands: [{ id: "c1", text: "   " }] },
    ]);

    expect(parseCommandTabs(duplicateTabs)).toBeNull();
    expect(parseCommandTabs(duplicateCommands)).toBeNull();
    expect(parseCommandTabs(blankCommand)).toBeNull();
  });
});

describe("loadCommandTabs and saveCommandTabs", () => {
  it("saves and reloads tabs via storage", () => {
    const storage = createMemoryStorage();
    const customTabs: CommandTab[] = [
      { id: "custom", label: "Custom", commands: [{ id: "c1", text: "echo hi" }] },
    ];

    expect(saveCommandTabs(customTabs, storage)).toBe(true);
    expect(storage.dump()[COMMAND_PRESETS_STORAGE_KEY]).toBe(JSON.stringify(customTabs));
    expect(loadCommandTabs(storage)).toEqual(customTabs);
  });

  it("falls back to defaults when storage is null, invalid, or throws", () => {
    const defaults = createDefaultCommandTabs();
    const brokenStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };

    expect(loadCommandTabs(null)).toEqual(defaults);
    expect(loadCommandTabs(createMemoryStorage({ [COMMAND_PRESETS_STORAGE_KEY]: "invalid" }))).toEqual(defaults);
    expect(loadCommandTabs(brokenStorage)).toEqual(defaults);
    expect(saveCommandTabs(defaults, null)).toBe(false);
    expect(saveCommandTabs(defaults, brokenStorage)).toBe(false);
  });
});

describe("tab and command mutations", () => {
  const sampleTabs: CommandTab[] = [
    {
      id: "tab-1",
      label: "First",
      commands: [
        { id: "c1", text: "first" },
        { id: "c2", text: "second" },
        { id: "c3", text: "third" },
      ],
    },
    {
      id: "tab-2",
      label: "Second",
      commands: [{ id: "c4", text: "fourth" }],
    },
  ];

  it("adds a new tab with trimmed label and rejects blank labels", () => {
    expect(addCommandTab(sampleTabs, "   ")).toBeNull();

    const result = addCommandTab(sampleTabs, "  Docker  ");
    expect(result).not.toBeNull();
    expect(result?.tabs).toHaveLength(3);
    expect(result?.tabs[2]).toEqual({
      id: result?.createdTabId,
      label: "Docker",
      commands: [],
    });
    expect(sampleTabs).toHaveLength(2);
  });

  it("deletes a tab and computes next active tab ID", () => {
    const deleteFirst = deleteCommandTab(sampleTabs, "tab-1");
    expect(deleteFirst.tabs.map((tab) => tab.id)).toEqual(["tab-2"]);
    expect(deleteFirst.nextActiveTabId).toBe("tab-2");

    const deleteLast = deleteCommandTab(sampleTabs, "tab-2");
    expect(deleteLast.tabs.map((tab) => tab.id)).toEqual(["tab-1"]);
    expect(deleteLast.nextActiveTabId).toBe("tab-1");

    const firstTab = sampleTabs[0];
    expect(firstTab).toBeDefined();
    const deleteOnly = deleteCommandTab(firstTab ? [firstTab] : [], "tab-1");
    expect(deleteOnly.tabs).toEqual([]);
    expect(deleteOnly.nextActiveTabId).toBe("");

    const deleteMissing = deleteCommandTab(sampleTabs, "missing");
    expect(deleteMissing.tabs).toEqual(sampleTabs);
    expect(deleteMissing.nextActiveTabId).toBe("tab-1");
  });

  it("adds and deletes commands on the target tab", () => {
    expect(addCommandToTab(sampleTabs, "tab-1", "   ")).toBeNull();
    expect(addCommandToTab(sampleTabs, "missing", "ls")).toBeNull();

    const added = addCommandToTab(sampleTabs, "tab-2", "  git diff  ");
    expect(added?.[1]?.commands.map((cmd) => cmd.text)).toEqual(["fourth", "git diff"]);
    expect(added?.[0]).toBe(sampleTabs[0]);

    const deleted = deleteCommandFromTab(sampleTabs, "tab-1", "c2");
    expect(deleted[0]?.commands.map((cmd) => cmd.id)).toEqual(["c1", "c3"]);
    expect(deleted[1]).toBe(sampleTabs[1]);
  });

  it("moves commands up and down within bounds", () => {
    const movedUp = moveCommandInTab(sampleTabs, "tab-1", "c2", "up");
    expect(movedUp[0]?.commands.map((cmd) => cmd.id)).toEqual(["c2", "c1", "c3"]);

    const movedDown = moveCommandInTab(sampleTabs, "tab-1", "c2", "down");
    expect(movedDown[0]?.commands.map((cmd) => cmd.id)).toEqual(["c1", "c3", "c2"]);

    const topNoop = moveCommandInTab(sampleTabs, "tab-1", "c1", "up");
    expect(topNoop[0]?.commands.map((cmd) => cmd.id)).toEqual(["c1", "c2", "c3"]);

    const bottomNoop = moveCommandInTab(sampleTabs, "tab-1", "c3", "down");
    expect(bottomNoop[0]?.commands.map((cmd) => cmd.id)).toEqual(["c1", "c2", "c3"]);
  });
});
