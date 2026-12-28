import { describe, expect, it } from "vitest";
import {
  addItemToKeypadLayout,
  addKeypadLayout,
  buildCustomTextDraft,
  createDefaultKeypadLayouts,
  deleteItemFromKeypadLayout,
  deleteKeypadLayout,
  EMPTY_MODIFIERS,
  getKeyCatalogByCategory,
  KEY_CATALOG,
  KEYPAD_PRESETS_STORAGE_KEY,
  loadKeypadLayouts,
  moveItemInKeypadLayout,
  parseKeypadLayouts,
  resolveCatalogKey,
  saveKeypadLayouts,
  toggleItemQuickInKeypadLayout,
  type KeyModifiers,
  type KeypadItem,
  type KeypadLayout,
} from "./keypad-presets";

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

describe("createDefaultKeypadLayouts", () => {
  it("returns the basic layout with Up, Down, Enter, 1, 2, 3, OK, Yes in order as fresh copies", () => {
    const first = createDefaultKeypadLayouts();
    const second = createDefaultKeypadLayouts();

    expect(first).toHaveLength(1);
    expect(first[0]?.label).toBe("基本");
    expect(first[0]?.items.map((item) => ({
      kind: item.kind,
      label: item.label,
      quick: item.quick,
      value: item.kind === "key" ? item.tmuxKey : item.text,
    }))).toEqual([
      { kind: "key", label: "↑", quick: false, value: "Up" },
      { kind: "key", label: "↓", quick: false, value: "Down" },
      { kind: "key", label: "Enter", quick: true, value: "Enter" },
      { kind: "text", label: "1", quick: true, value: "1" },
      { kind: "text", label: "2", quick: true, value: "2" },
      { kind: "text", label: "3", quick: true, value: "3" },
      { kind: "text", label: "OK", quick: true, value: "OK" },
      { kind: "text", label: "Yes", quick: true, value: "Yes" },
    ]);

    first[0]?.items.push({ id: "extra", kind: "text", label: "x", text: "x", quick: false });
    expect(second[0]?.items.some((item) => item.id === "extra")).toBe(false);
  });
});

describe("key catalog and modifier resolution", () => {
  it("includes A-Z, 0-9, ASCII symbols, navigation/editing keys, Insert, and F1-F12", () => {
    const letters = getKeyCatalogByCategory("letter");
    const chars = getKeyCatalogByCategory("char");
    const specials = getKeyCatalogByCategory("special");

    expect(letters).toHaveLength(26);
    expect(chars.slice(0, 10).map((c) => c.label)).toEqual(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    expect(chars.map((c) => c.label)).toEqual(expect.arrayContaining(["-", ";", "/", "\\", "|", "~", "`", "'", "\""]));
    expect(specials.map((s) => s.tmuxBase)).toEqual(
      expect.arrayContaining([
        "Up", "Down", "Left", "Right",
        "Enter", "Tab", "Escape", "BSpace", "DC", "IC", "Space",
        "Home", "End", "PPage", "NPage",
        "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12",
      ])
    );
  });

  it("resolves letter keys with Shift, Ctrl, Alt, and rejects Ctrl+Shift+letter", () => {
    expect(resolveCatalogKey("letter-b", EMPTY_MODIFIERS, false)).toEqual({
      ok: true,
      draft: { kind: "text", label: "b", text: "b", quick: false },
    });
    expect(resolveCatalogKey("letter-b", { shift: true, ctrl: false, alt: false }, true)).toEqual({
      ok: true,
      draft: { kind: "text", label: "B", text: "B", quick: true },
    });
    expect(resolveCatalogKey("letter-b", { shift: false, ctrl: true, alt: false }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Ctrl+B", tmuxKey: "C-b", quick: false },
    });
    expect(resolveCatalogKey("letter-b", { shift: false, ctrl: false, alt: true }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Alt+B", tmuxKey: "M-b", quick: false },
    });
    expect(resolveCatalogKey("letter-b", { shift: true, ctrl: false, alt: true }, true)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Alt+Shift+B", tmuxKey: "M-B", quick: true },
    });
    expect(resolveCatalogKey("letter-b", { shift: false, ctrl: true, alt: true }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Ctrl+Alt+B", tmuxKey: "C-M-b", quick: false },
    });

    const ctrlShiftB = resolveCatalogKey("letter-b", { shift: true, ctrl: true, alt: false }, false);
    expect(ctrlShiftB.ok).toBe(false);
    const ctrlAltShiftB = resolveCatalogKey("letter-b", { shift: true, ctrl: true, alt: true }, false);
    expect(ctrlAltShiftB.ok).toBe(false);
  });

  it("resolves digits and symbols with no modifiers or Alt only, rejecting Ctrl and Shift", () => {
    const one = getKeyCatalogByCategory("char").find((c) => c.label === "1");
    const semi = getKeyCatalogByCategory("char").find((c) => c.label === ";");
    expect(one).toBeDefined();
    expect(semi).toBeDefined();

    expect(resolveCatalogKey(one!, EMPTY_MODIFIERS, true)).toEqual({
      ok: true,
      draft: { kind: "text", label: "1", text: "1", quick: true },
    });
    expect(resolveCatalogKey(one!, { shift: false, ctrl: false, alt: true }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Alt+1", tmuxKey: "M-1", quick: false },
    });
    expect(resolveCatalogKey(semi!, { shift: false, ctrl: false, alt: true }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Alt+;", tmuxKey: "M-;", quick: false },
    });
    expect(resolveCatalogKey(one!, { shift: false, ctrl: true, alt: false }, false).ok).toBe(false);
    expect(resolveCatalogKey(semi!, { shift: false, ctrl: true, alt: false }, false).ok).toBe(false);
    expect(resolveCatalogKey(one!, { shift: true, ctrl: false, alt: false }, false).ok).toBe(false);
  });

  it("resolves Space, Tab, Enter/Esc/BSpace, and full-modifier special keys", () => {
    expect(resolveCatalogKey("key-space", EMPTY_MODIFIERS, false)).toEqual({
      ok: true,
      draft: { kind: "text", label: "Space", text: " ", quick: false },
    });
    expect(resolveCatalogKey("key-space", { shift: false, ctrl: true, alt: false }, true)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Ctrl+Space", tmuxKey: "C-Space", quick: true },
    });
    expect(resolveCatalogKey("key-space", { shift: false, ctrl: false, alt: true }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Alt+Space", tmuxKey: "M-Space", quick: false },
    });
    expect(resolveCatalogKey("key-space", { shift: true, ctrl: false, alt: false }, false).ok).toBe(false);

    expect(resolveCatalogKey("key-tab", { shift: true, ctrl: false, alt: false }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Shift+Tab", tmuxKey: "BTab", quick: false },
    });
    expect(resolveCatalogKey("key-tab", { shift: false, ctrl: false, alt: true }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Alt+Tab", tmuxKey: "M-Tab", quick: false },
    });
    expect(resolveCatalogKey("key-tab", { shift: false, ctrl: true, alt: false }, false).ok).toBe(false);

    expect(resolveCatalogKey("key-enter", { shift: false, ctrl: false, alt: true }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Alt+Enter", tmuxKey: "M-Enter", quick: false },
    });
    expect(resolveCatalogKey("key-enter", { shift: true, ctrl: false, alt: false }, false).ok).toBe(false);
    expect(resolveCatalogKey("key-escape", { shift: false, ctrl: false, alt: true }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Alt+Esc", tmuxKey: "M-Escape", quick: false },
    });
    expect(resolveCatalogKey("key-bspace", { shift: false, ctrl: false, alt: true }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Alt+BS", tmuxKey: "M-BSpace", quick: false },
    });

    expect(resolveCatalogKey("key-up", { shift: true, ctrl: true, alt: true }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Ctrl+Alt+Shift+↑", tmuxKey: "C-M-S-Up", quick: false },
    });
    expect(resolveCatalogKey("key-insert", { shift: true, ctrl: false, alt: false }, false)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Shift+Ins", tmuxKey: "S-IC", quick: false },
    });
    expect(resolveCatalogKey("key-f12", { shift: false, ctrl: true, alt: false }, true)).toEqual({
      ok: true,
      draft: { kind: "key", label: "Ctrl+F12", tmuxKey: "C-F12", quick: true },
    });
  });

  it("preserves leading and trailing spaces for custom strings while rejecting blank strings", () => {
    expect(buildCustomTextDraft("", false)).toBeNull();
    expect(buildCustomTextDraft("   \t ", true)).toBeNull();
    expect(buildCustomTextDraft(" git status ", false)).toEqual({
      kind: "text",
      label: " git status ",
      text: " git status ",
      quick: false,
    });
  });
});

describe("parseKeypadLayouts, loadKeypadLayouts, and saveKeypadLayouts", () => {
  it("round-trips valid layouts including Space and strings with surrounding whitespace", () => {
    const storage = createMemoryStorage();
    const customLayouts: KeypadLayout[] = [
      {
        id: "layout-1",
        label: "Custom",
        items: [
          { id: "k1", kind: "text", label: "Space", text: " ", quick: false },
          { id: "k2", kind: "text", label: "git ", text: "git ", quick: false },
          { id: "k3", kind: "text", label: " -n ", text: " -n ", quick: true },
          { id: "k4", kind: "key", label: "Ctrl+B", tmuxKey: "C-b", quick: false },
        ],
      },
    ];

    expect(saveKeypadLayouts(customLayouts, storage)).toBe(true);
    expect(storage.dump()[KEYPAD_PRESETS_STORAGE_KEY]).toBe(JSON.stringify(customLayouts));
    expect(loadKeypadLayouts(storage)).toEqual(customLayouts);
  });

  it.each(["  ", "\t", "\n", " \t "])(
    "rejects stored whitespace-only text %j other than catalog Space without overwriting storage",
    (whitespaceText) => {
      const raw = JSON.stringify([
        {
          id: "l1",
          label: "BadSpace",
          items: [{ id: "k1", kind: "text", label: "Blank", text: whitespaceText, quick: false }],
        },
      ]);
      const storage = createMemoryStorage({ [KEYPAD_PRESETS_STORAGE_KEY]: raw });

      expect(parseKeypadLayouts(raw)).toBeNull();
      expect(loadKeypadLayouts(storage)).toEqual(createDefaultKeypadLayouts());
      expect(storage.dump()[KEYPAD_PRESETS_STORAGE_KEY]).toBe(raw);
    }
  );

  it("rejects malformed payloads and falls back to defaults without overwriting storage", () => {
    const corrupted = "{not-valid-json";
    const storage = createMemoryStorage({ [KEYPAD_PRESETS_STORAGE_KEY]: corrupted });

    expect(loadKeypadLayouts(storage)).toEqual(createDefaultKeypadLayouts());
    expect(storage.dump()[KEYPAD_PRESETS_STORAGE_KEY]).toBe(corrupted);

    expect(parseKeypadLayouts(null)).toBeNull();
    expect(parseKeypadLayouts(JSON.stringify({ id: "bad" }))).toBeNull();
    expect(
      parseKeypadLayouts(
        JSON.stringify([
          { id: "dup", label: "A", items: [] },
          { id: "dup", label: "B", items: [] },
        ])
      )
    ).toBeNull();
    expect(
      parseKeypadLayouts(
        JSON.stringify([
          {
            id: "l1",
            label: "A",
            items: [{ id: "k1", kind: "key", label: "Bad", tmuxKey: "C-b extra", quick: true }],
          },
        ])
      )
    ).toBeNull();
    expect(
      parseKeypadLayouts(
        JSON.stringify([
          {
            id: "l1",
            label: "A",
            items: [{ id: "k1", kind: "text", label: "Empty", text: "", quick: true }],
          },
        ])
      )
    ).toBeNull();
  });

  it("handles null or throwing storage gracefully", () => {
    const defaults = createDefaultKeypadLayouts();
    const brokenStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };

    expect(loadKeypadLayouts(null)).toEqual(defaults);
    expect(loadKeypadLayouts(brokenStorage)).toEqual(defaults);
    expect(saveKeypadLayouts(defaults, null)).toBe(false);
    expect(saveKeypadLayouts(defaults, brokenStorage)).toBe(false);
  });

  it("handles a throwing window.localStorage getter on both load and save", () => {
    const defaults = createDefaultKeypadLayouts();
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, "localStorage");

    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Storage access is denied", "SecurityError");
      },
    });

    try {
      expect(loadKeypadLayouts()).toEqual(defaults);
      expect(saveKeypadLayouts(defaults)).toBe(false);
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(window, "localStorage", originalDescriptor);
      }
    }
  });

  it("restores every registerable catalog and modifier combination after save and load", () => {
    const modifierCombos: KeyModifiers[] = [
      { shift: false, ctrl: false, alt: false },
      { shift: true, ctrl: false, alt: false },
      { shift: false, ctrl: true, alt: false },
      { shift: false, ctrl: false, alt: true },
      { shift: true, ctrl: true, alt: false },
      { shift: true, ctrl: false, alt: true },
      { shift: false, ctrl: true, alt: true },
      { shift: true, ctrl: true, alt: true },
    ];

    const items: KeypadItem[] = [];
    let index = 0;
    for (const entry of KEY_CATALOG) {
      for (const modifiers of modifierCombos) {
        const resolved = resolveCatalogKey(entry, modifiers, index % 2 === 0);
        if (!resolved.ok) continue;
        index += 1;
        items.push(
          resolved.draft.kind === "text"
            ? {
                id: `item-${index}`,
                kind: "text",
                label: resolved.draft.label,
                text: resolved.draft.text,
                quick: resolved.draft.quick,
              }
            : {
                id: `item-${index}`,
                kind: "key",
                label: resolved.draft.label,
                tmuxKey: resolved.draft.tmuxKey,
                quick: resolved.draft.quick,
              }
        );
      }
    }

    expect(items.length).toBeGreaterThan(0);
    const storage = createMemoryStorage();
    const layouts: KeypadLayout[] = [{ id: "all-valid", label: "All", items }];

    expect(saveKeypadLayouts(layouts, storage)).toBe(true);
    expect(loadKeypadLayouts(storage)).toEqual(layouts);
  });

  it.each([
    "UnknownKey",
    "-l",
    "-n",
    "C-1",
    "C-;",
    "C-S-b",
    "S-Tab",
    "S-Enter",
    "C-Tab",
    "C-b extra",
  ])("rejects unsupported stored tmuxKey %s and falls back without overwriting storage", (invalidKey) => {
    const raw = JSON.stringify([
      {
        id: "l1",
        label: "Bad",
        items: [{ id: "k1", kind: "key", label: "Invalid", tmuxKey: invalidKey, quick: true }],
      },
    ]);
    const storage = createMemoryStorage({ [KEYPAD_PRESETS_STORAGE_KEY]: raw });

    expect(parseKeypadLayouts(raw)).toBeNull();
    expect(loadKeypadLayouts(storage)).toEqual(createDefaultKeypadLayouts());
    expect(storage.dump()[KEYPAD_PRESETS_STORAGE_KEY]).toBe(raw);
  });
});

describe("layout and item mutations", () => {
  const sampleLayouts: KeypadLayout[] = [
    {
      id: "l1",
      label: "First",
      items: [
        { id: "k1", kind: "key", label: "↑", tmuxKey: "Up", quick: false },
        { id: "k2", kind: "text", label: "OK", text: "OK", quick: true },
        { id: "k3", kind: "key", label: "Enter", tmuxKey: "Enter", quick: true },
      ],
    },
    {
      id: "l2",
      label: "Second",
      items: [],
    },
  ];

  it("adds and deletes layouts", () => {
    expect(addKeypadLayout(sampleLayouts, "   ")).toBeNull();
    const added = addKeypadLayout(sampleLayouts, "  tmux  ");
    expect(added?.layouts).toHaveLength(3);
    expect(added?.layouts[2]?.label).toBe("tmux");

    const deletedFirst = deleteKeypadLayout(sampleLayouts, "l1");
    expect(deletedFirst.layouts.map((l) => l.id)).toEqual(["l2"]);
    expect(deletedFirst.nextActiveLayoutId).toBe("l2");

    const deletedLast = deleteKeypadLayout(sampleLayouts, "l2");
    expect(deletedLast.layouts.map((l) => l.id)).toEqual(["l1"]);
    expect(deletedLast.nextActiveLayoutId).toBe("l1");
  });

  it("adds, deletes, moves, and toggles quick on items", () => {
    const added = addItemToKeypadLayout(sampleLayouts, "l2", {
      kind: "key",
      label: "Ctrl+B",
      tmuxKey: "C-b",
      quick: false,
    });
    expect(added?.[1]?.items).toHaveLength(1);
    expect(added?.[1]?.items[0]?.label).toBe("Ctrl+B");

    const moved = moveItemInKeypadLayout(sampleLayouts, "l1", "k2", "up");
    expect(moved[0]?.items.map((i) => i.id)).toEqual(["k2", "k1", "k3"]);

    const toggled = toggleItemQuickInKeypadLayout(sampleLayouts, "l1", "k1");
    expect(toggled[0]?.items[0]?.quick).toBe(true);

    const deleted = deleteItemFromKeypadLayout(sampleLayouts, "l1", "k2");
    expect(deleted[0]?.items.map((i) => i.id)).toEqual(["k1", "k3"]);
  });
});
