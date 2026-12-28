import os

from tmux_dashboard.actions import PANE_LIMIT_EXCEEDED_CODE, execute_action


def test_send_keys_literal_mode_routes_to_explicit_l_flag(monkeypatch):
    captured = {}

    def fake_run_tmux(args):
        captured["args"] = args
        return {"ok": True}

    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", fake_run_tmux)

    result = execute_action("send_keys", {"target_pane": "%1", "keys": ["-l", "echo hello"]})

    assert result["ok"] is True
    assert captured["args"] == ["send-keys", "-l", "-t", "%1", "echo hello"]


def test_send_keys_requires_target_pane():
    result = execute_action("send_keys", {"keys": ["-l", "abc"]})
    assert result["ok"] is False
    assert result["error"] == "target_pane is required"


def test_create_dashboard_pane_creates_session_when_missing(monkeypatch):
    calls = []
    home_dir = os.path.expanduser("~")

    def fake_run_tmux(args):
        calls.append(args)
        if args[0] == "has-session":
            return {"ok": False, "returncode": 1, "code": "TMUX_ACTION_FAILED", "stdout": "", "stderr": "no server"}
        if args[0] == "new-session":
            return {"ok": True, "returncode": 0, "stdout": "%10", "stderr": ""}
        raise AssertionError(f"unexpected tmux args: {args}")

    monkeypatch.delenv("DASHBOARD_SESSION_WIDTH", raising=False)
    monkeypatch.delenv("DASHBOARD_SESSION_HEIGHT", raising=False)
    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", fake_run_tmux)

    result = execute_action("create_dashboard_pane", {})

    assert result == {"ok": True, "pane_id": "%10", "session": "tmux-dashboard"}
    assert calls == [
        ["has-session", "-t", "=tmux-dashboard:"],
        [
            "new-session",
            "-d",
            "-s",
            "tmux-dashboard",
            "-x",
            "70",
            "-y",
            "200",
            "-c",
            home_dir,
            "-P",
            "-F",
            "#{pane_id}",
        ],
    ]


def test_create_dashboard_pane_respects_size_env_vars(monkeypatch):
    calls = []
    home_dir = os.path.expanduser("~")

    def fake_run_tmux(args):
        calls.append(args)
        if args[0] == "has-session":
            return {"ok": False, "returncode": 1, "code": "TMUX_ACTION_FAILED", "stdout": "", "stderr": ""}
        if args[0] == "new-session":
            return {"ok": True, "returncode": 0, "stdout": "%11", "stderr": ""}
        raise AssertionError(f"unexpected tmux args: {args}")

    monkeypatch.setenv("DASHBOARD_SESSION_WIDTH", "90")
    monkeypatch.setenv("DASHBOARD_SESSION_HEIGHT", "240")
    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", fake_run_tmux)

    result = execute_action("create_dashboard_pane", {})

    assert result == {"ok": True, "pane_id": "%11", "session": "tmux-dashboard"}
    assert calls[1] == [
        "new-session",
        "-d",
        "-s",
        "tmux-dashboard",
        "-x",
        "90",
        "-y",
        "240",
        "-c",
        home_dir,
        "-P",
        "-F",
        "#{pane_id}",
    ]


def test_create_dashboard_pane_splits_and_applies_even_vertical_when_session_exists(monkeypatch):
    calls = []
    home_dir = os.path.expanduser("~")

    def fake_run_tmux(args):
        calls.append(args)
        if args[0] == "has-session":
            return {"ok": True, "returncode": 0, "stdout": "", "stderr": ""}
        if args[0] == "list-panes":
            return {"ok": True, "returncode": 0, "stdout": "%1\n%2\n%3\n%4\n%5", "stderr": ""}
        if args[0] == "split-window":
            return {"ok": True, "returncode": 0, "stdout": "%6", "stderr": ""}
        if args[0] == "select-layout":
            return {"ok": True, "returncode": 0, "stdout": "", "stderr": ""}
        raise AssertionError(f"unexpected tmux args: {args}")

    monkeypatch.delenv("DASHBOARD_SESSION_MAX_PANES", raising=False)
    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", fake_run_tmux)

    result = execute_action("create_dashboard_pane", {})

    assert result == {"ok": True, "pane_id": "%6", "session": "tmux-dashboard"}
    assert calls == [
        ["has-session", "-t", "=tmux-dashboard:"],
        ["list-panes", "-t", "=tmux-dashboard:", "-F", "#{pane_id}"],
        [
            "split-window",
            "-v",
            "-t",
            "=tmux-dashboard:",
            "-c",
            home_dir,
            "-P",
            "-F",
            "#{pane_id}",
        ],
        ["select-layout", "-t", "=tmux-dashboard:", "even-vertical"],
    ]


def test_create_dashboard_pane_rejects_when_pane_limit_reached(monkeypatch):
    calls = []

    def fake_run_tmux(args):
        calls.append(args)
        if args[0] == "has-session":
            return {"ok": True, "returncode": 0, "stdout": "", "stderr": ""}
        if args[0] == "list-panes":
            return {"ok": True, "returncode": 0, "stdout": "%1\n%2\n%3\n%4\n%5\n%6", "stderr": ""}
        raise AssertionError(f"unexpected tmux args: {args}")

    monkeypatch.delenv("DASHBOARD_SESSION_MAX_PANES", raising=False)
    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", fake_run_tmux)

    result = execute_action("create_dashboard_pane", {})

    assert result["ok"] is False
    assert result["code"] == PANE_LIMIT_EXCEEDED_CODE
    assert calls == [
        ["has-session", "-t", "=tmux-dashboard:"],
        ["list-panes", "-t", "=tmux-dashboard:", "-F", "#{pane_id}"],
    ]


def test_create_dashboard_pane_respects_custom_max_panes_env_var(monkeypatch):
    def fake_run_tmux(args):
        if args[0] == "has-session":
            return {"ok": True, "returncode": 0, "stdout": "", "stderr": ""}
        if args[0] == "list-panes":
            return {"ok": True, "returncode": 0, "stdout": "%1\n%2", "stderr": ""}
        raise AssertionError(f"unexpected tmux args: {args}")

    monkeypatch.setenv("DASHBOARD_SESSION_MAX_PANES", "2")
    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", fake_run_tmux)

    result = execute_action("create_dashboard_pane", {})

    assert result["ok"] is False
    assert result["code"] == PANE_LIMIT_EXCEEDED_CODE


def test_create_dashboard_pane_returns_timeout_from_has_session(monkeypatch):
    calls = []

    def fake_run_tmux(args):
        calls.append(args)
        return {
            "ok": False,
            "returncode": 124,
            "code": "TMUX_ACTION_TIMEOUT",
            "stdout": "",
            "stderr": "tmux command timed out",
        }

    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", fake_run_tmux)

    result = execute_action("create_dashboard_pane", {})

    assert result["ok"] is False
    assert result["code"] == "TMUX_ACTION_TIMEOUT"
    assert calls == [["has-session", "-t", "=tmux-dashboard:"]]


def test_create_dashboard_pane_adds_pane_to_existing_session_on_real_tmux(monkeypatch, isolated_tmux):
    monkeypatch.delenv("DASHBOARD_SESSION_MAX_PANES", raising=False)
    # A similar name must stay untouched because the target is an exact match.
    assert isolated_tmux(["new-session", "-d", "-s", "tmux-dashboard-other"])["ok"] is True

    first = execute_action("create_dashboard_pane", {})
    second = execute_action("create_dashboard_pane", {})

    assert first["ok"] is True, first
    assert second["ok"] is True, second
    panes = isolated_tmux(["list-panes", "-a", "-F", "#{session_name} #{pane_id}"])
    panes_by_session = {}
    for line in str(panes["stdout"]).splitlines():
        session, pane_id = line.split()
        panes_by_session.setdefault(session, []).append(pane_id)
    assert panes_by_session["tmux-dashboard"] == [first["pane_id"], second["pane_id"]]
    assert len(panes_by_session["tmux-dashboard-other"]) == 1
