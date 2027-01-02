import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../lib/api";
import { DashboardThemeProvider } from "./_components/DashboardThemeProvider";
import Page from "./page";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
  }),
}));

const sampleSnapshot: api.Snapshot = {
  allowed_actions: ["send_keys", "capture_pane", "create_dashboard_pane"],
  tmux: {
    available: true,
    running: true,
    error: "",
    sessions: [
      {
        name: "work-2",
        window_count: 1,
        attached: false,
        windows: [
          {
            id: "@2",
            index: 0,
            name: "logs",
            active: true,
            pane_count: 1,
            panes: [
              {
                id: "%2",
                index: 0,
                active: true,
                pid: "200",
                current_command: "tail",
                current_path: "/var/log",
                title: "logs",
                process: { command: "tail -f app.log" },
              },
            ],
          },
        ],
      },
      {
        name: "work-1",
        window_count: 2,
        attached: true,
        windows: [
          {
            id: "@1",
            index: 0,
            name: "editor",
            active: true,
            pane_count: 1,
            panes: [
              {
                id: "%1",
                index: 0,
                active: true,
                pid: "100",
                current_command: "vim",
                current_path: "/workspace",
                title: "main.ts",
                process: { command: "vim main.ts" },
              },
            ],
          },
          {
            id: "@3",
            index: 1,
            name: "shell",
            active: false,
            pane_count: 1,
            panes: [
              {
                id: "%3",
                index: 0,
                active: false,
                pid: "300",
                current_command: "zsh",
                current_path: "/workspace",
                title: "zsh",
                process: {},
              },
            ],
          },
        ],
      },
    ],
  },
  network: {
    listening_servers: [
      { command: "node", pid: "1234", user: "alice", address: "127.0.0.1:4000" },
    ],
    ssh_connections: [
      { pid: "5678", ppid: "1", user: "alice", command: "sshd: alice@pts/0" },
    ],
    ssh_tunnels: [
      { pid: "9012", user: "alice", command: "ssh -L 8080:localhost:80", kind: "local" },
    ],
  },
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
      <Page />
    </DashboardThemeProvider>
  );
}

describe("Top Page", () => {
  beforeEach(() => {
    pushMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    setVisibilityState("visible");
    vi.restoreAllMocks();
  });

  it("shows loading state while checking session, then renders login form when unauthenticated", async () => {
    let resolveSession: ((value: api.AuthSession) => void) | undefined;
    vi.spyOn(api, "fetchSession").mockImplementation(
      () =>
        new Promise<api.AuthSession>((resolve) => {
          resolveSession = resolve;
        })
    );

    renderPage();
    expect(screen.getByText("loading...")).toBeInTheDocument();

    resolveSession?.({ authenticated: false, user: "" });

    expect(await screen.findByText("tmux dashboard login")).toBeInTheDocument();
    expect(screen.getByLabelText("user")).toBeInTheDocument();
    expect(screen.getByLabelText("password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "login" })).toBeInTheDocument();
  });

  it("validates empty login inputs, displays login error, and transitions to dashboard on login", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({
      authenticated: false,
      user: "",
    });
    const loginSpy = vi
      .spyOn(api, "login")
      .mockRejectedValueOnce(new Error("invalid password"))
      .mockResolvedValueOnce({ user: "alice", expires_in: 86400 });
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue(sampleSnapshot);

    renderPage();

    const loginButton = await screen.findByRole("button", { name: "login" });
    await user.click(loginButton);
    expect(screen.getByRole("alert")).toHaveTextContent("ユーザー名とパスワードを入力してください。");

    await user.type(screen.getByLabelText("user"), "alice");
    await user.type(screen.getByLabelText("password"), "wrong");
    await user.click(loginButton);
    expect(await screen.findByRole("alert")).toHaveTextContent("invalid password");

    await user.clear(screen.getByLabelText("password"));
    await user.type(screen.getByLabelText("password"), "correct");
    await user.click(loginButton);

    expect(loginSpy).toHaveBeenLastCalledWith("alice", "correct");
    expect(await screen.findByRole("heading", { name: "tmux dashboard" })).toBeInTheDocument();
    expect(await screen.findByText("send_keys")).toBeInTheDocument();
    expect(await screen.findByText("session: work-1")).toBeInTheDocument();
    expect(screen.getByText("node (1234)")).toBeInTheDocument();
  });

  it("renders authenticated tmux and network panels, navigates to pane, and logs out", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({
      authenticated: true,
      user: "alice",
    });
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue(sampleSnapshot);
    const logoutSpy = vi.spyOn(api, "logout").mockResolvedValue();

    renderPage();

    expect(await screen.findByRole("heading", { name: "tmux dashboard" })).toBeInTheDocument();
    expect(await screen.findByText("session: work-1")).toBeInTheDocument();
    expect(screen.getByText("cmd: vim")).toBeInTheDocument();
    expect(screen.getByText("node (1234)")).toBeInTheDocument();
    expect(screen.getByText("sshd: alice@pts/0")).toBeInTheDocument();
    expect(screen.getByText("ssh -L 8080:localhost:80")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "#1 shell" }));
    expect(screen.getByText("cmd: zsh")).toBeInTheDocument();

    await user.click(screen.getByText("cmd: zsh"));
    expect(pushMock).toHaveBeenCalledWith("/pane/%253");

    await user.click(screen.getByRole("button", { name: "logout" }));
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("tmux dashboard login")).toBeInTheDocument();
  });

  it("returns to login screen when fetchSnapshot fails with unauthorized", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({
      authenticated: true,
      user: "alice",
    });
    vi.spyOn(api, "fetchSnapshot").mockRejectedValue(new Error("unauthorized"));

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("tmux dashboard login")).toBeInTheDocument();
    });
  });

  it("pauses polling while document is hidden and triggers an immediate refresh when visible again", async () => {
    vi.useFakeTimers();
    setVisibilityState("visible");
    vi.spyOn(api, "fetchSession").mockResolvedValue({
      authenticated: true,
      user: "alice",
    });
    const fetchSnapshotSpy = vi.spyOn(api, "fetchSnapshot").mockResolvedValue(sampleSnapshot);

    renderPage();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchSnapshotSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(fetchSnapshotSpy).toHaveBeenCalledTimes(2);

    await act(async () => {
      setVisibilityState("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(9000);
    });
    expect(fetchSnapshotSpy).toHaveBeenCalledTimes(2);

    await act(async () => {
      setVisibilityState("visible");
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchSnapshotSpy).toHaveBeenCalledTimes(3);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(fetchSnapshotSpy).toHaveBeenCalledTimes(4);
  });

  it("does not poll on initial mount when document starts hidden and fetches once visible", async () => {
    vi.useFakeTimers();
    setVisibilityState("hidden");
    vi.spyOn(api, "fetchSession").mockResolvedValue({
      authenticated: true,
      user: "alice",
    });
    const fetchSnapshotSpy = vi.spyOn(api, "fetchSnapshot").mockResolvedValue(sampleSnapshot);

    renderPage();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(fetchSnapshotSpy).not.toHaveBeenCalled();

    await act(async () => {
      setVisibilityState("visible");
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchSnapshotSpy).toHaveBeenCalledTimes(1);
  });

  it("creates a new pane in tmux-dashboard and navigates to it even when tmux server is not running", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({
      authenticated: true,
      user: "alice",
    });
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue({
      ...sampleSnapshot,
      tmux: {
        available: true,
        running: false,
        error: "no server running",
        sessions: [],
      },
    });
    const postActionSpy = vi
      .spyOn(api, "postAction")
      .mockResolvedValue({ ok: true, pane_id: "%9", session: "tmux-dashboard" });

    renderPage();

    expect(await screen.findByText("no server running")).toBeInTheDocument();
    const createButton = screen.getByRole("button", { name: "Create New Pane" });
    expect(createButton).toBeEnabled();

    await user.click(createButton);
    expect(postActionSpy).toHaveBeenCalledWith("create_dashboard_pane", {});
    expect(pushMock).toHaveBeenCalledWith("/pane/%259");
  });

  it("displays pane limit message when Create New Pane fails with PANE_LIMIT_EXCEEDED", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({
      authenticated: true,
      user: "alice",
    });
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue(sampleSnapshot);
    vi.spyOn(api, "postAction").mockRejectedValue(
      new api.ApiError("action failed", 400, api.PANE_LIMIT_EXCEEDED_CODE)
    );

    renderPage();

    const createButton = await screen.findByRole("button", { name: "Create New Pane" });
    await user.click(createButton);

    expect(await screen.findByRole("alert")).toHaveTextContent(api.PANE_LIMIT_EXCEEDED_MESSAGE);
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("disables Create New Pane when create_dashboard_pane is not in allowed_actions", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({
      authenticated: true,
      user: "alice",
    });
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue({
      ...sampleSnapshot,
      allowed_actions: ["send_keys"],
    });

    renderPage();

    expect(await screen.findByText("session: work-1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create New Pane" })).toBeDisabled();
  });

  it("provides a navigation link to the AI Agents page", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({
      authenticated: true,
      user: "alice",
    });
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue(sampleSnapshot);

    renderPage();

    const agentsLink = await screen.findByRole("link", { name: "AI Agents" });
    expect(agentsLink).toHaveAttribute("href", "/agents");
  });
});
