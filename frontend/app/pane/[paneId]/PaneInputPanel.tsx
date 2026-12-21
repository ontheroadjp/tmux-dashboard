"use client";

import type { FormEvent } from "react";
import { Box, Button, Stack, TextField } from "@mui/material";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import KeyboardReturnIcon from "@mui/icons-material/KeyboardReturn";
import TerminalIcon from "@mui/icons-material/Terminal";

const QUICK_SEND_LABELS = ["1", "2", "3", "OK", "Yes"] as const;

const QUICK_SEND_KEYS = [
  { key: "Up", label: "Up", Icon: ArrowUpwardIcon },
  { key: "Down", label: "Down", Icon: ArrowDownwardIcon },
  { key: "Enter", label: "Enter", Icon: KeyboardReturnIcon },
] as const;

export type QuickSendKey = (typeof QUICK_SEND_KEYS)[number]["key"];

type PaneInputPanelProps = {
  expanded: boolean;
  commandDialogOpen: boolean;
  keys: string;
  canSendKeys: boolean;
  onOpenCommandDialog: () => void;
  onKeysChange: (value: string) => void;
  onKeysFocusChange: (focused: boolean) => void;
  onSendKeys: (e: FormEvent) => void;
  onQuickSend: (text: string) => void;
  onQuickSendKey: (key: QuickSendKey) => void;
  onClearDraft: () => void;
  onSendEscape: () => void;
};

export function PaneInputPanel({
  expanded,
  commandDialogOpen,
  keys,
  canSendKeys,
  onOpenCommandDialog,
  onKeysChange,
  onKeysFocusChange,
  onSendKeys,
  onQuickSend,
  onQuickSendKey,
  onClearDraft,
  onSendEscape,
}: PaneInputPanelProps) {
  return (
    <Box
      component="footer"
      sx={{
        minWidth: 0,
        borderTop: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
        pb: "env(safe-area-inset-bottom)",
      }}
    >
      <Box
        sx={{
          px: 1.5,
          py: 0.5,
          display: "grid",
          gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
          gap: 1,
          alignItems: "center",
        }}
      >
        <Box sx={{ gridColumn: "1 / span 2", display: "flex" }}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<TerminalIcon fontSize="small" />}
            onClick={onOpenCommandDialog}
            aria-haspopup="dialog"
            aria-expanded={commandDialogOpen}
            aria-controls={commandDialogOpen ? "pane-command-dialog" : undefined}
          >
            コマンド
          </Button>
        </Box>
        {QUICK_SEND_KEYS.map(({ key, label, Icon }) => (
          <Button
            key={key}
            variant="outlined"
            size="small"
            aria-label={label}
            disabled={!canSendKeys}
            onClick={() => onQuickSendKey(key)}
            sx={{ minWidth: 0, px: 0.5 }}
            fullWidth
          >
            <Icon fontSize="small" />
          </Button>
        ))}
      </Box>
      <Box
        id="pane-input"
        inert={!expanded}
        sx={{
          display: "grid",
          gridTemplateRows: expanded ? "1fr" : "0fr",
          transition: "grid-template-rows 240ms ease",
          "@media (prefers-reduced-motion: reduce)": { transition: "none" },
        }}
      >
        <Box sx={{ minHeight: 0, overflow: "hidden" }}>
          <Box sx={{ px: 1.5, pb: 1.5, maxHeight: "40vh", "@supports (height: 100dvh)": { maxHeight: "40dvh" }, overflowY: "auto" }}>
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 1, mb: 1.5 }}>
              {QUICK_SEND_LABELS.map((label) => (
                <Button
                  key={label}
                  variant="outlined"
                  size="small"
                  disabled={!canSendKeys}
                  onClick={() => onQuickSend(label)}
                  sx={{ minWidth: 0, px: 0.5 }}
                  fullWidth
                >
                  {label}
                </Button>
              ))}
            </Box>

            <Stack component="form" direction="column" spacing={1} onSubmit={onSendKeys}>
              <TextField
                size="small"
                label="keys"
                multiline
                minRows={3}
                maxRows={6}
                value={keys}
                onChange={(e) => onKeysChange(e.target.value)}
                onFocus={() => onKeysFocusChange(true)}
                onBlur={() => onKeysFocusChange(false)}
                slotProps={{
                  htmlInput: {
                    autoCapitalize: "none",
                    autoCorrect: "off",
                    autoComplete: "off",
                    spellCheck: false,
                  },
                }}
                fullWidth
                placeholder="Enter"
              />
              <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 1 }}>
                <Button type="submit" variant="contained" fullWidth disabled={!canSendKeys}>
                  Send Key
                </Button>
                <Button type="button" variant="contained" color="error" fullWidth disabled={!canSendKeys} onClick={onClearDraft}>
                  Clear
                </Button>
                <Button type="button" variant="outlined" fullWidth disabled={!canSendKeys} onClick={onSendEscape}>
                  ESC
                </Button>
              </Box>
            </Stack>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
