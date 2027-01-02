"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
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
  ListItem,
  ListItemButton,
  MenuItem,
  Select,
  Stack,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import HomeIcon from "@mui/icons-material/Home";
import PushPinIcon from "@mui/icons-material/PushPin";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import { DASHBOARD_SESSION_NAME } from "../../../lib/api";
import { isPanePinned, type PinnedPane } from "../../../lib/pinned-panes";
import { isRecognizedShell } from "../../../lib/shell";
import { titleIcon } from "../../../lib/titleIcon";
import { sortSessions } from "../../_components/TmuxPanel";
import type { PaneTab, SidebarSession, WindowTab } from "./usePanePolling";

type PaneLocation = { sessionName: string; windowLabel: string };
type LivePane = { pane: PaneTab; location: PaneLocation };
type ResolvedPin = { pin: PinnedPane; live: LivePane | null };
type PinnedWindowGroup = { key: string; heading: string; caption: string; pins: ResolvedPin[] };
type DashboardPaneGroup = { key: string; heading: string; panes: LivePane[] };

function formatWindowLabel(window: Pick<WindowTab, "index" | "name">): string {
  return `#${window.index} ${window.name || "(no name)"}`;
}

// Pins saved before window labels were stored have no label, so the session name is the best heading.
function describePinnedWindow({ sessionName, windowLabel }: Pick<PinnedPane, "sessionName" | "windowLabel">) {
  if (!windowLabel) return { heading: sessionName, caption: "" };
  const [, index, name] = /^(#\d+) (.+)$/.exec(windowLabel) ?? [];
  return index && name
    ? { heading: name, caption: `${sessionName} / ${index}` }
    : { heading: windowLabel, caption: sessionName };
}

function formatDirectoryName(path: string): string {
  if (!path) return "(no directory)";
  return path.split("/").filter(Boolean).pop() ?? "/";
}

type PaneGroupProps = { headingId: string; heading: string; caption?: string; children: ReactNode };

function PaneGroup({ headingId, heading, caption, children }: PaneGroupProps) {
  return (
    <Box>
      <Typography id={headingId} variant="subtitle2" fontWeight={700} sx={{ overflowWrap: "anywhere" }}>
        {heading}
      </Typography>
      {caption ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", overflowWrap: "anywhere" }}>
          {caption}
        </Typography>
      ) : null}
      <List
        disablePadding
        aria-labelledby={headingId}
        sx={{ display: "flex", flexDirection: "column", gap: 1, mt: 0.75 }}
      >
        {children}
      </List>
    </Box>
  );
}

type PaneSwitcherDrawerProps = {
  open: boolean;
  sessionName: string;
  windows: WindowTab[];
  activeWindowId: string;
  currentPaneId: string;
  dashboardWindows: WindowTab[];
  otherSessions: SidebarSession[];
  // null until a snapshot covering every session has been loaded for this opening.
  snapshotSessions: SidebarSession[] | null;
  pinnedPanes: PinnedPane[];
  pinSaveFailed: boolean;
  canCreatePane: boolean;
  creatingPane: boolean;
  createPaneError: string;
  onCreatePane: () => void;
  onClose: () => void;
  onSelectPane: (paneId: string) => void;
  onTogglePin: (pane: PinnedPane) => void;
};

export function PaneSwitcherDrawer({
  open,
  sessionName,
  windows,
  activeWindowId,
  currentPaneId,
  dashboardWindows,
  otherSessions,
  snapshotSessions,
  pinnedPanes,
  pinSaveFailed,
  canCreatePane,
  creatingPane,
  createPaneError,
  onCreatePane,
  onClose,
  onSelectPane,
  onTogglePin,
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

  const dashboardPaneGroups = useMemo(
    () =>
      [...dashboardWindows]
        .sort((a, b) => a.index - b.index)
        .flatMap((window): DashboardPaneGroup[] => {
          const location = { sessionName: DASHBOARD_SESSION_NAME, windowLabel: formatWindowLabel(window) };
          const panes = [...window.panes]
            .sort((a, b) => a.index - b.index)
            .map((pane) => ({ pane, location }));
          // A window keeps its shell's name until it is renamed, which says nothing about where its panes are.
          if (isRecognizedShell(window.name)) {
            return panes.map((entry) => ({
              key: `${entry.pane.id}:${entry.pane.pid}`,
              heading: formatDirectoryName(entry.pane.current_path),
              panes: [entry],
            }));
          }
          return panes.length > 0 ? [{ key: window.id, heading: window.name || "(no name)", panes }] : [];
        }),
    [dashboardWindows]
  );
  const dashboardPaneCount = dashboardPaneGroups.reduce((count, group) => count + group.panes.length, 0);

  const livePanes = useMemo(() => {
    const panes = new Map<string, LivePane>();
    const add = (name: string, sessionWindows: WindowTab[]) => {
      for (const window of sessionWindows) {
        const location = { sessionName: name, windowLabel: formatWindowLabel(window) };
        for (const pane of window.panes) panes.set(pane.id, { pane, location });
      }
    };
    for (const session of snapshotSessions ?? []) {
      add(session.name, session.windows);
    }
    add(sessionName, windows);
    add(DASHBOARD_SESSION_NAME, dashboardWindows);
    return panes;
  }, [snapshotSessions, sessionName, windows, dashboardWindows]);

  const pinnedWindowGroups = useMemo(() => {
    const groups = new Map<string, PinnedWindowGroup>();
    for (const pin of pinnedPanes) {
      const found = livePanes.get(pin.paneId);
      // tmux reuses pane IDs after a restart, so the PID must match as well.
      const live = found && found.pane.pid === pin.pid ? found : null;
      const location = live?.location ?? pin;
      // Window names are not unique; the session and the index keep same-named windows apart.
      const key = JSON.stringify([location.sessionName, location.windowLabel ?? ""]);
      const group = groups.get(key) ?? { key, ...describePinnedWindow(location), pins: [] };
      group.pins.push({ pin, live });
      groups.set(key, group);
    }
    return [...groups.values()];
  }, [pinnedPanes, livePanes]);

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

  function renderPinButton(pin: PinnedPane) {
    const pinned = isPanePinned(pinnedPanes, pin);
    return (
      <IconButton
        aria-label={`${pinned ? "Unpin" : "Pin"} pane ${pin.paneId}`}
        color={pinned ? "primary" : "default"}
        size="small"
        onClick={() => onTogglePin(pin)}
      >
        {pinned ? <PushPinIcon fontSize="small" /> : <PushPinOutlinedIcon fontSize="small" />}
      </IconButton>
    );
  }

  function renderPaneItem(pane: PaneTab, location: PaneLocation) {
    const isCurrent = pane.id === currentPaneId;
    const pin = {
      paneId: pane.id,
      pid: pane.pid,
      ...location,
      title: pane.title,
    };
    return (
      <ListItem key={`${pane.id}:${pane.pid}`} disablePadding secondaryAction={renderPinButton(pin)}>
        <ListItemButton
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
      </ListItem>
    );
  }

  function renderPinnedItem({ pin, live }: ResolvedPin) {
    if (live) {
      return renderPaneItem(live.pane, live.location);
    }

    // Without a snapshot the pane may still be alive in a session that has not been loaded.
    const status = snapshotSessions ? "Ended" : "Checking";
    return (
      <ListItem
        key={`${pin.paneId}:${pin.pid}`}
        secondaryAction={renderPinButton(pin)}
        sx={{ display: "block", p: 1.25, pr: 6, border: "1px dashed", borderColor: "divider", borderRadius: 1.5 }}
      >
        <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
          <Chip size="small" label={pin.paneId} />
          <Chip size="small" variant="outlined" label={status} />
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, overflowWrap: "anywhere" }}>
          {pin.title || "(no title)"}
        </Typography>
      </ListItem>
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
        <Box sx={{ px: 2, py: 1 }}>
          <Button component={Link} href="/" fullWidth startIcon={<HomeIcon />} sx={{ justifyContent: "flex-start" }}>
            トップページ
          </Button>
          <Button
            component={Link}
            href="/agents"
            fullWidth
            startIcon={<SmartToyIcon />}
            sx={{ justifyContent: "flex-start" }}
          >
            AI Agents
          </Button>
        </Box>

        <Divider />

        <Box sx={{ px: 2, py: 1.5 }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.25 }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1" fontWeight={700} noWrap>
                {DASHBOARD_SESSION_NAME}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                専用セッション ({dashboardPaneCount})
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

          {dashboardPaneCount > 0 ? (
            <Stack spacing={2}>
              {dashboardPaneGroups.map((group, index) => (
                <PaneGroup key={group.key} headingId={`dashboard-pane-heading-${index}`} heading={group.heading}>
                  {group.panes.map(({ pane, location }) => renderPaneItem(pane, location))}
                </PaneGroup>
              ))}
            </Stack>
          ) : (
            <Typography variant="caption" color="text.secondary">
              ペインはありません
            </Typography>
          )}
        </Box>

        <Divider />

        {pinSaveFailed ? (
          <Alert severity="warning" sx={{ m: 2 }}>
            Failed to save pins to browser storage. Changes will be lost when the sidebar is reopened.
          </Alert>
        ) : null}

        {pinnedPanes.length > 0 ? (
          <>
            <Box component="section" aria-labelledby="pinned-panes-heading" sx={{ p: 2 }}>
              <Typography id="pinned-panes-heading" variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
                Pinned ({pinnedPanes.length})
              </Typography>
              <Stack spacing={2}>
                {pinnedWindowGroups.map((group, index) => (
                  <PaneGroup
                    key={group.key}
                    headingId={`pinned-window-heading-${index}`}
                    heading={group.heading}
                    caption={group.caption}
                  >
                    {group.pins.map(renderPinnedItem)}
                  </PaneGroup>
                ))}
              </Stack>
            </Box>
            <Divider />
          </>
        ) : null}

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
                    {formatWindowLabel(window)}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
              Panes ({sortedPanes.length})
            </Typography>
            <List disablePadding sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
              {selectedWindow
                ? sortedPanes.map((pane) =>
                    renderPaneItem(pane, {
                      sessionName: lowerSessionTitle,
                      windowLabel: formatWindowLabel(selectedWindow),
                    })
                  )
                : null}
            </List>
          </Box>
        )}
      </Box>
    </Drawer>
  );
}
