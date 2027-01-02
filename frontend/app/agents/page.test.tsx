import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { DashboardThemeProvider } from "../_components/DashboardThemeProvider";
import AgentsPage from "./page";

const sampleResponse: api.AgentPanesResponse = {
  tmux: { available: true, running: true, error: "" },
  history: { status: "available", max_messages_per_pane: 20 },
  panes: [
    {
      pane_id: "%3",
      pane_index: 0,
      pane_active: true,
      session_name: "dev",
      window_id: "@1",
      window_index: 0,
      window_name: "🔔 feature-work",
      agent: "claude_code",
      agent_label: "Claude Code",
      title: "✳ Claude Code",
      notifications: [
        {
          timestamp: "2027-01-02T14:00:00.000Z",
          service: "Claude Code",
          event_type: "approval",
          text: "🔔 Approval needed\nApprove A &amp; B &lt;plan&gt;\ntmux-dashboard @ main (session 11112222)",
          delivered: true,
        },
        {
          timestamp: "2027-01-02T14:05:00.000Z",
          service: "Claude Code",
          event_type: "complete",
          text: "✅ Work complete\nAll checks passed\ntmux-dashboard @ main (session 11112222)",
          delivered: false,
        },
      ],
    },
    {
      pane_id: "%8",
      pane_index: 1,
      pane_active: false,
      session_name: "ops",
      window_id: "@4",
      window_index: 2,
      window_name: "codex-review",
      agent: "codex",
      agent_label: "Codex",
      title: "Codex",
      notifications: [],
    },
  ],
};

function setVisibilityState(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: state,
  });
}

function renderPage() {
  return render(
    <DashboardThemeProvider>
      <AgentsPage />
    </DashboardThemeProvider>
  );
}

describe("Agents Page", () => {
  afterEach(() => {
    vi.useRealTimers();
    setVisibilityState("visible");
    vi.restoreAllMocks();
  });

  it("requires login and renders the login card when unauthenticated", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: false, user: "" });
    const fetchSpy = vi.spyOn(api, "fetchAgentPanes");

    renderPage();

    expect(await screen.findByText("tmux dashboard login")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("lists AI agent panes with window names, chronological messages, and navigation links", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchAgentPanes").mockResolvedValue(sampleResponse);

    renderPage();

    expect(await screen.findByRole("heading", { name: "AI Agents" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "🔔 feature-work" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "codex-review" })).toBeInTheDocument();
    expect(screen.getByText("Claude Code")).toBeInTheDocument();
    expect(screen.getByText("Codex")).toBeInTheDocument();

    const list = screen.getByRole("list", { name: "Notification history for 🔔 feature-work" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("🔔 Approval needed");
    expect(items[0]).toHaveTextContent("Approve A & B <plan>");
    expect(items[1]).toHaveTextContent("✅ Work complete");
    expect(items[1]).toHaveTextContent("not delivered");

    expect(screen.getByText("No notifications yet.")).toBeInTheDocument();

    const paneLink = screen.getByRole("link", { name: "Open pane %3 (🔔 feature-work)" });
    expect(paneLink).toHaveAttribute("href", "/pane/%253");

    const secondPaneLink = screen.getByRole("link", { name: "Open pane %8 (codex-review)" });
    expect(secondPaneLink).toHaveAttribute("href", "/pane/%258");

    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/");
  });

  it("removes a pane from the list when its agent exits on a subsequent poll", async () => {
    vi.useFakeTimers();
    setVisibilityState("visible");
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchAgentPanes")
      .mockResolvedValueOnce(sampleResponse)
      .mockResolvedValueOnce({
        ...sampleResponse,
        panes: [sampleResponse.panes[1]],
      });

    renderPage();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole("heading", { name: "🔔 feature-work" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "codex-review" })).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.queryByRole("heading", { name: "🔔 feature-work" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "codex-review" })).toBeInTheDocument();
  });

  it("still renders panes and reports when history is missing or unreadable", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchAgentPanes").mockResolvedValue({
      tmux: { available: true, running: true, error: "" },
      history: { status: "missing", max_messages_per_pane: 20 },
      panes: [{ ...sampleResponse.panes[0], notifications: [] }],
    });

    renderPage();

    expect(await screen.findByRole("heading", { name: "🔔 feature-work" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("No notification history is available.");
    expect(screen.getByText("No history is available.")).toBeInTheDocument();
  });

  it("returns to login screen on unauthorized error and supports logout", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchAgentPanes").mockRejectedValueOnce(new Error("unauthorized"));
    const logoutSpy = vi.spyOn(api, "logout").mockResolvedValue();

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("tmux dashboard login")).toBeInTheDocument();
    });

    vi.spyOn(api, "login").mockResolvedValue({ user: "alice", expires_in: 86400 });
    vi.spyOn(api, "fetchAgentPanes").mockResolvedValue(sampleResponse);
    await user.type(screen.getByLabelText("user"), "alice");
    await user.type(screen.getByLabelText("password"), "secret");
    await user.click(screen.getByRole("button", { name: "login" }));

    expect(await screen.findByRole("heading", { name: "AI Agents" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "logout" }));
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("tmux dashboard login")).toBeInTheDocument();
  });
});
