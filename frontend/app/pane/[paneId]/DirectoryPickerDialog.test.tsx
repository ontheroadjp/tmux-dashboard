import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { DIRECTORY_BOOKMARKS_STORAGE_KEY } from "../../../lib/directory-bookmarks";
import { DashboardThemeProvider } from "../../_components/DashboardThemeProvider";
import { DirectoryPickerDialog } from "./DirectoryPickerDialog";

function renderDialog(overrides: Partial<Parameters<typeof DirectoryPickerDialog>[0]> = {}) {
  const props: Parameters<typeof DirectoryPickerDialog>[0] = {
    open: true,
    initialPath: "/workspace/team/repo",
    busy: false,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    onUnauthorized: vi.fn(),
    ...overrides,
  };
  return {
    ...render(
      <DashboardThemeProvider>
        <DirectoryPickerDialog {...props} />
      </DashboardThemeProvider>
    ),
    props,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("DirectoryPickerDialog", () => {
  it("loads initialPath, navigates via folder list, parent button, and breadcrumbs, and confirms", async () => {
    const user = userEvent.setup();
    const fetchDirectoriesSpy = vi.spyOn(api, "fetchDirectories").mockImplementation(async (path) => {
      if (path === "/workspace/team/repo") {
        return {
          path: "/workspace/team/repo",
          parent: "/workspace/team",
          directories: [
            { name: "app", path: "/workspace/team/repo/app" },
            { name: "docs", path: "/workspace/team/repo/docs" },
          ],
        };
      }
      if (path === "/workspace/team/repo/app") {
        return {
          path: "/workspace/team/repo/app",
          parent: "/workspace/team/repo",
          directories: [],
        };
      }
      if (path === "/workspace/team") {
        return {
          path: "/workspace/team",
          parent: "/workspace",
          directories: [{ name: "repo", path: "/workspace/team/repo" }],
        };
      }
      if (path === "/") {
        return {
          path: "/",
          parent: null,
          directories: [{ name: "workspace", path: "/workspace" }],
        };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    const onConfirm = vi.fn();
    renderDialog({ onConfirm });

    expect(await screen.findByText("app")).toBeInTheDocument();
    expect(fetchDirectoriesSpy).toHaveBeenCalledWith("/workspace/team/repo", { includeHidden: false });

    // Navigate into subdirectory
    await user.click(screen.getByRole("button", { name: "app" }));
    expect(await screen.findByText("No subdirectories")).toBeInTheDocument();

    // Navigate to parent via parent button
    await user.click(screen.getByRole("button", { name: "Parent directory" }));
    expect(await screen.findByText("docs")).toBeInTheDocument();

    // Navigate via breadcrumb to root "/"
    const breadcrumbs = screen.getByLabelText("Directory path");
    await user.click(within(breadcrumbs).getByRole("button", { name: "/" }));
    expect(await screen.findByText("workspace")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Parent directory" })).toBeDisabled();

    // Confirm at "/"
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onConfirm).toHaveBeenCalledWith("/");
  });

  it("toggles hidden directories via checkbox", async () => {
    const user = userEvent.setup();
    const fetchDirectoriesSpy = vi
      .spyOn(api, "fetchDirectories")
      .mockResolvedValueOnce({
        path: "/workspace/team/repo",
        parent: "/workspace/team",
        directories: [{ name: "src", path: "/workspace/team/repo/src" }],
      })
      .mockResolvedValueOnce({
        path: "/workspace/team/repo",
        parent: "/workspace/team",
        directories: [
          { name: ".git", path: "/workspace/team/repo/.git" },
          { name: "src", path: "/workspace/team/repo/src" },
        ],
      });

    renderDialog();

    expect(await screen.findByText("src")).toBeInTheDocument();
    expect(screen.queryByText(".git")).not.toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Show hidden directories" }));

    expect(await screen.findByText(".git")).toBeInTheDocument();
    expect(fetchDirectoriesSpy).toHaveBeenLastCalledWith("/workspace/team/repo", {
      includeHidden: true,
    });
  });

  it("shows error alert on failure and triggers onUnauthorized on 401", async () => {
    vi.spyOn(api, "fetchDirectories").mockRejectedValueOnce(new Error("permission denied"));

    renderDialog();

    expect(await screen.findByRole("alert")).toHaveTextContent("permission denied");
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();

    vi.restoreAllMocks();
    const onUnauthorized = vi.fn();
    const onClose = vi.fn();
    vi.spyOn(api, "fetchDirectories").mockRejectedValueOnce(new Error("unauthorized"));

    renderDialog({ onUnauthorized, onClose });

    await waitFor(() => {
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("preserves navigated directory and includeHidden across parent re-renders while open", async () => {
    const user = userEvent.setup();
    const fetchDirectoriesSpy = vi.spyOn(api, "fetchDirectories").mockImplementation(async (path, options) => {
      if (path === "/workspace/team/repo" && !options?.includeHidden) {
        return {
          path: "/workspace/team/repo",
          parent: "/workspace/team",
          directories: [{ name: "app", path: "/workspace/team/repo/app" }],
        };
      }
      if (path === "/workspace/team/repo/app" && !options?.includeHidden) {
        return {
          path: "/workspace/team/repo/app",
          parent: "/workspace/team/repo",
          directories: [{ name: "components", path: "/workspace/team/repo/app/components" }],
        };
      }
      if (path === "/workspace/team/repo/app" && options?.includeHidden) {
        return {
          path: "/workspace/team/repo/app",
          parent: "/workspace/team/repo",
          directories: [
            { name: ".cache", path: "/workspace/team/repo/app/.cache" },
            { name: "components", path: "/workspace/team/repo/app/components" },
          ],
        };
      }
      throw new Error(`unexpected fetch: ${path} hidden=${String(options?.includeHidden)}`);
    });

    const onConfirm = vi.fn();
    const { rerender } = renderDialog({ onConfirm });

    expect(await screen.findByText("app")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "app" }));
    expect(await screen.findByText("components")).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Show hidden directories" }));
    expect(await screen.findByText(".cache")).toBeInTheDocument();
    expect(fetchDirectoriesSpy).toHaveBeenCalledTimes(3);

    // Simulate 3-second polling re-render with fresh callback references and updated initialPath
    rerender(
      <DashboardThemeProvider>
        <DirectoryPickerDialog
          open={true}
          initialPath="/workspace/team/other"
          busy={false}
          onClose={vi.fn()}
          onConfirm={onConfirm}
          onUnauthorized={vi.fn()}
        />
      </DashboardThemeProvider>
    );

    expect(fetchDirectoriesSpy).toHaveBeenCalledTimes(3);
    expect(screen.getByText(".cache")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Show hidden directories" })).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onConfirm).toHaveBeenCalledWith("/workspace/team/repo/app");
  });

  it("defaults to Directory List tab on open even after switching to Bookmarks and reopening", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchDirectories").mockResolvedValue({
      path: "/workspace/team/repo",
      parent: "/workspace/team",
      directories: [{ name: "src", path: "/workspace/team/repo/src" }],
    });

    const { rerender } = renderDialog();
    expect(await screen.findByText("src")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Directory List" })).toHaveAttribute("aria-selected", "true");

    await user.click(screen.getByRole("tab", { name: "Bookmarks" }));
    expect(screen.getByRole("tab", { name: "Bookmarks" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("No bookmarked directories")).toBeInTheDocument();

    // Close and reopen dialog
    rerender(
      <DashboardThemeProvider>
        <DirectoryPickerDialog
          open={false}
          initialPath="/workspace/team/repo"
          busy={false}
          onClose={vi.fn()}
          onConfirm={vi.fn()}
          onUnauthorized={vi.fn()}
        />
      </DashboardThemeProvider>
    );
    rerender(
      <DashboardThemeProvider>
        <DirectoryPickerDialog
          open={true}
          initialPath="/workspace/team/repo"
          busy={false}
          onClose={vi.fn()}
          onConfirm={vi.fn()}
          onUnauthorized={vi.fn()}
        />
      </DashboardThemeProvider>
    );

    expect(await screen.findByText("src")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Directory List" })).toHaveAttribute("aria-selected", "true");
  });

  it("bookmarks and unbookmarks current directory with localStorage persistence", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchDirectories").mockResolvedValue({
      path: "/workspace/team/repo",
      parent: "/workspace/team",
      directories: [{ name: "src", path: "/workspace/team/repo/src" }],
    });

    const firstRender = renderDialog();
    expect(await screen.findByText("src")).toBeInTheDocument();

    const addButton = screen.getByRole("button", { name: "Bookmark current directory" });
    expect(addButton).toHaveAttribute("aria-pressed", "false");
    await user.click(addButton);

    const removeButton = screen.getByRole("button", { name: "Remove bookmark" });
    expect(removeButton).toHaveAttribute("aria-pressed", "true");
    expect(JSON.parse(window.localStorage.getItem(DIRECTORY_BOOKMARKS_STORAGE_KEY) ?? "[]")).toEqual([
      "/workspace/team/repo",
    ]);

    // Simulate reload by unmounting and mounting a fresh dialog
    firstRender.unmount();
    renderDialog();
    expect(await screen.findByText("src")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove bookmark" })).toHaveAttribute("aria-pressed", "true");

    // Unbookmark from Directory List tab
    await user.click(screen.getByRole("button", { name: "Remove bookmark" }));
    expect(screen.getByRole("button", { name: "Bookmark current directory" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(JSON.parse(window.localStorage.getItem(DIRECTORY_BOOKMARKS_STORAGE_KEY) ?? "[]")).toEqual([]);
  });

  it("selects a bookmark to switch to Directory List without confirming, and deletes bookmarks from Bookmarks tab", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      DIRECTORY_BOOKMARKS_STORAGE_KEY,
      JSON.stringify(["/workspace/project-a", "/workspace/project-b"])
    );

    const fetchDirectoriesSpy = vi.spyOn(api, "fetchDirectories").mockImplementation(async (path) => {
      if (path === "/workspace/team/repo") {
        return {
          path: "/workspace/team/repo",
          parent: "/workspace/team",
          directories: [{ name: "src", path: "/workspace/team/repo/src" }],
        };
      }
      if (path === "/workspace/project-a") {
        return {
          path: "/workspace/project-a",
          parent: "/workspace",
          directories: [{ name: "packages", path: "/workspace/project-a/packages" }],
        };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    const onConfirm = vi.fn();
    renderDialog({ onConfirm });
    expect(await screen.findByText("src")).toBeInTheDocument();

    // Switch to Bookmarks tab
    await user.click(screen.getByRole("tab", { name: "Bookmarks" }));
    const bookmarkList = screen.getByRole("list", { name: "Bookmarked directories" });
    expect(within(bookmarkList).getByText("/workspace/project-a")).toBeInTheDocument();
    expect(within(bookmarkList).getByText("/workspace/project-b")).toBeInTheDocument();

    // Delete second bookmark without switching tabs or fetching
    await user.click(screen.getByRole("button", { name: "Remove bookmark /workspace/project-b" }));
    expect(within(bookmarkList).queryByText("/workspace/project-b")).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Bookmarks" })).toHaveAttribute("aria-selected", "true");
    expect(fetchDirectoriesSpy).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem(DIRECTORY_BOOKMARKS_STORAGE_KEY) ?? "[]")).toEqual([
      "/workspace/project-a",
    ]);

    // Click remaining bookmark -> switches to Directory List tab and loads that directory (no immediate cd)
    await user.click(within(bookmarkList).getByRole("button", { name: "/workspace/project-a" }));
    expect(screen.getByRole("tab", { name: "Directory List" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText("packages")).toBeInTheDocument();
    expect(fetchDirectoriesSpy).toHaveBeenLastCalledWith("/workspace/project-a", {
      includeHidden: false,
    });
    expect(onConfirm).not.toHaveBeenCalled();

    // Confirm sends the loaded bookmark directory
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onConfirm).toHaveBeenCalledWith("/workspace/project-a");
  });

  it("falls back safely when localStorage contains corrupted bookmark data", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(DIRECTORY_BOOKMARKS_STORAGE_KEY, "{invalid-json");
    vi.spyOn(api, "fetchDirectories").mockResolvedValue({
      path: "/workspace/team/repo",
      parent: "/workspace/team",
      directories: [],
    });

    renderDialog();
    expect(await screen.findByText("No subdirectories")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Bookmarks" }));
    expect(screen.getByText("No bookmarked directories")).toBeInTheDocument();
  });
});
