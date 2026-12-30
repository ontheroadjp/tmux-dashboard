"use client";

import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { postAction } from "../../../lib/api";
import type { KeypadItem } from "../../../lib/keypad-presets";
import { buildCdCommand } from "../../../lib/shell";
import type { PanePolling } from "./usePanePolling";

const CLEAR_TERMINAL_LINE = "C-u";

type PendingInput =
  | { kind: "send"; paneId: string; afterLoad: number; draftRevision: number }
  | { kind: "quick"; paneId: string };

type UsePaneInputOptions = {
  polling: Pick<
    PanePolling,
    | "detail"
    | "selection"
    | "loadedSelection"
    | "selectedPaneRef"
    | "actionPaneId"
    | "sendPaneId"
    | "outputLoad"
    | "setError"
    | "refreshPane"
  >;
  scrollToLatest: () => void;
  onKeysFocusChange: (focused: boolean) => void;
  onUnauthorized: () => void;
};

export function usePaneInput({
  polling: {
    detail,
    selection,
    loadedSelection,
    selectedPaneRef,
    actionPaneId,
    sendPaneId,
    outputLoad,
    setError,
    refreshPane,
  },
  scrollToLatest,
  onKeysFocusChange,
  onUnauthorized,
}: UsePaneInputOptions) {
  const [busy, setBusy] = useState(false);
  const [keys, setKeys] = useState("");
  const [inputExpanded, setInputExpanded] = useState(false);
  const [pendingInput, setPendingInput] = useState<PendingInput | null>(null);
  const [keypadDialogOpen, setKeypadDialogOpen] = useState(false);
  const [directoryDialogOpen, setDirectoryDialogOpen] = useState(false);
  const draftRevisionRef = useRef(0);
  const inputToggleButtonRef = useRef<HTMLButtonElement | null>(null);
  const focusInputToggleAfterKeypadCloseRef = useRef(false);

  // Confirmations belong to the selection they were opened for. A layout effect drops them before
  // the new selection is painted, so they never appear over another pane (#159).
  useLayoutEffect(() => {
    setPendingInput(null);
    setDirectoryDialogOpen(false);
    setKeypadDialogOpen(false);
    focusInputToggleAfterKeypadCloseRef.current = false;
  }, [selection]);

  const followUp = !inputExpanded
    && pendingInput !== null
    && pendingInput.paneId === actionPaneId
    && pendingInput.paneId === detail?.pane.id
    && (pendingInput.kind === "quick" || outputLoad >= pendingInput.afterLoad)
      ? pendingInput
      : null;

  useEffect(() => {
    if (followUp) scrollToLatest();
  }, [followUp, scrollToLatest]);

  // The selection can change before the render that updates sendPaneId, so check it at dispatch too.
  function currentSendPaneId() {
    return selectedPaneRef.current === loadedSelection ? sendPaneId : null;
  }

  async function sendKeys(payloadKeys: string[], refreshInBackground = false) {
    const targetPaneId = currentSendPaneId();
    if (!targetPaneId) return null;

    const selection = selectedPaneRef.current;

    try {
      setBusy(true);
      setError("");
      await postAction("send_keys", { target_pane: targetPaneId, keys: payloadKeys });
      if (selectedPaneRef.current !== selection) {
        return null;
      }
      return await refreshPane(targetPaneId, refreshInBackground);
    } catch (e) {
      const message = e instanceof Error ? e.message : "action failed";
      if (message === "unauthorized") {
        onUnauthorized();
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
    onKeysFocusChange(false);
    setInputExpanded(false);
    setPendingInput(input);
  }

  function updateDraft(value: string) {
    draftRevisionRef.current += 1;
    setKeys(value);
  }

  function insertCommand(command: string) {
    updateDraft(command);
    setInputExpanded(true);
  }

  function toggleInput() {
    if (inputExpanded) {
      onKeysFocusChange(false);
    }
    setInputExpanded(!inputExpanded);
  }

  async function submitDraft(e: FormEvent) {
    e.preventDefault();
    if (!sendPaneId) return;

    const isEmptyInput = keys.trim() === "";
    const payloadKeys = isEmptyInput ? [CLEAR_TERMINAL_LINE] : ["-l", keys];
    const draftRevision = draftRevisionRef.current;
    const selection = selectedPaneRef.current;
    const sent = await sendKeys(payloadKeys, true);
    if (sent === null || selectedPaneRef.current !== selection) return;

    if (isEmptyInput) {
      showSentInput(null);
      scrollToLatest();
      return;
    }

    showSentInput({ kind: "send", paneId: sendPaneId, afterLoad: sent, draftRevision });
  }

  async function finishInput(key: "Enter" | typeof CLEAR_TERMINAL_LINE) {
    const selection = selectedPaneRef.current;
    if (!followUp || currentSendPaneId() !== followUp.paneId) return;

    inputToggleButtonRef.current?.focus();
    const sent = await sendKeys([key], true);
    if (sent === null || selectedPaneRef.current !== selection) return;

    if (key === "Enter" && followUp.kind === "send" && draftRevisionRef.current === followUp.draftRevision) {
      updateDraft("");
    }
    setPendingInput(null);
  }

  function closeFollowUp() {
    inputToggleButtonRef.current?.focus();
    setPendingInput(null);
  }

  async function pressKeypadItem(item: KeypadItem) {
    if (busy || followUp) return;

    if (item.kind === "text" && !item.quick) {
      focusInputToggleAfterKeypadCloseRef.current = false;
      setKeypadDialogOpen(false);
      draftRevisionRef.current += 1;
      setKeys((prev) => prev + item.text);
      setInputExpanded(true);
      return;
    }

    if (!sendPaneId) return;

    const selection = selectedPaneRef.current;
    const payloadKeys = item.kind === "text" ? ["-l", item.text] : [item.tmuxKey];
    const sent = await sendKeys(payloadKeys, true);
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
      showSentInput({ kind: "quick", paneId: sendPaneId });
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
    if (focusInputToggleAfterKeypadCloseRef.current || followUp) {
      focusInputToggleAfterKeypadCloseRef.current = false;
      inputToggleButtonRef.current?.focus();
    }
  }

  async function confirmDirectory(targetPath: string) {
    // All three sends go to the pane confirmed here, even if the selection changes meanwhile:
    // stopping halfway would leave an unexecuted command on that pane's line (#159).
    const targetPaneId = currentSendPaneId();
    if (!targetPaneId || busy) return;

    try {
      setBusy(true);
      setError("");
      await postAction("send_keys", { target_pane: targetPaneId, keys: [CLEAR_TERMINAL_LINE] });
      await postAction("send_keys", {
        target_pane: targetPaneId,
        keys: ["-l", buildCdCommand(targetPath)],
      });
      await postAction("send_keys", { target_pane: targetPaneId, keys: ["Enter"] });
      setDirectoryDialogOpen(false);
      setPendingInput(null);
      await refreshPane(targetPaneId, true);
    } catch (e) {
      const message = e instanceof Error ? e.message : "action failed";
      if (message === "unauthorized") {
        setDirectoryDialogOpen(false);
        onUnauthorized();
        return;
      }
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  return {
    busy,
    keys,
    inputExpanded,
    /** The sent input waiting for a confirmation on the displayed pane. */
    followUp,
    keypadDialogOpen,
    setKeypadDialogOpen,
    directoryDialogOpen,
    setDirectoryDialogOpen,
    inputToggleButtonRef,
    updateDraft,
    insertCommand,
    toggleInput,
    submitDraft,
    sendEscape: () => void sendKeys(["Escape"]),
    confirmFollowUp: () => void finishInput("Enter"),
    cancelFollowUp: () => void finishInput(CLEAR_TERMINAL_LINE),
    closeFollowUp,
    pressKeypadItem,
    handleKeypadDialogExited,
    confirmDirectory,
  };
}
