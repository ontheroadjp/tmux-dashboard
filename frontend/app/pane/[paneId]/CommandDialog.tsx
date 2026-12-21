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
  IconButton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import DeleteIcon from "@mui/icons-material/Delete";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditIcon from "@mui/icons-material/Edit";
import {
  addCommandTab,
  addCommandToTab,
  createDefaultCommandTabs,
  deleteCommandFromTab,
  deleteCommandTab,
  loadCommandTabs,
  moveCommandInTab,
  saveCommandTabs,
  type CommandTab,
  type MoveDirection,
} from "../../../lib/command-presets";

type CommandDialogProps = {
  open: boolean;
  onClose: () => void;
  onQuickSend: (command: string) => void;
  sendDisabled: boolean;
};

export function CommandDialog({
  open,
  onClose,
  onQuickSend,
  sendDisabled,
}: CommandDialogProps) {
  const [tabs, setTabs] = useState<CommandTab[]>(() => createDefaultCommandTabs());
  const [activeTabId, setActiveTabId] = useState<string>(() => createDefaultCommandTabs()[0]?.id ?? "");
  const [isEditing, setIsEditing] = useState(false);
  const [newTabLabel, setNewTabLabel] = useState("");
  const [newCommandText, setNewCommandText] = useState("");
  const [confirmDeleteTabId, setConfirmDeleteTabId] = useState<string | null>(null);
  const [storageError, setStorageError] = useState("");

  useEffect(() => {
    const loaded = loadCommandTabs();
    setTabs(loaded);
    setActiveTabId((prev) => (loaded.some((tab) => tab.id === prev) ? prev : (loaded[0]?.id ?? "")));
  }, []);

  const effectiveActiveTabId = tabs.some((tab) => tab.id === activeTabId)
    ? activeTabId
    : (tabs[0]?.id ?? "");
  const activeTab = tabs.find((tab) => tab.id === effectiveActiveTabId) ?? null;

  function persistTabs(nextTabs: CommandTab[]) {
    setTabs(nextTabs);
    const saved = saveCommandTabs(nextTabs);
    setStorageError(saved ? "" : "ブラウザに保存できませんでした。このページを閉じると変更は失われます。");
  }

  function resetEditUiState() {
    setIsEditing(false);
    setNewTabLabel("");
    setNewCommandText("");
    setConfirmDeleteTabId(null);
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
    setConfirmDeleteTabId(null);
    setIsEditing(true);
  }

  function handleTabChange(nextTabId: string) {
    setActiveTabId(nextTabId);
    setConfirmDeleteTabId(null);
  }

  function handleAddTab(e: FormEvent) {
    e.preventDefault();
    const result = addCommandTab(tabs, newTabLabel);
    if (!result) return;

    persistTabs(result.tabs);
    setActiveTabId(result.createdTabId);
    setNewTabLabel("");
    setConfirmDeleteTabId(null);
  }

  function handleConfirmDeleteTab(tabId: string) {
    const result = deleteCommandTab(tabs, tabId);
    persistTabs(result.tabs);
    setActiveTabId(result.nextActiveTabId);
    setConfirmDeleteTabId(null);
  }

  function handleAddCommand(e: FormEvent) {
    e.preventDefault();
    if (!activeTab) return;

    const nextTabs = addCommandToTab(tabs, activeTab.id, newCommandText);
    if (!nextTabs) return;

    persistTabs(nextTabs);
    setNewCommandText("");
  }

  function handleDeleteCommand(commandId: string) {
    if (!activeTab) return;
    persistTabs(deleteCommandFromTab(tabs, activeTab.id, commandId));
  }

  function handleMoveCommand(commandId: string, direction: MoveDirection) {
    if (!activeTab) return;
    persistTabs(moveCommandInTab(tabs, activeTab.id, commandId, direction));
  }

  function handleCommandPress(command: string) {
    handleClose();
    onQuickSend(command);
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      fullWidth
      maxWidth="xs"
      aria-labelledby="pane-command-dialog-title"
      slotProps={{
        paper: {
          id: "pane-command-dialog",
        },
      }}
    >
      <DialogTitle
        id="pane-command-dialog-title"
        sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, py: 1.5, px: 2 }}
      >
        <Typography component="span" variant="h6" sx={{ fontSize: "1.05rem" }}>
          {isEditing ? "コマンド編集" : "コマンド"}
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
          <IconButton aria-label="Close commands" onClick={handleClose} size="small">
            <CloseIcon />
          </IconButton>
        </Stack>
      </DialogTitle>

      {tabs.length > 0 ? (
        <Tabs
          value={effectiveActiveTabId}
          onChange={(_, value: string) => handleTabChange(value)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{ borderBottom: 1, borderColor: "divider", minHeight: 42 }}
        >
          {tabs.map((tab) => (
            <Tab key={tab.id} value={tab.id} label={tab.label} sx={{ minHeight: 42 }} />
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
                新しいタブを作成
              </Typography>
              <Stack component="form" direction="row" spacing={1} onSubmit={handleAddTab}>
                <TextField
                  size="small"
                  placeholder="タブ名"
                  value={newTabLabel}
                  onChange={(e) => setNewTabLabel(e.target.value)}
                  slotProps={{
                    htmlInput: {
                      "aria-label": "新しいタブ名",
                    },
                  }}
                  fullWidth
                />
                <Button
                  type="submit"
                  variant="outlined"
                  startIcon={<AddIcon fontSize="small" />}
                  disabled={newTabLabel.trim() === ""}
                  sx={{ flexShrink: 0 }}
                >
                  追加
                </Button>
              </Stack>
            </Box>

            {activeTab ? (
              <>
                <Divider />

                <Box>
                  <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                    <Typography variant="subtitle2" sx={{ overflowWrap: "anywhere" }}>
                      タブ: {activeTab.label}
                    </Typography>
                    {confirmDeleteTabId !== activeTab.id ? (
                      <Button
                        size="small"
                        color="error"
                        variant="outlined"
                        startIcon={<DeleteOutlineIcon fontSize="small" />}
                        onClick={() => setConfirmDeleteTabId(activeTab.id)}
                        sx={{ flexShrink: 0 }}
                      >
                        タブを削除
                      </Button>
                    ) : null}
                  </Stack>

                  {confirmDeleteTabId === activeTab.id ? (
                    <Alert
                      severity="warning"
                      sx={{ mt: 1 }}
                      action={
                        <Stack direction="row" spacing={0.5} alignItems="center">
                          <Button
                            size="small"
                            color="error"
                            variant="contained"
                            onClick={() => handleConfirmDeleteTab(activeTab.id)}
                          >
                            削除
                          </Button>
                          <Button
                            size="small"
                            onClick={() => setConfirmDeleteTabId(null)}
                          >
                            戻る
                          </Button>
                        </Stack>
                      }
                    >
                      このタブと登録コマンドを削除しますか？
                    </Alert>
                  ) : null}
                </Box>

                <Box>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.75 }}>
                    コマンドを追加
                  </Typography>
                  <Stack component="form" direction="row" spacing={1} onSubmit={handleAddCommand}>
                    <TextField
                      size="small"
                      placeholder="例: git status"
                      value={newCommandText}
                      onChange={(e) => setNewCommandText(e.target.value)}
                      slotProps={{
                        htmlInput: {
                          "aria-label": "追加するコマンド",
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
                      disabled={newCommandText.trim() === ""}
                      sx={{ flexShrink: 0 }}
                    >
                      追加
                    </Button>
                  </Stack>
                </Box>

                <Box>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.75 }}>
                    登録コマンド（{activeTab.commands.length}）
                  </Typography>
                  {activeTab.commands.length === 0 ? (
                    <Typography variant="body2" color="text.secondary">
                      このタブにはコマンドがありません。
                    </Typography>
                  ) : (
                    <Stack spacing={0.75}>
                      {activeTab.commands.map((item, index) => (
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
                          <Typography
                            variant="body2"
                            sx={{ fontFamily: "monospace", overflowWrap: "anywhere", flex: 1, minWidth: 0 }}
                          >
                            {item.text}
                          </Typography>
                          <Stack direction="row" spacing={0.25} alignItems="center" sx={{ flexShrink: 0 }}>
                            <IconButton
                              size="small"
                              aria-label={`Move ${item.text} up`}
                              disabled={index === 0}
                              onClick={() => handleMoveCommand(item.id, "up")}
                            >
                              <ArrowUpwardIcon fontSize="small" />
                            </IconButton>
                            <IconButton
                              size="small"
                              aria-label={`Move ${item.text} down`}
                              disabled={index === activeTab.commands.length - 1}
                              onClick={() => handleMoveCommand(item.id, "down")}
                            >
                              <ArrowDownwardIcon fontSize="small" />
                            </IconButton>
                            <IconButton
                              size="small"
                              color="error"
                              aria-label={`Delete ${item.text}`}
                              onClick={() => handleDeleteCommand(item.id)}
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
                タブがありません。上のフォームから新しいタブを作成してください。
              </Typography>
            )}
          </Stack>
        ) : !activeTab ? (
          <Typography variant="body2" color="text.secondary">
            タブがありません。「編集」から新しいタブを作成してください。
          </Typography>
        ) : activeTab.commands.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            コマンドがありません。「編集」からコマンドを追加してください。
          </Typography>
        ) : (
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 1 }}>
            {activeTab.commands.map((item) => (
              <Button
                key={item.id}
                variant="outlined"
                size="medium"
                disabled={sendDisabled}
                onClick={() => handleCommandPress(item.text)}
                sx={{ minWidth: 0, px: 1, fontFamily: "monospace", overflowWrap: "anywhere" }}
                fullWidth
              >
                {item.text}
              </Button>
            ))}
          </Box>
        )}
      </DialogContent>
    </Dialog>
  );
}
