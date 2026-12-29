"use client";

import { FormEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";
import MenuIcon from "@mui/icons-material/Menu";
import SelectAllIcon from "@mui/icons-material/SelectAll";
import VerticalAlignBottomIcon from "@mui/icons-material/VerticalAlignBottom";
import KeyboardArrowDown from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowUp from "@mui/icons-material/KeyboardArrowUp";
import {
  followTurn, selectTurn, turnHeadings, turnOffsets, type TurnDirection,
} from "../../../lib/terminal-turns";
import { parseTerminalColors, terminalDefaults, type TerminalPalette } from "../../../lib/terminal-colors";
import { linkifyTerminalText, type LineBreaks } from "../../../lib/terminal-links";
import { formatActionError, postAction } from "../../../lib/api";
import { buildCdCommand, isRecognizedShell } from "../../../lib/shell";
import { useAuthSession } from "../../../lib/useAuthSession";
import { CommandDialog } from "./CommandDialog";
import { DirectoryPickerDialog } from "./DirectoryPickerDialog";
import { KeypadDialog } from "./KeypadDialog";
import { OutputTextDialog } from "./OutputTextDialog";
import { PaneInputPanel } from "./PaneInputPanel";
import type { KeypadItem } from "../../../lib/keypad-presets";
import {
  loadPinnedPanes,
  savePinnedPanes,
  togglePinnedPane,
  type PinnedPane,
} from "../../../lib/pinned-panes";
import { PaneSwitcherDrawer } from "./PaneSwitcherDrawer";
import { usePanePolling } from "./usePanePolling";

const OUTPUT_BUTTON_SIZE = 44;
const OUTPUT_BUTTON_INSET = 12;
const OUTPUT_CLEARANCE = OUTPUT_BUTTON_SIZE + 2 * OUTPUT_BUTTON_INSET;
const FOLLOW_UP_BUTTON_HEIGHT = 44;
const FOLLOW_UP_BUTTON_GAP = 16;
const CLEAR_TERMINAL_LINE = "C-u";
// iOS Safari may lack scrollend, so a scroll counts as finished after this long without scroll
// events. Shorter gaps can occur while a smooth scroll eases out (#153).
const TURN_SCROLL_IDLE_MS = 300;
const TURN_POSITION_MS = 1000;
const TURN_POSITION_GAP = 4;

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

// top is where the jump to the turn scrolls; activeAt is when that scroll was last seen moving.
type TurnSelection = { turn: number; headings: string[]; top: number; activeAt: number };

function maxScrollTop(output: HTMLElement) {
  return output.scrollHeight - output.clientHeight;
}

function measureTurns(output: HTMLElement) {
  const scrollTop = output.scrollTop;
  const origin = output.getBoundingClientRect().top + OUTPUT_CLEARANCE;
  const positions = Array.from(output.querySelectorAll("[data-turn-marker]"),
    marker => marker.getBoundingClientRect().top - origin + scrollTop);
  return { positions, scrollTop, maximum: maxScrollTop(output) };
}

type PendingInput =
  | { kind: "send"; paneId: string; afterLoad: number; draftRevision: number }
  | { kind: "quick"; paneId: string };

function renderTerminalOutput(output: string, breaks: LineBreaks, turns: number[], palette?: TerminalPalette) {
  let next = 0;
  return linkifyTerminalText(parseTerminalColors(output, palette), breaks).flatMap((segment) => {
    const parts = [];
    let start = segment.offset;
    const end = start + segment.text.length;
    while (start < end) {
      const marked = turns[next] === start;
      if (marked) next++;
      const stop = Math.min(end, turns[next] ?? end);
      const offset = start;
      if (marked) {
        parts.push(
          <span key={`turn-${offset}`} style={{ position: "relative" }}>
            <span data-turn-marker aria-hidden="true" style={{
              position: "absolute", left: -9, top: 0, height: "1em", width: 4,
              background: "currentColor", pointerEvents: "none", userSelect: "none",
            }} />
          </span>
        );
      }
      parts.push(renderSegment({ ...segment, offset, text: segment.text.slice(start - segment.offset, stop - segment.offset) }));
      start = stop;
    }
    return parts;
  });
}

function renderSegment({ href, offset, text, style }: ReturnType<typeof linkifyTerminalText>[number]) {
  return (
    href ? (
      <a
        key={offset}
        href={href}
        // The target can differ from the visible text, so expose it on hover.
        title={href}
        target="_blank"
        rel="noopener noreferrer"
        style={{ ...style, color: style.color ?? "inherit", textDecoration: "underline" }}
      >
        {text}
      </a>
    ) : (
      <span key={offset} style={style}>{text}</span>
    )
  );
}

export default function PanePage() {
  const params = useParams<{ paneId: string }>();
  const router = useRouter();
  const paneIdParam = decodeURIComponent(params.paneId ?? "");

  const { authReady, isAuthenticated, markUnauthorized } = useAuthSession();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pinnedPanes, setPinnedPanes] = useState<PinnedPane[]>([]);
  const [pinSaveFailed, setPinSaveFailed] = useState(false);
  const [commandDialogOpen, setCommandDialogOpen] = useState(false);
  const [keypadDialogOpen, setKeypadDialogOpen] = useState(false);
  const [directoryDialogOpen, setDirectoryDialogOpen] = useState(false);
  const [outputText, setOutputText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [creatingPane, setCreatingPane] = useState(false);
  const [createPaneError, setCreatePaneError] = useState("");
  const [keys, setKeys] = useState("");
  const [isKeysFocused, setIsKeysFocused] = useState(false);
  const [inputExpanded, setInputExpanded] = useState(false);
  const [pendingInput, setPendingInput] = useState<PendingInput | null>(null);
  const draftRevisionRef = useRef(0);
  const outputRef = useRef<HTMLDivElement | null>(null);
  const turnSelectionRef = useRef<TurnSelection | null>(null);
  const [turnPosition, setTurnPosition] = useState<{ direction: TurnDirection; label: string } | null>(null);
  const [reachableTurns, setReachableTurns] = useState({ next: false, previous: false });
  const inputToggleButtonRef = useRef<HTMLButtonElement | null>(null);
  const focusInputToggleAfterKeypadCloseRef = useRef(false);

  const clearPendingInput = useCallback(() => {
    setPendingInput(null);
    setDirectoryDialogOpen(false);
    setKeypadDialogOpen(false);
    focusInputToggleAfterKeypadCloseRef.current = false;
  }, []);

  const handleCloseDirectoryDialog = useCallback(() => {
    setDirectoryDialogOpen(false);
  }, []);

  const {
    detail,
    loadedSelection,
    sessionWindows,
    dashboardWindows,
    otherSessions,
    snapshotSessions,
    actionPaneId,
    allowed,
    outputLoad,
    error,
    setError,
    selectedPaneRef,
    selectPane,
    load,
    refreshPane,
  } = usePanePolling({
    paneIdParam,
    isAuthenticated,
    pollingPaused: isKeysFocused,
    drawerOpen: sidebarOpen,
    onUnauthorized: markUnauthorized,
    onSelectionChange: clearPendingInput,
  });

  const showFollowUp = !inputExpanded
    && pendingInput !== null
    && pendingInput.paneId === actionPaneId
    && pendingInput.paneId === detail?.pane.id
    && (pendingInput.kind === "quick" || outputLoad >= pendingInput.afterLoad);

  const lineBreaks = { softWraps: detail?.output_soft_wraps, fullLines: detail?.output_full_lines };
  const terminalOutput = detail?.output_ansi || detail?.output || "";
  const turns = turnOffsets(terminalOutput, lineBreaks.softWraps);
  const headings = turnHeadings(terminalOutput, turns);

  useEffect(() => {
    if (!turnPosition) return;
    const timer = window.setTimeout(() => setTurnPosition(null), TURN_POSITION_MS);
    return () => window.clearTimeout(timer);
  }, [turnPosition]);

  function jumpTurn(direction: TurnDirection) {
    const output = outputRef.current;
    if (!output) return;
    const selected = syncTurnButtons(output);
    const { positions, scrollTop, maximum } = measureTurns(output);
    const turn = selectTurn(positions, { selected, scrollTop, maximum }, direction);
    if (turn === null) return;

    setTurnPosition({ direction, label: `${turn + 1}/${positions.length}` });
    updateReachableTurns(output, turn);
    const selection = turnSelectionRef.current;
    const top = Math.max(0, Math.min(maximum, Math.round(positions[turn])));
    const destination = selection ? Math.min(selection.top, maximum) : scrollTop;
    const scrolls = top !== destination;
    turnSelectionRef.current = {
      turn, headings, top,
      // Without a scroll there is nothing to wait for, so the next manual scroll must count.
      activeAt: scrolls ? performance.now() : selection?.activeAt ?? -Infinity,
    };
    if (scrolls) output.scrollTo({ top });
  }

  function isTurnScrollActive(selection: TurnSelection) {
    return performance.now() - selection.activeAt < TURN_SCROLL_IDLE_MS;
  }

  // During a jump's smooth scroll, scrollTop is still short of the target, so only a settled
  // position says that the reader moved away from the selected turn (#153).
  function dropMovedTurnSelection(output: HTMLElement) {
    const selection = turnSelectionRef.current;
    if (!selection || isTurnScrollActive(selection)) return;
    const settled = Math.min(selection.top, maxScrollTop(output));
    if (Math.abs(output.scrollTop - settled) > 1) turnSelectionRef.current = null;
  }

  // Runs on every scroll event, so an unchanged result must keep the old state and skip the render.
  const updateReachableTurns = useCallback((output: HTMLElement, selected: number | null) => {
    const { positions, ...scroll } = measureTurns(output);
    const next = selectTurn(positions, { selected, ...scroll }, "next") !== null;
    const previous = selectTurn(positions, { selected, ...scroll }, "previous") !== null;
    setReachableTurns(current =>
      current.next === next && current.previous === previous ? current : { next, previous });
  }, []);

  // Returns the selected turn's index in the current output, or null without a selection.
  function syncTurnButtons(output: HTMLElement) {
    dropMovedTurnSelection(output);
    const selection = turnSelectionRef.current;
    const selected = selection && followTurn(selection.headings, headings, selection.turn);
    updateReachableTurns(output, selected);
    return selected;
  }

  function trackTurnScroll() {
    const output = outputRef.current;
    if (!output) return;
    const selection = turnSelectionRef.current;
    if (selection && isTurnScrollActive(selection)) selection.activeAt = performance.now();
    syncTurnButtons(output);
  }

  function endTurnScroll() {
    // Touching the output alone keeps the selection; it goes once the position changes.
    if (turnSelectionRef.current) turnSelectionRef.current.activeAt = -Infinity;
    // A touch can stop the scroll short of the turn without another scroll event.
    if (outputRef.current) syncTurnButtons(outputRef.current);
  }

  const sendKeysAllowed = allowed.has("send_keys");
  const canSendKeys = sendKeysAllowed && !busy;
  const canCreatePane = allowed.has("create_dashboard_pane") && !busy;
  const canOpenCdPicker = Boolean(detail)
    && allowed.has("send_keys")
    && isRecognizedShell(detail?.pane.current_command);

  const scrollToLatest = useCallback((behavior?: ScrollBehavior) => {
    const output = outputRef.current;
    turnSelectionRef.current = null;
    setTurnPosition(null);
    output?.scrollTo(
      behavior
        ? { top: output.scrollHeight, behavior }
        : { top: output.scrollHeight }
    );
    // At the bottom already, no scroll event follows.
    if (output) updateReachableTurns(output, null);
  }, [updateReachableTurns]);

  useLayoutEffect(() => {
    if (!isAuthenticated || !loadedSelection || loadedSelection !== selectedPaneRef.current) return;
    scrollToLatest("instant");
  }, [isAuthenticated, loadedSelection, selectedPaneRef, scrollToLatest]);

  // Must stay after the effect above, which drops the previous pane's selection. New output and
  // resizing move the turns without a scroll event. syncTurnButtons reads nothing else that changes
  // between renders, so detail is enough to keep the observer's copy current.
  useLayoutEffect(() => {
    const output = outputRef.current;
    if (!isAuthenticated || !detail || !output) return;
    syncTurnButtons(output);
    const observer = new ResizeObserver(() => { syncTurnButtons(output); });
    observer.observe(output);
    return () => observer.disconnect();
  }, [isAuthenticated, detail]);

  useEffect(() => {
    if (showFollowUp) scrollToLatest();
  }, [showFollowUp, pendingInput, scrollToLatest]);

  async function runAction(
    action: string,
    payload: Record<string, unknown>,
    refreshInBackground = false
  ) {
    const resolvedTargetPaneId = String(payload.target_pane ?? actionPaneId).trim();
    const normalizedPayload =
      action === "send_keys"
        ? { ...payload, target_pane: resolvedTargetPaneId }
        : payload;

    if (action === "send_keys" && !resolvedTargetPaneId) {
      setError("target pane is unavailable");
      return null;
    }

    const selection = selectedPaneRef.current;

    try {
      setBusy(true);
      setError("");
      await postAction(action, normalizedPayload);
      if (selectedPaneRef.current !== selection) {
        return null;
      }
      const targetPaneId = String(normalizedPayload.target_pane ?? actionPaneId);
      return await refreshPane(targetPaneId, refreshInBackground);
    } catch (e) {
      const message = e instanceof Error ? e.message : "action failed";
      if (message === "unauthorized") {
        markUnauthorized();
        return null;
      }
      if (selectedPaneRef.current === selection) {
        setError(message);
      }
      return null;
    } finally {
      setBusy(false);
    }
  }

  function showSentInput(input: PendingInput | null) {
    inputToggleButtonRef.current?.focus();
    setIsKeysFocused(false);
    setInputExpanded(false);
    setPendingInput(input);
  }

  function updateDraft(value: string) {
    draftRevisionRef.current += 1;
    setKeys(value);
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

    inputToggleButtonRef.current?.focus();
    const sent = await runAction("send_keys", { target_pane: pendingInput.paneId, keys: [key] }, true);
    if (sent === null || selectedPaneRef.current !== selection) return;

    if (key === "Enter" && pendingInput.kind === "send" && draftRevisionRef.current === pendingInput.draftRevision) {
      updateDraft("");
    }
    setPendingInput(null);
  }

  function onSendEscape() {
    if (!actionPaneId) {
      return;
    }

    void runAction("send_keys", { target_pane: actionPaneId, keys: ["Escape"] });
  }

  async function handleKeypadItemPress(item: KeypadItem) {
    if (busy || showFollowUp) return;

    if (item.kind === "text" && !item.quick) {
      focusInputToggleAfterKeypadCloseRef.current = false;
      setKeypadDialogOpen(false);
      draftRevisionRef.current += 1;
      setKeys((prev) => prev + item.text);
      setInputExpanded(true);
      return;
    }

    if (!sendKeysAllowed || !actionPaneId || detail?.pane.id !== actionPaneId) return;

    const selection = selectedPaneRef.current;
    const payloadKeys = item.kind === "text" ? ["-l", item.text] : [item.tmuxKey];
    const sent = await runAction("send_keys", { target_pane: actionPaneId, keys: payloadKeys }, true);
    if (selectedPaneRef.current !== selection) return;
    if (sent === null) {
      // Close dialog on send failure so the page-level error alert is visible and accessible
      // while leaving input expansion and draft unchanged (#140).
      setKeypadDialogOpen(false);
      return;
    }

    if (item.kind === "text") {
      focusInputToggleAfterKeypadCloseRef.current = true;
      setKeypadDialogOpen(false);
      showSentInput({ kind: "quick", paneId: actionPaneId });
      return;
    }

    if (item.quick) {
      focusInputToggleAfterKeypadCloseRef.current = true;
      setKeypadDialogOpen(false);
      showSentInput(null);
    }
  }

  function handleKeypadDialogExited() {
    // Return focus to the input toggle button after the dialog's FocusTrap unmounts so
    // focus is not dropped when the keypad trigger button becomes disabled (#140).
    if (focusInputToggleAfterKeypadCloseRef.current || showFollowUp) {
      focusInputToggleAfterKeypadCloseRef.current = false;
      inputToggleButtonRef.current?.focus();
    }
  }

  function handleOpenOutputText() {
    // The API omits the plain output when it sends the colored one.
    const output = detail?.output_ansi || detail?.output || "";
    setOutputText(parseTerminalColors(output).map((segment) => segment.text).join(""));
  }

  function toggleInput() {
    if (inputExpanded) {
      setIsKeysFocused(false);
    }
    setInputExpanded(!inputExpanded);
  }

  function handleSidebarOpen() {
    setPinnedPanes(loadPinnedPanes());
    setPinSaveFailed(false);
    setSidebarOpen(true);
  }

  function handleTogglePin(pane: PinnedPane) {
    const nextPins = togglePinnedPane(pinnedPanes, pane);
    setPinnedPanes(nextPins);
    setPinSaveFailed(!savePinnedPanes(nextPins));
  }

  function handleSidebarClose() {
    setSidebarOpen(false);
    setCreatePaneError("");
  }

  function handleSidebarPaneSelect(nextPaneId: string) {
    setSidebarOpen(false);
    setCreatePaneError("");
    if (nextPaneId === actionPaneId) {
      return;
    }
    selectPane(nextPaneId);
    router.push(`/pane/${encodeURIComponent(nextPaneId)}`);
    void load(nextPaneId);
  }

  async function handleCreateDashboardPane() {
    try {
      setCreatingPane(true);
      setCreatePaneError("");
      const res = await postAction("create_dashboard_pane", {});
      const newPaneId = typeof res.pane_id === "string" ? res.pane_id.trim() : "";
      if (!newPaneId) {
        setCreatePaneError("failed to create pane");
        return;
      }
      handleSidebarPaneSelect(newPaneId);
    } catch (e) {
      const message = e instanceof Error ? e.message : "action failed";
      if (message === "unauthorized") {
        markUnauthorized();
        return;
      }
      setCreatePaneError(formatActionError(e));
    } finally {
      setCreatingPane(false);
    }
  }

  function handleCommandSelect(command: string) {
    updateDraft(command);
    setInputExpanded(true);
  }

  async function handleConfirmDirectory(targetPath: string) {
    if (!actionPaneId || !canSendKeys) return;

    try {
      setBusy(true);
      setError("");
      await postAction("send_keys", { target_pane: actionPaneId, keys: [CLEAR_TERMINAL_LINE] });
      await postAction("send_keys", {
        target_pane: actionPaneId,
        keys: ["-l", buildCdCommand(targetPath)],
      });
      await postAction("send_keys", { target_pane: actionPaneId, keys: ["Enter"] });
      setDirectoryDialogOpen(false);
      setPendingInput(null);
      await refreshPane(actionPaneId, true);
    } catch (e) {
      const message = e instanceof Error ? e.message : "action failed";
      if (message === "unauthorized") {
        setDirectoryDialogOpen(false);
        markUnauthorized();
        return;
      }
      setError(message);
    } finally {
      setBusy(false);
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
    return (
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
    );
  }

  return (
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
          onScroll={trackTurnScroll}
          onWheel={endTurnScroll}
          onPointerDown={endTurnScroll}
          onKeyDown={endTurnScroll}
          sx={{
            minHeight: 0,
            p: 1.5,
            paddingTop: `${OUTPUT_CLEARANCE}px`,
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
            ? renderTerminalOutput(detail.output_ansi, lineBreaks, turns, detail.output_palette)
            : detail
              ? detail.output ? renderTerminalOutput(detail.output, lineBreaks, turns) : "(empty)"
              : "loading..."}
        </Box>
        {/* Stays enabled without detail: the sidebar has the only link to the top page (#145). */}
        <IconButton
          aria-label="Open window and pane switcher"
          aria-expanded={sidebarOpen}
          aria-controls={sidebarOpen ? "pane-switcher-drawer" : undefined}
          onClick={handleSidebarOpen}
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
        {canOpenCdPicker ? (
          <IconButton
            aria-label="Open directory picker"
            aria-expanded={directoryDialogOpen}
            aria-controls={directoryDialogOpen ? "directory-picker-dialog" : undefined}
            disabled={busy}
            onClick={() => setDirectoryDialogOpen(true)}
            sx={{
              ...outputButtonSx,
              position: "absolute",
              top: `${OUTPUT_BUTTON_INSET}px`,
              right: `${OUTPUT_BUTTON_SIZE + 2 * OUTPUT_BUTTON_INSET}px`,
              fontFamily: "monospace",
              fontSize: "0.875rem",
              fontWeight: 700,
              ...(directoryDialogOpen && { bgcolor: "#EDF5FF" }),
            }}
          >
            cd
          </IconButton>
        ) : null}
        <IconButton
          aria-label="Select output text"
          aria-haspopup="dialog"
          disabled={!detail}
          onClick={handleOpenOutputText}
          sx={{
            ...outputButtonSx,
            position: "absolute",
            top: `${OUTPUT_BUTTON_INSET}px`,
            right: `${OUTPUT_BUTTON_INSET}px`,
          }}
        >
          <SelectAllIcon />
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
              disabled={!canSendKeys}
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
                  inputToggleButtonRef.current?.focus();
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
                disabled={!canSendKeys}
                onClick={() => void finishInput(CLEAR_TERMINAL_LINE)}
                sx={followUpButtonSx}
              >
                Cancel
              </Button>
            )}
          </Stack>
        ) : null}
        {(["next", "previous"] as const).map(direction => (
          <IconButton
            key={direction}
            aria-label={`Jump to ${direction} turn`}
            disabled={!detail || !turns.length}
            // A press can reach the last turn that way, and a natively disabled button would drop
            // the keyboard focus it was pressed with (#157). jumpTurn ignores presses at an end.
            aria-disabled={!reachableTurns[direction]}
            disableRipple={!reachableTurns[direction]}
            onClick={() => jumpTurn(direction)}
            sx={{
              ...outputButtonSx,
              "&[aria-disabled=true]": { color: "action.disabled", cursor: "default" },
              "&[aria-disabled=true]:hover:not(.Mui-focusVisible)": { bgcolor: "background.paper" },
              position: "absolute",
              bottom: `${OUTPUT_BUTTON_INSET}px`,
              [direction === "next" ? "left" : "right"]: `${OUTPUT_BUTTON_INSET}px`,
            }}
          >
            {direction === "next" ? <KeyboardArrowDown /> : <KeyboardArrowUp />}
          </IconButton>
        ))}
        {/* Always mounted: screen readers announce changes only in an existing live region. */}
        <Box role="status">
          {turnPosition ? (
            <Typography
              variant="caption"
              sx={{
                position: "absolute",
                bottom: `${OUTPUT_BUTTON_INSET + OUTPUT_BUTTON_SIZE + TURN_POSITION_GAP}px`,
                [turnPosition.direction === "next" ? "left" : "right"]: `${OUTPUT_BUTTON_INSET}px`,
                minWidth: OUTPUT_BUTTON_SIZE,
                px: 0.5,
                borderRadius: 1,
                bgcolor: "background.paper",
                color: "primary.main",
                boxShadow: 2,
                textAlign: "center",
                whiteSpace: "nowrap",
                pointerEvents: "none",
              }}
            >
              {turnPosition.label}
            </Typography>
          ) : null}
        </Box>
        <IconButton
          aria-label="Jump to latest output"
          disabled={!detail}
          onClick={() => scrollToLatest()}
          sx={{
            ...outputButtonSx,
            position: "absolute",
            bottom: `${OUTPUT_BUTTON_INSET}px`,
            left: `calc(50% - ${OUTPUT_BUTTON_SIZE / 2}px)`,
          }}
        >
          <VerticalAlignBottomIcon />
        </IconButton>
      </Box>

      <PaneInputPanel
        hasDetail={Boolean(detail)}
        expanded={inputExpanded}
        commandDialogOpen={commandDialogOpen}
        keypadDialogOpen={keypadDialogOpen}
        keypadDisabled={showFollowUp}
        keys={keys}
        canSendKeys={canSendKeys}
        inputToggleButtonRef={inputToggleButtonRef}
        onOpenCommandDialog={() => setCommandDialogOpen(true)}
        onOpenKeypadDialog={() => setKeypadDialogOpen(true)}
        onToggleInput={toggleInput}
        onKeysChange={updateDraft}
        onKeysFocusChange={setIsKeysFocused}
        onSendKeys={onSendKeys}
        onClearDraft={() => updateDraft("")}
        onSendEscape={onSendEscape}
      />

      <PaneSwitcherDrawer
        open={sidebarOpen}
        sessionName={detail?.session.name ?? "Session"}
        windows={sessionWindows}
        activeWindowId={detail?.window.id ?? ""}
        currentPaneId={actionPaneId}
        dashboardWindows={dashboardWindows}
        otherSessions={otherSessions}
        snapshotSessions={snapshotSessions}
        pinnedPanes={pinnedPanes}
        pinSaveFailed={pinSaveFailed}
        canCreatePane={canCreatePane}
        creatingPane={creatingPane}
        createPaneError={createPaneError}
        onCreatePane={() => void handleCreateDashboardPane()}
        onClose={handleSidebarClose}
        onSelectPane={handleSidebarPaneSelect}
        onTogglePin={handleTogglePin}
      />

      {outputText !== null ? (
        <OutputTextDialog text={outputText} onClose={() => setOutputText(null)} />
      ) : null}

      <CommandDialog
        open={commandDialogOpen}
        onClose={() => setCommandDialogOpen(false)}
        onSelectCommand={handleCommandSelect}
      />

      <KeypadDialog
        open={keypadDialogOpen}
        sendKeysAllowed={sendKeysAllowed}
        busy={busy}
        followUpVisible={showFollowUp}
        onClose={() => setKeypadDialogOpen(false)}
        onExited={handleKeypadDialogExited}
        onPressItem={(item) => void handleKeypadItemPress(item)}
      />

      <DirectoryPickerDialog
        open={directoryDialogOpen}
        initialPath={detail?.pane.current_path ?? ""}
        busy={busy}
        onClose={handleCloseDirectoryDialog}
        onConfirm={handleConfirmDirectory}
        onUnauthorized={markUnauthorized}
      />
    </Box>
  );
}
