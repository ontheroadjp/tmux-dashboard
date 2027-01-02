"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Alert,
  AppBar,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  Container,
  Divider,
  IconButton,
  Paper,
  Stack,
  Toolbar,
  Typography,
} from "@mui/material";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LogoutIcon from "@mui/icons-material/Logout";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import TerminalIcon from "@mui/icons-material/Terminal";
import {
  API_LABEL,
  fetchAgentPanes,
  type AgentNotification,
  type AgentPanesResponse,
} from "../../lib/api";
import { useAuthSession } from "../../lib/useAuthSession";
import { useDocumentVisibility } from "../../lib/useDocumentVisibility";
import { LoginCard } from "../_components/LoginCard";

const POLL_MS = 3000;

function decodeSlackText(text: string): string {
  // Replace &amp; last so double-escaped sequences like &amp;lt; decode once to &lt;.
  return text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}

function eventTypeColor(
  eventType: string
): "warning" | "info" | "success" | "secondary" | "default" {
  switch (eventType) {
    case "approval":
      return "warning";
    case "answer":
      return "info";
    case "complete":
      return "success";
    case "subagent":
      return "secondary";
    default:
      return "default";
  }
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString("ja-JP", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function buildNotificationKeys(notifications: readonly AgentNotification[]): string[] {
  // Count duplicates from oldest to newest so prepending a newer notification does not shift existing keys (#172).
  const seen = new Map<string, number>();
  const keys = new Array<string>(notifications.length);
  for (let i = notifications.length - 1; i >= 0; i -= 1) {
    const item = notifications[i];
    const base = `${item.timestamp}:${item.event_type}:${item.text}`;
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    keys[i] = `${base}:${occurrence}`;
  }
  return keys;
}

function pruneCollapsedPaneIds(
  prev: ReadonlySet<string>,
  activePaneIds: ReadonlySet<string>
): ReadonlySet<string> {
  if (prev.size === 0) {
    return prev;
  }
  let changed = false;
  const next = new Set<string>();
  for (const paneId of prev) {
    if (activePaneIds.has(paneId)) {
      next.add(paneId);
    } else {
      changed = true;
    }
  }
  return changed ? next : prev;
}

function notificationPanelId(paneId: string): string {
  return `agent-notifications-${paneId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

export default function AgentsPage() {
  const [data, setData] = useState<AgentPanesResponse | null>(null);
  const [error, setError] = useState("");
  const [collapsedPaneIds, setCollapsedPaneIds] = useState<ReadonlySet<string>>(() => new Set());
  const {
    authReady,
    isAuthenticated,
    currentUser,
    authBusy,
    loginError,
    signIn,
    signOut,
    markUnauthorized,
  } = useAuthSession();
  const isVisible = useDocumentVisibility();

  const load = useCallback(async () => {
    try {
      setError("");
      const next = await fetchAgentPanes();
      setData(next);
      const activePaneIds = new Set(next.panes.map((pane) => pane.pane_id));
      setCollapsedPaneIds((prev) => pruneCollapsedPaneIds(prev, activePaneIds));
    } catch (e) {
      const message = e instanceof Error ? e.message : "failed to fetch agent panes";
      if (message === "unauthorized") {
        markUnauthorized();
        setData(null);
        setCollapsedPaneIds(new Set());
        return;
      }
      setError(message);
    }
  }, [markUnauthorized]);

  useEffect(() => {
    if (!isAuthenticated || !isVisible) {
      return;
    }
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [isAuthenticated, isVisible, load]);

  async function onLogin(username: string, password: string): Promise<boolean> {
    const ok = await signIn(username, password);
    if (ok) {
      setData(null);
    }
    return ok;
  }

  async function onLogout() {
    await signOut();
    setData(null);
    setError("");
    setCollapsedPaneIds(new Set());
  }

  function toggleNotifications(paneId: string) {
    setCollapsedPaneIds((prev) => {
      const next = new Set(prev);
      if (next.has(paneId)) {
        next.delete(paneId);
      } else {
        next.add(paneId);
      }
      return next;
    });
  }

  if (!authReady) {
    return (
      <Box
        sx={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "linear-gradient(180deg, #EDF5FF 0%, #F7F9FC 65%)",
        }}
      >
        <Typography>loading...</Typography>
      </Box>
    );
  }

  if (!isAuthenticated) {
    return <LoginCard busy={authBusy} error={loginError} onLogin={onLogin} />;
  }

  const historyAvailable = data?.history.status === "available";
  const historyUnavailableMessage =
    data?.history.status === "missing"
      ? "No notification history is available."
      : data?.history.status === "unreadable"
        ? "Notification history is unavailable (could not be read)."
        : "";

  return (
    <Box
      sx={{
        minHeight: "100vh",
        pb: 6,
        background: "linear-gradient(180deg, #EDF5FF 0%, #F7F9FC 65%)",
      }}
    >
      <AppBar
        position="sticky"
        color="transparent"
        elevation={0}
        sx={{ backdropFilter: "blur(8px)", borderBottom: "1px solid #D8E2EE" }}
      >
        <Container maxWidth="xl" sx={{ minWidth: 0 }}>
          <Toolbar sx={{ gap: 1 }}>
            <IconButton component={Link} href="/" color="primary" aria-label="go to top">
              <TerminalIcon />
            </IconButton>
            <Typography variant="h6" component="h1" sx={{ flexGrow: 1 }}>
              AI Agents
            </Typography>
            <Button component={Link} href="/" color="primary" size="small">
              Dashboard
            </Button>
            {currentUser ? (
              <Avatar sx={{ width: 30, height: 30, bgcolor: "primary.main", fontSize: 13 }}>
                {currentUser.slice(0, 1).toUpperCase()}
              </Avatar>
            ) : null}
            <IconButton color="primary" onClick={onLogout} aria-label="logout">
              <LogoutIcon />
            </IconButton>
          </Toolbar>
        </Container>
      </AppBar>

      <Container maxWidth="xl" sx={{ mt: 3, minWidth: 0 }}>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mb: 2 }}>
          <Chip size="small" color="primary" variant="outlined" label={`API: ${API_LABEL}`} />
          {data?.tmux.running ? (
            <Chip size="small" color="success" variant="outlined" label={`Active agents: ${data.panes.length}`} />
          ) : null}
        </Stack>

        {error ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        ) : null}

        {!data && !error ? <Typography>loading...</Typography> : null}

        {data?.tmux.available === false ? (
          <Alert severity="warning" sx={{ mb: 2 }}>
            tmux not available
          </Alert>
        ) : null}

        {data?.tmux.available && data.tmux.running === false ? (
          <Alert severity="info" sx={{ mb: 2 }}>
            {data.tmux.error || "tmux server is not running"}
          </Alert>
        ) : null}

        {historyUnavailableMessage ? (
          <Alert
            severity={data?.history.status === "unreadable" ? "warning" : "info"}
            sx={{ mb: 2 }}
          >
            {historyUnavailableMessage}
          </Alert>
        ) : null}

        {data?.tmux.running && data.panes.length === 0 ? (
          <Card>
            <CardContent>
              <Typography color="text.secondary">No running AI agent panes found.</Typography>
            </CardContent>
          </Card>
        ) : null}

        {data?.tmux.running && data.panes.length > 0 ? (
          <Stack spacing={2}>
            {data.panes.map((pane) => {
              const isExpanded = !collapsedPaneIds.has(pane.pane_id);
              const panelId = notificationPanelId(pane.pane_id);
              const notificationKeys = buildNotificationKeys(pane.notifications);
              return (
                <Card key={`${pane.session_name}:${pane.window_id}:${pane.pane_id}`}>
                  <CardContent>
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      justifyContent="space-between"
                      alignItems={{ xs: "flex-start", sm: "center" }}
                      spacing={1}
                      sx={{ mb: 1 }}
                    >
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                        <SmartToyIcon fontSize="small" color="success" />
                        <Typography variant="h6" component="h2" sx={{ overflowWrap: "anywhere" }}>
                          {pane.window_name}
                        </Typography>
                        <Chip size="small" color="success" variant="outlined" label={pane.agent_label} />
                        <Chip size="small" label={`${pane.session_name} #${pane.window_index}`} />
                        <Chip size="small" label={pane.pane_id} />
                        {pane.pane_active ? <Chip size="small" color="primary" label="active" /> : null}
                      </Stack>

                      <Button
                        component={Link}
                        href={`/pane/${encodeURIComponent(pane.pane_id)}`}
                        aria-label={`Open pane ${pane.pane_id} (${pane.window_name})`}
                        variant="outlined"
                        size="small"
                        endIcon={<OpenInNewIcon fontSize="small" />}
                      >
                        Open Pane
                      </Button>
                    </Stack>

                    {pane.title && pane.title !== pane.agent_label ? (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: "block", mb: 1, overflowWrap: "anywhere" }}
                      >
                        title: {pane.title}
                      </Typography>
                    ) : null}

                    <Divider sx={{ my: 1.25 }} />

                    {!historyAvailable ? (
                      <Typography variant="body2" color="text.secondary">
                        No history is available.
                      </Typography>
                    ) : pane.notifications.length === 0 ? (
                      <Typography variant="body2" color="text.secondary">
                        No notifications yet.
                      </Typography>
                    ) : (
                      <Box>
                        <Button
                          size="small"
                          color="inherit"
                          onClick={() => toggleNotifications(pane.pane_id)}
                          aria-expanded={isExpanded}
                          aria-controls={panelId}
                          aria-label={`Notification history for ${pane.window_name} (${pane.notifications.length})`}
                          startIcon={
                            isExpanded ? (
                              <ExpandLessIcon fontSize="small" />
                            ) : (
                              <ExpandMoreIcon fontSize="small" />
                            )
                          }
                          sx={{
                            px: 0.5,
                            mb: isExpanded ? 1 : 0,
                            textTransform: "none",
                            color: "text.secondary",
                          }}
                        >
                          Notifications ({pane.notifications.length})
                        </Button>
                        <Collapse in={isExpanded} unmountOnExit id={panelId}>
                          <Stack
                            component="ol"
                            aria-label={`Notification history for ${pane.window_name}`}
                            spacing={1}
                            sx={{ listStyle: "none", m: 0, p: 0 }}
                          >
                            {pane.notifications.map((notification, index) => (
                              <Box component="li" key={notificationKeys[index]}>
                                <Paper variant="outlined" sx={{ p: 1.25, bgcolor: "#FAFCFF" }}>
                                  <Stack
                                    direction="row"
                                    spacing={1}
                                    alignItems="center"
                                    flexWrap="wrap"
                                    useFlexGap
                                    sx={{ mb: 0.5 }}
                                  >
                                    <Chip
                                      size="small"
                                      color={eventTypeColor(notification.event_type)}
                                      label={notification.event_type}
                                    />
                                    <Typography
                                      component="time"
                                      dateTime={notification.timestamp}
                                      variant="caption"
                                      color="text.secondary"
                                    >
                                      {formatTimestamp(notification.timestamp)}
                                    </Typography>
                                    {!notification.delivered ? (
                                      <Chip
                                        size="small"
                                        color="warning"
                                        variant="outlined"
                                        label="not delivered"
                                      />
                                    ) : null}
                                  </Stack>
                                  <Typography
                                    variant="body2"
                                    sx={{
                                      whiteSpace: "pre-wrap",
                                      overflowWrap: "anywhere",
                                      fontFamily: "inherit",
                                    }}
                                  >
                                    {decodeSlackText(notification.text)}
                                  </Typography>
                                </Paper>
                              </Box>
                            ))}
                          </Stack>
                        </Collapse>
                      </Box>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </Stack>
        ) : null}
      </Container>
    </Box>
  );
}
