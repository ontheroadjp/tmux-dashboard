import { describe, expect, it } from "vitest";
import {
  addDirectoryBookmark,
  DIRECTORY_BOOKMARKS_STORAGE_KEY,
  hasDirectoryBookmark,
  loadDirectoryBookmarks,
  normalizeBookmarkPath,
  parseDirectoryBookmarks,
  removeDirectoryBookmark,
  saveDirectoryBookmarks,
  toggleDirectoryBookmark,
} from "./directory-bookmarks";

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

describe("normalizeBookmarkPath", () => {
  it("normalizes valid absolute POSIX paths", () => {
    expect(normalizeBookmarkPath("/")).toBe("/");
    expect(normalizeBookmarkPath("///")).toBe("/");
    expect(normalizeBookmarkPath(" /workspace/team/repo/ ")).toBe("/workspace/team/repo");
    expect(normalizeBookmarkPath("/workspace//team///repo/")).toBe("/workspace/team/repo");
  });

  it("rejects empty, relative, or control-character paths", () => {
    expect(normalizeBookmarkPath("")).toBeNull();
    expect(normalizeBookmarkPath("   ")).toBeNull();
    expect(normalizeBookmarkPath("workspace/repo")).toBeNull();
    expect(normalizeBookmarkPath("./repo")).toBeNull();
    expect(normalizeBookmarkPath("/workspace/repo\n")).toBeNull();
    expect(normalizeBookmarkPath("/workspace/re\0po")).toBeNull();
  });
});

describe("parseDirectoryBookmarks", () => {
  it("parses valid JSON, normalizes paths, and deduplicates preserving order", () => {
    const raw = JSON.stringify([
      " /workspace/app/ ",
      "/workspace//app",
      "/",
      "///",
      "/tmp/work/",
    ]);

    expect(parseDirectoryBookmarks(raw)).toEqual(["/workspace/app", "/", "/tmp/work"]);
  });

  it("returns null for null, invalid JSON, non-arrays, or invalid entries", () => {
    expect(parseDirectoryBookmarks(null)).toBeNull();
    expect(parseDirectoryBookmarks("{bad json")).toBeNull();
    expect(parseDirectoryBookmarks(JSON.stringify({ path: "/workspace" }))).toBeNull();
    expect(parseDirectoryBookmarks(JSON.stringify([123]))).toBeNull();
    expect(parseDirectoryBookmarks(JSON.stringify(["/ok", "relative/path"]))).toBeNull();
    expect(parseDirectoryBookmarks(JSON.stringify(["/ok", "   "]))).toBeNull();
  });
});

describe("loadDirectoryBookmarks and saveDirectoryBookmarks", () => {
  it("saves and reloads bookmarks via storage", () => {
    const storage = createMemoryStorage();
    const bookmarks = ["/workspace/team/repo", "/tmp"];

    expect(saveDirectoryBookmarks(bookmarks, storage)).toBe(true);
    expect(storage.dump()[DIRECTORY_BOOKMARKS_STORAGE_KEY]).toBe(JSON.stringify(bookmarks));
    expect(loadDirectoryBookmarks(storage)).toEqual(bookmarks);
  });

  it("falls back to empty list when storage is null, corrupted, or throws", () => {
    const brokenStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };

    expect(loadDirectoryBookmarks(null)).toEqual([]);
    expect(
      loadDirectoryBookmarks(createMemoryStorage({ [DIRECTORY_BOOKMARKS_STORAGE_KEY]: "not-json" }))
    ).toEqual([]);
    expect(
      loadDirectoryBookmarks(
        createMemoryStorage({ [DIRECTORY_BOOKMARKS_STORAGE_KEY]: JSON.stringify(["relative"]) })
      )
    ).toEqual([]);
    expect(loadDirectoryBookmarks(brokenStorage)).toEqual([]);
    expect(saveDirectoryBookmarks(["/workspace"], null)).toBe(false);
    expect(saveDirectoryBookmarks(["/workspace"], brokenStorage)).toBe(false);
  });
});

describe("bookmark mutations", () => {
  it("adds, deduplicates by normalized path, checks membership, removes, and toggles", () => {
    const initial = ["/workspace/app"];

    expect(hasDirectoryBookmark(initial, "/workspace/app/")).toBe(true);
    expect(hasDirectoryBookmark(initial, "/workspace/other")).toBe(false);
    expect(hasDirectoryBookmark(initial, "relative")).toBe(false);

    // Deduplicate normalized equivalent
    const deduped = addDirectoryBookmark(initial, "/workspace//app/");
    expect(deduped).toEqual(["/workspace/app"]);
    expect(deduped).not.toBe(initial);

    // Add new normalized path
    const added = addDirectoryBookmark(initial, " /tmp/work/ ");
    expect(added).toEqual(["/workspace/app", "/tmp/work"]);
    expect(initial).toEqual(["/workspace/app"]);

    // Reject invalid path without throwing
    expect(addDirectoryBookmark(initial, "relative")).toEqual(["/workspace/app"]);

    // Remove by normalized equivalent
    expect(removeDirectoryBookmark(added, "/tmp//work/")).toEqual(["/workspace/app"]);
    expect(removeDirectoryBookmark(added, "relative")).toEqual(["/workspace/app", "/tmp/work"]);

    // Toggle adds then removes
    const toggledOn = toggleDirectoryBookmark(initial, "/tmp/work/");
    expect(toggledOn).toEqual(["/workspace/app", "/tmp/work"]);
    const toggledOff = toggleDirectoryBookmark(toggledOn, "/tmp//work");
    expect(toggledOff).toEqual(["/workspace/app"]);
  });
});
