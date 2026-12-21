"use client";

import { FormEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CssBaseline,
  Dialog,
  DialogContent,
  DialogTitle,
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
  Tab,
  Tabs,
  TextField,
  ThemeProvider,
  Typography,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CloseIcon from "@mui/icons-material/Close";
import KeyboardIcon from "@mui/icons-material/Keyboard";
import MenuIcon from "@mui/icons-material/Menu";
import TerminalIcon from "@mui/icons-material/Terminal";
import VerticalAlignBottomIcon from "@mui/icons-material/VerticalAlignBottom";
import { parseTerminalColors, terminalDefaults } from "../../../lib/terminal-colors";
import { fetchPaneDetail, fetchSession, fetchSnapshot, postAction, type PaneDetail } from "../../../lib/api";
import { dashboardTheme } from "../../../lib/theme";
import { titleIcon } from "../../../lib/titleIcon";

const POLL_MS = 3000;
const OUTPUT_BUTTON_SIZE = 44;
const OUTPUT_BUTTON_INSET = 12;
const FOLLOW_UP_BUTTON_HEIGHT = 44;
const FOLLOW_UP_BUTTON_GAP = 16;
const CLEAR_TERMINAL_LINE = "C-u";

const outputButtonSx = {
  width: OUTPUT_BUTTON_SIZE,
  height: OUTPUT_BUTTON_SIZE,
  bgcolor: "background.paper",
  color: "primary.main",
  boxShadow: 2,
  pointerEvents: "auto",
  "&:hover, &.Mui-focusVisible": { bgcolor: "#EDF5FF" },
  "&.Mui-disabled": { bgcolor: "background.paper" },
} as const;

const followUpButtonSx = {
  minHeight: FOLLOW_UP_BUTTON_HEIGHT,
  borderRadius: 1,
  pointerEvents: "auto",
} as const;

type PaneTab = PaneDetail["pane"];
type PaneSelection = { paneId: string };
type WindowTab = {
  id: string;
  index: number;
  name: string;
  active: boolean;
  panes: PaneTab[];
};

type PendingInput =
  | { kind: "send"; paneId: string; afterLoad: number; draftRevision: number }
  | { kind: "quick"; paneId: string };

type CommandCategoryId = "ai" | "zsh";
type CommandCategory = {
  id: CommandCategoryId;
  label: string;
  commands: readonly string[];
};

const COMMAND_CATEGORIES: readonly CommandCategory[] = [
  {
    id: "ai",
    label: "AIエージェント",
    commands: ["/clear", "/compact", "/exit", "/btw", "/help", "/status", "/model", "/new", "/resume"],
  },
  {
    id: "zsh",
    label: "zsh",
    commands: ["ls", "cd", "pwd"],
  },
];

export default function PanePage() {
  const params = useParams<{ paneId: string }>();
  const router = useRouter();
  const paneIdParam = decodeURIComponent(params.paneId ?? "");

  const [authReady, setAuthReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [detail, setDetail] = useState<PaneDetail | null>(null);
  const [loadedSelection, setLoadedSelection] = useState<PaneSelection | null>(null);
  const [sessionWindows, setSessionWindows] = useState<WindowTab[]>([]);
  const [activePaneId, setActivePaneId] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarWindowId, setSidebarWindowId] = useState("");
  const [commandDialogOpen, setCommandDialogOpen] = useState(false);
  const [commandTab, setCommandTab] = useState<CommandCategoryId>("ai");
  const [allowedActions, setAllowedActions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [keys, setKeys] = useState("");
  const [isKeysFocused, setIsKeysFocused] = useState(false);
  const [inputExpanded, setInputExpanded] = useState(false);
  const [pendingInput, setPendingInput] = useState<PendingInput | null>(null);
  const draftRevisionRef = useRef(0);
  const [outputLoad, setOutputLoad] = useState(0);
  const selectedPaneRef = useRef<PaneSelection>({ paneId: paneIdParam });
  const nextLoadRef = useRef(0);
  const appliedLoadRef = useRef(0);
  const outputRef = useRef<HTMLDivElement | null>(null);
  const keyboardButtonRef = useRef<HTMLButtonElement | null>(null);
  const actionPaneId = activePaneId || detail?.pane.id || paneIdParam;
  const showFollowUp = !inputExpanded
    && pendingInput !== null
    && pendingInput.paneId === actionPaneId
    && pendingInput.paneId === detail?.pane.id
    && (pendingInput.kind === "quick" || outputLoad >= pendingInput.afterLoad);

  const allowed = useMemo(() => new Set(allowedActions), [allowedActions]);

  const selectPane = useCallback((paneId: string) => {
    if (selectedPaneRef.current.paneId !== paneId) {
      selectedPaneRef.current = { paneId };
      setPendingInput(null);
    }
    setActivePaneId(paneId);
  }, []);

  const load = useCallback(async (targetPaneId: string) => {
    if (!targetPaneId) {
      setError("paneId is required");
      return;
    }

    const selection = selectedPaneRef.current;
    if (targetPaneId !== selection.paneId) return;

    const loadId = ++nextLoadRef.current;
    try {
      setError("");
      const [paneDetail, snapshot] = await Promise.all([fetchPaneDetail(targetPaneId), fetchSnapshot()]);
      if (selection !== selectedPaneRef.current || loadId < appliedLoadRef.current) return;

      appliedLoadRef.current = loadId;
      setDetail(paneDetail);
      setLoadedSelection(selection);
      setOutputLoad(loadId);
      setAllowedActions(snapshot.allowed_actions);

      const session = snapshot.tmux.sessions.find((item) => item.name === paneDetail.session.name);
      const windows: WindowTab[] = (session?.windows ?? []).map((window) => ({
        id: window.id,
        index: window.index,
        name: window.name,
        active: window.active,
        panes: window.panes as PaneTab[],
      }));
      const hasCurrentWindow = windows.some((window) => window.id === paneDetail.window.id);
      if (!hasCurrentWindow) {
        windows.push({
          id: paneDetail.window.id,
          index: paneDetail.window.index,
          name: paneDetail.window.name,
          active: paneDetail.window.active,
          panes: [paneDetail.pane],
        });
      }
      setSessionWindows(windows);

      const currentWindow = windows.find((window) => window.id === paneDetail.window.id);
      const panes = currentWindow?.panes ?? [paneDetail.pane];

      if (!panes.some((pane) => pane.id === targetPaneId)) {
        const nextPaneId = panes[0]?.id ?? targetPaneId;
        selectPane(nextPaneId);
      }
    } catch (e) {
      if (selection !== selectedPaneRef.current || loadId < appliedLoadRef.current) return;

      const message = e instanceof Error ? e.message : "failed to load pane";
      if (message === "unauthorized") {
        setIsAuthenticated(false);
        return;
      }
      setError(message);
    }
  }, [selectPane]);

  useEffect(() => {
    selectPane(paneIdParam);
  }, [paneIdParam, selectPane]);

  useEffect(() => {
    async function checkSession() {
      try {
        const session = await fetchSession();
        setIsAuthenticated(session.authenticated);
      } finally {
        setAuthReady(true);
      }
    }
    checkSession();
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    const targetPaneId = activePaneId || paneIdParam;
    if (!targetPaneId) {
      return;
    }

    void load(targetPaneId);
    const timer = window.setInterval(() => {
      if (!isKeysFocused) {
        void load(targetPaneId);
      }
    }, POLL_MS);

    return () => window.clearInterval(timer);
  }, [isAuthenticated, activePaneId, paneIdParam, isKeysFocused, load]);

  useLayoutEffect(() => {
    if (!isAuthenticated || !loadedSelection || loadedSelection !== selectedPaneRef.current) return;

    const output = outputRef.current;
    output?.scrollTo({ top: output.scrollHeight, behavior: "instant" });
  }, [isAuthenticated, loadedSelection]);

  function scrollToLatest() {
    const output = outputRef.current;
    output?.scrollTo({ top: output.scrollHeight });
  }

  useEffect(() => {
    if (showFollowUp) scrollToLatest();
  }, [showFollowUp, pendingInput]);

  async function runAction(
    action: string,
    payload: Record<string, unknown>,
    refreshInBackground = false
  ) {
    const resolvedTargetPaneId = String(
      payload.target_pane ?? (activePaneId || detail?.pane.id || paneIdParam || "")
    ).trim();
    const normalizedPayload =
      action === "send_keys"
        ? { ...payload, target_pane: resolvedTargetPaneId }
        : payload;

    if (action === "send_keys" && !resolvedTargetPaneId) {
      setError("target pane is unavailable");
      return null;
    }

    try {
      setBusy(true);
      setError("");
      await postAction(action, normalizedPayload);
      const rawTargetPaneId =
        normalizedPayload.target_pane ?? (activePaneId || detail?.pane.id || paneIdParam);
      const targetPaneId = String(rawTargetPaneId);
      const refreshAfter = nextLoadRef.current + 1;
      if (refreshInBackground) {
        void load(targetPaneId);
      } else {
        await load(targetPaneId);
      }
      return refreshAfter;
    } catch (e) {
      const message = e instanceof Error ? e.message : "action failed";
      if (message === "unauthorized") {
        setIsAuthenticated(false);
        return null;
      }
      setError(message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  function showSentInput(input: PendingInput | null) {
    keyboardButtonRef.current?.focus();
    setIsKeysFocused(false);
    setInputExpanded(false);
    setPendingInput(input);
  }

  async function onSendKeys(e: FormEvent) {
    e.preventDefault();
    if (!actionPaneId) return;

    const isEmptyInput = keys.trim() === "";
    const payloadKeys = isEmptyInput ? [CLEAR_TERMINAL_LINE] : ["-l", keys];
    const draftRevision = draftRevisionRef.current;
    const selection = selectedPaneRef.current;
    const sent = await runAction("send_keys", { target_pane: actionPaneId, keys: payloadKeys }, true);
    if (sent === null || selectedPaneRef.current !== selection) return;

    if (isEmptyInput) {
      showSentInput(null);
      scrollToLatest();
      return;
    }

    showSentInput({ kind: "send", paneId: actionPaneId, afterLoad: sent, draftRevision });
  }

  async function finishInput(key: "Enter" | typeof CLEAR_TERMINAL_LINE) {
    const selection = selectedPaneRef.current;
    if (!showFollowUp || pendingInput === null || selection.paneId !== pendingInput.paneId) return;

    keyboardButtonRef.current?.focus();
    const sent = await runAction("send_keys", { target_pane: pendingInput.paneId, keys: [key] }, true);
    if (sent === null || selectedPaneRef.current !== selection) return;

    if (key === "Enter" && pendingInput.kind === "send" && draftRevisionRef.current === pendingInput.draftRevision) {
      updateDraft("");
    }
    setPendingInput(null);
  }

  function onSendEscape() {
    const targetPaneId = activePaneId || detail?.pane.id || paneIdParam;
    if (!targetPaneId) {
      return;
    }

    void runAction("send_keys", { target_pane: targetPaneId, keys: ["Escape"] });
  }

  function updateDraft(value: string) {
    draftRevisionRef.current += 1;
    setKeys(value);
  }

  async function onQuickSend(text: string) {
    if (!actionPaneId || detail?.pane.id !== actionPaneId) return;

    const selection = selectedPaneRef.current;
    const sent = await runAction("send_keys", { target_pane: actionPaneId, keys: ["-l", text] }, true);
    if (sent === null || selectedPaneRef.current !== selection) return;

    showSentInput({ kind: "quick", paneId: actionPaneId });
  }

  const activeWindowId = detail?.window.id ?? "";
  const sortedWindows = useMemo(
    () => [...sessionWindows].sort((a, b) => a.index - b.index),
    [sessionWindows]
  );
  const effectiveSidebarWindowId = sortedWindows.some((window) => window.id === sidebarWindowId)
    ? sidebarWindowId
    : (activeWindowId || sortedWindows[0]?.id || "");
  const selectedSidebarWindow = sortedWindows.find((window) => window.id === effectiveSidebarWindowId) ?? null;
  const sortedSidebarPanes = useMemo(
    () => [...(selectedSidebarWindow?.panes ?? [])].sort((a, b) => a.index - b.index),
    [selectedSidebarWindow]
  );
  const activeCommandCategory = COMMAND_CATEGORIES.find((category) => category.id === commandTab) ?? COMMAND_CATEGORIES[0];

  function toggleInput() {
    if (inputExpanded) {
      setIsKeysFocused(false);
    }
    setInputExpanded(!inputExpanded);
  }

  function openSidebar() {
    setSidebarWindowId(activeWindowId || sortedWindows[0]?.id || "");
    setSidebarOpen(true);
  }

  function closeSidebar() {
    setSidebarOpen(false);
  }

  function handleSidebarWindowChange(nextWindowId: string) {
    setSidebarWindowId(nextWindowId);
  }

  function handleSidebarPaneSelect(nextPaneId: string) {
    closeSidebar();
    if (nextPaneId === actionPaneId) {
      return;
    }
    selectPane(nextPaneId);
    router.push(`/pane/${encodeURIComponent(nextPaneId)}`);
    void load(nextPaneId);
  }

  function openCommandDialog() {
    setCommandDialogOpen(true);
  }

  function closeCommandDialog() {
    setCommandDialogOpen(false);
  }

  function handleCommandQuickSend(command: string) {
    closeCommandDialog();
    void onQuickSend(command);
  }

  if (!authReady) {
    return (
      <ThemeProvider theme={dashboardTheme}>
        <CssBaseline />
        <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "linear-gradient(180deg, #EDF5FF 0%, #F7F9FC 65%)" }}>
          <Typography>loading...</Typography>
        </Box>
      </ThemeProvider>
    );
  }

  if (!isAuthenticated) {
    return (
      <ThemeProvider theme={dashboardTheme}>
        <CssBaseline />
        <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "linear-gradient(180deg, #EDF5FF 0%, #F7F9FC 65%)", p: 2 }}>
          <Card sx={{ width: "100%", maxWidth: 460 }}>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 1 }}>unauthorized</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                ログインセッションがありません。トップページでログインしてください。
              </Typography>
              <Button variant="contained" onClick={() => router.push("/")}>go to top</Button>
            </CardContent>
          </Card>
        </Box>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={dashboardTheme}>
      <CssBaseline />
      <Box
        component="main"
        sx={{
          width: "100%",
          height: "100vh",
          "@supports (height: 100dvh)": { height: "100dvh" },
          display: "grid",
          gridTemplateRows: "auto minmax(0, 1fr) auto",
          overflow: "hidden",
        }}
      >
        <Box>{error ? <Alert severity="error">{error}</Alert> : null}</Box>
        <Box sx={{ position: "relative", minHeight: 0, minWidth: 0, display: "grid", gridTemplateRows: "minmax(0, 1fr)" }}>
          <Box
            ref={outputRef}
            role="region"
            aria-label="Pane output"
            sx={{
              minHeight: 0,
              p: 1.5,
              paddingTop: `${OUTPUT_BUTTON_SIZE + 2 * OUTPUT_BUTTON_INSET}px`,
              paddingBottom: `${OUTPUT_BUTTON_SIZE + 2 * OUTPUT_BUTTON_INSET + (showFollowUp ? FOLLOW_UP_BUTTON_HEIGHT + FOLLOW_UP_BUTTON_GAP : 0)}px`,
              overflow: "auto",
              scrollBehavior: "smooth",
              "@media (prefers-reduced-motion: reduce)": { scrollBehavior: "auto" },
              ...(detail?.output_ansi || detail?.output_palette
                ? terminalDefaults(detail.output_palette)
                : { backgroundColor: "#FCFDFF" }),
              fontFamily: "monospace",
              fontSize: 13,
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
              userSelect: "text",
              WebkitUserSelect: "text",
            }}
          >
            {detail?.output_ansi
              ? parseTerminalColors(detail.output_ansi, detail.output_palette).map(({ offset, text, style }) => (
                <span key={offset} style={style}>{text}</span>
              ))
              : detail ? detail.output || "(empty)" : "loading..."}
          </Box>
          <IconButton
            aria-label="Open window and pane switcher"
            aria-expanded={sidebarOpen}
            aria-controls={sidebarOpen ? "pane-switcher-drawer" : undefined}
            disabled={!detail}
            onClick={openSidebar}
            sx={{
              ...outputButtonSx,
              position: "absolute",
              top: `${OUTPUT_BUTTON_INSET}px`,
              left: `${OUTPUT_BUTTON_INSET}px`,
              ...(sidebarOpen && { bgcolor: "#EDF5FF" }),
            }}
          >
            <MenuIcon />
          </IconButton>
          {showFollowUp && pendingInput ? (
            <Stack
              role="group"
              aria-label="Sent input controls"
              direction="row"
              spacing={1}
              sx={{
                position: "absolute",
                bottom: `${OUTPUT_BUTTON_SIZE + OUTPUT_BUTTON_INSET + FOLLOW_UP_BUTTON_GAP}px`,
                insetInline: `${OUTPUT_BUTTON_INSET}px`,
                justifyContent: "center",
                pointerEvents: "none",
              }}
            >
              <Button
                variant="contained"
                disabled={!allowed.has("send_keys") || busy}
                onClick={() => void finishInput("Enter")}
                sx={followUpButtonSx}
              >
                Send Enter
              </Button>
              {pendingInput.kind === "quick" ? (
                <Button
                  variant="outlined"
                  disabled={busy}
                  onClick={() => {
                    keyboardButtonRef.current?.focus();
                    setPendingInput(null);
                  }}
                  sx={{ ...followUpButtonSx, bgcolor: "background.paper" }}
                >
                  Close
                </Button>
              ) : (
                <Button
                  variant="contained"
                  color="error"
                  disabled={!allowed.has("send_keys") || busy}
                  onClick={() => void finishInput(CLEAR_TERMINAL_LINE)}
                  sx={followUpButtonSx}
                >
                  Cancel
                </Button>
              )}
            </Stack>
          ) : null}
          <Box
            role="group"
            aria-label="Pane controls"
            sx={{
              position: "absolute",
              insetInline: OUTPUT_BUTTON_INSET + "px",
              bottom: OUTPUT_BUTTON_INSET + "px",
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              pointerEvents: "none",
            }}
          >
            <IconButton
              aria-label="Back to dashboard"
              onClick={() => router.push("/")}
              sx={{ ...outputButtonSx, justifySelf: "start" }}
            >
              <ArrowBackIcon />
            </IconButton>
            <IconButton
              aria-label="Jump to latest output"
              disabled={!detail}
              onClick={() => {
                const output = outputRef.current;
                output?.scrollTo({ top: output.scrollHeight });
              }}
              sx={{ ...outputButtonSx, justifySelf: "center" }}
            >
              <VerticalAlignBottomIcon />
            </IconButton>
            <IconButton
              ref={keyboardButtonRef}
              aria-label={inputExpanded ? "Hide input" : "Show input"}
              aria-expanded={inputExpanded}
              aria-controls={detail ? "pane-input" : undefined}
              disabled={!detail}
              onClick={toggleInput}
              sx={{
                ...outputButtonSx,
                justifySelf: "end",
                ...(inputExpanded && { bgcolor: "#EDF5FF" }),
              }}
            >
              <KeyboardIcon />
            </IconButton>
          </Box>
        </Box>

        {detail ? (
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
            <Box sx={{ px: 1.5, py: 0.5, display: "flex" }}>
              <Button
                variant="outlined"
                size="small"
                startIcon={<TerminalIcon fontSize="small" />}
                onClick={openCommandDialog}
                aria-haspopup="dialog"
                aria-expanded={commandDialogOpen}
                aria-controls={commandDialogOpen ? "pane-command-dialog" : undefined}
              >
                コマンド
              </Button>
            </Box>
            <Box
              id="pane-input"
              inert={!inputExpanded}
              sx={{
                display: "grid",
                gridTemplateRows: inputExpanded ? "1fr" : "0fr",
                transition: "grid-template-rows 240ms ease",
                "@media (prefers-reduced-motion: reduce)": { transition: "none" },
              }}
            >
              <Box sx={{ minHeight: 0, overflow: "hidden" }}>
                <Box sx={{ px: 1.5, pb: 1.5, maxHeight: "40vh", "@supports (height: 100dvh)": { maxHeight: "40dvh" }, overflowY: "auto" }}>
                  <Box sx={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 1, mb: 1.5 }}>
                    {["1", "2", "3", "OK", "Yes"].map((label) => (
                      <Button
                        key={label}
                        variant="outlined"
                        size="small"
                        disabled={!allowed.has("send_keys") || busy}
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
                      onChange={(e) => updateDraft(e.target.value)}
                      onFocus={() => setIsKeysFocused(true)}
                      onBlur={() => setIsKeysFocused(false)}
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
                      <Button type="submit" variant="contained" fullWidth disabled={!allowed.has("send_keys") || busy}>Send Key</Button>
                      <Button type="button" variant="contained" color="error" fullWidth disabled={!allowed.has("send_keys") || busy} onClick={() => updateDraft("")}>Clear</Button>
                      <Button type="button" variant="outlined" fullWidth disabled={!allowed.has("send_keys") || busy} onClick={onSendEscape}>ESC</Button>
                    </Box>
                  </Stack>
                </Box>
              </Box>
            </Box>
          </Box>
        ) : null}

        <Drawer
          anchor="left"
          open={sidebarOpen}
          onClose={closeSidebar}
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
                {detail?.session.name ?? "Session"}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Window / Pane 切り替え
              </Typography>
            </Box>
            <IconButton aria-label="Close sidebar" onClick={closeSidebar} size="small">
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
                value={effectiveSidebarWindowId}
                label="Window"
                onChange={(e) => handleSidebarWindowChange(String(e.target.value))}
              >
                {sortedWindows.map((window) => (
                  <MenuItem key={window.id} value={window.id}>
                    {`#${window.index} ${window.name || "(no name)"}`}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
              Panes ({sortedSidebarPanes.length})
            </Typography>
            <List disablePadding sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
              {sortedSidebarPanes.map((pane) => {
                const isCurrent = pane.id === actionPaneId;
                return (
                  <ListItemButton
                    key={pane.id}
                    selected={isCurrent}
                    onClick={() => handleSidebarPaneSelect(pane.id)}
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

        <Dialog
          open={commandDialogOpen}
          onClose={closeCommandDialog}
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
            sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", py: 1.5, px: 2 }}
          >
            コマンド
            <IconButton aria-label="Close commands" onClick={closeCommandDialog} size="small">
              <CloseIcon />
            </IconButton>
          </DialogTitle>
          <Tabs
            value={commandTab}
            onChange={(_, value: CommandCategoryId) => setCommandTab(value)}
            variant="fullWidth"
            sx={{ borderBottom: 1, borderColor: "divider" }}
          >
            {COMMAND_CATEGORIES.map((category) => (
              <Tab key={category.id} value={category.id} label={category.label} />
            ))}
          </Tabs>
          <DialogContent sx={{ p: 2 }}>
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 1 }}>
              {activeCommandCategory.commands.map((command) => (
                <Button
                  key={command}
                  variant="outlined"
                  size="medium"
                  disabled={!allowed.has("send_keys") || busy}
                  onClick={() => handleCommandQuickSend(command)}
                  sx={{ minWidth: 0, px: 1, fontFamily: "monospace" }}
                  fullWidth
                >
                  {command}
                </Button>
              ))}
            </Box>
          </DialogContent>
        </Dialog>
      </Box>
    </ThemeProvider>
  );
}
