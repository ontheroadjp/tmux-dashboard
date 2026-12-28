"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import DeleteIcon from "@mui/icons-material/Delete";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditIcon from "@mui/icons-material/Edit";
import KeyboardReturnIcon from "@mui/icons-material/KeyboardReturn";
import {
  addItemToKeypadLayout,
  addKeypadLayout,
  buildCustomTextDraft,
  createDefaultKeypadLayouts,
  deleteItemFromKeypadLayout,
  deleteKeypadLayout,
  EMPTY_MODIFIERS,
  getKeyCatalogByCategory,
  loadKeypadLayouts,
  moveItemInKeypadLayout,
  resolveCatalogKey,
  saveKeypadLayouts,
  toggleItemQuickInKeypadLayout,
  type KeyCatalogCategory,
  type KeyCatalogEntry,
  type KeyModifiers,
  type KeypadItem,
  type KeypadItemDraft,
  type KeypadLayout,
  type MoveDirection,
} from "../../../lib/keypad-presets";

type KeypadDialogProps = {
  open: boolean;
  sendKeysAllowed: boolean;
  busy: boolean;
  followUpVisible: boolean;
  disableRestoreFocus?: boolean;
  onClose: () => void;
  onExited?: () => void;
  onPressItem: (item: KeypadItem) => void;
};

type AddCategory = KeyCatalogCategory | "custom";

const ADD_CATEGORY_OPTIONS: readonly { id: AddCategory; label: string }[] = [
  { id: "special", label: "特殊" },
  { id: "letter", label: "英字" },
  { id: "char", label: "数字・記号" },
  { id: "custom", label: "文字列" },
];

const MODIFIER_OPTIONS: readonly { key: keyof KeyModifiers; label: string }[] = [
  { key: "shift", label: "Shift" },
  { key: "ctrl", label: "Ctrl" },
  { key: "alt", label: "Alt" },
];

function renderKeyButtonContent(item: KeypadItem) {
  if (item.kind === "key") {
    switch (item.tmuxKey) {
      case "Up":
        return <ArrowUpwardIcon fontSize="small" />;
      case "Down":
        return <ArrowDownwardIcon fontSize="small" />;
      case "Left":
        return <ArrowBackIcon fontSize="small" />;
      case "Right":
        return <ArrowForwardIcon fontSize="small" />;
      case "Enter":
        return <KeyboardReturnIcon fontSize="small" />;
      default:
        break;
    }
  }
  return item.label;
}

function isIconKeyItem(item: KeypadItem): boolean {
  return (
    item.kind === "key"
    && (
      item.tmuxKey === "Up"
      || item.tmuxKey === "Down"
      || item.tmuxKey === "Left"
      || item.tmuxKey === "Right"
      || item.tmuxKey === "Enter"
    )
  );
}

function formatCatalogButtonLabel(entry: KeyCatalogEntry, modifiers: KeyModifiers): string {
  if (entry.policy === "letter") {
    return modifiers.shift || modifiers.ctrl || modifiers.alt
      ? entry.label.toUpperCase()
      : entry.label;
  }
  return entry.label;
}

function describeDraftAction(draft: KeypadItemDraft): string {
  if (draft.kind === "key") {
    return draft.quick
      ? `特殊キー（${draft.tmuxKey}）: 送信してキーパッドと入力欄を閉じる`
      : `特殊キー（${draft.tmuxKey}）: 送信後もキーパッドを開いたままにする`;
  }
  const displayText = draft.text === " " ? "Space" : `「${draft.text}」`;
  return draft.quick
    ? `文字（${displayText}）: 送信してキーパッドと入力欄を閉じる`
    : `文字（${displayText}）: 入力欄の末尾に追加して開いたままにする`;
}

export function KeypadDialog({
  open,
  sendKeysAllowed,
  busy,
  followUpVisible,
  disableRestoreFocus = false,
  onClose,
  onExited,
  onPressItem,
}: KeypadDialogProps) {
  const [layouts, setLayouts] = useState<KeypadLayout[]>(() => createDefaultKeypadLayouts());
  const [activeLayoutId, setActiveLayoutId] = useState<string>(() => createDefaultKeypadLayouts()[0]?.id ?? "");
  const [isEditing, setIsEditing] = useState(false);
  const [newLayoutLabel, setNewLayoutLabel] = useState("");
  const [addCategory, setAddCategory] = useState<AddCategory>("special");
  const [modifiers, setModifiers] = useState<KeyModifiers>(EMPTY_MODIFIERS);
  const [selectedCatalogKeyId, setSelectedCatalogKeyId] = useState<string | null>(null);
  const [customText, setCustomText] = useState("");
  const [newItemQuick, setNewItemQuick] = useState(false);
  const [confirmDeleteLayoutId, setConfirmDeleteLayoutId] = useState<string | null>(null);
  const [storageError, setStorageError] = useState("");

  useEffect(() => {
    const loaded = loadKeypadLayouts();
    setLayouts(loaded);
    setActiveLayoutId((prev) => (loaded.some((layout) => layout.id === prev) ? prev : (loaded[0]?.id ?? "")));
  }, []);

  useEffect(() => {
    if (!open) {
      setIsEditing(false);
      setNewLayoutLabel("");
      setModifiers(EMPTY_MODIFIERS);
      setSelectedCatalogKeyId(null);
      setCustomText("");
      setNewItemQuick(false);
      setConfirmDeleteLayoutId(null);
    }
  }, [open]);

  const effectiveActiveLayoutId = layouts.some((layout) => layout.id === activeLayoutId)
    ? activeLayoutId
    : (layouts[0]?.id ?? "");
  const activeLayout = layouts.find((layout) => layout.id === effectiveActiveLayoutId) ?? null;

  const catalogEntries = addCategory === "custom" ? [] : getKeyCatalogByCategory(addCategory);
  const catalogResolutions = catalogEntries.map((entry) => ({
    entry,
    resolution: resolveCatalogKey(entry, modifiers, newItemQuick),
  }));
  const disabledReasons = Array.from(
    new Set(
      catalogResolutions
        .filter((item): item is { entry: KeyCatalogEntry; resolution: { ok: false; reason: string } } => !item.resolution.ok)
        .map((item) => item.resolution.reason)
    )
  );
  const selectedResolution = addCategory !== "custom" && selectedCatalogKeyId
    ? resolveCatalogKey(selectedCatalogKeyId, modifiers, newItemQuick)
    : null;
  const customDraft = addCategory === "custom" ? buildCustomTextDraft(customText, newItemQuick) : null;

  const isSpecialQuickContext = selectedResolution?.ok
    ? selectedResolution.draft.kind === "key"
    : addCategory === "special" || modifiers.ctrl || modifiers.alt;

  function persistLayouts(nextLayouts: KeypadLayout[]) {
    setLayouts(nextLayouts);
    const saved = saveKeypadLayouts(nextLayouts);
    setStorageError(saved ? "" : "ブラウザに保存できませんでした。このページを閉じると変更は失われます。");
  }

  function resetEditUiState() {
    setIsEditing(false);
    setNewLayoutLabel("");
    setModifiers(EMPTY_MODIFIERS);
    setSelectedCatalogKeyId(null);
    setCustomText("");
    setNewItemQuick(false);
    setConfirmDeleteLayoutId(null);
  }

  function handleClose() {
    resetEditUiState();
    onClose();
  }

  function handleToggleEdit() {
    if (isEditing) {
      resetEditUiState();
      return;
    }
    setConfirmDeleteLayoutId(null);
    setIsEditing(true);
  }

  function handleTabChange(nextLayoutId: string) {
    setActiveLayoutId(nextLayoutId);
    setConfirmDeleteLayoutId(null);
  }

  function handleAddCategoryChange(nextCategory: AddCategory) {
    setAddCategory(nextCategory);
    setSelectedCatalogKeyId(null);
  }

  function handleToggleModifier(key: keyof KeyModifiers) {
    setModifiers((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function handleAddLayout(e: FormEvent) {
    e.preventDefault();
    const result = addKeypadLayout(layouts, newLayoutLabel);
    if (!result) return;

    persistLayouts(result.layouts);
    setActiveLayoutId(result.createdLayoutId);
    setNewLayoutLabel("");
    setConfirmDeleteLayoutId(null);
  }

  function handleConfirmDeleteLayout(layoutId: string) {
    const result = deleteKeypadLayout(layouts, layoutId);
    persistLayouts(result.layouts);
    setActiveLayoutId(result.nextActiveLayoutId);
    setConfirmDeleteLayoutId(null);
  }

  function handleAddCatalogItem() {
    if (!activeLayout || !selectedResolution || !selectedResolution.ok) return;
    const nextLayouts = addItemToKeypadLayout(layouts, activeLayout.id, selectedResolution.draft);
    if (!nextLayouts) return;

    persistLayouts(nextLayouts);
    setSelectedCatalogKeyId(null);
    setNewItemQuick(false);
  }

  function handleAddCustomText(e: FormEvent) {
    e.preventDefault();
    if (!activeLayout || !customDraft) return;
    const nextLayouts = addItemToKeypadLayout(layouts, activeLayout.id, customDraft);
    if (!nextLayouts) return;

    persistLayouts(nextLayouts);
    setCustomText("");
    setNewItemQuick(false);
  }

  function handleDeleteItem(itemId: string) {
    if (!activeLayout) return;
    persistLayouts(deleteItemFromKeypadLayout(layouts, activeLayout.id, itemId));
  }

  function handleMoveItem(itemId: string, direction: MoveDirection) {
    if (!activeLayout) return;
    persistLayouts(moveItemInKeypadLayout(layouts, activeLayout.id, itemId, direction));
  }

  function handleToggleItemQuick(itemId: string) {
    if (!activeLayout) return;
    persistLayouts(toggleItemQuickInKeypadLayout(layouts, activeLayout.id, itemId));
  }

  function handleKeyPress(item: KeypadItem) {
    // Guard against sending keys while editing or while keypad actions are locked (#140).
    if (isEditing || busy || followUpVisible) return;
    if ((item.kind === "key" || item.quick) && !sendKeysAllowed) return;
    onPressItem(item);
  }

  const allKeysDisabled = busy || followUpVisible;

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      disableRestoreFocus={disableRestoreFocus || followUpVisible}
      fullWidth
      maxWidth="xs"
      aria-labelledby="pane-keypad-dialog-title"
      slotProps={{
        paper: {
          id: "pane-keypad-dialog",
        },
        transition: {
          onExited,
        },
      }}
    >
      <DialogTitle
        id="pane-keypad-dialog-title"
        sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, py: 1.5, px: 2 }}
      >
        <Typography component="span" variant="h6" sx={{ fontSize: "1.05rem" }}>
          {isEditing ? "キーパッド編集" : "キーパッド"}
        </Typography>
        <Stack direction="row" spacing={0.5} alignItems="center">
          <Button
            size="small"
            variant={isEditing ? "contained" : "text"}
            startIcon={isEditing ? <CheckIcon fontSize="small" /> : <EditIcon fontSize="small" />}
            onClick={handleToggleEdit}
          >
            {isEditing ? "完了" : "編集"}
          </Button>
          <IconButton aria-label="キーパッドを閉じる" onClick={handleClose} size="small">
            <CloseIcon />
          </IconButton>
        </Stack>
      </DialogTitle>

      {layouts.length > 0 ? (
        <Tabs
          value={effectiveActiveLayoutId}
          onChange={(_, value: string) => handleTabChange(value)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{ borderBottom: 1, borderColor: "divider", minHeight: 42 }}
        >
          {layouts.map((layout) => (
            <Tab key={layout.id} value={layout.id} label={layout.label} sx={{ minHeight: 42 }} />
          ))}
        </Tabs>
      ) : (
        <Divider />
      )}

      <DialogContent sx={{ p: 2 }}>
        {storageError ? (
          <Alert severity="warning" sx={{ mb: 1.5 }}>
            {storageError}
          </Alert>
        ) : null}

        {isEditing ? (
          <Stack spacing={2}>
            <Box>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.75 }}>
                新しいレイアウトを作成
              </Typography>
              <Stack component="form" direction="row" spacing={1} onSubmit={handleAddLayout}>
                <TextField
                  size="small"
                  placeholder="レイアウト名"
                  value={newLayoutLabel}
                  onChange={(e) => setNewLayoutLabel(e.target.value)}
                  slotProps={{
                    htmlInput: {
                      "aria-label": "新しいレイアウト名",
                    },
                  }}
                  fullWidth
                />
                <Button
                  type="submit"
                  variant="outlined"
                  startIcon={<AddIcon fontSize="small" />}
                  disabled={newLayoutLabel.trim() === ""}
                  sx={{ flexShrink: 0 }}
                >
                  追加
                </Button>
              </Stack>
            </Box>

            {activeLayout ? (
              <>
                <Divider />

                <Box>
                  <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                    <Typography variant="subtitle2" sx={{ overflowWrap: "anywhere" }}>
                      レイアウト: {activeLayout.label}
                    </Typography>
                    {confirmDeleteLayoutId !== activeLayout.id ? (
                      <Button
                        size="small"
                        color="error"
                        variant="outlined"
                        startIcon={<DeleteOutlineIcon fontSize="small" />}
                        onClick={() => setConfirmDeleteLayoutId(activeLayout.id)}
                        sx={{ flexShrink: 0 }}
                      >
                        タブを削除
                      </Button>
                    ) : null}
                  </Stack>

                  {confirmDeleteLayoutId === activeLayout.id ? (
                    <Alert
                      severity="warning"
                      sx={{ mt: 1 }}
                      action={
                        <Stack direction="row" spacing={0.5} alignItems="center">
                          <Button
                            size="small"
                            color="error"
                            variant="contained"
                            onClick={() => handleConfirmDeleteLayout(activeLayout.id)}
                          >
                            削除
                          </Button>
                          <Button
                            size="small"
                            onClick={() => setConfirmDeleteLayoutId(null)}
                          >
                            戻る
                          </Button>
                        </Stack>
                      }
                    >
                      このタブと登録キーを削除しますか？
                    </Alert>
                  ) : null}
                </Box>

                <Box>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.75 }}>
                    キーを追加
                  </Typography>

                  <Box
                    role="group"
                    aria-label="キーの種類"
                    sx={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 0.5, mb: 1.25 }}
                  >
                    {ADD_CATEGORY_OPTIONS.map((option) => (
                      <Button
                        key={option.id}
                        size="small"
                        variant={addCategory === option.id ? "contained" : "outlined"}
                        aria-pressed={addCategory === option.id}
                        onClick={() => handleAddCategoryChange(option.id)}
                        sx={{ minWidth: 0, px: 0.5, fontSize: "0.75rem", whiteSpace: "nowrap" }}
                      >
                        {option.label}
                      </Button>
                    ))}
                  </Box>

                  <Box sx={{ mb: 1 }}>
                    <FormControlLabel
                      control={
                        <Switch
                          size="small"
                          checked={newItemQuick}
                          onChange={(e) => setNewItemQuick(e.target.checked)}
                        />
                      }
                      label="クイックキー"
                      sx={{ m: 0 }}
                    />
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
                      {addCategory === "custom" || !isSpecialQuickContext
                        ? "オン: 押してすぐ送信し閉じる / オフ: 入力欄の末尾に追加して開いたままにする"
                        : "オン: 送信してキーパッドと入力欄を閉じる / オフ: 送信後もキーパッドを開いたままにする"}
                    </Typography>
                  </Box>

                  {addCategory === "custom" ? (
                    <Stack component="form" spacing={1} onSubmit={handleAddCustomText}>
                      <Stack direction="row" spacing={1}>
                        <TextField
                          size="small"
                          placeholder="例: OK, Yes, git "
                          value={customText}
                          onChange={(e) => setCustomText(e.target.value)}
                          slotProps={{
                            htmlInput: {
                              "aria-label": "追加する文字列",
                              autoCapitalize: "none",
                              autoCorrect: "off",
                              autoComplete: "off",
                              spellCheck: false,
                            },
                          }}
                          fullWidth
                        />
                        <Button
                          type="submit"
                          variant="contained"
                          startIcon={<AddIcon fontSize="small" />}
                          disabled={!customDraft}
                          sx={{ flexShrink: 0 }}
                        >
                          追加
                        </Button>
                      </Stack>
                      <Box
                        sx={{
                          px: 1.25,
                          py: 0.75,
                          borderRadius: 1,
                          bgcolor: "action.hover",
                        }}
                      >
                        <Typography variant="caption" color="text.secondary" sx={{ display: "block", whiteSpace: "pre-wrap" }}>
                          {customDraft
                            ? `登録プレビュー: ${describeDraftAction(customDraft)}`
                            : "登録プレビュー: 文字列を入力してください（前後の空白は保持されます）"}
                        </Typography>
                      </Box>
                    </Stack>
                  ) : (
                    <Stack spacing={1.25}>
                      <Box>
                        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
                          修飾キー
                        </Typography>
                        <Box
                          role="group"
                          aria-label="修飾キー"
                          sx={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 0.75 }}
                        >
                          {MODIFIER_OPTIONS.map((mod) => (
                            <Button
                              key={mod.key}
                              size="small"
                              variant={modifiers[mod.key] ? "contained" : "outlined"}
                              aria-pressed={modifiers[mod.key]}
                              onClick={() => handleToggleModifier(mod.key)}
                              sx={{ minWidth: 0 }}
                            >
                              {mod.label}
                            </Button>
                          ))}
                        </Box>
                      </Box>

                      {disabledReasons.length > 0 ? (
                        <Typography variant="caption" color="warning.main" sx={{ display: "block" }}>
                          {disabledReasons.join(" ")}
                        </Typography>
                      ) : null}

                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns:
                            addCategory === "special"
                              ? "repeat(4, minmax(0, 1fr))"
                              : "repeat(6, minmax(0, 1fr))",
                          gap: 0.5,
                        }}
                      >
                        {catalogResolutions.map(({ entry, resolution }) => {
                          const isSelected = selectedCatalogKeyId === entry.id;
                          return (
                            <Button
                              key={entry.id}
                              size="small"
                              variant={isSelected ? "contained" : "outlined"}
                              disabled={!resolution.ok}
                              aria-pressed={isSelected}
                              aria-label={resolution.ok ? resolution.draft.label : entry.label}
                              onClick={() => setSelectedCatalogKeyId(entry.id)}
                              sx={{
                                minWidth: 0,
                                px: 0.25,
                                py: 0.5,
                                fontFamily: "monospace",
                                fontSize: "0.8rem",
                              }}
                            >
                              {formatCatalogButtonLabel(entry, modifiers)}
                            </Button>
                          );
                        })}
                      </Box>

                      <Stack
                        direction="row"
                        spacing={1}
                        alignItems="center"
                        justifyContent="space-between"
                        sx={{
                          px: 1.25,
                          py: 0.75,
                          borderRadius: 1,
                          bgcolor: "action.hover",
                        }}
                      >
                        <Typography variant="caption" color={selectedResolution && !selectedResolution.ok ? "error.main" : "text.secondary"} sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                          {selectedResolution
                            ? selectedResolution.ok
                              ? `登録プレビュー: ${selectedResolution.draft.label} — ${describeDraftAction(selectedResolution.draft)}`
                              : selectedResolution.reason
                            : "登録プレビュー: 上の一覧からキーを選択してください"}
                        </Typography>
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<AddIcon fontSize="small" />}
                          disabled={!selectedResolution || !selectedResolution.ok}
                          onClick={handleAddCatalogItem}
                          sx={{ flexShrink: 0 }}
                        >
                          キーを追加
                        </Button>
                      </Stack>
                    </Stack>
                  )}
                </Box>

                <Divider />

                <Box>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.75 }}>
                    登録キー（{activeLayout.items.length}）
                  </Typography>
                  {activeLayout.items.length === 0 ? (
                    <Typography variant="body2" color="text.secondary">
                      このレイアウトにはキーがありません。
                    </Typography>
                  ) : (
                    <Stack spacing={0.75}>
                      {activeLayout.items.map((item, index) => (
                        <Stack
                          key={item.id}
                          direction="row"
                          alignItems="center"
                          justifyContent="space-between"
                          spacing={0.5}
                          sx={{
                            px: 1.25,
                            py: 0.5,
                            border: "1px solid",
                            borderColor: "divider",
                            borderRadius: 1,
                          }}
                        >
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography
                              variant="body2"
                              sx={{ fontFamily: "monospace", overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}
                            >
                              {item.label}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                              {item.kind === "key" ? `特殊 (${item.tmuxKey})` : "文字"}
                            </Typography>
                          </Box>
                          <Stack direction="row" spacing={0.25} alignItems="center" sx={{ flexShrink: 0 }}>
                            <Button
                              size="small"
                              variant={item.quick ? "contained" : "outlined"}
                              disableElevation
                              aria-pressed={item.quick}
                              aria-label={`クイックキー切替 ${item.label}`}
                              onClick={() => handleToggleItemQuick(item.id)}
                              sx={{ minWidth: 0, px: 0.75, py: 0.25, fontSize: "0.7rem", whiteSpace: "nowrap" }}
                            >
                              {item.quick ? "クイック" : "通常"}
                            </Button>
                            <IconButton
                              size="small"
                              aria-label={`${item.label} を上へ移動`}
                              disabled={index === 0}
                              onClick={() => handleMoveItem(item.id, "up")}
                            >
                              <ArrowUpwardIcon fontSize="small" />
                            </IconButton>
                            <IconButton
                              size="small"
                              aria-label={`${item.label} を下へ移動`}
                              disabled={index === activeLayout.items.length - 1}
                              onClick={() => handleMoveItem(item.id, "down")}
                            >
                              <ArrowDownwardIcon fontSize="small" />
                            </IconButton>
                            <IconButton
                              size="small"
                              color="error"
                              aria-label={`${item.label} を削除`}
                              onClick={() => handleDeleteItem(item.id)}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Stack>
                        </Stack>
                      ))}
                    </Stack>
                  )}
                </Box>
              </>
            ) : (
              <Typography variant="body2" color="text.secondary">
                レイアウトがありません。上のフォームから新しいレイアウトを作成してください。
              </Typography>
            )}
          </Stack>
        ) : !activeLayout ? (
          <Typography variant="body2" color="text.secondary">
            レイアウトがありません。「編集」から新しいレイアウトを作成してください。
          </Typography>
        ) : activeLayout.items.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            キーがありません。「編集」からキーを追加してください。
          </Typography>
        ) : (
          <Stack spacing={1.25}>
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 1 }}>
              {activeLayout.items.map((item) => {
                const sendsToTmux = item.kind === "key" || item.quick;
                const keyDisabled = allKeysDisabled || (sendsToTmux && !sendKeysAllowed);
                const iconOnly = isIconKeyItem(item);
                return (
                  <Button
                    key={item.id}
                    variant={item.quick ? "contained" : "outlined"}
                    disableElevation
                    size="medium"
                    aria-label={iconOnly ? item.label : undefined}
                    data-quick={item.quick ? "true" : "false"}
                    disabled={keyDisabled}
                    onClick={() => handleKeyPress(item)}
                    sx={{
                      minWidth: 0,
                      px: 0.75,
                      fontFamily: "monospace",
                      overflowWrap: "anywhere",
                      whiteSpace: "pre-wrap",
                    }}
                    fullWidth
                  >
                    {renderKeyButtonContent(item)}
                  </Button>
                );
              })}
            </Box>
            <Typography variant="caption" color="text.secondary">
              塗りつぶし: クイックキー（送信して閉じる） / 枠線: 連続送信または入力欄へ追加
            </Typography>
          </Stack>
        )}
      </DialogContent>
    </Dialog>
  );
}
