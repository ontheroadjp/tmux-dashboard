"use client";

import { FormEvent, MouseEvent as ReactMouseEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CssBaseline,
  IconButton,
  Menu,
  MenuItem,
  Stack,
  TextField,
  ThemeProvider,
  Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import KeyboardIcon from "@mui/icons-material/Keyboard";
import VerticalAlignBottomIcon from "@mui/icons-material/VerticalAlignBottom";
import { fetchPaneDetail, fetchSession, fetchSnapshot, postAction, type PaneDetail } from "../../../lib/api";
import { dashboardTheme } from "../../../lib/theme";

const POLL_MS = 3000;
const QUICK_SEND_CHECK_MS = 3000;
const PROMPT_END = /[$#>%❯]$/u;
const OUTPUT_BUTTON_SIZE = 44;
const OUTPUT_BUTTON_INSET = 12;
const FOLLOW_UP_ROW_HEIGHT = 44;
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

type PaneTab = PaneDetail["pane"];
type PaneSelection = { paneId: string };
type WindowTab = {
  id: string;
  index: number;
  name: string;
  active: boolean;
  panes: PaneTab[];
};

function hasSameOutputIgnoringEcho(before: string, after: string, text: string) {
  if (before === after) return true;

  const beforeLines = before.replace(/\n$/, "").split("\n");
  const afterLines = after.replace(/\n$/, "").split("\n");
  const inputLine = after.trimEnd().split("\n").length - 1;
  const previous = beforeLines[inputLine];
  const current = afterLines[inputLine];

  if (beforeLines.length === afterLines.length
    && beforeLines.every((line, index) => index === inputLine || line === afterLines[index])) {
    // capture-pane omits blank cells at the end of a prompt until input follows them.
    if (PROMPT_END.test(previous) && current === `${previous} ${text}`) return true;

    for (let offset = current.indexOf(text); offset !== -1; offset = current.indexOf(text, offset + 1)) {
      if (current.slice(0, offset) + current.slice(offset + text.length) === previous) return true;
    }
    return false;
  }

  // A label split at the right edge can use a blank row or scroll the capture by one row.
  const precedingLine = inputLine - 1;
  if (precedingLine < 0) return false;

  const usedBlankRow = beforeLines.length === afterLines.length
    && previous === ""
    && beforeLines.every((line, index) => index === precedingLine || index === inputLine || line === afterLines[index]);
  const droppedRows = beforeLines.length + 1 - afterLines.length;
  const scrolledOneRow = inputLine === afterLines.length - 1
    && (droppedRows === 0 || droppedRows === 1)
    && beforeLines.slice(droppedRows, -1).every((line, index) => line === afterLines[index]);
  if (!usedBlankRow && !scrolledOneRow) return false;

  const beforeWrap = usedBlankRow ? beforeLines[precedingLine] : beforeLines[beforeLines.length - 1];
  const afterWrap = afterLines[precedingLine];
  for (let split = scrolledOneRow && !usedBlankRow ? 0 : 1; split < text.length; split += 1) {
    if (current !== text.slice(split)) continue;
    const head = text.slice(0, split);
    if (afterWrap === beforeWrap + head || (head && PROMPT_END.test(beforeWrap) && afterWrap === `${beforeWrap} ${head}`)) {
      return true;
    }
  }
  return false;
}

export default function PanePage() {
  const params = useParams<{ paneId: string }>();
  const router = useRouter();
  const paneIdParam = decodeURIComponent(params.paneId ?? "");

  const [authReady, setAuthReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [detail, setDetail] = useState<PaneDetail | null>(null);
  const [sessionWindows, setSessionWindows] = useState<WindowTab[]>([]);
  const [activePaneId, setActivePaneId] = useState("");
  const [windowMenuAnchorEl, setWindowMenuAnchorEl] = useState<HTMLElement | null>(null);
  const [allowedActions, setAllowedActions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [keys, setKeys] = useState("");
  const [isKeysFocused, setIsKeysFocused] = useState(false);
  const [inputExpanded, setInputExpanded] = useState(false);
  const [pendingInput, setPendingInput] = useState<{ paneId: string; afterLoad: number; draftRevision: number | null } | null>(null);
  const [quickSendCheck, setQuickSendCheck] = useState<{ selection: PaneSelection; before: string; text: string; checkAt: number; firstComparisonLoad?: number } | null>(null);
  const draftRevisionRef = useRef(0);
  const [outputLoad, setOutputLoad] = useState(0);
  const selectedPaneRef = useRef<PaneSelection>({ paneId: paneIdParam });
  const nextLoadRef = useRef(0);
  const latestLoadRef = useRef<{ selection: PaneSelection; paneDetail: PaneDetail; loadId: number } | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);
  const keyboardButtonRef = useRef<HTMLButtonElement | null>(null);
  const actionPaneId = activePaneId || detail?.pane.id || paneIdParam;
  const showFollowUp = !inputExpanded
    && pendingInput !== null
    && pendingInput.paneId === actionPaneId
    && pendingInput.paneId === detail?.pane.id
    && outputLoad >= pendingInput.afterLoad;

  const allowed = useMemo(() => new Set(allowedActions), [allowedActions]);

  const selectPane = useCallback((paneId: string) => {
    if (selectedPaneRef.current.paneId !== paneId) {
      selectedPaneRef.current = { paneId };
      setPendingInput(null);
      setQuickSendCheck(null);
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
      if (selection !== selectedPaneRef.current || loadId < (latestLoadRef.current?.loadId ?? 0)) return;

      latestLoadRef.current = { selection, paneDetail, loadId };
      setDetail(paneDetail);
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
      if (selection !== selectedPaneRef.current || loadId < (latestLoadRef.current?.loadId ?? 0)) return;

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

  function scrollToLatest() {
    const output = outputRef.current;
    output?.scrollTo({ top: output.scrollHeight });
  }

  useEffect(() => {
    if (showFollowUp) scrollToLatest();
  }, [showFollowUp, pendingInput]);

  useEffect(() => {
    if (!isAuthenticated || !quickSendCheck || quickSendCheck.firstComparisonLoad !== undefined) return;
    const { selection, checkAt } = quickSendCheck;
    if (selectedPaneRef.current !== selection) return;

    const timer = window.setTimeout(() => {
      if (selectedPaneRef.current !== selection) return;

      const firstComparisonLoad = nextLoadRef.current + 1;
      setQuickSendCheck((current) => current === quickSendCheck ? { ...current, firstComparisonLoad } : current);
      void load(selection.paneId);
    }, Math.max(0, checkAt - performance.now()));

    return () => window.clearTimeout(timer);
  }, [isAuthenticated, load, quickSendCheck]);

  useEffect(() => {
    if (!isAuthenticated || quickSendCheck?.firstComparisonLoad === undefined) return;
    const { selection, before, text, firstComparisonLoad } = quickSendCheck;
    if (selectedPaneRef.current !== selection || outputLoad < firstComparisonLoad) return;

    const refreshed = latestLoadRef.current;
    if (refreshed?.selection !== selection || refreshed.paneDetail.pane.id !== selection.paneId) return;

    setQuickSendCheck(null);
    if (!hasSameOutputIgnoringEcho(before, refreshed.paneDetail.output, text)) return;

    if (document.getElementById("pane-input")?.contains(document.activeElement)) {
      keyboardButtonRef.current?.focus();
    }
    setIsKeysFocused(false);
    setInputExpanded(false);
    setPendingInput({ paneId: selection.paneId, afterLoad: refreshed.loadId, draftRevision: null });
  }, [isAuthenticated, outputLoad, quickSendCheck]);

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
      setQuickSendCheck(null);
      setBusy(true);
      setError("");
      await postAction(action, normalizedPayload);
      const sentAt = performance.now();
      const rawTargetPaneId =
        normalizedPayload.target_pane ?? (activePaneId || detail?.pane.id || paneIdParam);
      const targetPaneId = String(rawTargetPaneId);
      const refreshAfter = nextLoadRef.current + 1;
      if (refreshInBackground) {
        void load(targetPaneId);
      } else {
        await load(targetPaneId);
      }
      return { refreshAfter, sentAt };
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

  async function onSendKeys(e: FormEvent) {
    e.preventDefault();
    if (!actionPaneId) return;

    const payloadKeys = keys.trim() === "" ? [CLEAR_TERMINAL_LINE] : ["-l", keys];
    const draftRevision = draftRevisionRef.current;
    const selection = selectedPaneRef.current;
    const sent = await runAction("send_keys", { target_pane: actionPaneId, keys: payloadKeys });
    if (sent === null || selectedPaneRef.current !== selection) return;

    keyboardButtonRef.current?.focus();
    setIsKeysFocused(false);
    setInputExpanded(false);
    setPendingInput({ paneId: actionPaneId, afterLoad: sent.refreshAfter, draftRevision });
  }

  async function finishInput(key: "Enter" | typeof CLEAR_TERMINAL_LINE) {
    const selection = selectedPaneRef.current;
    if (!showFollowUp || pendingInput === null || selection.paneId !== pendingInput.paneId) return;

    keyboardButtonRef.current?.focus();
    const sent = await runAction("send_keys", { target_pane: pendingInput.paneId, keys: [key] });
    if (sent === null || selectedPaneRef.current !== selection) return;

    if (key === "Enter" && draftRevisionRef.current === pendingInput.draftRevision) {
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

    const before = detail.output;
    const selection = selectedPaneRef.current;
    setPendingInput(null);
    const sent = await runAction("send_keys", { target_pane: actionPaneId, keys: ["-l", text] }, true);
    if (sent === null || selectedPaneRef.current !== selection) return;

    setQuickSendCheck({ selection, before, text, checkAt: sent.sentAt + QUICK_SEND_CHECK_MS });
  }

  const activeWindowId = detail?.window.id ?? "";
  const targetWindowLabel = detail
    ? `window #${detail.window.index} ${detail.window.name || "(no name)"}`
    : "Window";
  const sortedWindows = useMemo(
    () => [...sessionWindows].sort((a, b) => a.index - b.index),
    [sessionWindows]
  );
  const isWindowMenuOpen = Boolean(windowMenuAnchorEl);

  function toggleInput() {
    if (inputExpanded) {
      setIsKeysFocused(false);
    }
    setInputExpanded(!inputExpanded);
  }

  function openWindowMenu(e: ReactMouseEvent<HTMLElement>) {
    setWindowMenuAnchorEl(e.currentTarget);
  }

  function closeWindowMenu() {
    setWindowMenuAnchorEl(null);
  }

  function handleWindowChange(nextWindowId: string) {
    closeWindowMenu();
    const nextWindow = sortedWindows.find((window) => window.id === nextWindowId);
    if (!nextWindow) {
      return;
    }
    const nextPane = nextWindow?.panes.find((pane) => pane.active) ?? nextWindow?.panes[0];
    if (!nextPane) {
      return;
    }
    selectPane(nextPane.id);
    router.push(`/pane/${encodeURIComponent(nextPane.id)}`);
    void load(nextPane.id);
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
            tabIndex={0}
            sx={{
              p: 1.5,
              paddingBottom: `${OUTPUT_BUTTON_SIZE + 2 * OUTPUT_BUTTON_INSET + (showFollowUp ? FOLLOW_UP_ROW_HEIGHT : 0)}px`,
              overflow: "auto",
              scrollBehavior: "smooth",
              "@media (prefers-reduced-motion: reduce)": { scrollBehavior: "auto" },
              backgroundColor: "#FCFDFF",
              fontFamily: "monospace",
              fontSize: 13,
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
            }}
          >
            {detail ? detail.output || "(empty)" : "loading..."}
          </Box>
          {showFollowUp ? (
            <Stack
              role="group"
              aria-label="Sent input controls"
              direction="row"
              spacing={1}
              sx={{
                position: "absolute",
                bottom: `${OUTPUT_BUTTON_SIZE + OUTPUT_BUTTON_INSET + 8}px`,
                insetInline: `${OUTPUT_BUTTON_INSET}px`,
                justifyContent: "center",
                pointerEvents: "none",
              }}
            >
              <Button
                variant="contained"
                disabled={!allowed.has("send_keys") || busy}
                onClick={() => void finishInput("Enter")}
                sx={{ borderRadius: 1, pointerEvents: "auto" }}
              >
                Send Enter
              </Button>
              <Button
                variant="contained"
                color="error"
                disabled={!allowed.has("send_keys") || busy}
                onClick={() => void finishInput(CLEAR_TERMINAL_LINE)}
                sx={{ borderRadius: 1, pointerEvents: "auto" }}
              >
                取り消し
              </Button>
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
                onClick={openWindowMenu}
                aria-haspopup="menu"
                aria-expanded={isWindowMenuOpen}
                aria-controls={isWindowMenuOpen ? "pane-window-menu" : undefined}
                endIcon={<ExpandMoreIcon sx={{ transform: "rotate(180deg)" }} />}
                sx={{ minWidth: 0 }}
              >
                <Typography component="span" variant="inherit" noWrap>{targetWindowLabel}</Typography>
              </Button>
              <Menu
                anchorEl={windowMenuAnchorEl}
                open={isWindowMenuOpen}
                onClose={closeWindowMenu}
                anchorOrigin={{ vertical: "top", horizontal: "left" }}
                transformOrigin={{ vertical: "bottom", horizontal: "left" }}
                slotProps={{ list: { id: "pane-window-menu", "aria-label": "Switch window" } }}
              >
                {sortedWindows.map((window) => (
                  <MenuItem
                    key={window.id}
                    selected={window.id === activeWindowId}
                    onClick={() => handleWindowChange(window.id)}
                  >
                    {`#${window.index} ${window.name || "(no name)"}`}
                  </MenuItem>
                ))}
              </Menu>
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
                      <Button type="submit" variant="contained" fullWidth disabled={!allowed.has("send_keys") || busy}>send key</Button>
                      <Button type="button" variant="contained" color="error" fullWidth disabled={!allowed.has("send_keys") || busy} onClick={() => updateDraft("")}>clear</Button>
                      <Button type="button" variant="outlined" fullWidth disabled={!allowed.has("send_keys") || busy} onClick={onSendEscape}>ESC</Button>
                    </Box>
                  </Stack>
                </Box>
              </Box>
            </Box>
          </Box>
        ) : null}
      </Box>
    </ThemeProvider>
  );
}
