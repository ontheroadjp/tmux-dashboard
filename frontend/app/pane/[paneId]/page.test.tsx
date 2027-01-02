import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Profiler } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import * as api from "../../../lib/api";
import * as terminalColors from "../../../lib/terminal-colors";
import * as terminalLinks from "../../../lib/terminal-links";
import { DashboardThemeProvider } from "../../_components/DashboardThemeProvider";
import { PINNED_PANES_STORAGE_KEY, type PinnedPane } from "../../../lib/pinned-panes";
import { KEYPAD_PRESETS_STORAGE_KEY } from "../../../lib/keypad-presets";
import PanePage from "./page";

const pushMock = vi.fn();
let mockPaneIdParam = "%251";

vi.mock("next/navigation", () => ({
  useParams: () => ({ paneId: mockPaneIdParam }),
  useRouter: () => ({
    push: pushMock,
  }),
}));

const sampleSessionWindows: api.SessionWindows = {
  session: "dev",
  windows: [
    {
      id: "@1",
      index: 0,
      name: "editor",
      active: true,
      pane_count: 2,
      panes: [
        {
          id: "%1",
          index: 0,
          active: true,
          pid: "100",
          current_command: "vim",
          current_path: "/workspace",
          title: "page.tsx",
          process: {},
        },
        {
          id: "%2",
          index: 1,
          active: false,
          pid: "101",
          current_command: "zsh",
          current_path: "/workspace",
          title: "shell",
          process: {},
        },
      ],
    },
    {
      id: "@2",
      index: 1,
      name: "logs",
      active: false,
      pane_count: 1,
      panes: [
        {
          id: "%3",
          index: 0,
          active: true,
          pid: "200",
          current_command: "tail",
          current_path: "/var/log",
          title: "server.log",
          process: {},
        },
      ],
    },
  ],
};

function createPaneDetail(overrides: Partial<api.PaneDetail> = {}): api.PaneDetail {
  return {
    session: { name: "dev", attached: true },
    window: { id: "@1", index: 0, name: "editor", active: true },
    pane: {
      id: "%1",
      index: 0,
      active: true,
      pid: "100",
      current_command: "vim",
      current_path: "/workspace",
      title: "page.tsx",
      process: { command: "vim page.tsx" },
    },
    output: "plain output line",
    allowed_actions: ["send_keys", "capture_pane", "create_dashboard_pane"],
    ...overrides,
  };
}

function setVisibilityState(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: state,
  });
}

function renderPanePage() {
  return render(
    <DashboardThemeProvider>
      <PanePage />
    </DashboardThemeProvider>
  );
}

describe("PanePage", () => {
  let scrollToMock: ReturnType<typeof vi.fn>;
  let originalScrollTo: typeof HTMLElement.prototype.scrollTo;

  beforeEach(() => {
    mockPaneIdParam = "%251";
    pushMock.mockReset();
    window.localStorage.clear();
    originalScrollTo = HTMLElement.prototype.scrollTo;
    scrollToMock = vi.fn();
    HTMLElement.prototype.scrollTo = scrollToMock as typeof HTMLElement.prototype.scrollTo;
  });

  afterEach(() => {
    vi.useRealTimers();
    setVisibilityState("visible");
    HTMLElement.prototype.scrollTo = originalScrollTo;
    vi.restoreAllMocks();
  });

  it("shows loading state while checking session, then renders unauthorized view with go to top button", async () => {
    const user = userEvent.setup();
    let resolveSession: ((value: api.AuthSession) => void) | undefined;
    vi.spyOn(api, "fetchSession").mockImplementation(
      () =>
        new Promise<api.AuthSession>((resolve) => {
          resolveSession = resolve;
        })
    );

    renderPanePage();
    expect(screen.getByText("loading...")).toBeInTheDocument();

    resolveSession?.({ authenticated: false, user: "" });

    expect(await screen.findByText("unauthorized")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "go to top" }));
    expect(pushMock).toHaveBeenCalledWith("/");
  });

  it("steps through current turn markers without changing linked output", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    const text = "❯ first\nhttps://host/guide\n❯ second\n❯ third";
    const fetch = vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(
      createPaneDetail({ output_ansi: "\x1b[32m" + text })
    );
    renderPanePage();
    const region = await screen.findByRole("region", { name: "Pane output" });
    await waitFor(() => expect(region.textContent).toBe(text));
    expect(within(region).getByRole("link")).toHaveAttribute("href", "https://host/guide");
    const next = screen.getByRole("button", { name: "Jump to next turn" });
    const previous = screen.getByRole("button", { name: "Jump to previous turn" });
    expect(next).toHaveStyle({ left: "12px", bottom: "12px" });
    expect(previous).toHaveStyle({ right: "12px", bottom: "12px" });
    const markers = region.querySelectorAll("[data-turn-marker]");
    expect(markers).toHaveLength(3);
    Object.defineProperty(region, "scrollHeight", { value: 500 });
    markers.forEach((marker, i) => {
      vi.spyOn(marker, "getBoundingClientRect").mockImplementation(() =>
        new DOMRect(0, 68 + i * 100 - region.scrollTop));
    });
    scrollToMock.mockImplementation(({ top }) => { region.scrollTop = top; });
    fireEvent.click(next);
    expect(region.scrollTop).toBe(100);
    // Without a behavior, the container's CSS picks smooth or reduced motion.
    expect(scrollToMock).toHaveBeenLastCalledWith({ top: 100 });
    fireEvent.click(next);
    expect(region.scrollTop).toBe(200);
    fireEvent.click(previous);
    expect(region.scrollTop).toBe(100);
    fetch.mockResolvedValue(createPaneDetail({ output: "no turns", output_ansi: undefined }));
    setVisibilityState("hidden");
    fireEvent(document, new Event("visibilitychange"));
    setVisibilityState("visible");
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => expect(region.textContent).toBe("no turns"));
    expect(region.querySelector("[data-turn-marker]")).toBeNull();
    expect(next).toBeDisabled();
    expect(previous).toBeDisabled();
  });

  describe("turn jumps during a smooth scroll", () => {
    let markerTops: number[];

    async function advance(ms: number) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    }

    async function renderTurns(output = "❯ a\n❯ b\n❯ c\n❯ d", renderPage = renderPanePage) {
      const fetch = vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail({ output }));
      const view = renderPage();
      await advance(0);
      const region = screen.getByRole("region", { name: "Pane output" });
      Object.defineProperty(region, "scrollHeight", { configurable: true, value: 500 });
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const index = Array.from(region.querySelectorAll("[data-turn-marker]")).indexOf(this);
        return new DOMRect(0, index < 0 ? 0 : 68 + markerTops[index] - region.scrollTop);
      });
      // The scrollTo mock does not move the region, so each test places it mid-scroll.
      function tap(name: string) {
        scrollToMock.mockClear();
        fireEvent.click(screen.getByRole("button", { name }));
        return scrollToMock.mock.calls.map(([options]) => options.top);
      }
      function scrollTo(top: number) {
        region.scrollTop = top;
        fireEvent.scroll(region);
      }
      function isActive(name: string) {
        return screen.getByRole("button", { name }).getAttribute("aria-disabled") !== "true";
      }
      // The page loaded before the geometry above was in place.
      scrollTo(0);
      return {
        fetch, region, scrollTo, view,
        active: () => ({ next: isActive("Jump to next turn"), previous: isActive("Jump to previous turn") }),
        next: () => tap("Jump to next turn"),
        previous: () => tap("Jump to previous turn"),
      };
    }

    beforeEach(() => {
      vi.useFakeTimers();
      markerTops = [0, 100, 200, 300];
      vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    });

    it("moves one turn per tap in both directions and stops at the ends", async () => {
      const { next, previous, scrollTo } = await renderTurns();
      expect(next()).toEqual([100]);
      scrollTo(40);
      expect(next()).toEqual([200]);
      expect(next()).toEqual([300]);
      expect(next()).toEqual([]);
      expect(previous()).toEqual([200]);
      expect(previous()).toEqual([100]);
      expect(previous()).toEqual([0]);
      expect(previous()).toEqual([]);
    });

    it("follows the target while scroll events continue and the real position after they stop", async () => {
      const { next, scrollTo } = await renderTurns();
      expect(next()).toEqual([100]);
      await advance(200);
      scrollTo(40);
      await advance(200);
      expect(next()).toEqual([200]);
      await advance(300);
      // A later scroll must not revive the finished jump.
      scrollTo(50);
      expect(next()).toEqual([100]);
    });

    it.each([
      { name: "wheel", interrupt: (region: HTMLElement) => fireEvent.wheel(region) },
      { name: "pointer", interrupt: (region: HTMLElement) => fireEvent.pointerDown(region) },
      { name: "key", interrupt: (region: HTMLElement) => fireEvent.keyDown(region, { key: "PageUp" }) },
      {
        name: "jump to latest",
        interrupt: () => fireEvent.click(screen.getByRole("button", { name: "Jump to latest output" })),
      },
    ])("steps from the real position after $name input", async ({ interrupt }) => {
      const { next, region, scrollTo } = await renderTurns();
      next();
      expect(next()).toEqual([200]);
      interrupt(region);
      scrollTo(40);
      expect(next()).toEqual([100]);
    });

    it("steps from the real position after switching panes", async () => {
      const { active, fetch, next, region, scrollTo, view } = await renderTurns();
      next();
      expect(next()).toEqual([200]);
      const { pane } = createPaneDetail();
      fetch.mockResolvedValue(createPaneDetail({ pane: { ...pane, id: "%2" }, output: "❯ e\n❯ f\n❯ g\n❯ h" }));
      mockPaneIdParam = "%252";
      view.rerender(
        <DashboardThemeProvider>
          <PanePage />
        </DashboardThemeProvider>
      );
      await advance(0);
      expect(region).toHaveTextContent("❯ e");
      expect(active()).toEqual({ next: true, previous: false });
      scrollTo(40);
      expect(next()).toEqual([100]);
    });

    it.each([
      { name: "moved turns", tops: [0, 50, 130, 230], scrollHeight: 500, direction: "next", expected: 50 },
      { name: "a shorter range", tops: [0, 45, 80, 90], scrollHeight: 60, direction: "next", expected: 45 },
    ] as const)("uses the updated output after polling returns $name", async ({ tops, scrollHeight, direction, expected }) => {
      const turns = await renderTurns();
      await advance(2900);
      expect(turns.next()).toEqual([100]);
      turns.fetch.mockResolvedValue(createPaneDetail({ output: "❯ b\n❯ c\n❯ d\n❯ e" }));
      await advance(100);
      expect(turns.region).toHaveTextContent("❯ e");
      markerTops = [...tops];
      Object.defineProperty(turns.region, "scrollHeight", { configurable: true, value: scrollHeight });
      turns.scrollTo(40);
      expect(turns[direction]()).toEqual([expected]);
    });

    it("selects every turn in order even when the last ones share a scroll position", async () => {
      markerTops = Array.from({ length: 13 }, (_, i) => i * 100);
      const { active, next, previous, region, scrollTo } = await renderTurns(
        markerTops.map((_, i) => `❯ turn ${i + 1}`).join("\n")
      );
      Object.defineProperty(region, "scrollHeight", { configurable: true, value: 950 });
      const status = screen.getByRole("status");
      scrollTo(820);

      expect(next()).toEqual([900]);
      expect(status).toHaveTextContent("10/13");
      expect(next()).toEqual([950]);
      expect(status).toHaveTextContent("11/13");
      scrollTo(950);
      await advance(400);
      for (const [label, more] of [["12/13", true], ["13/13", false]] as const) {
        expect(next()).toEqual([]);
        expect(status).toHaveTextContent(label);
        expect(active()).toEqual({ next: more, previous: true });
      }
      await advance(400);
      for (const label of ["12/13", "11/13"]) {
        expect(previous()).toEqual([]);
        expect(status).toHaveTextContent(label);
      }
      expect(previous()).toEqual([900]);
      expect(status).toHaveTextContent("10/13");
    });

    it("shows the turn above the pressed button until one second after the last press", async () => {
      const { next, previous, scrollTo } = await renderTurns();
      const status = screen.getByRole("status");
      expect(status).toBeEmptyDOMElement();

      next();
      expect(screen.getByText("2/4")).toHaveStyle({ left: "12px", bottom: "60px" });
      scrollTo(100);
      await advance(900);
      previous();
      expect(screen.getByText("1/4")).toHaveStyle({ right: "12px", bottom: "60px" });
      await advance(999);
      expect(status).toHaveTextContent("1/4");
      await advance(1);
      expect(status).toBeEmptyDOMElement();

      next();
      expect(status).not.toBeEmptyDOMElement();
      fireEvent.click(screen.getByRole("button", { name: "Jump to latest output" }));
      expect(status).toBeEmptyDOMElement();
    });

    it("drops a settled selection only when the reader scrolls away", async () => {
      markerTops = [0, 100, 600, 700];
      const { next, previous, region, scrollTo } = await renderTurns();
      const status = screen.getByRole("status");
      next();
      expect(next()).toEqual([500]);
      scrollTo(500);
      await advance(400);
      fireEvent.pointerDown(region);
      expect(next()).toEqual([]);
      expect(status).toHaveTextContent("4/4");
      expect(previous()).toEqual([]);
      expect(status).toHaveTextContent("3/4");

      // Returning to the same place does not bring the selection back: the bottom means 4/4 again.
      fireEvent.wheel(region);
      scrollTo(300);
      scrollTo(500);
      expect(previous()).toEqual([]);
      expect(status).toHaveTextContent("3/4");
      previous();
      expect(status).toHaveTextContent("2/4");
    });

    it("keeps the selected turn when older turns leave the history", async () => {
      const { fetch, next, scrollTo } = await renderTurns();
      const status = screen.getByRole("status");
      next();
      next();
      expect(status).toHaveTextContent("3/4");
      scrollTo(200);
      fetch.mockResolvedValue(createPaneDetail({ output: "❯ b\n❯ c\n❯ d" }));
      await advance(3000);
      next();
      expect(status).toHaveTextContent("3/3");
    });

    it("deactivates the button at each end, keeping its number for a second and the focus", async () => {
      const { active, next, previous, scrollTo } = await renderTurns();
      const status = screen.getByRole("status");
      const ends = [
        { name: "Jump to next turn", press: next, top: 300, label: "4/4", state: { next: false, previous: true } },
        { name: "Jump to previous turn", press: previous, top: 0, label: "1/4", state: { next: true, previous: false } },
      ];
      for (const { name, press, top, label, state } of ends) {
        const button = screen.getByRole("button", { name });
        button.focus();
        for (let i = 0; i < 3; i++) press();
        scrollTo(top);
        expect(active()).toEqual(state);
        // A natively disabled button would lose the focus in a browser.
        expect(button).toBeEnabled();
        expect(button).toHaveFocus();

        await advance(500);
        expect(press()).toEqual([]);
        await advance(499);
        expect(status).toHaveTextContent(label);
        await advance(1);
        expect(status).toBeEmptyDOMElement();
        expect(active()).toEqual(state);
      }
    });

    it.each([
      { place: "at the bottom", tops: [0, 100, 200, 300], top: 500, next: false, previous: true },
      { place: "between turns", tops: [0, 100, 200, 300], top: 150, next: true, previous: true },
      { place: "inside the latest turn", tops: [0, 100, 200, 300], top: 350, next: false, previous: true },
      { place: "above the first turn", tops: [40, 100, 200, 300], top: 0, next: true, previous: false },
      { place: "at the bottom with a single turn on screen", tops: [500], top: 500, next: false, previous: false },
      { place: "at the bottom below a single turn", tops: [300], top: 500, next: false, previous: true },
      { place: "above a single turn", tops: [300], top: 0, next: true, previous: false },
    ])("activates only the directions with a turn when the reader is $place", async ({ tops, top, next, previous }) => {
      markerTops = tops;
      const turns = await renderTurns(tops.map((_, i) => `❯ turn ${i + 1}`).join("\n"));
      turns.scrollTo(top);
      expect(turns.active()).toEqual({ next, previous });
    });

    it("deactivates both buttons once a single turn is selected", async () => {
      markerTops = [300];
      const { active, previous, scrollTo } = await renderTurns("❯ only");
      scrollTo(500);
      expect(previous()).toEqual([300]);
      expect(screen.getByRole("status")).toHaveTextContent("1/1");
      expect(active()).toEqual({ next: false, previous: false });
    });

    it("reactivates the button when the reader leaves the end", async () => {
      const { active, next, region, scrollTo } = await renderTurns();
      for (let i = 0; i < 3; i++) next();
      scrollTo(300);
      await advance(400);
      expect(active()).toEqual({ next: false, previous: true });
      scrollTo(150);
      expect(active()).toEqual({ next: true, previous: true });

      // A touch stops the jump on its way, and no scroll event follows.
      next();
      next();
      scrollTo(180);
      expect(active()).toEqual({ next: false, previous: true });
      fireEvent.pointerDown(region);
      expect(active()).toEqual({ next: true, previous: true });
    });

    it("deactivates the next button on a jump to latest that does not scroll", async () => {
      markerTops = [0, 100, 600, 700];
      const { active, next, scrollTo } = await renderTurns();
      next();
      next();
      scrollTo(500);
      await advance(400);
      expect(active()).toEqual({ next: true, previous: true });
      fireEvent.click(screen.getByRole("button", { name: "Jump to latest output" }));
      expect(active()).toEqual({ next: false, previous: true });
    });

    it.each([
      {
        change: "a new turn follows the latest", presses: 3, top: 300,
        output: "❯ a\n❯ b\n❯ c\n❯ d\n❯ e", tops: [0, 100, 200, 300, 400],
        before: { next: false, previous: true }, after: { next: true, previous: true },
      },
      {
        change: "the selected turn becomes the first", presses: 1, top: 100,
        output: "❯ b\n❯ c\n❯ d", tops: [100, 200, 300],
        before: { next: true, previous: true }, after: { next: true, previous: false },
      },
    ])("updates the buttons when polling finds that $change", async ({ presses, top, output, tops, before, after }) => {
      const { active, fetch, next, scrollTo } = await renderTurns();
      for (let i = 0; i < presses; i++) next();
      scrollTo(top);
      expect(active()).toEqual(before);
      markerTops = tops;
      fetch.mockResolvedValue(createPaneDetail({ output }));
      await advance(3000);
      expect(active()).toEqual(after);
    });

    it("updates the buttons when the output is resized", async () => {
      let resize = () => {};
      vi.stubGlobal("ResizeObserver", class {
        constructor(callback: () => void) { resize = callback; }
        observe() {}
        disconnect() {}
      });
      try {
        const { active, scrollTo } = await renderTurns();
        scrollTo(150);
        expect(active()).toEqual({ next: true, previous: true });
        markerTops = [0, 20, 40, 60];
        act(() => resize());
        expect(active()).toEqual({ next: false, previous: true });
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("measures each marker once before a jump scrolls and keeps updating the buttons afterwards", async () => {
      let resize = () => {};
      vi.stubGlobal("ResizeObserver", class {
        constructor(callback: () => void) { resize = callback; }
        observe() {}
        disconnect() {}
      });
      onTestFinished(() => { vi.unstubAllGlobals(); });
      const { active, fetch, next, region, scrollTo } = await renderTurns();
      const measure = vi.mocked(HTMLElement.prototype.getBoundingClientRect);
      let measuredBeforeScroll: unknown[] = [];
      scrollToMock.mockImplementation(() => { measuredBeforeScroll = [...measure.mock.contexts]; });
      measure.mockClear();

      expect(next()).toEqual([100]);
      const markers = Array.from(region.querySelectorAll("[data-turn-marker]"));
      expect(markers.map((marker) => measuredBeforeScroll.filter((element) => element === marker).length))
        .toEqual([1, 1, 1, 1]);

      await advance(400);
      scrollTo(350);
      expect(active()).toEqual({ next: false, previous: true });
      markerTops = [0, 100, 200, 400];
      act(() => resize());
      expect(active()).toEqual({ next: true, previous: true });
      markerTops = [0, 100];
      fetch.mockResolvedValue(createPaneDetail({ output: "❯ a\n❯ b" }));
      await advance(3000);
      expect(active()).toEqual({ next: false, previous: true });
    });

    it("re-renders on scroll only when a button changes", async () => {
      const onRender = vi.fn();
      const { active, scrollTo } = await renderTurns(undefined, () => render(
        <Profiler id="pane" onRender={onRender}>
          <DashboardThemeProvider>
            <PanePage />
          </DashboardThemeProvider>
        </Profiler>
      ));
      // React may render once more before it starts skipping identical state updates.
      for (const top of [150, 155, 160]) scrollTo(top);
      onRender.mockClear();
      for (const top of [170, 180, 250]) scrollTo(top);
      expect(onRender).not.toHaveBeenCalled();
      scrollTo(350);
      expect(onRender).toHaveBeenCalled();
      expect(active()).toEqual({ next: false, previous: true });
    });
  });

  it("renders ANSI colored output, plain output, and floating controls without calling fetchSnapshot", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    const fetchSnapshotSpy = vi.spyOn(api, "fetchSnapshot");
    const fetchSessionWindowsSpy = vi.spyOn(api, "fetchSessionWindows");
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(
      createPaneDetail({
        output: undefined,
        output_ansi: "\x1b[31mError:\x1b[0m ok",
        output_palette: { foreground: "#ffffff", background: "#101010", ansi: [] },
      })
    );

    renderPanePage();

    const outputRegion = await screen.findByRole("region", { name: "Pane output" });
    const coloredSpan = await within(outputRegion).findByText("Error:");
    expect(coloredSpan.tagName).toBe("SPAN");
    expect(coloredSpan.style.color).not.toBe("");
    expect(within(outputRegion).getByText("ok")).toBeInTheDocument();
    expect(within(outputRegion).queryByText("(empty)")).not.toBeInTheDocument();
    expect(fetchSnapshotSpy).not.toHaveBeenCalled();
    expect(fetchSessionWindowsSpy).not.toHaveBeenCalled();

    expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: "instant" });

    scrollToMock.mockClear();
    await user.click(screen.getByRole("button", { name: "Jump to latest output" }));
    expect(scrollToMock).toHaveBeenCalledWith({ top: 0 });
    expect(screen.queryByRole("button", { name: "Back to dashboard" })).not.toBeInTheDocument();
  });

  it.each([
    { state: "loaded", loadDetail: async () => createPaneDetail(), visible: "plain output line" },
    {
      state: "unavailable",
      loadDetail: async () => {
        throw new Error("pane not found");
      },
      visible: "pane not found",
    },
  ])("puts a link to the top page first in the sidebar when the pane is $state", async ({ loadDetail, visible }) => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchSessionWindows").mockResolvedValue(sampleSessionWindows);
    vi.spyOn(api, "fetchPaneDetail").mockImplementation(loadDetail);

    renderPanePage();
    await screen.findByText(visible);
    await user.click(screen.getByRole("button", { name: "Open window and pane switcher" }));

    const topPageLink = await screen.findByRole("link", { name: "トップページ" });
    expect(topPageLink).toHaveAttribute("href", "/");
    for (const following of [
      screen.getByText(api.DASHBOARD_SESSION_NAME),
      screen.getByRole("button", { name: "Close sidebar" }),
    ]) {
      expect(topPageLink.compareDocumentPosition(following)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });

  it.each([
    {
      name: "colored",
      output: undefined,
      output_ansi: "\x1b[31mPR \x1b]8;id=x1;https://example.com/pull/1\x1b\\#1\x1b]8;;\x1b\\ https://example.com/a\x1b[0m",
      visible: "PR #1 https://example.com/a",
      links: [["#1", "https://example.com/pull/1"], ["https://example.com/a", "https://example.com/a"]],
    },
    {
      name: "plain",
      output: "see https://example.com/a.",
      output_ansi: undefined,
      visible: "see https://example.com/a.",
      links: [["https://example.com/a", "https://example.com/a"]],
    },
    {
      name: "wrapped colored",
      output: undefined,
      output_ansi: "\x1b[31mhttps://example.com/a\nbc\x1b[0m",
      output_soft_wraps: [0],
      visible: "https://example.com/a\nbc",
      links: [["https://example.com/a", "https://example.com/abc"], ["bc", "https://example.com/abc"]],
    },
    {
      name: "application-broken plain",
      output: "https://example.com/a\n  ?b=1",
      output_ansi: undefined,
      output_full_lines: [0],
      visible: "https://example.com/a\n  ?b=1",
      links: [["https://example.com/a", "https://example.com/a?b=1"], ["?b=1", "https://example.com/a?b=1"]],
    },
  ])("renders URLs in $name output as links that open in a new tab", async ({ visible, links, name: _name, ...detail }) => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail(detail));

    renderPanePage();

    const outputRegion = await screen.findByRole("region", { name: "Pane output" });
    await waitFor(() => expect(outputRegion.textContent).toBe(visible));
    for (const [name, href] of links) {
      const link = within(outputRegion).getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveAttribute("title", href);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    expect(within(outputRegion).getAllByRole("link")).toHaveLength(links.length);
  });

  describe("terminal rendering", () => {
    const text = "https://example.com/a\nbc";
    const output_ansi = `\x1b[31m${text}\x1b[0m`;

    async function advance(ms: number) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    }

    async function renderOutput() {
      vi.useFakeTimers();
      vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
      const fetch = vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail({ output_ansi }));
      renderPanePage();
      await advance(0);
      const region = screen.getByRole("region", { name: "Pane output" });
      expect(region.textContent).toBe(text);
      return {
        region,
        async poll(overrides: Partial<api.PaneDetail>) {
          fetch.mockResolvedValue(createPaneDetail(overrides));
          await advance(3000);
        },
      };
    }

    it("does not parse colors or generate links again when only the draft changes", async () => {
      const parse = vi.spyOn(terminalColors, "parseTerminalColors");
      const linkify = vi.spyOn(terminalLinks, "linkifyTerminalText");
      const { poll, region } = await renderOutput();
      parse.mockClear();
      linkify.mockClear();

      const input = screen.getByLabelText("keys");
      fireEvent.change(input, { target: { value: "l" } });
      fireEvent.change(input, { target: { value: "ls" } });
      expect(input).toHaveValue("ls");
      expect(parse).not.toHaveBeenCalled();
      expect(linkify).not.toHaveBeenCalled();

      await poll({ output_ansi: "changed" });
      expect(region.textContent).toBe("changed");
      expect(parse).toHaveBeenCalled();
      expect(linkify).toHaveBeenCalled();
    });

    it("shows changes to the wrapping, the palette and the text", async () => {
      const { poll, region } = await renderOutput();
      expect(within(region).getByRole("link")).toHaveAttribute("href", "https://example.com/a");

      await poll({ output_ansi, output_soft_wraps: [0] });
      expect(within(region).getByRole("link", { name: "bc" })).toHaveAttribute("href", "https://example.com/abc");

      const output_palette = { foreground: "#ffffff", background: "#101010", ansi: ["#000000", "#123456"] };
      await poll({ output_ansi, output_soft_wraps: [0], output_palette });
      expect(region.textContent).toBe(text);
      expect(within(region).getByRole("link", { name: "bc" })).toHaveStyle({ color: "#123456" });

      await poll({ output_ansi: "new text", output_soft_wraps: [0], output_palette });
      expect(region.textContent).toBe("new text");
    });
  });

  it.each([
    { kind: "plain", key: "output", first: "first\nsecond", next: "first\nsecond\nthird", latest: "first\nsecond\nthird" },
    {
      kind: "colored",
      key: "output_ansi",
      first: "\u001b[31mfirst\u001b[0m\n\u001b]8;;https://example.com/\u001b\\second\u001b]8;;\u001b\\",
      next: "\u001b[31mfirst\u001b[0m\nsecond\nthird",
      latest: "first\nsecond\nthird",
    },
  ])("opens $kind output as selectable text that polling does not change", async ({ key, first, next, latest }) => {
    vi.useFakeTimers();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    const fetchPaneDetailSpy = vi
      .spyOn(api, "fetchPaneDetail")
      .mockResolvedValue(createPaneDetail({ output: undefined, [key]: first }));

    renderPanePage();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.click(screen.getByRole("button", { name: "Select output text" }));

    const text = screen.getByRole("textbox", { name: "Output text" });
    expect(text).toHaveValue("first\nsecond");
    expect(text).toHaveAttribute("readonly");

    fetchPaneDetailSpy.mockResolvedValue(createPaneDetail({ output: undefined, [key]: next }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.getByRole("region", { name: "Pane output", hidden: true })).toHaveTextContent("third");
    expect(screen.getByRole("textbox", { name: "Output text" })).toBe(text);
    expect(text).toHaveValue("first\nsecond");

    fireEvent.click(screen.getByRole("button", { name: "Close output text" }));
    expect(screen.queryByRole("textbox", { name: "Output text" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Select output text" }));
    expect(screen.getByRole("textbox", { name: "Output text" })).toHaveValue(latest);
  });

  it("keeps the reader's scroll position in the output text while polling", async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(500);
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    const fetchPaneDetailSpy = vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());

    renderPanePage();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.click(screen.getByRole("button", { name: "Select output text" }));
    const text = screen.getByRole("textbox", { name: "Output text" });
    expect(text.scrollTop).toBe(500);

    text.scrollTop = 120;
    fetchPaneDetailSpy.mockResolvedValue(createPaneDetail({ output: "changed" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(text.scrollTop).toBe(120);
  });

  it("renders (empty) when plain output is empty", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail({ output: "" }));

    renderPanePage();

    expect(await screen.findByText("(empty)")).toBeInTheDocument();
  });

  it("renders the 3-button bottom bar without the floating right input button and disables input toggle before detail loads", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    let resolveDetail: ((value: api.PaneDetail) => void) | undefined;
    const fetchPaneDetailSpy = vi.spyOn(api, "fetchPaneDetail").mockImplementation(
      () =>
        new Promise<api.PaneDetail>((resolve) => {
          resolveDetail = resolve;
        })
    );

    renderPanePage();
    const footer = await screen.findByRole("contentinfo");
    await waitFor(() => {
      expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByRole("button", { name: "Jump to latest output" })).toBeDisabled();
    expect(within(footer).queryByText("コマンド")).not.toBeInTheDocument();
    expect(within(footer).queryByText("キーパッド")).not.toBeInTheDocument();

    const showInputBeforeDetail = within(footer).getByRole("button", { name: "Show input" });
    expect(showInputBeforeDetail).toBeDisabled();
    expect(showInputBeforeDetail).not.toHaveAttribute("aria-controls");
    expect(within(footer).getByRole("button", { name: "コマンド" })).toBeDisabled();
    expect(within(footer).getByRole("button", { name: "キーパッド" })).toBeDisabled();

    resolveDetail?.(createPaneDetail());
    await screen.findByText("plain output line");

    expect(within(footer).getByRole("button", { name: "コマンド" })).toBeEnabled();
    expect(within(footer).getByRole("button", { name: "キーパッド" })).toBeEnabled();
    const showInputAfterDetail = within(footer).getByRole("button", { name: "Show input" });
    expect(showInputAfterDetail).toBeEnabled();
    expect(showInputAfterDetail).toHaveAttribute("aria-controls", "pane-input");
  });

  it("disables send_keys actions when allowed_actions excludes send_keys while keeping non-quick keypad text usable", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      KEYPAD_PRESETS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "basic",
          label: "基本",
          items: [
            { id: "basic-up", kind: "key", label: "↑", tmuxKey: "Up", quick: false },
            { id: "basic-down", kind: "key", label: "↓", tmuxKey: "Down", quick: false },
            { id: "basic-enter", kind: "key", label: "Enter", tmuxKey: "Enter", quick: true },
            { id: "basic-1", kind: "text", label: "1", text: "1", quick: true },
            { id: "basic-2", kind: "text", label: "2", text: "2", quick: true },
            { id: "basic-3", kind: "text", label: "3", text: "3", quick: true },
            { id: "basic-ok", kind: "text", label: "OK", text: "OK", quick: true },
            { id: "basic-yes", kind: "text", label: "Yes", text: "Yes", quick: true },
            { id: "basic-draft", kind: "text", label: "memo", text: "memo", quick: false },
          ],
        },
      ])
    );
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    const fetchSnapshotSpy = vi.spyOn(api, "fetchSnapshot");
    const postActionSpy = vi.spyOn(api, "postAction");
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail({ allowed_actions: [] }));

    renderPanePage();
    await screen.findByText("plain output line");
    expect(fetchSnapshotSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "キーパッド" }));
    const keypadDialog = screen.getByRole("dialog");
    expect(within(keypadDialog).getByRole("button", { name: "↑" })).toBeDisabled();
    expect(within(keypadDialog).getByRole("button", { name: "↓" })).toBeDisabled();
    expect(within(keypadDialog).getByRole("button", { name: "Enter" })).toBeDisabled();
    for (const label of ["1", "2", "3", "OK", "Yes"]) {
      expect(within(keypadDialog).getByRole("button", { name: label })).toBeDisabled();
    }
    expect(within(keypadDialog).getByRole("button", { name: "memo" })).toBeEnabled();
    await user.click(within(keypadDialog).getByRole("button", { name: "memo" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    expect(postActionSpy).not.toHaveBeenCalled();
    expect(screen.getByLabelText("keys")).toHaveValue("memo");
    expect(screen.getByRole("button", { name: "Send Key" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "ESC" })).toBeDisabled();
  });

  it("supports Send Key, follow-up Send Enter/Cancel, empty Send Key, Clear, and ESC", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());
    const postActionSpy = vi.spyOn(api, "postAction").mockResolvedValue({ returncode: 0 });

    renderPanePage();
    await screen.findByText("plain output line");

    // Expand input panel
    await user.click(screen.getByRole("button", { name: "Show input" }));
    expect(screen.getByRole("button", { name: "Hide input" })).toHaveAttribute("aria-expanded", "true");

    // Type keys and Send Key -> follow-up Send Enter / Cancel appear
    const keysInput = screen.getByLabelText("keys");
    await user.type(keysInput, "ls -la");
    await user.click(screen.getByRole("button", { name: "Send Key" }));

    expect(postActionSpy).toHaveBeenCalledWith("send_keys", {
      target_pane: "%1",
      keys: ["-l", "ls -la"],
    });
    expect(await screen.findByRole("button", { name: "Send Enter" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();

    // Send Enter clears draft and hides follow-up
    await user.click(screen.getByRole("button", { name: "Send Enter" }));
    expect(postActionSpy).toHaveBeenLastCalledWith("send_keys", {
      target_pane: "%1",
      keys: ["Enter"],
    });
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Send Enter" })).not.toBeInTheDocument();
    });

    // Re-open input: draft was cleared after Send Enter
    await user.click(screen.getByRole("button", { name: "Show input" }));
    expect(screen.getByLabelText("keys")).toHaveValue("");

    // Empty Send Key sends C-u and does NOT show follow-up buttons
    scrollToMock.mockClear();
    await user.click(screen.getByRole("button", { name: "Send Key" }));
    expect(postActionSpy).toHaveBeenLastCalledWith("send_keys", {
      target_pane: "%1",
      keys: ["C-u"],
    });
    expect(scrollToMock).toHaveBeenCalledWith({ top: 0 });
    expect(screen.queryByRole("button", { name: "Send Enter" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();

    // Cancel sends C-u and preserves draft
    await user.click(screen.getByRole("button", { name: "Show input" }));
    await user.type(screen.getByLabelText("keys"), "echo hi");
    await user.click(screen.getByRole("button", { name: "Send Key" }));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(postActionSpy).toHaveBeenLastCalledWith("send_keys", {
      target_pane: "%1",
      keys: ["C-u"],
    });

    // Re-open input: draft is still preserved; test Clear and ESC
    await user.click(screen.getByRole("button", { name: "Show input" }));
    expect(screen.getByLabelText("keys")).toHaveValue("echo hi");
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByLabelText("keys")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "ESC" }));
    expect(postActionSpy).toHaveBeenLastCalledWith("send_keys", {
      target_pane: "%1",
      keys: ["Escape"],
    });
  });

  it("supports quick send follow-up (Send Enter / Close) via KeypadDialog and CommandDialog insertion", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());
    const postActionSpy = vi.spyOn(api, "postAction").mockResolvedValue({ returncode: 0 });

    renderPanePage();
    await screen.findByText("plain output line");

    // Insert command via CommandDialog without sending send_keys
    await user.click(screen.getByRole("button", { name: "コマンド" }));
    await user.click(screen.getByRole("tab", { name: "zsh" }));
    await user.click(screen.getByRole("button", { name: "pwd" }));

    expect(postActionSpy).not.toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Hide input" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("keys")).toHaveValue("pwd");

    // Quick send "OK" via KeypadDialog -> closes keypad & input, shows Send Enter and Close
    await user.click(screen.getByRole("button", { name: "キーパッド" }));
    await user.click(screen.getByRole("button", { name: "OK" }));
    expect(postActionSpy).toHaveBeenCalledWith("send_keys", {
      target_pane: "%1",
      keys: ["-l", "OK"],
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Show input" })).toHaveAttribute("aria-expanded", "false");
    expect(await screen.findByRole("button", { name: "Send Enter" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();

    // Close hides follow-up without sending another action and preserves draft
    const callCountBeforeClose = postActionSpy.mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(postActionSpy).toHaveBeenCalledTimes(callCountBeforeClose);
    expect(screen.queryByRole("button", { name: "Send Enter" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show input" }));
    expect(screen.getByLabelText("keys")).toHaveValue("pwd");
  });

  it("sends text quick-send buttons from KeypadDialog while the input is collapsed and keeps the input form inert", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());
    const postActionSpy = vi.spyOn(api, "postAction").mockResolvedValue({ returncode: 0 });

    renderPanePage();
    await screen.findByText("plain output line");

    // jsdom does not apply inert to role queries, so check the inert region directly.
    expect(screen.getByLabelText("keys").closest("[inert]")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Send Key" }).closest("[inert]")).not.toBeNull();

    for (const label of ["1", "2", "3", "OK", "Yes"]) {
      await user.click(screen.getByRole("button", { name: "キーパッド" }));
      await user.click(screen.getByRole("button", { name: label }));
      expect(postActionSpy).toHaveBeenLastCalledWith("send_keys", {
        target_pane: "%1",
        keys: ["-l", label],
      });
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
      expect(screen.getByRole("button", { name: "Show input" })).toHaveAttribute("aria-expanded", "false");
      await user.click(await screen.findByRole("button", { name: "Close" }));
    }

    await user.click(screen.getByRole("button", { name: "Show input" }));
    expect(screen.getByLabelText("keys").closest("[inert]")).toBeNull();
  });

  it("keeps keypad open for non-quick Up/Down keys and closes keypad and input for quick Enter while preserving draft", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());
    const postActionSpy = vi.spyOn(api, "postAction").mockResolvedValue({ returncode: 0 });

    renderPanePage();
    await screen.findByText("plain output line");

    // Expand input with draft text, then open KeypadDialog
    await user.click(screen.getByRole("button", { name: "Show input" }));
    await user.type(screen.getByLabelText("keys"), "draft text");
    await user.click(screen.getByRole("button", { name: "キーパッド" }));

    // Up and Down (quick=false) send keys and keep keypad open for repeated taps
    await user.click(screen.getByRole("button", { name: "↑" }));
    expect(postActionSpy).toHaveBeenLastCalledWith("send_keys", {
      target_pane: "%1",
      keys: ["Up"],
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "↓" }));
    expect(postActionSpy).toHaveBeenLastCalledWith("send_keys", {
      target_pane: "%1",
      keys: ["Down"],
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Enter (quick=true) sends Enter, closes keypad & input, focuses input toggle, preserves draft, and shows no follow-up
    await user.click(screen.getByRole("button", { name: "Enter" }));
    expect(postActionSpy).toHaveBeenLastCalledWith("send_keys", {
      target_pane: "%1",
      keys: ["Enter"],
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Show input" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Show input" })).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Send Enter" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show input" }));
    expect(screen.getByLabelText("keys")).toHaveValue("draft text");
  });

  it("appends non-quick text keypad items to draft without sending and preserves input state on send failure", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      KEYPAD_PRESETS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "custom",
          label: "カスタム",
          items: [
            { id: "k-append", kind: "text", label: " -n ", text: " -n ", quick: false },
            { id: "k-ctrl-b", kind: "key", label: "Ctrl+B", tmuxKey: "C-b", quick: true },
          ],
        },
      ])
    );
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());
    const postActionSpy = vi.spyOn(api, "postAction").mockRejectedValueOnce(new Error("tmux failed"));

    renderPanePage();
    await screen.findByText("plain output line");

    await user.click(screen.getByRole("button", { name: "Show input" }));
    await user.type(screen.getByLabelText("keys"), "echo");

    // Non-quick text item appends to draft and keeps input open without calling postAction
    await user.click(screen.getByRole("button", { name: "キーパッド" }));
    await user.click(screen.getByRole("button", { name: "-n" }));
    expect(postActionSpy).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Hide input" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("keys")).toHaveValue("echo -n ");

    // Send failure shows existing error alert and leaves input expanded and draft intact
    await user.click(screen.getByRole("button", { name: "キーパッド" }));
    await user.click(screen.getByRole("button", { name: "Ctrl+B" }));
    expect(postActionSpy).toHaveBeenCalledWith("send_keys", {
      target_pane: "%1",
      keys: ["C-b"],
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("tmux failed");
    expect(screen.getByRole("button", { name: "Hide input" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("keys")).toHaveValue("echo -n ");
  });

  it("ignores stale keypad send results when switching to another pane while sending", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchSessionWindows").mockImplementation(async (sessionName) => {
      if (sessionName === api.DASHBOARD_SESSION_NAME) {
        throw new api.ApiError("not found", 404);
      }
      return sampleSessionWindows;
    });
    vi.spyOn(api, "fetchPaneDetail").mockImplementation(async (paneId) => {
      if (paneId === "%2") {
        return createPaneDetail({
          pane: {
            id: "%2",
            index: 1,
            active: false,
            pid: "101",
            current_command: "zsh",
            current_path: "/workspace",
            title: "shell",
            process: {},
          },
          output: "pane two output",
        });
      }
      return createPaneDetail();
    });

    let resolveAction: ((value: { ok: boolean }) => void) | undefined;
    vi.spyOn(api, "postAction").mockImplementation(
      () =>
        new Promise<{ ok: boolean }>((resolve) => {
          resolveAction = resolve;
        })
    );

    renderPanePage();
    await screen.findByText("plain output line");

    await user.click(screen.getByRole("button", { name: "キーパッド" }));
    await user.click(screen.getByRole("button", { name: "OK" }));
    await waitFor(() => {
      expect(resolveAction).toBeDefined();
    });

    // Close keypad, switch pane to %2 while send_keys for %1 is still pending
    await user.click(screen.getByRole("button", { name: "キーパッドを閉じる" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: "Open window and pane switcher" }));
    await user.click(await screen.findByText("shell"));
    await screen.findByText("pane two output");

    await act(async () => {
      resolveAction?.({ ok: true });
    });

    expect(screen.queryByRole("button", { name: "Send Enter" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
  });

  it("does not display an error from a stale pane send failure after switching panes, but still handles unauthorized", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchSessionWindows").mockImplementation(async (sessionName) => {
      if (sessionName === api.DASHBOARD_SESSION_NAME) {
        throw new api.ApiError("not found", 404);
      }
      return sampleSessionWindows;
    });
    vi.spyOn(api, "fetchPaneDetail").mockImplementation(async (paneId) => {
      if (paneId === "%2") {
        return createPaneDetail({
          pane: {
            id: "%2",
            index: 1,
            active: false,
            pid: "101",
            current_command: "zsh",
            current_path: "/workspace",
            title: "shell",
            process: {},
          },
          output: "pane two output",
        });
      }
      return createPaneDetail();
    });

    let rejectFirstAction: ((reason: Error) => void) | undefined;
    let rejectSecondAction: ((reason: Error) => void) | undefined;
    vi.spyOn(api, "postAction")
      .mockImplementationOnce(
        () =>
          new Promise<never>((_, reject) => {
            rejectFirstAction = reject;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<never>((_, reject) => {
            rejectSecondAction = reject;
          })
      );

    renderPanePage();
    await screen.findByText("plain output line");

    // Start send_keys on %1, switch to %2, then reject %1's request with a regular error
    await user.click(screen.getByRole("button", { name: "キーパッド" }));
    await user.click(screen.getByRole("button", { name: "OK" }));
    await waitFor(() => {
      expect(rejectFirstAction).toBeDefined();
    });
    await user.click(screen.getByRole("button", { name: "キーパッドを閉じる" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: "Open window and pane switcher" }));
    await user.click(await screen.findByText("shell"));
    await screen.findByText("pane two output");

    await act(async () => {
      rejectFirstAction?.(new Error("old pane send failed"));
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Unauthorized rejection after pane switch still marks session unauthorized
    await user.click(screen.getByRole("button", { name: "キーパッド" }));
    await user.click(screen.getByRole("button", { name: "OK" }));
    await waitFor(() => {
      expect(rejectSecondAction).toBeDefined();
    });
    await user.click(screen.getByRole("button", { name: "キーパッドを閉じる" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: "Open window and pane switcher" }));
    await user.click(await screen.findByText("page.tsx"));
    await screen.findByText("plain output line");

    await act(async () => {
      rejectSecondAction?.(new Error("unauthorized"));
    });

    expect(await screen.findByText("unauthorized")).toBeInTheDocument();
  });

  it("disables all keypad keys including non-quick text while sending and re-enables for repeated non-quick arrows", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      KEYPAD_PRESETS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "busy-test",
          label: "送信中テスト",
          items: [
            { id: "k-up", kind: "key", label: "↑", tmuxKey: "Up", quick: false },
            { id: "k-1", kind: "text", label: "1", text: "1", quick: true },
            { id: "k-draft", kind: "text", label: "abc", text: "abc", quick: false },
          ],
        },
      ])
    );
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());

    let resolveFirst: ((value: { ok: boolean }) => void) | undefined;
    const postActionSpy = vi
      .spyOn(api, "postAction")
      .mockImplementationOnce(
        () =>
          new Promise<{ ok: boolean }>((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValueOnce({ ok: true });

    renderPanePage();
    await screen.findByText("plain output line");

    await user.click(screen.getByRole("button", { name: "キーパッド" }));
    await user.click(screen.getByRole("button", { name: "↑" }));
    await waitFor(() => {
      expect(resolveFirst).toBeDefined();
    });

    // While sending, all keys (including non-quick text) are disabled; edit and close remain enabled
    expect(screen.getByRole("button", { name: "↑" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "abc" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "編集" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "キーパッドを閉じる" })).toBeEnabled();

    await act(async () => {
      resolveFirst?.({ ok: true });
    });

    // After send completes, all keys re-enable and non-quick Up can be pressed again immediately
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "↑" })).toBeEnabled();
    });
    expect(screen.getByRole("button", { name: "1" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "abc" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "↑" }));
    expect(postActionSpy).toHaveBeenCalledTimes(2);
    expect(postActionSpy).toHaveBeenNthCalledWith(1, "send_keys", { target_pane: "%1", keys: ["Up"] });
    expect(postActionSpy).toHaveBeenNthCalledWith(2, "send_keys", { target_pane: "%1", keys: ["Up"] });
  });

  it("disables the Keypad button while Send Enter / Close or Send Enter / Cancel follow-up is shown and restores focus to input toggle", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());
    const postActionSpy = vi.spyOn(api, "postAction").mockResolvedValue({ ok: true });

    renderPanePage();
    await screen.findByText("plain output line");

    // 1. Send "1" from keypad -> follow-up Send Enter / Close disables Keypad button and focuses Show input
    await user.click(screen.getByRole("button", { name: "キーパッド" }));
    await user.click(screen.getByRole("button", { name: "1" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "Send Enter" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "キーパッド" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "コマンド" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Show input" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Show input" })).toHaveFocus();

    // Send Enter sends Enter once and re-enables Keypad button
    await user.click(screen.getByRole("button", { name: "Send Enter" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Send Enter" })).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "キーパッド" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Show input" })).toHaveFocus();
    expect(postActionSpy).toHaveBeenCalledTimes(2);
    expect(postActionSpy).toHaveBeenNthCalledWith(2, "send_keys", { target_pane: "%1", keys: ["Enter"] });

    // 2. Send "1" again -> Close dismisses follow-up without sending Enter and re-enables Keypad button
    await user.click(screen.getByRole("button", { name: "キーパッド" }));
    await user.click(screen.getByRole("button", { name: "1" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "キーパッド" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Show input" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("button", { name: "Send Enter" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "キーパッド" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Show input" })).toHaveFocus();
    expect(postActionSpy).toHaveBeenCalledTimes(3);

    // 3. Send from input form -> Send Enter / Cancel follow-up also disables Keypad button until dismissed
    await user.click(screen.getByRole("button", { name: "Show input" }));
    await user.type(screen.getByLabelText("keys"), "pwd");
    await user.click(screen.getByRole("button", { name: "Send Key" }));
    expect(await screen.findByRole("button", { name: "Send Enter" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "キーパッド" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "キーパッド" })).toBeEnabled();

    // 4. Closing KeypadDialog with the close button restores focus to the Keypad button
    await user.click(screen.getByRole("button", { name: "キーパッド" }));
    await user.click(screen.getByRole("button", { name: "キーパッドを閉じる" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "キーパッド" })).toHaveFocus();
  });

  it("loads session windows on demand and switches windows and panes via PaneSwitcherDrawer", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    const fetchSnapshotSpy = vi.spyOn(api, "fetchSnapshot");
    const fetchSessionWindowsSpy = vi
      .spyOn(api, "fetchSessionWindows")
      .mockImplementation(async (sessionName) => {
        if (sessionName === api.DASHBOARD_SESSION_NAME) {
          throw new api.ApiError("not found", 404);
        }
        return sampleSessionWindows;
      });
    const fetchPaneDetailSpy = vi.spyOn(api, "fetchPaneDetail").mockImplementation(async (paneId) => {
      if (paneId === "%3") {
        return createPaneDetail({
          window: { id: "@2", index: 1, name: "logs", active: false },
          pane: {
            id: "%3",
            index: 0,
            active: true,
            pid: "200",
            current_command: "tail",
            current_path: "/var/log",
            title: "server.log",
            process: { command: "tail -f server.log" },
          },
          output: "tail log output",
        });
      }
      return createPaneDetail();
    });

    renderPanePage();
    await screen.findByText("plain output line");
    expect(fetchSnapshotSpy).not.toHaveBeenCalled();
    expect(fetchSessionWindowsSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Open window and pane switcher" }));
    await waitFor(() => {
      expect(fetchSessionWindowsSpy).toHaveBeenCalledWith("dev");
      expect(fetchSessionWindowsSpy).toHaveBeenCalledWith(api.DASHBOARD_SESSION_NAME);
    });
    expect(fetchSnapshotSpy).not.toHaveBeenCalled();
    expect(screen.getByText(api.DASHBOARD_SESSION_NAME)).toBeInTheDocument();
    expect(screen.getByText("dev")).toBeInTheDocument();
    expect(await screen.findByText("Panes (2)")).toBeInTheDocument();
    expect(screen.getByText("current")).toBeInTheDocument();

    // Switch window to #1 logs
    await user.click(screen.getByLabelText("Window"));
    await user.click(screen.getByRole("option", { name: "#1 logs" }));
    expect(screen.getByText("Panes (1)")).toBeInTheDocument();
    expect(screen.getByText("cmd: tail")).toBeInTheDocument();

    // Select pane %3
    await user.click(screen.getByText("cmd: tail"));
    expect(pushMock).toHaveBeenCalledWith("/pane/%253");
    await waitFor(() => {
      expect(fetchPaneDetailSpy).toHaveBeenCalledWith("%3");
    });
    expect(await screen.findByText("tail log output")).toBeInTheDocument();
  });

  it("shows tmux-dashboard panes and supports Create New Pane and limit error from sidebar", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchSessionWindows").mockImplementation(async (sessionName) => {
      if (sessionName === api.DASHBOARD_SESSION_NAME) {
        return {
          session: api.DASHBOARD_SESSION_NAME,
          windows: [
            {
              id: "@9",
              index: 0,
              name: "dash",
              active: true,
              pane_count: 1,
              panes: [
                {
                  id: "%9",
                  index: 0,
                  active: true,
                  pid: "900",
                  current_command: "zsh",
                  current_path: "/home/user",
                  title: "dash-pane",
                  process: {},
                },
              ],
            },
          ],
        };
      }
      return sampleSessionWindows;
    });
    vi.spyOn(api, "fetchPaneDetail").mockImplementation(async (paneId) => {
      if (paneId === "%10") {
        return createPaneDetail({
          session: { name: api.DASHBOARD_SESSION_NAME, attached: false },
          window: { id: "@9", index: 0, name: "dash", active: true },
          pane: {
            id: "%10",
            index: 1,
            active: true,
            pid: "901",
            current_command: "zsh",
            current_path: "/home/user",
            title: "new-pane",
            process: {},
          },
          output: "new dashboard pane",
        });
      }
      return createPaneDetail();
    });
    const postActionSpy = vi
      .spyOn(api, "postAction")
      .mockRejectedValueOnce(new api.ApiError("action failed", 400, api.PANE_LIMIT_EXCEEDED_CODE))
      .mockResolvedValueOnce({ ok: true, pane_id: "%10", session: api.DASHBOARD_SESSION_NAME });

    renderPanePage();
    await screen.findByText("plain output line");

    await user.click(screen.getByRole("button", { name: "Open window and pane switcher" }));
    expect(await screen.findByText("dash-pane")).toBeInTheDocument();

    // Limit error shows localized message inside drawer
    const createButton = screen.getByRole("button", { name: "Create New Pane" });
    await user.click(createButton);
    expect(await screen.findByRole("alert")).toHaveTextContent(api.PANE_LIMIT_EXCEEDED_MESSAGE);
    expect(pushMock).not.toHaveBeenCalled();

    // Succeeding Create New Pane navigates to new pane
    await user.click(createButton);
    expect(postActionSpy).toHaveBeenLastCalledWith("create_dashboard_pane", {});
    expect(pushMock).toHaveBeenCalledWith("/pane/%2510");
    expect(await screen.findByText("new dashboard pane")).toBeInTheDocument();
  });

  it("shows non-tmux-dashboard session cards when viewing a tmux-dashboard pane and reveals windows on selection", async () => {
    const user = userEvent.setup();
    mockPaneIdParam = "%259";
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(
      createPaneDetail({
        session: { name: api.DASHBOARD_SESSION_NAME, attached: false },
        window: { id: "@9", index: 0, name: "dash", active: true },
        pane: {
          id: "%9",
          index: 0,
          active: true,
          pid: "900",
          current_command: "zsh",
          current_path: "/home/user",
          title: "dash-pane",
          process: {},
        },
        output: "dashboard pane output",
      })
    );
    const fetchSnapshotSpy = vi.spyOn(api, "fetchSnapshot").mockResolvedValue({
      allowed_actions: ["send_keys", "create_dashboard_pane"],
      tmux: {
        available: true,
        running: true,
        error: "",
        sessions: [
          {
            name: api.DASHBOARD_SESSION_NAME,
            window_count: 1,
            attached: false,
            windows: [
              {
                id: "@9",
                index: 0,
                name: "dash",
                active: true,
                pane_count: 1,
                panes: [
                  {
                    id: "%9",
                    index: 0,
                    active: true,
                    pid: "900",
                    current_command: "zsh",
                    current_path: "/home/user",
                    title: "dash-pane",
                    process: {},
                  },
                ],
              },
            ],
          },
          {
            name: "dev",
            window_count: 2,
            attached: true,
            windows: sampleSessionWindows.windows,
          },
        ],
      },
      network: {
        listening_servers: [],
        ssh_connections: [],
        ssh_tunnels: [],
      },
    });

    renderPanePage();
    await screen.findByText("dashboard pane output");
    expect(fetchSnapshotSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Open window and pane switcher" }));
    await waitFor(() => {
      expect(fetchSnapshotSpy).toHaveBeenCalledTimes(1);
    });

    const drawer = document.getElementById("pane-switcher-drawer");
    expect(drawer).not.toBeNull();
    const drawerScope = within(drawer as HTMLElement);

    // Lower section initially shows selectable session cards for non-tmux-dashboard sessions
    expect(drawerScope.getByText("Sessions")).toBeInTheDocument();
    const devCardButton = drawerScope.getByRole("button", { name: /dev/ });
    expect(devCardButton).toBeInTheDocument();

    // Clicking session card hides session cards and displays that session's Window selector and Pane list
    await user.click(devCardButton);
    expect(drawerScope.queryByText("Sessions")).not.toBeInTheDocument();
    expect(drawerScope.getByText("dev")).toBeInTheDocument();
    expect(drawerScope.getByLabelText("Window")).toBeInTheDocument();
    expect(drawerScope.getByText("Panes (2)")).toBeInTheDocument();

    // Select a pane from that session
    await user.click(drawerScope.getByText("cmd: vim"));
    expect(pushMock).toHaveBeenCalledWith("/pane/%251");
  });

  it("heads dashboard panes with the window name, or each pane's directory while it is a shell name", async () => {
    const user = userEvent.setup();
    const createPane = (id: string, index: number, currentPath: string): api.PaneInfo => ({
      id,
      index,
      active: index === 0,
      pid: `9${id.slice(1)}`,
      current_command: "node",
      current_path: currentPath,
      title: `title ${id}`,
      process: {},
    });
    const createWindow = (id: string, index: number, name: string, panes: api.PaneInfo[]) => ({
      id,
      index,
      name,
      active: index === 0,
      pane_count: panes.length,
      panes,
    });
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());
    vi.spyOn(api, "fetchSessionWindows").mockImplementation(async (sessionName) =>
      sessionName === api.DASHBOARD_SESSION_NAME
        ? {
            session: sessionName,
            windows: [
              createWindow("@31", 1, "✅ renamed", [createPane("%35", 0, "/work/hidden"), createPane("%36", 1, "/work/other")]),
              // Only shell names count as unnamed; a name matching the running command is still shown.
              createWindow("@32", 2, "node", [createPane("%37", 0, "/work/hidden")]),
              createWindow("@30", 0, "zsh", [
                createPane("%31", 0, "/work/alpha"),
                createPane("%32", 1, "/work/beta/"),
                createPane("%33", 2, "/"),
                createPane("%34", 3, ""),
              ]),
            ],
          }
        : sampleSessionWindows
    );

    renderPanePage();
    await screen.findByText("plain output line");
    await user.click(screen.getByRole("button", { name: "Open window and pane switcher" }));
    await screen.findByText("title %31");

    const pinLabelsOf = (heading: string) =>
      within(screen.getByRole("list", { name: heading }))
        .getAllByRole("button", { name: /^Pin pane/ })
        .map((button) => button.getAttribute("aria-label"));
    expect(pinLabelsOf("alpha")).toEqual(["Pin pane %31"]);
    expect(pinLabelsOf("beta")).toEqual(["Pin pane %32"]);
    expect(pinLabelsOf("/")).toEqual(["Pin pane %33"]);
    expect(pinLabelsOf("(no directory)")).toEqual(["Pin pane %34"]);
    expect(pinLabelsOf("✅ renamed")).toEqual(["Pin pane %35", "Pin pane %36"]);
    expect(pinLabelsOf("node")).toEqual(["Pin pane %37"]);
    // The heading sits outside the card, not inside the list it labels.
    expect(within(screen.getByRole("list", { name: "alpha" })).queryByText("alpha")).not.toBeInTheDocument();
    expect(screen.queryByText("zsh")).not.toBeInTheDocument();
    expect(screen.queryByText("hidden")).not.toBeInTheDocument();
    expect(screen.getByText("専用セッション (7)")).toBeInTheDocument();
  });

  describe("pinned panes", () => {
    const remotePane: api.PaneInfo = {
      id: "%20",
      index: 0,
      active: true,
      pid: "300",
      current_command: "htop",
      current_path: "/",
      title: "monitor",
      process: {},
    };
    const remotePin: PinnedPane = { paneId: "%20", pid: "300", sessionName: "ops", title: "monitor" };

    function storePins(pins: PinnedPane[]) {
      window.localStorage.setItem(PINNED_PANES_STORAGE_KEY, JSON.stringify(pins));
    }

    function mockApi() {
      vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
      vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());
      vi.spyOn(api, "fetchSessionWindows").mockImplementation(async (sessionName) => {
        if (sessionName === api.DASHBOARD_SESSION_NAME) throw new api.ApiError("not found", 404);
        return sampleSessionWindows;
      });
      return vi.spyOn(api, "fetchSnapshot").mockResolvedValue({
        allowed_actions: [],
        tmux: {
          available: true,
          running: true,
          error: "",
          sessions: [
            { name: "dev", window_count: 2, attached: true, windows: sampleSessionWindows.windows },
            {
              name: "ops",
              window_count: 1,
              attached: false,
              windows: [
                { id: "@20", index: 0, name: "mon", active: true, pane_count: 1, panes: [remotePane] },
              ],
            },
          ],
        },
        network: { listening_servers: [], ssh_connections: [], ssh_tunnels: [] },
      });
    }

    async function openSidebar(user: ReturnType<typeof userEvent.setup>) {
      await screen.findByText("plain output line");
      await user.click(screen.getByRole("button", { name: "Open window and pane switcher" }));
      await screen.findByText("Panes (2)");
    }

    it("pins and unpins a pane between the dashboard section and the selector, surviving a remount", async () => {
      const user = userEvent.setup();
      const fetchSnapshotSpy = mockApi();
      const first = renderPanePage();
      await openSidebar(user);
      expect(screen.queryByRole("region", { name: /Pinned/ })).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Pin pane %2" }));
      const section = screen.getByRole("region", { name: "Pinned (1)" });
      expect(within(section).getByText("shell")).toBeInTheDocument();
      expect(within(section).getByText("dev / #0")).toBeInTheDocument();
      // The window name is a heading outside the card, not part of the list it labels.
      const editorPins = within(section).getByRole("list", { name: "editor" });
      expect(within(editorPins).getByText("shell")).toBeInTheDocument();
      expect(within(editorPins).queryByText(/editor/)).not.toBeInTheDocument();
      expect(JSON.parse(window.localStorage.getItem(PINNED_PANES_STORAGE_KEY) ?? "[]")).toEqual([
        { paneId: "%2", pid: "101", sessionName: "dev", windowLabel: "#0 editor", title: "shell" },
      ]);
      expect(screen.getAllByText("shell")).toHaveLength(2);
      expect(
        screen.getByText(api.DASHBOARD_SESSION_NAME).compareDocumentPosition(section)
          & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      expect(
        section.compareDocumentPosition(screen.getByLabelText("Window")) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      expect(fetchSnapshotSpy).not.toHaveBeenCalled();
      expect(pushMock).not.toHaveBeenCalled();

      first.unmount();
      renderPanePage();
      await openSidebar(user);
      const restored = screen.getByRole("region", { name: "Pinned (1)" });
      await user.click(within(restored).getByRole("button", { name: "Unpin pane %2" }));
      expect(screen.queryByRole("region", { name: /Pinned/ })).not.toBeInTheDocument();
      expect(window.localStorage.getItem(PINNED_PANES_STORAGE_KEY)).toBe("[]");
    });

    it("resolves a pin from another session with one snapshot and navigates to it", async () => {
      const user = userEvent.setup();
      storePins([{ ...remotePin, windowLabel: "#7 old name" }]);
      const fetchSnapshotSpy = mockApi();
      renderPanePage();
      await openSidebar(user);

      const section = screen.getByRole("region", { name: "Pinned (1)" });
      // The stored label is only a fallback; a live pane shows its current window.
      expect(await within(section).findByRole("list", { name: "mon" })).toBeInTheDocument();
      expect(within(section).getByText("ops / #0")).toBeInTheDocument();
      expect(within(section).queryByText("old name")).not.toBeInTheDocument();
      await user.click(within(section).getByText("cmd: htop"));
      expect(fetchSnapshotSpy).toHaveBeenCalledTimes(1);
      expect(pushMock).toHaveBeenCalledWith("/pane/%2520");
    });

    it("shows ended panes and reused pane IDs as ended, allowing only unpin", async () => {
      const user = userEvent.setup();
      storePins([
        { paneId: "%99", pid: "1", sessionName: "gone", title: "old job" },
        { ...remotePin, pid: "299", windowLabel: "#4 batch" },
      ]);
      mockApi();
      renderPanePage();
      await openSidebar(user);

      const section = screen.getByRole("region", { name: "Pinned (2)" });
      expect(await within(section).findAllByText("Ended")).toHaveLength(2);
      expect(within(section).queryByText("cmd: htop")).not.toBeInTheDocument();
      expect(within(section).getByRole("list", { name: "gone" })).toBeInTheDocument();
      expect(within(section).getByRole("list", { name: "batch" })).toBeInTheDocument();
      expect(within(section).getByText("ops / #4")).toBeInTheDocument();
      expect(within(section).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
        "Unpin pane %99",
        "Unpin pane %20",
      ]);
      await user.click(within(section).getByRole("button", { name: "Unpin pane %99" }));
      expect(screen.getByRole("region", { name: "Pinned (1)" })).toBeInTheDocument();
    });

    it("groups pins by window in pin order and keeps same-named windows apart", async () => {
      const user = userEvent.setup();
      storePins([
        { paneId: "%1", pid: "100", sessionName: "dev", windowLabel: "#0 editor", title: "a" },
        remotePin,
        { paneId: "%2", pid: "101", sessionName: "dev", windowLabel: "#0 editor", title: "shell" },
        { paneId: "%98", pid: "1", sessionName: "old", windowLabel: "#3 editor", title: "ended" },
      ]);
      mockApi();
      renderPanePage();
      await openSidebar(user);

      const section = screen.getByRole("region", { name: "Pinned (4)" });
      await within(section).findByRole("list", { name: "mon" });
      const unpinLabels = within(section).getAllByRole("list").map((list) =>
        within(list).getAllByRole("button", { name: /^Unpin/ }).map((button) => button.getAttribute("aria-label"))
      );
      expect(unpinLabels).toEqual([
        ["Unpin pane %1", "Unpin pane %2"],
        ["Unpin pane %20"],
        ["Unpin pane %98"],
      ]);
      expect(within(section).getAllByRole("list", { name: "editor" })).toHaveLength(2);
      expect(within(section).getByText("dev / #0")).toBeInTheDocument();
      expect(within(section).getByText("old / #3")).toBeInTheDocument();
    });

    it("does not report pins as ended when the snapshot fails", async () => {
      const user = userEvent.setup();
      storePins([remotePin]);
      const fetchSnapshotSpy = mockApi();
      fetchSnapshotSpy.mockRejectedValue(new Error("snapshot failed"));
      renderPanePage();
      await openSidebar(user);

      await waitFor(() => expect(fetchSnapshotSpy).toHaveBeenCalled());
      expect(screen.getByText("Checking")).toBeInTheDocument();
      expect(screen.queryByText("Ended")).not.toBeInTheDocument();
    });

    it("warns when pins cannot be saved", async () => {
      const user = userEvent.setup();
      mockApi();
      renderPanePage();
      await openSidebar(user);
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("quota");
      });

      await user.click(screen.getByRole("button", { name: "Pin pane %2" }));
      expect(screen.getByRole("alert")).toHaveTextContent("Changes will be lost when the sidebar is reopened");
    });
  });

  it("returns to unauthorized view when pane detail load fails with unauthorized", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockRejectedValue(new Error("unauthorized"));

    renderPanePage();

    expect(await screen.findByText("unauthorized")).toBeInTheDocument();
  });

  it("keeps the output without re-rendering when a poll returns the unchanged detail", async () => {
    vi.useFakeTimers();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    const fetchPaneDetailSpy = vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());
    const onRender = vi.fn();
    render(
      <Profiler id="pane" onRender={onRender}>
        <DashboardThemeProvider>
          <PanePage />
        </DashboardThemeProvider>
      </Profiler>
    );
    // React may render once more before it starts skipping identical state updates.
    for (const delay of [0, 3000, 3000]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(delay);
      });
    }
    onRender.mockClear();
    fetchPaneDetailSpy.mockClear();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(1);
    expect(onRender).not.toHaveBeenCalled();
    expect(screen.getByText("plain output line")).toBeInTheDocument();
  });

  it("pauses pane polling while document is hidden and refreshes immediately when visible again", async () => {
    vi.useFakeTimers();
    setVisibilityState("visible");
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    const fetchPaneDetailSpy = vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());

    renderPanePage();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(2);

    await act(async () => {
      setVisibilityState("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(9000);
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(2);

    await act(async () => {
      setVisibilityState("visible");
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(3);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(4);
  });

  it("does not poll on initial mount when document starts hidden and fetches once visible", async () => {
    vi.useFakeTimers();
    setVisibilityState("hidden");
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    const fetchPaneDetailSpy = vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());

    renderPanePage();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(fetchPaneDetailSpy).not.toHaveBeenCalled();

    await act(async () => {
      setVisibilityState("visible");
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(1);
  });

  it("does not refresh on becoming visible while polling is paused by input focus", async () => {
    vi.useFakeTimers();
    setVisibilityState("visible");
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    const fetchPaneDetailSpy = vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());

    renderPanePage();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Show input" }));
    fireEvent.focus(screen.getByLabelText("keys"));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      setVisibilityState("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      setVisibilityState("visible");
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      fireEvent.blur(screen.getByLabelText("keys"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(3);
  });

  it("hides cd button for non-shell processes or when send_keys is disallowed", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(
      createPaneDetail({
        pane: {
          id: "%1",
          index: 0,
          active: true,
          pid: "100",
          current_command: "vim",
          current_path: "/workspace",
          title: "page.tsx",
          process: {},
        },
        allowed_actions: ["send_keys"],
      })
    );

    const { unmount } = renderPanePage();
    expect(await screen.findByText("plain output line")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open directory picker" })).not.toBeInTheDocument();
    unmount();

    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(
      createPaneDetail({
        pane: {
          id: "%1",
          index: 0,
          active: true,
          pid: "100",
          current_command: "zsh",
          current_path: "/workspace",
          title: "shell",
          process: {},
        },
        allowed_actions: ["capture_pane"],
      })
    );

    renderPanePage();
    expect(await screen.findByText("plain output line")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open directory picker" })).not.toBeInTheDocument();
  });

  it.each([
    { command: "zsh", hasCdButton: true },
    { command: "vim", hasCdButton: false },
  ])("keeps the output text button at the top right for a $command pane", async ({ command, hasCdButton }) => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(
      createPaneDetail({
        pane: {
          id: "%1",
          index: 0,
          active: true,
          pid: "100",
          current_command: command,
          current_path: "/workspace",
          title: "shell",
          process: {},
        },
        allowed_actions: ["send_keys"],
      })
    );

    renderPanePage();
    expect(await screen.findByText("plain output line")).toBeInTheDocument();

    const selectButton = screen.getByRole("button", { name: "Select output text" });
    expect(selectButton).toHaveStyle({ position: "absolute", top: "12px", right: "12px" });

    const cdButton = screen.queryByRole("button", { name: "Open directory picker" });
    if (!hasCdButton) {
      expect(cdButton).not.toBeInTheDocument();
      return;
    }
    // 12px inset + 44px button + 12px gap keeps the two buttons apart.
    expect(cdButton).toHaveStyle({ position: "absolute", top: "12px", right: "68px" });
    // The tab order must follow the visual order from left to right.
    expect(cdButton?.compareDocumentPosition(selectButton)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("opens directory picker for shell pane and sends C-u, escaped cd command, and Enter on Confirm", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    const fetchPaneDetailSpy = vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(
      createPaneDetail({
        pane: {
          id: "%1",
          index: 0,
          active: true,
          pid: "100",
          current_command: "-zsh",
          current_path: "/workspace",
          title: "shell",
          process: {},
        },
        allowed_actions: ["send_keys"],
      })
    );
    const fetchDirectoriesSpy = vi.spyOn(api, "fetchDirectories").mockImplementation(async (path) => {
      if (path === "/workspace") {
        return {
          path: "/workspace",
          parent: "/",
          directories: [{ name: "my 'app'", path: "/workspace/my 'app'" }],
        };
      }
      return {
        path: "/workspace/my 'app'",
        parent: "/workspace",
        directories: [],
      };
    });
    const postActionSpy = vi.spyOn(api, "postAction").mockResolvedValue({ ok: true });

    renderPanePage();

    const cdButton = await screen.findByRole("button", { name: "Open directory picker" });
    await user.click(cdButton);

    expect(await screen.findByText("my 'app'")).toBeInTheDocument();
    expect(fetchDirectoriesSpy).toHaveBeenCalledWith("/workspace", { includeHidden: false });

    await user.click(screen.getByRole("button", { name: "my 'app'" }));
    expect(await screen.findByText("No subdirectories")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(postActionSpy).toHaveBeenNthCalledWith(1, "send_keys", {
        target_pane: "%1",
        keys: ["C-u"],
      });
      expect(postActionSpy).toHaveBeenNthCalledWith(2, "send_keys", {
        target_pane: "%1",
        keys: ["-l", "cd '/workspace/my '\\''app'\\'''"],
      });
      expect(postActionSpy).toHaveBeenNthCalledWith(3, "send_keys", {
        target_pane: "%1",
        keys: ["Enter"],
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(fetchPaneDetailSpy).toHaveBeenCalledTimes(2);
  });

  describe("sending while the selected pane is not displayed yet", () => {
    const never = () => new Promise<api.PaneDetail>(() => {});
    let respond: Record<string, () => Promise<api.PaneDetail>>;
    let postActionSpy: ReturnType<typeof mockPostAction>;

    function mockPostAction() {
      return vi.spyOn(api, "postAction").mockResolvedValue({ ok: true });
    }

    function createShellDetail(id: string, output: string, allowedActions = ["send_keys"]) {
      return createPaneDetail({
        pane: {
          id,
          index: 0,
          active: true,
          pid: "100",
          current_command: "zsh",
          current_path: "/workspace",
          title: "shell",
          process: {},
        },
        output,
        allowed_actions: allowedActions,
      });
    }

    beforeEach(() => {
      window.localStorage.setItem(
        KEYPAD_PRESETS_STORAGE_KEY,
        JSON.stringify([
          {
            id: "basic",
            label: "基本",
            items: [
              { id: "k-up", kind: "key", label: "↑", tmuxKey: "Up", quick: false },
              { id: "k-ok", kind: "text", label: "OK", text: "OK", quick: true },
              { id: "k-memo", kind: "text", label: "memo", text: "memo", quick: false },
            ],
          },
        ])
      );
      respond = { "%1": async () => createShellDetail("%1", "pane one output"), "%2": never };
      vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
      vi.spyOn(api, "fetchPaneDetail").mockImplementation((paneId) => respond[paneId]());
      vi.spyOn(api, "fetchDirectories").mockResolvedValue({
        path: "/workspace",
        parent: "/",
        directories: [],
      });
      postActionSpy = mockPostAction();
    });

    // Lets the mocked requests that an event started settle.
    async function flush() {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }

    async function renderPaneOne() {
      const view = renderPanePage();
      await screen.findByText("pane one output");
      // Changes the URL like the browser's back and forward buttons, which work under open dialogs.
      return function navigate(paneId: string) {
        mockPaneIdParam = encodeURIComponent(paneId);
        view.rerender(
          <DashboardThemeProvider>
            <PanePage />
          </DashboardThemeProvider>
        );
      };
    }

    // Bypasses the disabled button, so that the dispatch is checked as well.
    async function submitKeys(value: string) {
      const input = screen.getByLabelText("keys");
      fireEvent.change(input, { target: { value } });
      const form = input.closest("form");
      if (!form) throw new Error("keys input has no form");
      fireEvent.submit(form);
      await flush();
    }

    async function clickAndFlush(name: string) {
      fireEvent.click(screen.getByRole("button", { name }));
      await flush();
    }

    async function openDirectoryPicker() {
      fireEvent.click(screen.getByRole("button", { name: "Open directory picker" }));
      await screen.findByText("No subdirectories");
      return screen.getByRole("button", { name: "Confirm" });
    }

    const unloaded = [
      { state: "delayed", load: never },
      { state: "failed", load: () => Promise.reject(new Error("load failed")) },
    ];

    it.each(unloaded)("sends nothing when the selected pane's load is $state", async ({ load }) => {
      respond["%2"] = load;
      const navigate = await renderPaneOne();
      navigate("%2");
      await flush();
      expect(screen.getByText("pane one output")).toBeInTheDocument();

      await submitKeys("ls");
      await submitKeys("");
      await clickAndFlush("ESC");
      expect(postActionSpy).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "Open directory picker" })).not.toBeInTheDocument();
      await clickAndFlush("キーパッド");
      await clickAndFlush("↑");
      await clickAndFlush("OK");

      expect(postActionSpy).not.toHaveBeenCalled();
      expect(screen.getByText("Send Key")).toBeDisabled();
      expect(screen.getByText("ESC")).toBeDisabled();
    });

    it.each(unloaded)("drops confirmations opened before a switch whose load is $state", async ({ load }) => {
      respond["%2"] = load;
      const navigate = await renderPaneOne();

      const confirm = await openDirectoryPicker();
      navigate("%2");
      // The dialog is still closing here, so its button can be pressed.
      fireEvent.click(confirm);
      await flush();
      expect(postActionSpy).not.toHaveBeenCalled();

      navigate("%1");
      await flush();
      await submitKeys("ls");
      const sendEnter = await screen.findByText("Send Enter");
      postActionSpy.mockClear();
      navigate("%2");
      fireEvent.click(sendEnter);
      await flush();
      expect(postActionSpy).not.toHaveBeenCalled();
      expect(screen.queryByText("Send Enter")).not.toBeInTheDocument();
    });

    it.each(unloaded)("keeps the draft editable when the selected pane's load is $state", async ({ load }) => {
      respond["%2"] = load;
      const navigate = await renderPaneOne();
      navigate("%2");
      await flush();

      const input = screen.getByLabelText("keys");
      fireEvent.change(input, { target: { value: "echo " } });
      await clickAndFlush("キーパッド");
      await clickAndFlush("memo");
      expect(input).toHaveValue("echo memo");
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });

      await clickAndFlush("Clear");
      expect(input).toHaveValue("");

      await clickAndFlush("コマンド");
      fireEvent.click(screen.getByRole("tab", { name: "zsh" }));
      await clickAndFlush("pwd");
      expect(input).toHaveValue("pwd");
      expect(postActionSpy).not.toHaveBeenCalled();
    });

    it("waits for a new load when returning to a pane, ignoring the late response of the one left", async () => {
      let resolvePaneTwo: ((value: api.PaneDetail) => void) | undefined;
      let resolvePaneOne: ((value: api.PaneDetail) => void) | undefined;
      const navigate = await renderPaneOne();
      respond["%2"] = () => new Promise((resolve) => { resolvePaneTwo = resolve; });
      navigate("%2");
      await flush();
      respond["%1"] = () => new Promise((resolve) => { resolvePaneOne = resolve; });
      navigate("%1");
      await flush();

      await submitKeys("ls");
      expect(postActionSpy).not.toHaveBeenCalled();

      await act(async () => resolvePaneTwo?.(createShellDetail("%2", "pane two output")));
      expect(screen.queryByText("pane two output")).not.toBeInTheDocument();
      await submitKeys("ls");
      expect(postActionSpy).not.toHaveBeenCalled();

      await act(async () => resolvePaneOne?.(createShellDetail("%1", "pane one again")));
      expect(screen.getByText("pane one again")).toBeInTheDocument();
      await submitKeys("ls");
      expect(postActionSpy.mock.calls).toEqual([
        ["send_keys", { target_pane: "%1", keys: ["-l", "ls"] }],
      ]);
    });

    it("sends every permitted action to the newly displayed pane", async () => {
      const navigate = await renderPaneOne();
      respond["%2"] = async () => createShellDetail("%2", "pane two output");
      navigate("%2");
      await screen.findByText("pane two output");

      await submitKeys("ls");
      await clickAndFlush("Send Enter");
      await submitKeys("");
      await clickAndFlush("ESC");
      fireEvent.click(await openDirectoryPicker());
      await flush();
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
      await clickAndFlush("キーパッド");
      await clickAndFlush("↑");
      await clickAndFlush("OK");

      const sentKeys = [
        ["-l", "ls"], ["Enter"], ["C-u"], ["Escape"],
        ["C-u"], ["-l", "cd '/workspace'"], ["Enter"],
        ["Up"], ["-l", "OK"],
      ];
      expect(postActionSpy.mock.calls).toEqual(
        sentKeys.map((keys) => ["send_keys", { target_pane: "%2", keys }])
      );
    });

    it("sends nothing to a displayed pane that does not allow send_keys", async () => {
      const navigate = await renderPaneOne();
      respond["%2"] = async () => createShellDetail("%2", "pane two output", ["capture_pane"]);
      navigate("%2");
      await screen.findByText("pane two output");

      await submitKeys("ls");
      await submitKeys("");
      await clickAndFlush("ESC");
      expect(screen.queryByRole("button", { name: "Open directory picker" })).not.toBeInTheDocument();
      await clickAndFlush("キーパッド");
      await clickAndFlush("OK");
      expect(postActionSpy).not.toHaveBeenCalled();
    });

    it("finishes a started directory change in the pane where it was confirmed", async () => {
      let resolveFirstSend: ((value: { ok: boolean }) => void) | undefined;
      postActionSpy.mockImplementationOnce(
        () => new Promise((resolve) => { resolveFirstSend = resolve; })
      );
      const navigate = await renderPaneOne();
      respond["%2"] = async () => createShellDetail("%2", "pane two output");

      fireEvent.click(await openDirectoryPicker());
      await flush();
      navigate("%2");
      await screen.findByText("pane two output");
      await act(async () => resolveFirstSend?.({ ok: true }));
      await flush();

      expect(postActionSpy.mock.calls).toEqual(
        [["C-u"], ["-l", "cd '/workspace'"], ["Enter"]].map(
          (keys) => ["send_keys", { target_pane: "%1", keys }]
        )
      );
    });
  });

  it("provides a navigation link to the AI Agents page in the pane switcher drawer", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail());
    vi.spyOn(api, "fetchSessionWindows").mockResolvedValue(sampleSessionWindows);
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue({
      allowed_actions: ["send_keys"],
      tmux: { available: true, running: true, error: "", sessions: [] },
      network: { listening_servers: [], ssh_connections: [], ssh_tunnels: [] },
    });

    render(
      <DashboardThemeProvider>
        <PanePage />
      </DashboardThemeProvider>
    );

    await screen.findByText("plain output line");
    await user.click(screen.getByRole("button", { name: "Open window and pane switcher" }));

    const drawer = await screen.findByRole("presentation");
    const agentsLink = within(drawer).getByRole("link", { name: "AI Agents" });
    expect(agentsLink).toHaveAttribute("href", "/agents");
  });
});
