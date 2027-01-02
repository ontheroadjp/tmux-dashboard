"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Alert,
  AppBar,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  IconButton,
  Stack,
  Toolbar,
  Typography,
} from "@mui/material";
import TerminalIcon from "@mui/icons-material/Terminal";
import BoltIcon from "@mui/icons-material/Bolt";
import LogoutIcon from "@mui/icons-material/Logout";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import { API_LABEL, fetchSnapshot, formatActionError, postAction, type Snapshot } from "../lib/api";
import { useAuthSession } from "../lib/useAuthSession";
import { useDocumentVisibility } from "../lib/useDocumentVisibility";
import { LoginCard } from "./_components/LoginCard";
import { NetworkPanel } from "./_components/NetworkPanel";
import { TmuxPanel } from "./_components/TmuxPanel";

const POLL_MS = 3000;

export default function Page() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string>("");
  const [creatingPane, setCreatingPane] = useState(false);
  const [createPaneError, setCreatePaneError] = useState("");
  const router = useRouter();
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
      const data = await fetchSnapshot();
      setSnapshot(data);
    } catch (e) {
      const message = e instanceof Error ? e.message : "failed to fetch snapshot";
      if (message === "unauthorized") {
        markUnauthorized();
        setSnapshot(null);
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
      setSnapshot(null);
    }
    return ok;
  }

  async function onLogout() {
    await signOut();
    setSnapshot(null);
    setCreatePaneError("");
  }

  async function onCreatePane() {
    try {
      setCreatingPane(true);
      setCreatePaneError("");
      const res = await postAction("create_dashboard_pane", {});
      const newPaneId = typeof res.pane_id === "string" ? res.pane_id.trim() : "";
      if (!newPaneId) {
        setCreatePaneError("failed to create pane");
        return;
      }
      router.push(`/pane/${encodeURIComponent(newPaneId)}`);
    } catch (e) {
      const message = e instanceof Error ? e.message : "action failed";
      if (message === "unauthorized") {
        markUnauthorized();
        setSnapshot(null);
        return;
      }
      setCreatePaneError(formatActionError(e));
    } finally {
      setCreatingPane(false);
    }
  }

  if (!authReady) {
    return (
      <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "linear-gradient(180deg, #EDF5FF 0%, #F7F9FC 65%)" }}>
        <Typography>loading...</Typography>
      </Box>
    );
  }

  if (!isAuthenticated) {
    return <LoginCard busy={authBusy} error={loginError} onLogin={onLogin} />;
  }

  return (
    <Box sx={{ minHeight: "100vh", pb: 6, background: "linear-gradient(180deg, #EDF5FF 0%, #F7F9FC 65%)" }}>
      <AppBar position="sticky" color="transparent" elevation={0} sx={{ backdropFilter: "blur(8px)", borderBottom: "1px solid #D8E2EE" }}>
        <Container maxWidth="xl" sx={{ minWidth: 0 }}>
          <Toolbar sx={{ gap: 1 }}>
            <IconButton color="primary" onClick={() => router.push("/")} aria-label="go to top">
              <TerminalIcon />
            </IconButton>
            <Typography variant="h6" component="h1" sx={{ flexGrow: 1 }}>
              tmux dashboard
            </Typography>
            <Button
              component={Link}
              href="/agents"
              color="primary"
              size="small"
              startIcon={<SmartToyIcon />}
            >
              AI Agents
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
        </Stack>
        {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}

        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "2fr 1fr" }, minWidth: 0 }}>
          <Box sx={{ gridColumn: { xs: "1 / -1", md: "1 / -1" } }}>
            <Card>
              <CardContent>
                <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                  <BoltIcon color="secondary" />
                  <Typography variant="h6">Allowed Actions</Typography>
                </Stack>
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                  {snapshot?.allowed_actions.map((item) => (
                    <Chip key={item} label={item} color="primary" variant="outlined" />
                  ))}
                </Stack>
              </CardContent>
            </Card>
          </Box>

          <Box sx={{ minWidth: 0 }}>
            <TmuxPanel
              tmux={snapshot?.tmux ?? null}
              canCreatePane={Boolean(snapshot?.allowed_actions.includes("create_dashboard_pane"))}
              creatingPane={creatingPane}
              createPaneError={createPaneError}
              onCreatePane={() => void onCreatePane()}
              onSelectPane={(paneId) => router.push(`/pane/${encodeURIComponent(paneId)}`)}
            />
          </Box>

          <Box sx={{ minWidth: 0 }}>
            <NetworkPanel network={snapshot?.network ?? null} />
          </Box>
        </Box>
      </Container>
    </Box>
  );
}
