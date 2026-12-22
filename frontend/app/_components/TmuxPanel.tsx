"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, Box, Button, Card, CardContent, Chip, Paper, Stack, Tab, Tabs, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import HubIcon from "@mui/icons-material/Hub";
import type { Snapshot } from "../../lib/api";
import { titleIcon } from "../../lib/titleIcon";

type TmuxPanelProps = {
  tmux: Snapshot["tmux"] | null;
  canCreatePane: boolean;
  creatingPane: boolean;
  createPaneError: string;
  onCreatePane: () => void;
  onSelectPane: (paneId: string) => void;
};

export function sessionOrder(name: string): [number, string] {
  const m = name.match(/\d+/);
  if (!m) {
    return [Number.POSITIVE_INFINITY, name];
  }
  return [Number.parseInt(m[0], 10), name];
}

export function sortSessions<T extends { name: string }>(sessions: T[]): T[] {
  return [...sessions].sort((a, b) => {
    const [aNum, aName] = sessionOrder(a.name);
    const [bNum, bName] = sessionOrder(b.name);
    if (aNum !== bNum) {
      return aNum - bNum;
    }
    return aName.localeCompare(bName);
  });
}

export function TmuxPanel({
  tmux,
  canCreatePane,
  creatingPane,
  createPaneError,
  onCreatePane,
  onSelectPane,
}: TmuxPanelProps) {
  const [selectedSessionName, setSelectedSessionName] = useState("");
  const [selectedWindowId, setSelectedWindowId] = useState("");

  const sortedSessions = useMemo(
    () => sortSessions(tmux?.sessions ?? []),
    [tmux?.sessions]
  );

  const selectedSession = useMemo(
    () => sortedSessions.find((session) => session.name === selectedSessionName) ?? null,
    [sortedSessions, selectedSessionName]
  );

  const sortedWindows = useMemo(() => {
    const windows = selectedSession?.windows ?? [];
    return [...windows].sort((a, b) => a.index - b.index);
  }, [selectedSession]);

  const selectedWindow = useMemo(
    () => sortedWindows.find((window) => window.id === selectedWindowId) ?? null,
    [sortedWindows, selectedWindowId]
  );

  useEffect(() => {
    if (!sortedSessions.length) {
      if (selectedSessionName) {
        setSelectedSessionName("");
      }
      if (selectedWindowId) {
        setSelectedWindowId("");
      }
      return;
    }

    const sessionExists = sortedSessions.some((session) => session.name === selectedSessionName);
    const nextSessionName = sessionExists ? selectedSessionName : sortedSessions[0].name;
    if (nextSessionName !== selectedSessionName) {
      setSelectedSessionName(nextSessionName);
    }

    const currentSession = sortedSessions.find((session) => session.name === nextSessionName);
    const windows = [...(currentSession?.windows ?? [])].sort((a, b) => a.index - b.index);

    if (!windows.length) {
      if (selectedWindowId) {
        setSelectedWindowId("");
      }
      return;
    }

    const windowExists = windows.some((window) => window.id === selectedWindowId);
    const nextWindowId = windowExists ? selectedWindowId : windows[0].id;
    if (nextWindowId !== selectedWindowId) {
      setSelectedWindowId(nextWindowId);
    }
  }, [sortedSessions, selectedSessionName, selectedWindowId]);

  return (
    <Card>
      <CardContent>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mb: 1 }}>
          <Stack direction="row" alignItems="center" spacing={1}>
            <HubIcon color="primary" />
            <Typography variant="h6">tmux</Typography>
          </Stack>
          <Button
            variant="contained"
            size="small"
            startIcon={<AddIcon />}
            disabled={!tmux || tmux.available === false || !canCreatePane || creatingPane}
            onClick={onCreatePane}
          >
            Create New Pane
          </Button>
        </Stack>
        {createPaneError ? <Alert severity="error" sx={{ mb: 1 }}>{createPaneError}</Alert> : null}
        {!tmux ? <Typography>loading...</Typography> : null}
        {tmux?.available === false ? <Alert severity="warning">tmux not available</Alert> : null}
        {tmux?.running === false ? <Alert severity="info">{tmux.error || "tmux server is not running"}</Alert> : null}

        <Stack spacing={1.5} sx={{ mt: 1.5 }}>
          <Box
            sx={{
              display: "grid",
              gap: 1,
              gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(auto-fill, minmax(180px, 1fr))" },
              minWidth: 0,
            }}
          >
            {sortedSessions.map((session) => (
              <Card
                key={session.name}
                variant={session.name === selectedSessionName ? "elevation" : "outlined"}
                sx={{
                  cursor: "pointer",
                  borderColor: session.name === selectedSessionName ? "primary.main" : "divider",
                  bgcolor: session.name === selectedSessionName ? "#00639A" : "background.paper",
                  color: session.name === selectedSessionName ? "#FFFFFF" : "text.primary",
                }}
                onClick={() => {
                  setSelectedSessionName(session.name);
                  const minWindow = [...session.windows].sort((a, b) => a.index - b.index)[0];
                  setSelectedWindowId(minWindow?.id ?? "");
                }}
              >
                <CardContent sx={{ pb: "16px !important" }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography variant="subtitle2">{session.name}</Typography>
                    {session.attached ? <Chip size="small" color="success" label="attached" /> : null}
                  </Stack>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    windows: {session.window_count}
                  </Typography>
                </CardContent>
              </Card>
            ))}
          </Box>

          {selectedSession ? (
            <Paper variant="outlined" sx={{ p: 1.25, minWidth: 0 }}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                session: {selectedSession.name}
              </Typography>

              <Tabs
                value={selectedWindowId || false}
                onChange={(_, value) => setSelectedWindowId(String(value))}
                variant="scrollable"
                scrollButtons="auto"
                sx={{ mb: 1 }}
              >
                {sortedWindows.map((window) => (
                  <Tab key={window.id} value={window.id} label={`#${window.index} ${window.name}`} />
                ))}
              </Tabs>

              {selectedWindow ? (
                <Stack spacing={0.75}>
                  {selectedWindow.panes.map((pane) => (
                    <Paper
                      key={pane.id}
                      variant="outlined"
                      sx={{
                        p: 1,
                        minWidth: 0,
                        bgcolor: "#FFFFFF",
                        cursor: "pointer",
                        "&:hover": { borderColor: "primary.main" },
                      }}
                      onClick={() => onSelectPane(pane.id)}
                    >
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <Typography variant="body2">pane No.{pane.index}</Typography>
                        <Chip size="small" label={pane.id} />
                        {pane.active ? <Chip size="small" color="primary" label="active" /> : null}
                        <Chip size="small" label={`pid ${pane.pid}`} />
                      </Stack>
                      <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                        cmd: {pane.current_command}
                      </Typography>
                      <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                        path: {pane.current_path}
                      </Typography>
                      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ overflowWrap: "anywhere" }}>
                        {titleIcon(pane.title)}
                        <Typography variant="body2">title: {pane.title}</Typography>
                      </Stack>
                      {pane.process.command ? (
                        <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                          process: {pane.process.command}
                        </Typography>
                      ) : null}
                    </Paper>
                  ))}
                </Stack>
              ) : (
                <Typography variant="body2">window not selected</Typography>
              )}
            </Paper>
          ) : (
            <Typography variant="body2">session not selected</Typography>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
