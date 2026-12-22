"use client";

import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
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
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import { DASHBOARD_SESSION_NAME } from "../../../lib/api";
import { titleIcon } from "../../../lib/titleIcon";
import { sortSessions } from "../../_components/TmuxPanel";
import type { PaneTab, SidebarSession, WindowTab } from "./usePanePolling";

type PaneSwitcherDrawerProps = {
  open: boolean;
  sessionName: string;
  windows: WindowTab[];
  activeWindowId: string;
  currentPaneId: string;
  dashboardPanes: PaneTab[];
  otherSessions: SidebarSession[];
  canCreatePane: boolean;
  creatingPane: boolean;
  createPaneError: string;
  onCreatePane: () => void;
  onClose: () => void;
  onSelectPane: (paneId: string) => void;
};

export function PaneSwitcherDrawer({
  open,
  sessionName,
  windows,
  activeWindowId,
  currentPaneId,
  dashboardPanes,
  otherSessions,
  canCreatePane,
  creatingPane,
  createPaneError,
  onCreatePane,
  onClose,
  onSelectPane,
}: PaneSwitcherDrawerProps) {
  const [manualWindowId, setManualWindowId] = useState<string | null>(null);
  const [selectedOtherSessionName, setSelectedOtherSessionName] = useState<string | null>(null);

  const isDashboardSession = sessionName === DASHBOARD_SESSION_NAME;

  const sortedOtherSessions = useMemo(
    () => sortSessions(otherSessions),
    [otherSessions]
  );

  const selectedOtherSession = useMemo(
    () =>
      isDashboardSession && selectedOtherSessionName !== null
        ? sortedOtherSessions.find((session) => session.name === selectedOtherSessionName) ?? null
        : null,
    [isDashboardSession, selectedOtherSessionName, sortedOtherSessions]
  );

  const lowerWindowsSource = isDashboardSession
    ? (selectedOtherSession?.windows ?? [])
    : windows;

  const sortedWindows = useMemo(
    () => [...lowerWindowsSource].sort((a, b) => a.index - b.index),
    [lowerWindowsSource]
  );

  const defaultWindowId = isDashboardSession
    ? (sortedWindows[0]?.id ?? "")
    : (activeWindowId || sortedWindows[0]?.id || "");

  const effectiveWindowId =
    manualWindowId !== null && sortedWindows.some((window) => window.id === manualWindowId)
      ? manualWindowId
      : defaultWindowId;
  const selectedWindow = sortedWindows.find((window) => window.id === effectiveWindowId) ?? null;
  const sortedPanes = useMemo(
    () => [...(selectedWindow?.panes ?? [])].sort((a, b) => a.index - b.index),
    [selectedWindow]
  );

  function handleClose() {
    setManualWindowId(null);
    setSelectedOtherSessionName(null);
    onClose();
  }

  function handleSelectPane(paneId: string) {
    setManualWindowId(null);
    setSelectedOtherSessionName(null);
    onSelectPane(paneId);
  }

  function renderPaneItem(pane: PaneTab) {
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
  }

  const lowerSessionTitle = isDashboardSession
    ? (selectedOtherSession?.name ?? "")
    : sessionName;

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
      <Box sx={{ overflowY: "auto", flex: 1 }}>
        <Box sx={{ px: 2, py: 1.5 }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.25 }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1" fontWeight={700} noWrap>
                {DASHBOARD_SESSION_NAME}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                専用セッション ({dashboardPanes.length})
              </Typography>
            </Box>
            <IconButton aria-label="Close sidebar" onClick={handleClose} size="small">
              <CloseIcon />
            </IconButton>
          </Stack>

          <Button
            fullWidth
            variant="contained"
            size="small"
            startIcon={<AddIcon />}
            disabled={!canCreatePane || creatingPane}
            onClick={onCreatePane}
            sx={{ mb: 1.25 }}
          >
            Create New Pane
          </Button>

          {createPaneError ? (
            <Alert severity="error" sx={{ mb: 1.25 }}>
              {createPaneError}
            </Alert>
          ) : null}

          {dashboardPanes.length > 0 ? (
            <List disablePadding sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
              {dashboardPanes.map(renderPaneItem)}
            </List>
          ) : (
            <Typography variant="caption" color="text.secondary">
              ペインはありません
            </Typography>
          )}
        </Box>

        <Divider />

        {isDashboardSession && !selectedOtherSession ? (
          <Box sx={{ p: 2 }}>
            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
              Sessions
            </Typography>
            {sortedOtherSessions.length > 0 ? (
              <Stack spacing={1}>
                {sortedOtherSessions.map((session) => (
                  <Card key={session.name} variant="outlined">
                    <CardActionArea
                      onClick={() => {
                        setSelectedOtherSessionName(session.name);
                        setManualWindowId(null);
                      }}
                    >
                      <CardContent sx={{ py: 1.25, "&:last-child": { pb: 1.25 } }}>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography variant="subtitle2">{session.name}</Typography>
                          {session.attached ? <Chip size="small" color="success" label="attached" /> : null}
                        </Stack>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                          windows: {session.window_count}
                        </Typography>
                      </CardContent>
                    </CardActionArea>
                  </Card>
                ))}
              </Stack>
            ) : (
              <Typography variant="body2" color="text.secondary">
                他のセッションはありません
              </Typography>
            )}
          </Box>
        ) : (
          <Box sx={{ p: 2 }}>
            <Box sx={{ mb: 1.5, minWidth: 0 }}>
              <Typography variant="subtitle1" fontWeight={700} noWrap>
                {lowerSessionTitle}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Window / Pane 切り替え
              </Typography>
            </Box>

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
              {sortedPanes.map(renderPaneItem)}
            </List>
          </Box>
        )}
      </Box>
    </Drawer>
  );
}
