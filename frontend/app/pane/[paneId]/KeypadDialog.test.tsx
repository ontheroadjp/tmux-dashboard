import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEYPAD_PRESETS_STORAGE_KEY } from "../../../lib/keypad-presets";
import { KeypadDialog } from "./KeypadDialog";

describe("KeypadDialog", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders default layout with 8 keys in order and distinguishes quick vs non-quick buttons", async () => {
    const user = userEvent.setup();
    const onPressItem = vi.fn();

    render(
      <KeypadDialog
        open
        sendKeysAllowed
        busy={false}
        followUpVisible={false}
        onClose={vi.fn()}
        onPressItem={onPressItem}
      />
    );

    expect(screen.getByRole("tab", { name: "基本" })).toHaveAttribute("aria-selected", "true");

    const dialog = screen.getByRole("dialog");
    const keypadButtons = within(dialog)
      .getAllByRole("button")
      .filter((button) => button.hasAttribute("data-quick"));

    expect(keypadButtons.map((button) => ({
      name: button.getAttribute("aria-label") ?? button.textContent,
      quick: button.getAttribute("data-quick"),
    }))).toEqual([
      { name: "↑", quick: "false" },
      { name: "↓", quick: "false" },
      { name: "Enter", quick: "true" },
      { name: "1", quick: "true" },
      { name: "2", quick: "true" },
      { name: "3", quick: "true" },
      { name: "OK", quick: "true" },
      { name: "Yes", quick: "true" },
    ]);

    await user.click(screen.getByRole("button", { name: "↑" }));
    expect(onPressItem).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "key", tmuxKey: "Up", quick: false })
    );

    await user.click(screen.getByRole("button", { name: "OK" }));
    expect(onPressItem).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "text", text: "OK", quick: true })
    );
  });

  it("creates layouts, registers modified keys and custom strings with preserved whitespace, toggles quick, reorders, and persists", async () => {
    const user = userEvent.setup();
    const onPressItem = vi.fn();

    render(
      <KeypadDialog
        open
        sendKeysAllowed
        busy={false}
        followUpVisible={false}
        onClose={vi.fn()}
        onPressItem={onPressItem}
      />
    );

    await user.click(screen.getByRole("button", { name: "編集" }));
    expect(screen.getByText("キーパッド編集")).toBeInTheDocument();

    // Create a new layout tab
    await user.type(screen.getByLabelText("新しいレイアウト名"), "tmux操作");
    await user.click(screen.getByRole("button", { name: "追加" }));
    expect(screen.getByRole("tab", { name: "tmux操作" })).toHaveAttribute("aria-selected", "true");

    // Register Ctrl+B from letter category (default quick = false)
    await user.click(screen.getByRole("button", { name: "英字" }));
    await user.click(screen.getByRole("button", { name: "Ctrl" }));
    await user.click(screen.getByRole("button", { name: "Ctrl+B" }));
    expect(screen.getByText(/登録プレビュー: Ctrl\+B/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "キーを追加" }));

    // Ctrl+Shift+letter is disabled with a reason
    await user.click(screen.getByRole("button", { name: "Shift" }));
    expect(screen.getByText(/Ctrl\+Shift\+英字は tmux が通常の Ctrl\+英字 と区別できないため登録できません/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "b" })).toBeDisabled();

    // Register a custom string preserving surrounding whitespace with quick=false
    await user.click(screen.getByRole("button", { name: "文字列" }));
    await user.type(screen.getByLabelText("追加する文字列"), " git ");
    const addButtons = screen.getAllByRole("button", { name: "追加" });
    await user.click(addButtons[1]!);

    // Reorder and toggle quick on Ctrl+B
    await user.click(screen.getByRole("button", { name: "git を上へ移動" }));
    await user.click(screen.getByRole("button", { name: "クイックキー切替 Ctrl+B" }));

    // Verify Japanese accessible names for move down, delete, and close controls
    expect(screen.getByRole("button", { name: "git を下へ移動" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Ctrl+B を削除" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "キーパッドを閉じる" })).toBeEnabled();

    // Edit mode never sends keys
    expect(onPressItem).not.toHaveBeenCalled();

    const stored = window.localStorage.getItem(KEYPAD_PRESETS_STORAGE_KEY);
    expect(stored).not.toBeNull();
    const parsed = JSON.parse(stored ?? "[]") as Array<{
      label: string;
      items: Array<{ kind: string; label: string; text?: string; tmuxKey?: string; quick: boolean }>;
    }>;
    const tmuxLayout = parsed.find((layout) => layout.label === "tmux操作");
    expect(tmuxLayout?.items).toEqual([
      expect.objectContaining({ kind: "text", label: " git ", text: " git ", quick: false }),
      expect.objectContaining({ kind: "key", label: "Ctrl+B", tmuxKey: "C-b", quick: true }),
    ]);

    // Exit edit mode: only registered items in this layout appear
    await user.click(screen.getByRole("button", { name: "完了" }));
    expect(screen.getByRole("button", { name: "Ctrl+B" })).toHaveAttribute("data-quick", "true");
    expect(screen.queryByRole("button", { name: "OK" })).not.toBeInTheDocument();
  });

  it("requires confirmation before deleting a layout tab", async () => {
    const user = userEvent.setup();
    render(
      <KeypadDialog
        open
        sendKeysAllowed
        busy={false}
        followUpVisible={false}
        onClose={vi.fn()}
        onPressItem={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: "編集" }));
    await user.click(screen.getByRole("button", { name: "タブを削除" }));

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("このタブと登録キーを削除しますか？");

    await user.click(within(alert).getByRole("button", { name: "削除" }));
    expect(screen.queryByRole("tab", { name: "基本" })).not.toBeInTheDocument();
  });

  it("disables keys that send to tmux when sendKeysAllowed is false while keeping non-quick text and edit enabled", async () => {
    const user = userEvent.setup();
    const onPressItem = vi.fn();

    window.localStorage.setItem(
      KEYPAD_PRESETS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "l1",
          label: "テスト",
          items: [
            { id: "k1", kind: "key", label: "↑", tmuxKey: "Up", quick: false },
            { id: "k2", kind: "text", label: "OK", text: "OK", quick: true },
            { id: "k3", kind: "text", label: "draft", text: "draft", quick: false },
          ],
        },
      ])
    );

    render(
      <KeypadDialog
        open
        sendKeysAllowed={false}
        busy={false}
        followUpVisible={false}
        onClose={vi.fn()}
        onPressItem={onPressItem}
      />
    );

    expect(screen.getByRole("button", { name: "↑" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "OK" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "draft" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "編集" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "draft" }));
    expect(onPressItem).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "text", text: "draft", quick: false })
    );
  });

  it.each([
    { label: "busy", busy: true, followUpVisible: false },
    { label: "followUpVisible", busy: false, followUpVisible: true },
  ])("disables all keypad keys including non-quick text while $label is true, keeping edit and close enabled", ({ busy, followUpVisible }) => {
    window.localStorage.setItem(
      KEYPAD_PRESETS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "l1",
          label: "テスト",
          items: [
            { id: "k1", kind: "key", label: "↑", tmuxKey: "Up", quick: false },
            { id: "k2", kind: "text", label: "OK", text: "OK", quick: true },
            { id: "k3", kind: "text", label: "draft", text: "draft", quick: false },
          ],
        },
      ])
    );

    render(
      <KeypadDialog
        open
        sendKeysAllowed
        busy={busy}
        followUpVisible={followUpVisible}
        onClose={vi.fn()}
        onPressItem={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: "↑" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "OK" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "draft" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "編集" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "キーパッドを閉じる" })).toBeEnabled();
  });

  it("shows a Japanese warning alert when saving to localStorage fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    render(
      <KeypadDialog
        open
        sendKeysAllowed
        busy={false}
        followUpVisible={false}
        onClose={vi.fn()}
        onPressItem={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: "編集" }));
    await user.type(screen.getByLabelText("新しいレイアウト名"), "SaveFail");
    await user.click(screen.getByRole("button", { name: "追加" }));

    expect(
      screen.getByText("ブラウザに保存できませんでした。このページを閉じると変更は失われます。")
    ).toBeInTheDocument();
  });

  it("resets quick-key toggle back to off after registering both a catalog key and a custom string", async () => {
    const user = userEvent.setup();

    render(
      <KeypadDialog
        open
        sendKeysAllowed
        busy={false}
        followUpVisible={false}
        onClose={vi.fn()}
        onPressItem={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: "編集" }));
    await user.type(screen.getByLabelText("新しいレイアウト名"), "既定リセット確認");
    await user.click(screen.getByRole("button", { name: "追加" }));

    const quickSwitch = () => screen.getByRole("checkbox", { name: "クイックキー" });
    expect(quickSwitch()).not.toBeChecked();

    // Turn quick ON and add a catalog key -> switch must reset to OFF
    await user.click(quickSwitch());
    expect(quickSwitch()).toBeChecked();
    await user.click(screen.getByRole("button", { name: "英字" }));
    await user.click(screen.getByRole("button", { name: "Ctrl" }));
    await user.click(screen.getByRole("button", { name: "Ctrl+B" }));
    await user.click(screen.getByRole("button", { name: "キーを追加" }));
    expect(quickSwitch()).not.toBeChecked();

    // Turn quick ON and add a custom string -> switch must reset to OFF
    await user.click(screen.getByRole("button", { name: "文字列" }));
    await user.click(quickSwitch());
    expect(quickSwitch()).toBeChecked();
    await user.type(screen.getByLabelText("追加する文字列"), "OK");
    const addButtons = screen.getAllByRole("button", { name: "追加" });
    await user.click(addButtons[1]!);
    expect(quickSwitch()).not.toBeChecked();

    const stored = JSON.parse(window.localStorage.getItem(KEYPAD_PRESETS_STORAGE_KEY) ?? "[]") as Array<{
      label: string;
      items: Array<{ label: string; quick: boolean }>;
    }>;
    const layout = stored.find((entry) => entry.label === "既定リセット確認");
    expect(layout?.items).toEqual([
      expect.objectContaining({ label: "Ctrl+B", quick: true }),
      expect.objectContaining({ label: "OK", quick: true }),
    ]);
  });
});
