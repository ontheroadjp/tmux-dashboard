"use client";

import { useState } from "react";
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
import { parseTerminalColors, terminalDefaults } from "../../../lib/terminal-colors";
import { formatActionError, postAction } from "../../../lib/api";
import { isRecognizedShell } from "../../../lib/shell";
import { useAuthSession } from "../../../lib/useAuthSession";
import { CommandDialog } from "./CommandDialog";
import { DirectoryPickerDialog } from "./DirectoryPickerDialog";
import { KeypadDialog } from "./KeypadDialog";
import { OutputTextDialog } from "./OutputTextDialog";
import { PaneInputPanel } from "./PaneInputPanel";
import {
  loadPinnedPanes,
  savePinnedPanes,
  togglePinnedPane,
  type PinnedPane,
} from "../../../lib/pinned-panes";
import { PaneSwitcherDrawer } from "./PaneSwitcherDrawer";
import { TerminalOutput } from "./TerminalOutput";
import { usePaneInput } from "./usePaneInput";
import { usePanePolling } from "./usePanePolling";
import { useTurnNavigation } from "./useTurnNavigation";

const OUTPUT_BUTTON_SIZE = 44;
const OUTPUT_BUTTON_INSET = 12;
const OUTPUT_CLEARANCE = OUTPUT_BUTTON_SIZE + 2 * OUTPUT_BUTTON_INSET;
const FOLLOW_UP_BUTTON_HEIGHT = 44;
const FOLLOW_UP_BUTTON_GAP = 16;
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

export default function PanePage() {
  const params = useParams<{ paneId: string }>();
  const router = useRouter();
  const paneIdParam = decodeURIComponent(params.paneId ?? "");

  const { authReady, isAuthenticated, markUnauthorized } = useAuthSession();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pinnedPanes, setPinnedPanes] = useState<PinnedPane[]>([]);
  const [pinSaveFailed, setPinSaveFailed] = useState(false);
  const [commandDialogOpen, setCommandDialogOpen] = useState(false);
  const [outputText, setOutputText] = useState<string | null>(null);
  const [creatingPane, setCreatingPane] = useState(false);
  const [createPaneError, setCreatePaneError] = useState("");
  // Lives here because focus pauses the polling, which the input itself depends on.
  const [isKeysFocused, setIsKeysFocused] = useState(false);

  const polling = usePanePolling({
    paneIdParam,
    isAuthenticated,
    pollingPaused: isKeysFocused,
    drawerOpen: sidebarOpen,
    onUnauthorized: markUnauthorized,
  });
  const {
    detail,
    sessionWindows,
    dashboardWindows,
    otherSessions,
    snapshotSessions,
    actionPaneId,
    sendPaneId,
    allowed,
    error,
    selectPane,
    load,
  } = polling;

  const {
    outputRef,
    turns,
    turnPosition,
    reachableTurns,
    jumpTurn,
    scrollToLatest,
    outputHandlers,
  } = useTurnNavigation({ isAuthenticated, topClearance: OUTPUT_CLEARANCE, polling });

  const input = usePaneInput({
    polling,
    scrollToLatest,
    onKeysFocusChange: setIsKeysFocused,
    onUnauthorized: markUnauthorized,
  });
  const { busy, followUp } = input;

  const sendKeysAllowed = sendPaneId !== null;
  const canSendKeys = sendKeysAllowed && !busy;
  const canCreatePane = allowed.has("create_dashboard_pane") && !busy;
  const canOpenCdPicker = sendKeysAllowed && isRecognizedShell(detail?.pane.current_command);

  function handleOpenOutputText() {
    // The API omits the plain output when it sends the colored one.
    const output = detail?.output_ansi || detail?.output || "";
    setOutputText(parseTerminalColors(output).map((segment) => segment.text).join(""));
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
          {...outputHandlers}
          sx={{
            minHeight: 0,
            p: 1.5,
            paddingTop: `${OUTPUT_CLEARANCE}px`,
            paddingBottom: `${OUTPUT_BUTTON_SIZE + 2 * OUTPUT_BUTTON_INSET + (followUp ? FOLLOW_UP_BUTTON_HEIGHT + FOLLOW_UP_BUTTON_GAP : 0)}px`,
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
          <TerminalOutput
            loaded={Boolean(detail)}
            output={detail?.output}
            outputAnsi={detail?.output_ansi}
            palette={detail?.output_palette}
            softWraps={detail?.output_soft_wraps}
            fullLines={detail?.output_full_lines}
            turns={turns}
          />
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
            aria-expanded={input.directoryDialogOpen}
            aria-controls={input.directoryDialogOpen ? "directory-picker-dialog" : undefined}
            disabled={busy}
            onClick={() => input.setDirectoryDialogOpen(true)}
            sx={{
              ...outputButtonSx,
              position: "absolute",
              top: `${OUTPUT_BUTTON_INSET}px`,
              right: `${OUTPUT_BUTTON_SIZE + 2 * OUTPUT_BUTTON_INSET}px`,
              fontFamily: "monospace",
              fontSize: "0.875rem",
              fontWeight: 700,
              ...(input.directoryDialogOpen && { bgcolor: "#EDF5FF" }),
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
        {followUp ? (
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
              onClick={input.confirmFollowUp}
              sx={followUpButtonSx}
            >
              Send Enter
            </Button>
            {followUp.kind === "quick" ? (
              <Button
                variant="outlined"
                disabled={busy}
                onClick={input.closeFollowUp}
                sx={{ ...followUpButtonSx, bgcolor: "background.paper" }}
              >
                Close
              </Button>
            ) : (
              <Button
                variant="contained"
                color="error"
                disabled={!canSendKeys}
                onClick={input.cancelFollowUp}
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
        expanded={input.inputExpanded}
        commandDialogOpen={commandDialogOpen}
        keypadDialogOpen={input.keypadDialogOpen}
        keypadDisabled={followUp !== null}
        keys={input.keys}
        canSendKeys={canSendKeys}
        inputToggleButtonRef={input.inputToggleButtonRef}
        onOpenCommandDialog={() => setCommandDialogOpen(true)}
        onOpenKeypadDialog={() => input.setKeypadDialogOpen(true)}
        onToggleInput={input.toggleInput}
        onKeysChange={input.updateDraft}
        onKeysFocusChange={setIsKeysFocused}
        onSendKeys={input.submitDraft}
        onClearDraft={() => input.updateDraft("")}
        onSendEscape={input.sendEscape}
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
        onSelectCommand={input.insertCommand}
      />

      <KeypadDialog
        open={input.keypadDialogOpen}
        sendKeysAllowed={sendKeysAllowed}
        busy={busy}
        followUpVisible={followUp !== null}
        onClose={() => input.setKeypadDialogOpen(false)}
        onExited={input.handleKeypadDialogExited}
        onPressItem={(item) => void input.pressKeypadItem(item)}
      />

      <DirectoryPickerDialog
        open={input.directoryDialogOpen}
        initialPath={detail?.pane.current_path ?? ""}
        busy={busy}
        onClose={() => input.setDirectoryDialogOpen(false)}
        onConfirm={input.confirmDirectory}
        onUnauthorized={markUnauthorized}
      />
    </Box>
  );
}
