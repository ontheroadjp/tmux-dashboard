"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchPaneDetail, fetchSnapshot, type PaneDetail } from "../../../lib/api";

const POLL_MS = 3000;

export type PaneTab = PaneDetail["pane"];
export type PaneSelection = { paneId: string };
export type WindowTab = {
  id: string;
  index: number;
  name: string;
  active: boolean;
  panes: PaneTab[];
};

type UsePanePollingOptions = {
  paneIdParam: string;
  isAuthenticated: boolean;
  pollingPaused: boolean;
  onUnauthorized: () => void;
  onSelectionChange?: () => void;
};

export function usePanePolling({
  paneIdParam,
  isAuthenticated,
  pollingPaused,
  onUnauthorized,
  onSelectionChange,
}: UsePanePollingOptions) {
  const [detail, setDetail] = useState<PaneDetail | null>(null);
  const [loadedSelection, setLoadedSelection] = useState<PaneSelection | null>(null);
  const [sessionWindows, setSessionWindows] = useState<WindowTab[]>([]);
  const [activePaneId, setActivePaneId] = useState("");
  const [allowedActions, setAllowedActions] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [outputLoad, setOutputLoad] = useState(0);

  const selectedPaneRef = useRef<PaneSelection>({ paneId: paneIdParam });
  const nextLoadRef = useRef(0);
  const appliedLoadRef = useRef(0);

  const actionPaneId = activePaneId || detail?.pane.id || paneIdParam;
  const allowed = useMemo(() => new Set(allowedActions), [allowedActions]);

  const selectPane = useCallback((paneId: string) => {
    if (selectedPaneRef.current.paneId !== paneId) {
      selectedPaneRef.current = { paneId };
      onSelectionChange?.();
    }
    setActivePaneId(paneId);
  }, [onSelectionChange]);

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
      const [paneDetail, snapshot] = await Promise.all([
        fetchPaneDetail(targetPaneId),
        fetchSnapshot(),
      ]);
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
        panes: window.panes,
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
        onUnauthorized();
        return;
      }
      setError(message);
    }
  }, [onUnauthorized, selectPane]);

  const refreshPane = useCallback(async (targetPaneId: string, inBackground = false): Promise<number> => {
    const refreshAfter = nextLoadRef.current + 1;
    if (inBackground) {
      void load(targetPaneId);
    } else {
      await load(targetPaneId);
    }
    return refreshAfter;
  }, [load]);

  useEffect(() => {
    selectPane(paneIdParam);
  }, [paneIdParam, selectPane]);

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
      if (!pollingPaused) {
        void load(targetPaneId);
      }
    }, POLL_MS);

    return () => window.clearInterval(timer);
  }, [isAuthenticated, activePaneId, paneIdParam, pollingPaused, load]);

  return {
    detail,
    loadedSelection,
    sessionWindows,
    actionPaneId,
    allowed,
    outputLoad,
    error,
    setError,
    selectedPaneRef,
    selectPane,
    load,
    refreshPane,
  };
}
