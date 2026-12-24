export const PINNED_PANES_STORAGE_KEY = "tmux-dashboard.pinned-panes.v1";

// sessionName and title are kept only to label a pin whose pane can no longer be found.
export type PinnedPane = {
  paneId: string;
  pid: string;
  sessionName: string;
  title: string;
};

type PaneIdentity = Pick<PinnedPane, "paneId" | "pid">;

// tmux reuses pane IDs after a server restart, so an ID alone could point at an unrelated pane (#118).
function isSamePane(a: PaneIdentity, b: PaneIdentity): boolean {
  return a.paneId === b.paneId && a.pid === b.pid;
}

function isPinnedPane(value: unknown): value is PinnedPane {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.paneId === "string" &&
    entry.paneId !== "" &&
    typeof entry.pid === "string" &&
    typeof entry.sessionName === "string" &&
    typeof entry.title === "string"
  );
}

export function parsePinnedPanes(raw: string | null): PinnedPane[] | null {
  if (raw === null) {
    return null;
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    // Corrupted storage is treated as having no pins.
    return null;
  }

  if (!Array.isArray(decoded) || !decoded.every(isPinnedPane)) {
    return null;
  }

  const pins: PinnedPane[] = [];
  for (const { paneId, pid, sessionName, title } of decoded) {
    if (!isPanePinned(pins, { paneId, pid })) {
      pins.push({ paneId, pid, sessionName, title });
    }
  }
  return pins;
}

export function loadPinnedPanes(storage?: Pick<Storage, "getItem"> | null): PinnedPane[] {
  try {
    const target =
      storage === undefined
        ? typeof window !== "undefined"
          ? window.localStorage
          : null
        : storage;
    return parsePinnedPanes(target?.getItem(PINNED_PANES_STORAGE_KEY) ?? null) ?? [];
  } catch {
    // Storage can be blocked by the browser; the sidebar must still work without pins.
    return [];
  }
}

export function savePinnedPanes(
  pins: readonly PinnedPane[],
  storage?: Pick<Storage, "setItem"> | null
): boolean {
  try {
    const target =
      storage === undefined
        ? typeof window !== "undefined"
          ? window.localStorage
          : null
        : storage;
    if (!target) {
      return false;
    }
    target.setItem(PINNED_PANES_STORAGE_KEY, JSON.stringify(pins));
    return true;
  } catch {
    // The caller reports the failure from the return value.
    return false;
  }
}

export function isPanePinned(pins: readonly PinnedPane[], pane: PaneIdentity): boolean {
  return pins.some((pin) => isSamePane(pin, pane));
}

export function togglePinnedPane(pins: readonly PinnedPane[], pane: PinnedPane): PinnedPane[] {
  return isPanePinned(pins, pane)
    ? pins.filter((pin) => !isSamePane(pin, pane))
    : [...pins, pane];
}
