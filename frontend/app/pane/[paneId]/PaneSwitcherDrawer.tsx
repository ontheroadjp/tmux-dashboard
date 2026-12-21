"use client";

import { useMemo, useState } from "react";
import {
  Box,
  Chip,
  Divider,
  Drawer,
  FormControl,
  IconButton,
  InputLabel,
  List,
  ListItemButton,
  MenuItem,
  Select,
  Stack,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { titleIcon } from "../../../lib/titleIcon";
import type { WindowTab } from "./usePanePolling";

type PaneSwitcherDrawerProps = {
  open: boolean;
  sessionName: string;
  windows: WindowTab[];
  activeWindowId: string;
  currentPaneId: string;
  onClose: () => void;
  onSelectPane: (paneId: string) => void;
};

export function PaneSwitcherDrawer({
  open,
  sessionName,
  windows,
  activeWindowId,
  currentPaneId,
  onClose,
  onSelectPane,
}: PaneSwitcherDrawerProps) {
  const [manualWindowId, setManualWindowId] = useState<string | null>(null);

  const sortedWindows = useMemo(
    () => [...windows].sort((a, b) => a.index - b.index),
    [windows]
  );
  const effectiveWindowId =
    manualWindowId !== null && sortedWindows.some((window) => window.id === manualWindowId)
      ? manualWindowId
      : (activeWindowId || sortedWindows[0]?.id || "");
  const selectedWindow = sortedWindows.find((window) => window.id === effectiveWindowId) ?? null;
  const sortedPanes = useMemo(
    () => [...(selectedWindow?.panes ?? [])].sort((a, b) => a.index - b.index),
    [selectedWindow]
  );

  function handleClose() {
    setManualWindowId(null);
    onClose();
  }

  function handleSelectPane(paneId: string) {
    setManualWindowId(null);
    onSelectPane(paneId);
  }

  return (
    <Drawer
      anchor="left"
      open={open}
      onClose={handleClose}
      slotProps={{
        paper: {
          id: "pane-switcher-drawer",
          sx: {
            width: { xs: "82vw", sm: 340 },
            maxWidth: 380,
            display: "flex",
            flexDirection: "column",
          },
        },
      }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, py: 1.5 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle1" fontWeight={700} noWrap>
            {sessionName}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Window / Pane 切り替え
          </Typography>
        </Box>
        <IconButton aria-label="Close sidebar" onClick={handleClose} size="small">
          <CloseIcon />
        </IconButton>
      </Stack>
      <Divider />
      <Box sx={{ p: 2, overflowY: "auto", flex: 1 }}>
        <FormControl fullWidth size="small" sx={{ mb: 2 }}>
          <InputLabel id="pane-sidebar-window-label">Window</InputLabel>
          <Select
            labelId="pane-sidebar-window-label"
            id="pane-sidebar-window-select"
            value={effectiveWindowId}
            label="Window"
            onChange={(e) => setManualWindowId(String(e.target.value))}
          >
            {sortedWindows.map((window) => (
              <MenuItem key={window.id} value={window.id}>
                {`#${window.index} ${window.name || "(no name)"}`}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
          Panes ({sortedPanes.length})
        </Typography>
        <List disablePadding sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          {sortedPanes.map((pane) => {
            const isCurrent = pane.id === currentPaneId;
            return (
              <ListItemButton
                key={pane.id}
                selected={isCurrent}
                onClick={() => handleSelectPane(pane.id)}
                sx={{
                  display: "block",
                  p: 1.25,
                  border: "1px solid",
                  borderColor: isCurrent ? "primary.main" : "divider",
                  borderRadius: 1.5,
                  bgcolor: isCurrent ? "#EDF5FF" : "background.paper",
                }}
              >
                <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 0.5 }}>
                  <Typography variant="body2" fontWeight={600}>
                    pane No.{pane.index}
                  </Typography>
                  <Chip size="small" label={pane.id} />
                  {isCurrent ? <Chip size="small" color="primary" label="current" /> : null}
                  {pane.active ? <Chip size="small" color="success" variant="outlined" label="active" /> : null}
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
                  cmd: {pane.current_command}
                </Typography>
                <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.25, overflowWrap: "anywhere" }}>
                  {titleIcon(pane.title, { active: isCurrent })}
                  <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                    {pane.title || "(no title)"}
                  </Typography>
                </Stack>
              </ListItemButton>
            );
          })}
        </List>
      </Box>
    </Drawer>
  );
}
