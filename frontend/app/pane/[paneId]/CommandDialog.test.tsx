import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMMAND_PRESETS_STORAGE_KEY } from "../../../lib/command-presets";
import { CommandDialog } from "./CommandDialog";

describe("CommandDialog", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders default tabs and calls onClose and onSelectCommand when a command is clicked", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSelectCommand = vi.fn();

    render(
      <CommandDialog
        open
        onClose={onClose}
        onSelectCommand={onSelectCommand}
      />
    );

    expect(screen.getByRole("tab", { name: "AIエージェント" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "zsh" })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "zsh" }));
    expect(screen.getByRole("button", { name: "ls" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "pwd" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSelectCommand).toHaveBeenCalledWith("pwd");
  });

  it("adds a tab, adds and reorders commands, and persists changes to localStorage", async () => {
    const user = userEvent.setup();
    render(
      <CommandDialog
        open
        onClose={vi.fn()}
        onSelectCommand={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: "編集" }));
    expect(screen.getByText("コマンド編集")).toBeInTheDocument();

    const newTabInput = screen.getByLabelText("新しいタブ名");
    await user.type(newTabInput, "Git");
    const addButtons = screen.getAllByRole("button", { name: "追加" });
    const addTabButton = addButtons[0];
    expect(addTabButton).toBeDefined();
    if (addTabButton) await user.click(addTabButton);

    expect(screen.getByRole("tab", { name: "Git" })).toHaveAttribute("aria-selected", "true");

    const commandInput = screen.getByLabelText("追加するコマンド");
    await user.type(commandInput, "git status");
    const addCommandButton = screen.getAllByRole("button", { name: "追加" })[1];
    expect(addCommandButton).toBeDefined();
    if (addCommandButton) await user.click(addCommandButton);

    await user.type(commandInput, "git diff");
    const addSecondCommandButton = screen.getAllByRole("button", { name: "追加" })[1];
    expect(addSecondCommandButton).toBeDefined();
    if (addSecondCommandButton) await user.click(addSecondCommandButton);

    await user.click(screen.getByRole("button", { name: "Move git diff up" }));

    const stored = window.localStorage.getItem(COMMAND_PRESETS_STORAGE_KEY);
    expect(stored).not.toBeNull();
    const parsed = JSON.parse(stored ?? "[]") as Array<{
      label: string;
      commands: Array<{ text: string }>;
    }>;
    const gitTab = parsed.find((tab) => tab.label === "Git");
    expect(gitTab?.commands.map((cmd) => cmd.text)).toEqual(["git diff", "git status"]);

    await user.click(screen.getByRole("button", { name: "Delete git status" }));
    expect(screen.queryByRole("button", { name: "Delete git status" })).not.toBeInTheDocument();
  });

  it("requires confirmation before deleting a tab", async () => {
    const user = userEvent.setup();
    render(
      <CommandDialog
        open
        onClose={vi.fn()}
        onSelectCommand={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: "編集" }));
    await user.click(screen.getByRole("tab", { name: "zsh" }));
    await user.click(screen.getByRole("button", { name: "タブを削除" }));

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("このタブと登録コマンドを削除しますか？");

    await user.click(within(alert).getByRole("button", { name: "削除" }));
    expect(screen.queryByRole("tab", { name: "zsh" })).not.toBeInTheDocument();
  });

  it("shows a warning alert when saving to localStorage fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    render(
      <CommandDialog
        open
        onClose={vi.fn()}
        onSelectCommand={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: "編集" }));
    await user.type(screen.getByLabelText("追加するコマンド"), "/test");
    const addCommandButton = screen.getAllByRole("button", { name: "追加" })[1];
    expect(addCommandButton).toBeDefined();
    if (addCommandButton) await user.click(addCommandButton);

    expect(
      screen.getByText("ブラウザに保存できませんでした。このページを閉じると変更は失われます。")
    ).toBeInTheDocument();
  });
});
