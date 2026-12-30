"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  followTurn, selectTurn, turnHeadings, turnOffsets, type TurnDirection,
} from "../../../lib/terminal-turns";
import type { PanePolling } from "./usePanePolling";

// iOS Safari may lack scrollend, so a scroll counts as finished after this long without scroll
// events. Shorter gaps can occur while a smooth scroll eases out (#153).
const TURN_SCROLL_IDLE_MS = 300;
const TURN_POSITION_MS = 1000;

// top is where the jump to the turn scrolls; activeAt is when that scroll was last seen moving.
type TurnSelection = { turn: number; headings: string[]; top: number; activeAt: number };

type TurnMeasurement = { positions: number[]; scrollTop: number; maximum: number };

type UseTurnNavigationOptions = {
  isAuthenticated: boolean;
  /** Space above the output's text, where a turn's first line stops. */
  topClearance: number;
  polling: Pick<PanePolling, "detail" | "loadedSelection" | "selectedPaneRef">;
};

function isTurnScrollActive(selection: TurnSelection) {
  return performance.now() - selection.activeAt < TURN_SCROLL_IDLE_MS;
}

export function useTurnNavigation({
  isAuthenticated,
  topClearance,
  polling: { detail, loadedSelection, selectedPaneRef },
}: UseTurnNavigationOptions) {
  const outputRef = useRef<HTMLDivElement | null>(null);
  const turnSelectionRef = useRef<TurnSelection | null>(null);
  const [turnPosition, setTurnPosition] = useState<{ direction: TurnDirection; label: string } | null>(null);
  const [reachableTurns, setReachableTurns] = useState({ next: false, previous: false });

  const terminalOutput = detail?.output_ansi || detail?.output || "";
  const softWraps = detail?.output_soft_wraps;
  const turns = useMemo(() => turnOffsets(terminalOutput, softWraps), [terminalOutput, softWraps]);
  const headings = useMemo(() => turnHeadings(terminalOutput, turns), [terminalOutput, turns]);

  useEffect(() => {
    if (!turnPosition) return;
    const timer = window.setTimeout(() => setTurnPosition(null), TURN_POSITION_MS);
    return () => window.clearTimeout(timer);
  }, [turnPosition]);

  const measureTurns = useCallback((output: HTMLElement): TurnMeasurement => {
    const scrollTop = output.scrollTop;
    const origin = output.getBoundingClientRect().top + topClearance;
    const positions = Array.from(output.querySelectorAll("[data-turn-marker]"),
      marker => marker.getBoundingClientRect().top - origin + scrollTop);
    return { positions, scrollTop, maximum: output.scrollHeight - output.clientHeight };
  }, [topClearance]);

  // Returns the selected turn's index in the current output, or null without a selection.
  const resolveSelectedTurn = useCallback(({ scrollTop, maximum }: TurnMeasurement) => {
    const selection = turnSelectionRef.current;
    if (!selection) return null;
    // During a jump's smooth scroll, scrollTop is still short of the target, so only a settled
    // position says that the reader moved away from the selected turn (#153).
    if (!isTurnScrollActive(selection) && Math.abs(scrollTop - Math.min(selection.top, maximum)) > 1) {
      turnSelectionRef.current = null;
      return null;
    }
    return followTurn(selection.headings, headings, selection.turn);
  }, [headings]);

  // Runs on every scroll event, so an unchanged result must keep the old state and skip the render.
  const updateReachableTurns = useCallback((
    { positions, ...scroll }: TurnMeasurement,
    selected: number | null
  ) => {
    const next = selectTurn(positions, { selected, ...scroll }, "next") !== null;
    const previous = selectTurn(positions, { selected, ...scroll }, "previous") !== null;
    setReachableTurns(current =>
      current.next === next && current.previous === previous ? current : { next, previous });
  }, []);

  const syncTurnButtons = useCallback((output: HTMLElement) => {
    const measurement = measureTurns(output);
    updateReachableTurns(measurement, resolveSelectedTurn(measurement));
  }, [measureTurns, resolveSelectedTurn, updateReachableTurns]);

  function jumpTurn(direction: TurnDirection) {
    const output = outputRef.current;
    if (!output) return;
    // Measuring forces a layout of the whole output, so one result serves the entire jump (#160).
    const measurement = measureTurns(output);
    const { positions, scrollTop, maximum } = measurement;
    const selected = resolveSelectedTurn(measurement);
    const turn = selectTurn(positions, { selected, scrollTop, maximum }, direction);
    updateReachableTurns(measurement, turn ?? selected);
    if (turn === null) return;

    setTurnPosition({ direction, label: `${turn + 1}/${positions.length}` });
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
    if (output) updateReachableTurns(measureTurns(output), null);
  }, [measureTurns, updateReachableTurns]);

  useLayoutEffect(() => {
    if (!isAuthenticated || !loadedSelection || loadedSelection !== selectedPaneRef.current) return;
    scrollToLatest("instant");
  }, [isAuthenticated, loadedSelection, selectedPaneRef, scrollToLatest]);

  // Must stay after the effect above, which drops the previous pane's selection. New output and
  // resizing move the turns without a scroll event, even when syncTurnButtons stays the same.
  useLayoutEffect(() => {
    const output = outputRef.current;
    if (!isAuthenticated || !detail || !output) return;
    syncTurnButtons(output);
    const observer = new ResizeObserver(() => syncTurnButtons(output));
    observer.observe(output);
    return () => observer.disconnect();
  }, [isAuthenticated, detail, syncTurnButtons]);

  return {
    outputRef,
    turns,
    turnPosition,
    reachableTurns,
    jumpTurn,
    scrollToLatest,
    outputHandlers: {
      onScroll: trackTurnScroll,
      onWheel: endTurnScroll,
      onPointerDown: endTurnScroll,
      onKeyDown: endTurnScroll,
    },
  };
}
