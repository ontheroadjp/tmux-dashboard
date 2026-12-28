export type KeypadItemBase = {
  id: string;
  label: string;
  quick: boolean;
};

export type KeypadTextItem = KeypadItemBase & {
  kind: "text";
  text: string;
};

export type KeypadKeyItem = KeypadItemBase & {
  kind: "key";
  tmuxKey: string;
};

export type KeypadItem = KeypadTextItem | KeypadKeyItem;

export type KeypadItemDraft =
  | { kind: "text"; label: string; text: string; quick: boolean }
  | { kind: "key"; label: string; tmuxKey: string; quick: boolean };

export type KeypadLayout = {
  id: string;
  label: string;
  items: KeypadItem[];
};

export type KeyModifiers = {
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
};

export type MoveDirection = "up" | "down";

export type KeyCatalogCategory = "special" | "letter" | "char";

type KeyModifierPolicy =
  | "letter"
  | "char"
  | "space"
  | "tab"
  | "alt-only-special"
  | "full-mod-special";

export type KeyCatalogEntry = {
  id: string;
  category: KeyCatalogCategory;
  label: string;
  tmuxBase: string;
  policy: KeyModifierPolicy;
};

export type KeyCatalogResolution =
  | { ok: true; draft: KeypadItemDraft }
  | { ok: false; reason: string };

export const KEYPAD_PRESETS_STORAGE_KEY = "tmux-dashboard.keypad-presets.v1";
const SPACE_TEXT = " ";

export const EMPTY_MODIFIERS: KeyModifiers = {
  shift: false,
  ctrl: false,
  alt: false,
};

const SPECIAL_CATALOG_ENTRIES: readonly KeyCatalogEntry[] = [
  { id: "key-up", category: "special", label: "↑", tmuxBase: "Up", policy: "full-mod-special" },
  { id: "key-down", category: "special", label: "↓", tmuxBase: "Down", policy: "full-mod-special" },
  { id: "key-left", category: "special", label: "←", tmuxBase: "Left", policy: "full-mod-special" },
  { id: "key-right", category: "special", label: "→", tmuxBase: "Right", policy: "full-mod-special" },
  { id: "key-enter", category: "special", label: "Enter", tmuxBase: "Enter", policy: "alt-only-special" },
  { id: "key-tab", category: "special", label: "Tab", tmuxBase: "Tab", policy: "tab" },
  { id: "key-escape", category: "special", label: "Esc", tmuxBase: "Escape", policy: "alt-only-special" },
  { id: "key-bspace", category: "special", label: "BS", tmuxBase: "BSpace", policy: "alt-only-special" },
  { id: "key-delete", category: "special", label: "Del", tmuxBase: "DC", policy: "full-mod-special" },
  { id: "key-insert", category: "special", label: "Ins", tmuxBase: "IC", policy: "full-mod-special" },
  { id: "key-space", category: "special", label: "Space", tmuxBase: "Space", policy: "space" },
  { id: "key-home", category: "special", label: "Home", tmuxBase: "Home", policy: "full-mod-special" },
  { id: "key-end", category: "special", label: "End", tmuxBase: "End", policy: "full-mod-special" },
  { id: "key-ppage", category: "special", label: "PgUp", tmuxBase: "PPage", policy: "full-mod-special" },
  { id: "key-npage", category: "special", label: "PgDn", tmuxBase: "NPage", policy: "full-mod-special" },
  ...Array.from({ length: 12 }, (_, index): KeyCatalogEntry => {
    const fn = `F${index + 1}`;
    return {
      id: `key-f${index + 1}`,
      category: "special",
      label: fn,
      tmuxBase: fn,
      policy: "full-mod-special",
    };
  }),
];

const LETTER_CATALOG_ENTRIES: readonly KeyCatalogEntry[] = Array.from(
  { length: 26 },
  (_, index): KeyCatalogEntry => {
    const lower = String.fromCharCode(97 + index);
    return {
      id: `letter-${lower}`,
      category: "letter",
      label: lower,
      tmuxBase: lower,
      policy: "letter",
    };
  }
);

const DIGIT_CHARS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

const SYMBOL_CHARS = [
  "-", "_", "/", "\\", ".", ",", ":", ";",
  "!", "?", "@", "#", "$", "%", "^", "&",
  "*", "(", ")", "[", "]", "{", "}", "<",
  ">", "=", "+", "|", "~", "`", "'", "\"",
] as const;

const CHAR_CATALOG_ENTRIES: readonly KeyCatalogEntry[] = [...DIGIT_CHARS, ...SYMBOL_CHARS].map(
  (ch, index): KeyCatalogEntry => ({
    id: `char-${index}`,
    category: "char",
    label: ch,
    tmuxBase: ch,
    policy: "char",
  })
);

export const KEY_CATALOG: readonly KeyCatalogEntry[] = [
  ...SPECIAL_CATALOG_ENTRIES,
  ...LETTER_CATALOG_ENTRIES,
  ...CHAR_CATALOG_ENTRIES,
];

const KEY_CATALOG_BY_ID = new Map<string, KeyCatalogEntry>(
  KEY_CATALOG.map((entry) => [entry.id, entry])
);

export function getKeyCatalogByCategory(category: KeyCatalogCategory): readonly KeyCatalogEntry[] {
  return KEY_CATALOG.filter((entry) => entry.category === category);
}

export function createDefaultKeypadLayouts(): KeypadLayout[] {
  return [
    {
      id: "basic",
      label: "基本",
      items: [
        { id: "basic-up", kind: "key", label: "↑", tmuxKey: "Up", quick: false },
        { id: "basic-down", kind: "key", label: "↓", tmuxKey: "Down", quick: false },
        { id: "basic-enter", kind: "key", label: "Enter", tmuxKey: "Enter", quick: true },
        { id: "basic-1", kind: "text", label: "1", text: "1", quick: true },
        { id: "basic-2", kind: "text", label: "2", text: "2", quick: true },
        { id: "basic-3", kind: "text", label: "3", text: "3", quick: true },
        { id: "basic-ok", kind: "text", label: "OK", text: "OK", quick: true },
        { id: "basic-yes", kind: "text", label: "Yes", text: "Yes", quick: true },
      ],
    },
  ];
}

function formatModifiedLabel(baseLabel: string, modifiers: KeyModifiers): string {
  const parts: string[] = [];
  if (modifiers.ctrl) parts.push("Ctrl");
  if (modifiers.alt) parts.push("Alt");
  if (modifiers.shift) parts.push("Shift");
  parts.push(baseLabel);
  return parts.join("+");
}

function formatTmuxModifiedKey(baseKey: string, modifiers: KeyModifiers): string {
  const prefixes: string[] = [];
  if (modifiers.ctrl) prefixes.push("C");
  if (modifiers.alt) prefixes.push("M");
  if (modifiers.shift) prefixes.push("S");
  return prefixes.length > 0 ? `${prefixes.join("-")}-${baseKey}` : baseKey;
}

/**
 * Resolves a catalog key + modifier state into a concrete KeypadItemDraft or a
 * rejection reason when tmux cannot distinguish that combination (#140).
 */
export function resolveCatalogKey(
  entryOrId: KeyCatalogEntry | string,
  modifiers: KeyModifiers,
  quick: boolean
): KeyCatalogResolution {
  const entry = typeof entryOrId === "string" ? KEY_CATALOG_BY_ID.get(entryOrId) : entryOrId;
  if (!entry) {
    return { ok: false, reason: "指定されたキーが見つかりません。" };
  }

  const { shift, ctrl, alt } = modifiers;

  switch (entry.policy) {
    case "letter": {
      const lower = entry.tmuxBase;
      const upper = lower.toUpperCase();
      if (ctrl && shift) {
        return {
          ok: false,
          reason: "Ctrl+Shift+英字は tmux が通常の Ctrl+英字 と区別できないため登録できません。",
        };
      }
      if (!ctrl && !alt) {
        const ch = shift ? upper : lower;
        return {
          ok: true,
          draft: { kind: "text", label: ch, text: ch, quick },
        };
      }
      if (ctrl && alt) {
        return {
          ok: true,
          draft: { kind: "key", label: `Ctrl+Alt+${upper}`, tmuxKey: `C-M-${lower}`, quick },
        };
      }
      if (ctrl) {
        return {
          ok: true,
          draft: { kind: "key", label: `Ctrl+${upper}`, tmuxKey: `C-${lower}`, quick },
        };
      }
      // alt only (with or without shift)
      return {
        ok: true,
        draft: {
          kind: "key",
          label: shift ? `Alt+Shift+${upper}` : `Alt+${upper}`,
          tmuxKey: shift ? `M-${upper}` : `M-${lower}`,
          quick,
        },
      };
    }

    case "char": {
      if (ctrl || shift) {
        return {
          ok: false,
          reason: "数字・記号は修飾なし、または Alt のみ組み合わせられます。",
        };
      }
      if (alt) {
        return {
          ok: true,
          draft: { kind: "key", label: `Alt+${entry.label}`, tmuxKey: `M-${entry.tmuxBase}`, quick },
        };
      }
      return {
        ok: true,
        draft: { kind: "text", label: entry.label, text: entry.tmuxBase, quick },
      };
    }

    case "space": {
      if (shift || (ctrl && alt)) {
        return {
          ok: false,
          reason: "Space は修飾なし、Ctrl、または Alt のみ組み合わせられます。",
        };
      }
      if (ctrl) {
        return {
          ok: true,
          draft: { kind: "key", label: "Ctrl+Space", tmuxKey: "C-Space", quick },
        };
      }
      if (alt) {
        return {
          ok: true,
          draft: { kind: "key", label: "Alt+Space", tmuxKey: "M-Space", quick },
        };
      }
      return {
        ok: true,
        draft: { kind: "text", label: "Space", text: SPACE_TEXT, quick },
      };
    }

    case "tab": {
      if (ctrl || (shift && alt)) {
        return {
          ok: false,
          reason: "Tab は修飾なし、Shift（BTab）、または Alt のみ組み合わせられます。",
        };
      }
      if (shift) {
        // tmux 3.6 sends S-Tab as plain Tab, whereas BTab delivers ESC[Z (#140).
        return {
          ok: true,
          draft: { kind: "key", label: "Shift+Tab", tmuxKey: "BTab", quick },
        };
      }
      if (alt) {
        return {
          ok: true,
          draft: { kind: "key", label: "Alt+Tab", tmuxKey: "M-Tab", quick },
        };
      }
      return {
        ok: true,
        draft: { kind: "key", label: "Tab", tmuxKey: "Tab", quick },
      };
    }

    case "alt-only-special": {
      if (ctrl || shift) {
        return {
          ok: false,
          reason: `${entry.label} は修飾なし、または Alt のみ組み合わせられます。`,
        };
      }
      if (alt) {
        return {
          ok: true,
          draft: {
            kind: "key",
            label: `Alt+${entry.label}`,
            tmuxKey: `M-${entry.tmuxBase}`,
            quick,
          },
        };
      }
      return {
        ok: true,
        draft: { kind: "key", label: entry.label, tmuxKey: entry.tmuxBase, quick },
      };
    }

    case "full-mod-special": {
      return {
        ok: true,
        draft: {
          kind: "key",
          label: formatModifiedLabel(entry.label, modifiers),
          tmuxKey: formatTmuxModifiedKey(entry.tmuxBase, modifiers),
          quick,
        },
      };
    }
  }
}

function isValidCustomText(value: string): boolean {
  return value.trim().length > 0;
}

function isValidStoredKeypadText(value: string): boolean {
  // Reuse the custom text rule while allowing the single-space catalog Space key (#140).
  return value === SPACE_TEXT || isValidCustomText(value);
}

export function buildCustomTextDraft(rawText: string, quick: boolean): KeypadItemDraft | null {
  // Preserve leading and trailing spaces while rejecting empty/whitespace-only strings (#140).
  if (!isValidCustomText(rawText)) return null;
  return {
    kind: "text",
    label: rawText,
    text: rawText,
    quick,
  };
}

const ALL_MODIFIER_COMBINATIONS: readonly KeyModifiers[] = [
  { shift: false, ctrl: false, alt: false },
  { shift: true, ctrl: false, alt: false },
  { shift: false, ctrl: true, alt: false },
  { shift: false, ctrl: false, alt: true },
  { shift: true, ctrl: true, alt: false },
  { shift: true, ctrl: false, alt: true },
  { shift: false, ctrl: true, alt: true },
  { shift: true, ctrl: true, alt: true },
];

function buildValidTmuxKeys(): ReadonlySet<string> {
  // Derive allowed tmux keys from the catalog and resolution rules so storage validation
  // never drifts from what the edit UI can produce (#140).
  const valid = new Set<string>();
  for (const entry of KEY_CATALOG) {
    for (const modifiers of ALL_MODIFIER_COMBINATIONS) {
      const resolved = resolveCatalogKey(entry, modifiers, false);
      if (resolved.ok && resolved.draft.kind === "key") {
        valid.add(resolved.draft.tmuxKey);
      }
    }
  }
  return valid;
}

const VALID_TMUX_KEYS: ReadonlySet<string> = buildValidTmuxKeys();

function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseKeypadItem(value: unknown): KeypadItem | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "string"
    || typeof value.label !== "string"
    || typeof value.quick !== "boolean"
    || (value.kind !== "text" && value.kind !== "key")
  ) {
    return null;
  }

  const id = value.id.trim();
  if (!id || value.label.trim() === "") return null;

  if (value.kind === "text") {
    if (typeof value.text !== "string" || !isValidStoredKeypadText(value.text)) return null;
    return {
      id,
      kind: "text",
      label: value.label,
      text: value.text,
      quick: value.quick,
    };
  }

  if (typeof value.tmuxKey !== "string" || !VALID_TMUX_KEYS.has(value.tmuxKey)) {
    return null;
  }

  return {
    id,
    kind: "key",
    label: value.label.trim(),
    tmuxKey: value.tmuxKey,
    quick: value.quick,
  };
}

function parseKeypadLayout(value: unknown): KeypadLayout | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || typeof value.label !== "string" || !Array.isArray(value.items)) {
    return null;
  }

  const id = value.id.trim();
  const label = value.label.trim();
  if (!id || !label) return null;

  const seenItemIds = new Set<string>();
  const items: KeypadItem[] = [];
  for (const rawItem of value.items) {
    const parsed = parseKeypadItem(rawItem);
    if (!parsed || seenItemIds.has(parsed.id)) return null;
    seenItemIds.add(parsed.id);
    items.push(parsed);
  }

  return { id, label, items };
}

export function parseKeypadLayouts(raw: string | null): KeypadLayout[] | null {
  if (raw === null) return null;

  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!Array.isArray(decoded)) return null;

  const seenLayoutIds = new Set<string>();
  const layouts: KeypadLayout[] = [];
  for (const rawLayout of decoded) {
    const parsed = parseKeypadLayout(rawLayout);
    if (!parsed || seenLayoutIds.has(parsed.id)) return null;
    seenLayoutIds.add(parsed.id);
    layouts.push(parsed);
  }

  return layouts;
}

export function loadKeypadLayouts(storage?: Pick<Storage, "getItem"> | null): KeypadLayout[] {
  try {
    const target = storage === undefined
      ? (typeof window !== "undefined" ? window.localStorage : null)
      : storage;
    if (!target) {
      return createDefaultKeypadLayouts();
    }

    const parsed = parseKeypadLayouts(target.getItem(KEYPAD_PRESETS_STORAGE_KEY));
    return parsed ?? createDefaultKeypadLayouts();
  } catch {
    return createDefaultKeypadLayouts();
  }
}

export function saveKeypadLayouts(
  layouts: readonly KeypadLayout[],
  storage?: Pick<Storage, "setItem"> | null
): boolean {
  try {
    const target = storage === undefined
      ? (typeof window !== "undefined" ? window.localStorage : null)
      : storage;
    if (!target) {
      return false;
    }

    target.setItem(KEYPAD_PRESETS_STORAGE_KEY, JSON.stringify(layouts));
    return true;
  } catch {
    return false;
  }
}

export function addKeypadLayout(
  layouts: readonly KeypadLayout[],
  label: string
): { layouts: KeypadLayout[]; createdLayoutId: string } | null {
  const normalizedLabel = label.trim();
  if (!normalizedLabel) return null;

  const createdLayoutId = generateId("layout");
  const nextLayout: KeypadLayout = {
    id: createdLayoutId,
    label: normalizedLabel,
    items: [],
  };

  return {
    layouts: [...layouts, nextLayout],
    createdLayoutId,
  };
}

export function deleteKeypadLayout(
  layouts: readonly KeypadLayout[],
  layoutId: string
): { layouts: KeypadLayout[]; nextActiveLayoutId: string } {
  const targetIndex = layouts.findIndex((layout) => layout.id === layoutId);
  if (targetIndex === -1) {
    return {
      layouts: [...layouts],
      nextActiveLayoutId: layouts[0]?.id ?? "",
    };
  }

  const nextLayouts = layouts.filter((layout) => layout.id !== layoutId);
  const nextActiveLayout = nextLayouts[targetIndex] ?? nextLayouts[targetIndex - 1] ?? null;

  return {
    layouts: nextLayouts,
    nextActiveLayoutId: nextActiveLayout?.id ?? "",
  };
}

export function addItemToKeypadLayout(
  layouts: readonly KeypadLayout[],
  layoutId: string,
  draft: KeypadItemDraft
): KeypadLayout[] | null {
  const targetExists = layouts.some((layout) => layout.id === layoutId);
  if (!targetExists) return null;

  const nextItem: KeypadItem =
    draft.kind === "text"
      ? {
          id: generateId("key"),
          kind: "text",
          label: draft.label,
          text: draft.text,
          quick: draft.quick,
        }
      : {
          id: generateId("key"),
          kind: "key",
          label: draft.label,
          tmuxKey: draft.tmuxKey,
          quick: draft.quick,
        };

  return layouts.map((layout) =>
    layout.id === layoutId
      ? { ...layout, items: [...layout.items, nextItem] }
      : layout
  );
}

export function deleteItemFromKeypadLayout(
  layouts: readonly KeypadLayout[],
  layoutId: string,
  itemId: string
): KeypadLayout[] {
  return layouts.map((layout) =>
    layout.id === layoutId
      ? { ...layout, items: layout.items.filter((item) => item.id !== itemId) }
      : layout
  );
}

export function moveItemInKeypadLayout(
  layouts: readonly KeypadLayout[],
  layoutId: string,
  itemId: string,
  direction: MoveDirection
): KeypadLayout[] {
  return layouts.map((layout) => {
    if (layout.id !== layoutId) return layout;

    const currentIndex = layout.items.findIndex((item) => item.id === itemId);
    if (currentIndex === -1) return layout;

    const targetIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= layout.items.length) return layout;

    const nextItems = [...layout.items];
    const currentItem = nextItems[currentIndex];
    const targetItem = nextItems[targetIndex];
    if (!currentItem || !targetItem) return layout;

    nextItems[currentIndex] = targetItem;
    nextItems[targetIndex] = currentItem;

    return {
      ...layout,
      items: nextItems,
    };
  });
}

export function toggleItemQuickInKeypadLayout(
  layouts: readonly KeypadLayout[],
  layoutId: string,
  itemId: string
): KeypadLayout[] {
  return layouts.map((layout) =>
    layout.id === layoutId
      ? {
          ...layout,
          items: layout.items.map((item) =>
            item.id === itemId ? { ...item, quick: !item.quick } : item
          ),
        }
      : layout
  );
}
