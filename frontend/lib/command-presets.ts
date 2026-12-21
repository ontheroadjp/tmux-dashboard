export type CommandItem = {
  id: string;
  text: string;
};

export type CommandTab = {
  id: string;
  label: string;
  commands: CommandItem[];
};

export type MoveDirection = "up" | "down";

export const COMMAND_PRESETS_STORAGE_KEY = "tmux-dashboard.command-presets.v1";

export function createDefaultCommandTabs(): CommandTab[] {
  return [
    {
      id: "ai",
      label: "AIエージェント",
      commands: [
        { id: "ai-1", text: "/clear" },
        { id: "ai-2", text: "/compact" },
        { id: "ai-3", text: "/exit" },
        { id: "ai-4", text: "/btw" },
        { id: "ai-5", text: "/help" },
        { id: "ai-6", text: "/status" },
        { id: "ai-7", text: "/model" },
        { id: "ai-8", text: "/new" },
        { id: "ai-9", text: "/resume" },
      ],
    },
    {
      id: "zsh",
      label: "zsh",
      commands: [
        { id: "zsh-1", text: "ls" },
        { id: "zsh-2", text: "cd" },
        { id: "zsh-3", text: "pwd" },
      ],
    },
  ];
}

function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseCommandItem(value: unknown): CommandItem | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || typeof value.text !== "string") return null;

  const id = value.id.trim();
  const text = value.text.trim();
  if (!id || !text) return null;

  return { id, text };
}

function parseCommandTab(value: unknown): CommandTab | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || typeof value.label !== "string" || !Array.isArray(value.commands)) {
    return null;
  }

  const id = value.id.trim();
  const label = value.label.trim();
  if (!id || !label) return null;

  const seenCommandIds = new Set<string>();
  const commands: CommandItem[] = [];
  for (const rawCommand of value.commands) {
    const parsed = parseCommandItem(rawCommand);
    if (!parsed || seenCommandIds.has(parsed.id)) return null;
    seenCommandIds.add(parsed.id);
    commands.push(parsed);
  }

  return { id, label, commands };
}

export function parseCommandTabs(raw: string | null): CommandTab[] | null {
  if (raw === null) return null;

  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!Array.isArray(decoded)) return null;

  const seenTabIds = new Set<string>();
  const tabs: CommandTab[] = [];
  for (const rawTab of decoded) {
    const parsed = parseCommandTab(rawTab);
    if (!parsed || seenTabIds.has(parsed.id)) return null;
    seenTabIds.add(parsed.id);
    tabs.push(parsed);
  }

  return tabs;
}

export function loadCommandTabs(storage?: Pick<Storage, "getItem"> | null): CommandTab[] {
  const target = storage === undefined
    ? (typeof window !== "undefined" ? window.localStorage : null)
    : storage;
  if (!target) {
    return createDefaultCommandTabs();
  }

  try {
    const parsed = parseCommandTabs(target.getItem(COMMAND_PRESETS_STORAGE_KEY));
    return parsed ?? createDefaultCommandTabs();
  } catch {
    return createDefaultCommandTabs();
  }
}

export function saveCommandTabs(
  tabs: readonly CommandTab[],
  storage?: Pick<Storage, "setItem"> | null
): boolean {
  const target = storage === undefined
    ? (typeof window !== "undefined" ? window.localStorage : null)
    : storage;
  if (!target) {
    return false;
  }

  try {
    target.setItem(COMMAND_PRESETS_STORAGE_KEY, JSON.stringify(tabs));
    return true;
  } catch {
    return false;
  }
}

export function addCommandTab(
  tabs: readonly CommandTab[],
  label: string
): { tabs: CommandTab[]; createdTabId: string } | null {
  const normalizedLabel = label.trim();
  if (!normalizedLabel) return null;

  const createdTabId = generateId("tab");
  const nextTab: CommandTab = {
    id: createdTabId,
    label: normalizedLabel,
    commands: [],
  };

  return {
    tabs: [...tabs, nextTab],
    createdTabId,
  };
}

export function deleteCommandTab(
  tabs: readonly CommandTab[],
  tabId: string
): { tabs: CommandTab[]; nextActiveTabId: string } {
  const targetIndex = tabs.findIndex((tab) => tab.id === tabId);
  if (targetIndex === -1) {
    return {
      tabs: [...tabs],
      nextActiveTabId: tabs[0]?.id ?? "",
    };
  }

  const nextTabs = tabs.filter((tab) => tab.id !== tabId);
  const nextActiveTab = nextTabs[targetIndex] ?? nextTabs[targetIndex - 1] ?? null;

  return {
    tabs: nextTabs,
    nextActiveTabId: nextActiveTab?.id ?? "",
  };
}

export function addCommandToTab(
  tabs: readonly CommandTab[],
  tabId: string,
  commandText: string
): CommandTab[] | null {
  const normalizedText = commandText.trim();
  if (!normalizedText) return null;

  const targetExists = tabs.some((tab) => tab.id === tabId);
  if (!targetExists) return null;

  const nextCommand: CommandItem = {
    id: generateId("cmd"),
    text: normalizedText,
  };

  return tabs.map((tab) =>
    tab.id === tabId
      ? { ...tab, commands: [...tab.commands, nextCommand] }
      : tab
  );
}

export function deleteCommandFromTab(
  tabs: readonly CommandTab[],
  tabId: string,
  commandId: string
): CommandTab[] {
  return tabs.map((tab) =>
    tab.id === tabId
      ? { ...tab, commands: tab.commands.filter((command) => command.id !== commandId) }
      : tab
  );
}

export function moveCommandInTab(
  tabs: readonly CommandTab[],
  tabId: string,
  commandId: string,
  direction: MoveDirection
): CommandTab[] {
  return tabs.map((tab) => {
    if (tab.id !== tabId) return tab;

    const currentIndex = tab.commands.findIndex((command) => command.id === commandId);
    if (currentIndex === -1) return tab;

    const targetIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= tab.commands.length) return tab;

    const nextCommands = [...tab.commands];
    const currentItem = nextCommands[currentIndex];
    const targetItem = nextCommands[targetIndex];
    if (!currentItem || !targetItem) return tab;

    nextCommands[currentIndex] = targetItem;
    nextCommands[targetIndex] = currentItem;

    return {
      ...tab,
      commands: nextCommands,
    };
  });
}
