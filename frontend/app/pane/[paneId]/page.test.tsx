import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { DashboardThemeProvider } from "../../_components/DashboardThemeProvider";
import PanePage from "./page";

const pushMock = vi.fn();
let mockPaneIdParam = "%251";

vi.mock("next/navigation", () => ({
  useParams: () => ({ paneId: mockPaneIdParam }),
  useRouter: () => ({
    push: pushMock,
  }),
}));

const sampleSnapshot: api.Snapshot = {
  allowed_actions: ["send_keys", "capture_pane"],
  tmux: {
    available: true,
    running: true,
    error: "",
    sessions: [
      {
        name: "dev",
        window_count: 2,
        attached: true,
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
                process: { command: "vim page.tsx" },
              },
              {
                id: "%2",
                index: 1,
                active: false,
                pid: "101",
                current_command: "zsh",
                current_path: "/workspace",
                title: "shell",
                process: { command: "zsh" },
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
                process: { command: "tail -f server.log" },
              },
            ],
          },
        ],
      },
    ],
  },
  network: {
    listening_servers: [],
    ssh_connections: [],
    ssh_tunnels: [],
  },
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
    ...overrides,
  };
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

  it("renders ANSI colored output, plain output, and floating controls", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue(sampleSnapshot);
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(
      createPaneDetail({
        output: "Hello World",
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

    expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: "instant" });

    scrollToMock.mockClear();
    await user.click(screen.getByRole("button", { name: "Jump to latest output" }));
    expect(scrollToMock).toHaveBeenCalledWith({ top: 0 });

    await user.click(screen.getByRole("button", { name: "Back to dashboard" }));
    expect(pushMock).toHaveBeenCalledWith("/");
  });

  it("renders (empty) when plain output is empty", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue(sampleSnapshot);
    vi.spyOn(api, "fetchPaneDetail").mockResolvedValue(createPaneDetail({ output: "" }));

    renderPanePage();

    expect(await screen.findByText("(empty)")).toBeInTheDocument();
  });

  it("supports Send Key, follow-up Send Enter/Cancel, empty Send Key, Clear, and ESC", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue(sampleSnapshot);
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

  it("supports quick send follow-up (Send Enter / Close) and CommandDialog insertion", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue(sampleSnapshot);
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

    // Quick send "OK" -> shows Send Enter and Close
    await user.click(screen.getByRole("button", { name: "OK" }));
    expect(postActionSpy).toHaveBeenCalledWith("send_keys", {
      target_pane: "%1",
      keys: ["-l", "OK"],
    });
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

  it("switches windows and panes via PaneSwitcherDrawer", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue(sampleSnapshot);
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

    await user.click(screen.getByRole("button", { name: "Open window and pane switcher" }));
    expect(screen.getByText("dev")).toBeInTheDocument();
    expect(screen.getByText("Panes (2)")).toBeInTheDocument();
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

  it("returns to unauthorized view when pane detail load fails with unauthorized", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({ authenticated: true, user: "alice" });
    vi.spyOn(api, "fetchSnapshot").mockResolvedValue(sampleSnapshot);
    vi.spyOn(api, "fetchPaneDetail").mockRejectedValue(new Error("unauthorized"));

    renderPanePage();

    expect(await screen.findByText("unauthorized")).toBeInTheDocument();
  });
});
