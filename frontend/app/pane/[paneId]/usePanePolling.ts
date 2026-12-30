"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  DASHBOARD_SESSION_NAME,
  fetchPaneDetail,
  fetchSessionWindows,
  fetchSnapshot,
  type PaneDetail,
  type Snapshot,
} from "../../../lib/api";
import { loadPinnedPanes } from "../../../lib/pinned-panes";
import { useDocumentVisibility } from "../../../lib/useDocumentVisibility";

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
export type SidebarSession = Snapshot["tmux"]["sessions"][number];

type UsePanePollingOptions = {
  paneIdParam: string;
  isAuthenticated: boolean;
  pollingPaused: boolean;
  drawerOpen: boolean;
  onUnauthorized: () => void;
  onSelectionChange?: () => void;
};

export type PanePolling = ReturnType<typeof usePanePolling>;

export function usePanePolling({
  paneIdParam,
  isAuthenticated,
  pollingPaused,
  drawerOpen,
  onUnauthorized,
  onSelectionChange,
}: UsePanePollingOptions) {
  const [selection, setSelection] = useState<PaneSelection>({ paneId: paneIdParam });
  const [detail, setDetail] = useState<PaneDetail | null>(null);
  const [loadedSelection, setLoadedSelection] = useState<PaneSelection | null>(null);
  const [fetchedSessionWindows, setFetchedSessionWindows] = useState<{
    sessionName: string;
    windows: WindowTab[];
  } | null>(null);
  const [fetchedDashboardWindows, setFetchedDashboardWindows] = useState<WindowTab[]>([]);
  const [otherSessions, setOtherSessions] = useState<SidebarSession[]>([]);
  const [snapshotSessions, setSnapshotSessions] = useState<SidebarSession[] | null>(null);
  const [allowedActions, setAllowedActions] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [outputLoad, setOutputLoad] = useState(0);
  const isVisible = useDocumentVisibility();

  const selectedPaneRef = useRef(selection);
  const nextLoadRef = useRef(0);
  const appliedLoadRef = useRef(0);
  const refreshAfterRef = useRef(0);
  const windowsLoadRef = useRef(0);

  const actionPaneId = selection.paneId;
  const allowed = useMemo(() => new Set(allowedActions), [allowedActions]);
  // Until the selected pane loads, detail and allowedActions still describe the previous one, so
  // keys must not be sent. Selections are compared by identity because returning to a pane selects
  // the same ID again before its new load (#159).
  const sendPaneId =
    actionPaneId !== "" &&
    loadedSelection === selection &&
    detail?.pane.id === actionPaneId &&
    allowed.has("send_keys")
      ? actionPaneId
      : null;
  const currentSessionName = detail?.session.name ?? "";

  const sessionWindows = useMemo<WindowTab[]>(() => {
    const baseWindows =
      fetchedSessionWindows && fetchedSessionWindows.sessionName === currentSessionName
        ? [...fetchedSessionWindows.windows]
        : [];
    if (detail && !baseWindows.some((window) => window.id === detail.window.id)) {
      baseWindows.push({
        id: detail.window.id,
        index: detail.window.index,
        name: detail.window.name,
        active: detail.window.active,
        panes: [detail.pane],
      });
    }
    return baseWindows;
  }, [fetchedSessionWindows, currentSessionName, detail]);

  const dashboardWindows = useMemo<WindowTab[]>(() => {
    if (
      currentSessionName !== DASHBOARD_SESSION_NAME ||
      !detail ||
      fetchedDashboardWindows.some((window) => window.panes.some((pane) => pane.id === detail.pane.id))
    ) {
      return fetchedDashboardWindows;
    }
    if (fetchedDashboardWindows.some((window) => window.id === detail.window.id)) {
      return fetchedDashboardWindows.map((window) =>
        window.id === detail.window.id ? { ...window, panes: [...window.panes, detail.pane] } : window
      );
    }
    return [...fetchedDashboardWindows, { ...detail.window, panes: [detail.pane] }];
  }, [fetchedDashboardWindows, currentSessionName, detail]);

  const selectPane = useCallback((paneId: string) => {
    if (selectedPaneRef.current.paneId !== paneId) {
      selectedPaneRef.current = { paneId };
      onSelectionChange?.();
    }
    setSelection(selectedPaneRef.current);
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
      const paneDetail = await fetchPaneDetail(targetPaneId);
      if (selection !== selectedPaneRef.current || loadId < appliedLoadRef.current) return;

      appliedLoadRef.current = loadId;
      setDetail(paneDetail);
      setLoadedSelection(selection);
      // Only a requested refresh waits on outputLoad; advancing it on every poll would re-render
      // the page even when the response is unchanged (#93).
      const refreshAfter = refreshAfterRef.current;
      setOutputLoad((current) => (current >= refreshAfter ? current : loadId));
      setAllowedActions(paneDetail.allowed_actions ?? []);
    } catch (e) {
      if (selection !== selectedPaneRef.current || loadId < appliedLoadRef.current) return;

      const message = e instanceof Error ? e.message : "failed to load pane";
      if (message === "unauthorized") {
        onUnauthorized();
        return;
      }
      setError(message);
    }
  }, [onUnauthorized]);

  const refreshPane = useCallback(async (targetPaneId: string, inBackground = false): Promise<number> => {
    const refreshAfter = nextLoadRef.current + 1;
    refreshAfterRef.current = refreshAfter;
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
    if (!isAuthenticated || !isVisible || pollingPaused) {
      return;
    }

    const targetPaneId = selection.paneId;
    if (!targetPaneId) {
      return;
    }

    void load(targetPaneId);
    const timer = window.setInterval(() => {
      void load(targetPaneId);
    }, POLL_MS);

    return () => window.clearInterval(timer);
  }, [isAuthenticated, isVisible, selection, pollingPaused, load]);

  useEffect(() => {
    if (!drawerOpen || !isAuthenticated || !currentSessionName) {
      return;
    }

    const requestId = ++windowsLoadRef.current;
    // An old snapshot would report panes created after it as ended. Reset on open rather than on
    // close, so pins do not change status while the closing animation runs (#120).
    setSnapshotSessions(null);
    let cancelled = false;

    void (async () => {
      try {
        if (currentSessionName === DASHBOARD_SESSION_NAME) {
          const snapshot = await fetchSnapshot();
          if (cancelled || requestId !== windowsLoadRef.current) return;

          const sessions = snapshot.tmux.sessions;
          setSnapshotSessions(sessions);
          const dashboardSession = sessions.find(
            (session) => session.name === DASHBOARD_SESSION_NAME
          );
          const nextDashboardWindows: WindowTab[] = (dashboardSession?.windows ?? []).map((window) => ({
            id: window.id,
            index: window.index,
            name: window.name,
            active: window.active,
            panes: window.panes,
          }));
          setFetchedSessionWindows({
            sessionName: DASHBOARD_SESSION_NAME,
            windows: nextDashboardWindows,
          });
          setFetchedDashboardWindows(nextDashboardWindows);
          setOtherSessions(
            sessions.filter((session) => session.name !== DASHBOARD_SESSION_NAME)
          );
          return;
        }

        const [currentData, dashboardData] = await Promise.all([
          fetchSessionWindows(currentSessionName),
          fetchSessionWindows(DASHBOARD_SESSION_NAME).catch((e: unknown) => {
            // tmux-dashboard session may not exist yet when viewing another session.
            if (e instanceof ApiError && e.status === 404) {
              return null;
            }
            throw e;
          }),
        ]);
        if (cancelled || requestId !== windowsLoadRef.current) return;

        const windows: WindowTab[] = currentData.windows.map((window) => ({
          id: window.id,
          index: window.index,
          name: window.name,
          active: window.active,
          panes: window.panes,
        }));
        setFetchedSessionWindows({ sessionName: currentSessionName, windows });
        setFetchedDashboardWindows(dashboardData?.windows ?? []);
        setOtherSessions([]);

        // Pins can live in any session, which only the snapshot covers. It is slower than the
        // window lists, so it runs after them and only when there is a pin to resolve (#118).
        if (loadPinnedPanes().length > 0) {
          const snapshot = await fetchSnapshot();
          if (cancelled || requestId !== windowsLoadRef.current) return;
          setSnapshotSessions(snapshot.tmux.sessions);
        }
      } catch (e) {
        if (cancelled || requestId !== windowsLoadRef.current) return;

        const message = e instanceof Error ? e.message : "failed to load session windows";
        if (message === "unauthorized") {
          onUnauthorized();
          return;
        }
        setError(message);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [drawerOpen, isAuthenticated, currentSessionName, onUnauthorized]);

  return {
    detail,
    loadedSelection,
    sessionWindows,
    dashboardWindows,
    otherSessions,
    snapshotSessions,
    actionPaneId,
    sendPaneId,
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
