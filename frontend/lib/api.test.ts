import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  PANE_LIMIT_EXCEEDED_CODE,
  PANE_LIMIT_EXCEEDED_MESSAGE,
  fetchAgentPanes,
  fetchDirectories,
  fetchPaneDetail,
  fetchSession,
  fetchSessionWindows,
  fetchSnapshot,
  formatActionError,
  login,
  logout,
  postAction,
  type PaneInfo,
  type Snapshot,
} from "./api";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fetchSnapshot", () => {
  it("fetches and returns snapshot with cache: no-store", async () => {
    const pane: PaneInfo = {
      id: "%1",
      index: 0,
      active: true,
      pid: "1234",
      current_command: "zsh",
      current_path: "/tmp",
      title: "main",
      process: { pid: "1234", command: "zsh" },
    };
    const snapshot: Snapshot = {
      allowed_actions: ["kill-pane"],
      tmux: {
        available: true,
        running: true,
        error: "",
        sessions: [
          {
            name: "dev",
            window_count: 1,
            attached: true,
            windows: [
              {
                id: "@1",
                index: 0,
                name: "editor",
                active: true,
                pane_count: 1,
                panes: [pane],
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
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(snapshot));
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchSnapshot();

    expect(result).toEqual(snapshot);
    expect(fetchMock).toHaveBeenCalledWith("/api/snapshot", { cache: "no-store" });
  });

  it("throws unauthorized on 401", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "nope" }, 401)));

    await expect(fetchSnapshot()).rejects.toThrow("unauthorized");
  });

  it("throws formatted error on non-401 HTTP error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 503)));

    await expect(fetchSnapshot()).rejects.toThrow("snapshot request failed: 503 (/api/snapshot)");
  });

  it("throws formatted error on network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));

    await expect(fetchSnapshot()).rejects.toThrow(
      "snapshot request failed: ECONNREFUSED (/api/snapshot)"
    );
  });
});

describe("conditional polling requests", () => {
  function etagResponse(body: unknown, etag: string): Response {
    return new Response(JSON.stringify(body), { status: 200, headers: { ETag: etag } });
  }

  function notModified(): Response {
    return new Response(null, { status: 304 });
  }

  function stubFetch(...responses: Response[]) {
    const fetchMock = vi.fn();
    responses.forEach((response) => fetchMock.mockResolvedValueOnce(response));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  afterEach(async () => {
    stubFetch(jsonResponse({ ok: true }));
    await logout();
  });

  it.each([
    ["fetchSnapshot", () => fetchSnapshot(), "/api/snapshot"],
    ["fetchPaneDetail", () => fetchPaneDetail("%1"), "/api/panes/%251"],
  ])("%s sends the last ETag and returns the same object on 304", async (_name, request, url) => {
    const fetchMock = stubFetch(
      etagResponse({ allowed_actions: ["a"] }, 'W/"1"'),
      notModified(),
      etagResponse({ allowed_actions: ["b"] }, 'W/"2"')
    );

    const first = await request();
    const second = await request();
    const third = await request();

    expect(fetchMock).toHaveBeenNthCalledWith(1, url, { cache: "no-store" });
    expect(fetchMock).toHaveBeenNthCalledWith(2, url, {
      cache: "no-store",
      headers: { "If-None-Match": 'W/"1"' },
    });
    expect(second).toBe(first);
    expect(third.allowed_actions).toEqual(["b"]);
  });

  it("does not reuse an ETag for a different pane", async () => {
    const fetchMock = stubFetch(etagResponse({}, 'W/"1"'), etagResponse({}, 'W/"2"'));

    await fetchPaneDetail("%1");
    await fetchPaneDetail("%2");

    expect(fetchMock).toHaveBeenLastCalledWith("/api/panes/%252", { cache: "no-store" });
  });

  it("drops cached responses on logout and on 401", async () => {
    const fetchMock = stubFetch(
      etagResponse({}, 'W/"1"'),
      jsonResponse({ ok: true }),
      etagResponse({}, 'W/"2"'),
      jsonResponse({}, 401),
      etagResponse({}, 'W/"3"')
    );

    await fetchSnapshot();
    await logout();
    await fetchSnapshot();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/snapshot", { cache: "no-store" });

    await expect(fetchSnapshot()).rejects.toThrow("unauthorized");
    await fetchSnapshot();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/snapshot", { cache: "no-store" });
  });
});

describe("fetchPaneDetail", () => {
  it("encodes paneId and normalizes output_ansi", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        ok: true,
        session: { name: "dev", attached: true },
        window: { id: "@1", index: 0, name: "main", active: true },
        pane: {
          id: "%12",
          index: 0,
          active: true,
          pid: "42",
          current_command: "bash",
          current_path: "/home",
          title: "shell",
          process: {},
        },
        output_ansi: "\u001b[32mhello\u001b[0m",
        allowed_actions: ["send_keys", 42],
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const detail = await fetchPaneDetail("%12");

    expect(fetchMock).toHaveBeenCalledWith("/api/panes/%2512", { cache: "no-store" });
    expect(detail.output).toBeUndefined();
    expect(detail.output_ansi).toBe("\u001b[32mhello\u001b[0m");
    expect(detail.allowed_actions).toEqual(["send_keys"]);
  });

  it.each([
    ["plain", "plain"],
    ["", ""],
    [123, undefined],
  ])("normalizes output %j to %j", async (output, expected) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ok: true, output })));

    const detail = await fetchPaneDetail("%1");
    expect(detail.output).toBe(expected);
  });

  it("drops non-string output_ansi and malformed line numbers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ok: true,
          session: { name: "dev", attached: false },
          window: { id: "@1", index: 0, name: "main", active: true },
          pane: {
            id: "%1",
            index: 0,
            active: true,
            pid: "42",
            current_command: "bash",
            current_path: "/home",
            title: "shell",
            process: {},
          },
          output: "plain",
          output_ansi: 123,
          output_soft_wraps: [0, "1", 2.5, null, 3],
          output_full_lines: "0",
        })
      )
    );

    const detail = await fetchPaneDetail("%1");
    expect(detail.output_ansi).toBeUndefined();
    expect(detail.output_soft_wraps).toEqual([0, 3]);
    expect(detail.output_full_lines).toBeUndefined();
    expect(detail.allowed_actions).toEqual([]);
  });

  it("throws unauthorized on 401 and formatted error on other failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 401)));
    await expect(fetchPaneDetail("%1")).rejects.toThrow("unauthorized");

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 404)));
    await expect(fetchPaneDetail("%1")).rejects.toThrow(
      "pane detail request failed: 404 (/api/panes/%251)"
    );

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("offline"));
    await expect(fetchPaneDetail("%1")).rejects.toThrow(
      "pane detail request failed: network error (/api/panes/%251)"
    );
  });
});

describe("fetchSessionWindows", () => {
  it("encodes sessionName and returns session windows with cache: no-store", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        ok: true,
        session: "my session",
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
                pid: "42",
                current_command: "vim",
                current_path: "/workspace",
                title: "page.tsx",
                process: {},
              },
            ],
          },
        ],
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchSessionWindows("my session");

    expect(fetchMock).toHaveBeenCalledWith("/api/sessions/my%20session/windows", {
      cache: "no-store",
    });
    expect(result.session).toBe("my session");
    expect(result.windows).toHaveLength(1);
    expect(result.windows[0]?.panes[0]?.id).toBe("%1");
  });

  it("throws unauthorized on 401 and formatted error on other failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 401)));
    await expect(fetchSessionWindows("dev")).rejects.toThrow("unauthorized");

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 404)));
    await expect(fetchSessionWindows("dev")).rejects.toThrow(
      "session windows request failed: 404 (/api/sessions/dev/windows)"
    );

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));
    await expect(fetchSessionWindows("dev")).rejects.toThrow(
      "session windows request failed: ECONNREFUSED (/api/sessions/dev/windows)"
    );
  });
});

describe("postAction", () => {
  it("posts JSON payload and returns parsed response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ stdout: "ok", returncode: 0 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await postAction("send-keys", { pane_id: "%1", command: "ls" });

    expect(result).toEqual({ stdout: "ok", returncode: 0 });
    expect(fetchMock).toHaveBeenCalledWith("/api/actions/send-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pane_id: "%1", command: "ls" }),
    });
  });

  it("throws unauthorized on 401", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "expired" }, 401)));

    await expect(postAction("kill-pane", {})).rejects.toThrow("unauthorized");
  });

  it("prioritizes stderr, then error, then stdout, then status fallback", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ stderr: "err-s", error: "err-e", stdout: "out" }, 400))
    );
    await expect(postAction("run", {})).rejects.toThrow("err-s");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "err-e", stdout: "out" }, 400))
    );
    await expect(postAction("run", {})).rejects.toThrow("err-e");

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ stdout: "out" }, 400)));
    await expect(postAction("run", {})).rejects.toThrow("out");

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("not-json", { status: 500 })));
    await expect(postAction("run", {})).rejects.toThrow("action failed: 500 (/api/actions/run)");
  });

  it("throws ApiError with status and code on action failure and formats pane limit error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ ok: false, error: "action failed", code: PANE_LIMIT_EXCEEDED_CODE }, 400)
      )
    );

    let caught: unknown;
    try {
      await postAction("create_dashboard_pane", {});
    } catch (e) {
      caught = e;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).status).toBe(400);
    expect((caught as ApiError).code).toBe(PANE_LIMIT_EXCEEDED_CODE);
    expect(formatActionError(caught)).toBe(PANE_LIMIT_EXCEEDED_MESSAGE);
    expect(formatActionError(new Error("generic error"))).toBe("generic error");
  });

  it("throws formatted error on network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));

    await expect(postAction("run", {})).rejects.toThrow(
      "action request failed: timeout (/api/actions/run)"
    );
  });
});

describe("auth helpers", () => {
  it("login returns user and expires_in with default fallback", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ok: true, user: "alice" })));
    await expect(login("alice", "secret")).resolves.toEqual({ user: "alice", expires_in: 86400 });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ ok: false, error: "invalid credentials" }, 401))
    );
    await expect(login("alice", "wrong")).rejects.toThrow("invalid credentials");

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 502 })));
    await expect(login("alice", "wrong")).rejects.toThrow("login failed: 502 (/api/auth/login)");
  });

  it("fetchSession returns authenticated session or unauthenticated fallback", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ authenticated: true, user: "alice" }))
    );
    await expect(fetchSession()).resolves.toEqual({ authenticated: true, user: "alice" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "unauthorized" }, 401)));
    await expect(fetchSession()).resolves.toEqual({ authenticated: false, user: "" });
  });

  it("logout sends POST to /api/auth/logout", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await logout();

    expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", { method: "POST" });
  });
});

describe("fetchDirectories", () => {
  it("fetches directory listing with path and includeHidden query params", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        ok: true,
        path: "/workspace/app",
        parent: "/workspace",
        directories: [{ name: ".config", path: "/workspace/app/.config" }],
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchDirectories("/workspace/app", { includeHidden: true });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/directories?path=%2Fworkspace%2Fapp&include_hidden=1",
      { cache: "no-store" }
    );
    expect(result).toEqual({
      path: "/workspace/app",
      parent: "/workspace",
      directories: [{ name: ".config", path: "/workspace/app/.config" }],
    });
  });

  it("throws unauthorized on 401 and ApiError with code on structured error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "unauthorized" }, 401)));
    await expect(fetchDirectories("/")).rejects.toThrow("unauthorized");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ ok: false, error: "permission denied", code: "PERMISSION_DENIED" }, 403)
      )
    );
    let caught: unknown;
    try {
      await fetchDirectories("/root");
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).status).toBe(403);
    expect((caught as ApiError).code).toBe("PERMISSION_DENIED");
    expect((caught as ApiError).message).toBe("permission denied");
  });
});

describe("fetchAgentPanes", () => {
  afterEach(async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ok: true })));
    await logout();
  });

  it("parses valid response, drops malformed entries, and supports ETag 304 caching", async () => {
    const payload = {
      ok: true,
      tmux: { available: true, running: true, error: "" },
      history: { status: "available", max_messages_per_pane: 10 },
      panes: [
        {
          pane_id: "%3",
          pane_index: 0,
          pane_active: true,
          session_name: "dev",
          window_id: "@1",
          window_index: 0,
          window_name: "claude-win",
          agent: "claude_code",
          agent_label: "Claude Code",
          title: "Claude Code",
          notifications: [
            {
              timestamp: "2027-01-02T14:00:00.000Z",
              service: "Claude Code",
              event_type: "approval",
              text: "🔔 Approval needed",
              delivered: true,
            },
            { bad: true },
          ],
        },
        { pane_id: "%bad", agent: "unknown" },
      ],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(payload), { status: 200, headers: { ETag: 'W/"a1"' } })
      )
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    vi.stubGlobal("fetch", fetchMock);

    const first = await fetchAgentPanes();
    const second = await fetchAgentPanes();

    expect(first.history.max_messages_per_pane).toBe(10);
    expect(first.panes).toHaveLength(1);
    expect(first.panes[0].notifications).toHaveLength(1);
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/agents", {
      cache: "no-store",
      headers: { "If-None-Match": 'W/"a1"' },
    });
  });

  it("defaults max_messages_per_pane to 10 when omitted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ok: true,
          tmux: { available: true, running: true, error: "" },
          history: { status: "available" },
          panes: [],
        })
      )
    );
    const result = await fetchAgentPanes();
    expect(result.history.max_messages_per_pane).toBe(10);
  });

  it("throws unauthorized on 401", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "unauthorized" }, 401)));
    await expect(fetchAgentPanes()).rejects.toThrow("unauthorized");
  });
});
