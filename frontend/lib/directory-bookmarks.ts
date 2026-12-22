export const DIRECTORY_BOOKMARKS_STORAGE_KEY = "tmux-dashboard.directory-bookmarks.v1";

export function normalizeBookmarkPath(rawPath: string): string | null {
  if (/[\0\r\n]/.test(rawPath)) {
    return null;
  }
  const trimmed = rawPath.trim();
  if (!trimmed || !trimmed.startsWith("/")) {
    return null;
  }

  const collapsed = trimmed.replace(/\/+/g, "/");
  if (collapsed.length > 1 && collapsed.endsWith("/")) {
    return collapsed.slice(0, -1);
  }
  return collapsed;
}

export function parseDirectoryBookmarks(raw: string | null): string[] | null {
  if (raw === null) {
    return null;
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!Array.isArray(decoded)) {
    return null;
  }

  const seen = new Set<string>();
  const bookmarks: string[] = [];
  for (const entry of decoded) {
    if (typeof entry !== "string") {
      return null;
    }
    const normalized = normalizeBookmarkPath(entry);
    if (normalized === null) {
      return null;
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      bookmarks.push(normalized);
    }
  }

  return bookmarks;
}

export function loadDirectoryBookmarks(storage?: Pick<Storage, "getItem"> | null): string[] {
  const target =
    storage === undefined
      ? typeof window !== "undefined"
        ? window.localStorage
        : null
      : storage;
  if (!target) {
    return [];
  }

  try {
    return parseDirectoryBookmarks(target.getItem(DIRECTORY_BOOKMARKS_STORAGE_KEY)) ?? [];
  } catch {
    return [];
  }
}

export function saveDirectoryBookmarks(
  bookmarks: readonly string[],
  storage?: Pick<Storage, "setItem"> | null
): boolean {
  const target =
    storage === undefined
      ? typeof window !== "undefined"
        ? window.localStorage
        : null
      : storage;
  if (!target) {
    return false;
  }

  try {
    target.setItem(DIRECTORY_BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
    return true;
  } catch {
    return false;
  }
}

export function hasDirectoryBookmark(bookmarks: readonly string[], rawPath: string): boolean {
  const normalized = normalizeBookmarkPath(rawPath);
  if (normalized === null) {
    return false;
  }
  return bookmarks.some((entry) => normalizeBookmarkPath(entry) === normalized);
}

export function addDirectoryBookmark(bookmarks: readonly string[], rawPath: string): string[] {
  const normalized = normalizeBookmarkPath(rawPath);
  if (normalized === null) {
    return [...bookmarks];
  }
  if (hasDirectoryBookmark(bookmarks, normalized)) {
    return [...bookmarks];
  }
  return [...bookmarks, normalized];
}

export function removeDirectoryBookmark(bookmarks: readonly string[], rawPath: string): string[] {
  const normalized = normalizeBookmarkPath(rawPath);
  if (normalized === null) {
    return [...bookmarks];
  }
  return bookmarks.filter((entry) => normalizeBookmarkPath(entry) !== normalized);
}

export function toggleDirectoryBookmark(bookmarks: readonly string[], rawPath: string): string[] {
  const normalized = normalizeBookmarkPath(rawPath);
  if (normalized === null) {
    return [...bookmarks];
  }
  return hasDirectoryBookmark(bookmarks, normalized)
    ? removeDirectoryBookmark(bookmarks, normalized)
    : addDirectoryBookmark(bookmarks, normalized);
}
