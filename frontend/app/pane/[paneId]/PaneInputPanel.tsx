"use client";

import type { FormEvent, RefObject } from "react";
import { Box, Button, Stack, TextField } from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import KeyboardIcon from "@mui/icons-material/Keyboard";
import TerminalIcon from "@mui/icons-material/Terminal";

const footerButtonSx = {
  minHeight: 50,
  minWidth: 0,
  px: 0.75,
  // A wrapped label would make the button taller than minHeight on narrow screens (#145).
  whiteSpace: "nowrap",
} as const;

type PaneInputPanelProps = {
  hasDetail: boolean;
  expanded: boolean;
  commandDialogOpen: boolean;
  keypadDialogOpen: boolean;
  keypadDisabled: boolean;
  keys: string;
  canSendKeys: boolean;
  inputToggleButtonRef: RefObject<HTMLButtonElement | null>;
  onOpenCommandDialog: () => void;
  onOpenKeypadDialog: () => void;
  onToggleInput: () => void;
  onKeysChange: (value: string) => void;
  onKeysFocusChange: (focused: boolean) => void;
  onSendKeys: (e: FormEvent) => void;
  onClearDraft: () => void;
  onSendEscape: () => void;
};

export function PaneInputPanel({
  hasDetail,
  expanded,
  commandDialogOpen,
  keypadDialogOpen,
  keypadDisabled,
  keys,
  canSendKeys,
  inputToggleButtonRef,
  onOpenCommandDialog,
  onOpenKeypadDialog,
  onToggleInput,
  onKeysChange,
  onKeysFocusChange,
  onSendKeys,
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
          py: 0.75,
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 1,
          alignItems: "stretch",
        }}
      >
        <Button
          variant="outlined"
          size="small"
          aria-label="コマンド"
          disabled={!hasDetail}
          onClick={onOpenCommandDialog}
          aria-haspopup="dialog"
          aria-expanded={commandDialogOpen}
          aria-controls={commandDialogOpen ? "pane-command-dialog" : undefined}
          sx={footerButtonSx}
          fullWidth
        >
          <TerminalIcon fontSize="small" />
        </Button>
        <Button
          variant="outlined"
          size="small"
          aria-label="キーパッド"
          disabled={!hasDetail || keypadDisabled}
          onClick={onOpenKeypadDialog}
          aria-haspopup="dialog"
          aria-expanded={keypadDialogOpen}
          aria-controls={keypadDialogOpen ? "pane-keypad-dialog" : undefined}
          sx={footerButtonSx}
          fullWidth
        >
          <KeyboardIcon fontSize="small" />
        </Button>
        <Button
          ref={inputToggleButtonRef}
          variant="outlined"
          size="small"
          aria-label={expanded ? "Hide input" : "Show input"}
          aria-expanded={expanded}
          aria-controls={hasDetail ? "pane-input" : undefined}
          disabled={!hasDetail}
          onClick={onToggleInput}
          sx={{
            ...footerButtonSx,
            ...(expanded && { bgcolor: "#EDF5FF" }),
          }}
          fullWidth
        >
          <EditIcon fontSize="small" />
        </Button>
      </Box>
      {hasDetail ? (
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
            <Box sx={{ px: 1.5, pt: 1, pb: 1.5, maxHeight: "40vh", "@supports (height: 100dvh)": { maxHeight: "40dvh" }, overflowY: "auto" }}>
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
                  <Button type="submit" variant="contained" fullWidth disabled={!canSendKeys} sx={footerButtonSx}>
                    Send Key
                  </Button>
                  <Button type="button" variant="contained" color="error" fullWidth disabled={!canSendKeys} onClick={onClearDraft} sx={footerButtonSx}>
                    Clear
                  </Button>
                  <Button type="button" variant="outlined" fullWidth disabled={!canSendKeys} onClick={onSendEscape} sx={footerButtonSx}>
                    ESC
                  </Button>
                </Box>
              </Stack>
            </Box>
          </Box>
        </Box>
      ) : null}
    </Box>
  );
}
