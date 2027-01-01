import os
import shlex
import sys
import time
from typing import Callable

import pytest

from tmux_dashboard.actions import PANE_LIMIT_EXCEEDED_CODE, execute_action
from tmux_dashboard.config import DashboardSessionConfig

POLL_TIMEOUT_SEC = 5.0
POLL_INTERVAL_SEC = 0.05


def _wait_until(predicate: Callable[[], bool], description: str) -> None:
    deadline = time.monotonic() + POLL_TIMEOUT_SEC
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(POLL_INTERVAL_SEC)
    raise AssertionError(f"timed out waiting for {description}")


@pytest.mark.parametrize("action,command,key", [
    ("select_pane", "select-pane", "target_pane"),
    ("select_window", "select-window", "target_window"),
    ("switch_client", "switch-client", "target_session"),
    ("kill_pane", "kill-pane", "target_pane"),
    ("kill_window", "kill-window", "target_window"),
    ("kill_session", "kill-session", "target_session"),
])
def test_single_target(monkeypatch: pytest.MonkeyPatch, action: str, command: str, key: str) -> None:
    calls = []

    def run(args: list[str]) -> dict[str, object]:
        calls.append(args)
        return {"ok": True}

    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", run)
    for payload in ({}, {key: "  "}):
        assert execute_action(action, payload) == {"ok": False, "error": f"{key} is required"}
    assert execute_action(action, {key: " target "}) == {"ok": True}
    assert calls == [[command, "-t", "target"]]


def test_send_keys_literal_mode_routes_to_explicit_l_flag(monkeypatch):
    captured = {}

    def fake_run_tmux(args):
        captured["args"] = args
        return {"ok": True}

    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", fake_run_tmux)

    result = execute_action("send_keys", {"target_pane": "%1", "keys": ["-l", "echo hello"]})

    assert result["ok"] is True
    assert captured["args"] == [
        "copy-mode", "-q", "-t", "%1", ";", "send-keys", "-l", "-t", "%1", "--", "echo hello",
    ]


@pytest.mark.parametrize(
    ("keys", "expected_args"),
    [
        (["-l", "-n"], ["send-keys", "-l", "-t", "%1", "--", "-n"]),
        (["-l", ";"], ["send-keys", "-l", "-t", "%1", "--", "\\;"]),
        (["-l", "x;"], ["send-keys", "-l", "-t", "%1", "--", "x\\;"]),
        (["-l", "a\\;"], ["send-keys", "-l", "-t", "%1", "--", "a\\\\;"]),
        (["M-;"], ["send-keys", "-t", "%1", "M-\\;"]),
        ([";"], ["send-keys", "-t", "%1", "\\;"]),
    ],
)
def test_send_keys_protects_leading_dash_and_trailing_semicolon(
    monkeypatch: pytest.MonkeyPatch,
    keys: list[str],
    expected_args: list[str],
) -> None:
    captured: dict[str, list[str]] = {}

    def fake_run_tmux(args: list[str]) -> dict[str, object]:
        captured["args"] = args
        return {"ok": True}

    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", fake_run_tmux)

    result = execute_action("send_keys", {"target_pane": "%1", "keys": keys})

    assert result["ok"] is True
    assert captured["args"] == ["copy-mode", "-q", "-t", "%1", ";", *expected_args]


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


def test_create_dashboard_pane_respects_session_size(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = []
    home_dir = os.path.expanduser("~")

    def fake_run_tmux(args):
        calls.append(args)
        if args[0] == "has-session":
            return {"ok": False, "returncode": 1, "code": "TMUX_ACTION_FAILED", "stdout": "", "stderr": ""}
        if args[0] == "new-session":
            return {"ok": True, "returncode": 0, "stdout": "%11", "stderr": ""}
        raise AssertionError(f"unexpected tmux args: {args}")

    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", fake_run_tmux)

    result = execute_action("create_dashboard_pane", {}, session=DashboardSessionConfig(width=90, height=240))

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

    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", fake_run_tmux)

    result = execute_action("create_dashboard_pane", {})

    assert result["ok"] is False
    assert result["code"] == PANE_LIMIT_EXCEEDED_CODE
    assert calls == [
        ["has-session", "-t", "=tmux-dashboard:"],
        ["list-panes", "-t", "=tmux-dashboard:", "-F", "#{pane_id}"],
    ]


def test_create_dashboard_pane_respects_custom_max_panes(monkeypatch: pytest.MonkeyPatch) -> None:
    def fake_run_tmux(args):
        if args[0] == "has-session":
            return {"ok": True, "returncode": 0, "stdout": "", "stderr": ""}
        if args[0] == "list-panes":
            return {"ok": True, "returncode": 0, "stdout": "%1\n%2", "stderr": ""}
        raise AssertionError(f"unexpected tmux args: {args}")

    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", fake_run_tmux)

    result = execute_action("create_dashboard_pane", {}, session=DashboardSessionConfig(max_panes=2))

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


def test_create_dashboard_pane_adds_pane_to_existing_session_on_real_tmux(isolated_tmux):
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


def test_send_keys_sends_literal_text_and_key_names_on_real_tmux(isolated_tmux):
    created = isolated_tmux(
        [
            "new-session",
            "-d",
            "-s",
            "work",
            "-x",
            "80",
            "-y",
            "24",
            "-P",
            "-F",
            "#{pane_id}",
            "sh -c 'IFS= read -r line; printf \"GOT:%s\\n\" \"$line\"; cat'",
        ]
    )
    assert created["ok"] is True, created
    pane_id = str(created["stdout"])

    # Send tmux key-like words in literal mode and real key names alongside them so a
    # dropped or misplaced -l flag would submit early or interrupt the reader.
    assert execute_action("send_keys", {"target_pane": pane_id, "keys": ["-l", "Enter"]})["ok"] is True
    assert execute_action("send_keys", {"target_pane": pane_id, "keys": ["Space"]})["ok"] is True
    assert execute_action("send_keys", {"target_pane": pane_id, "keys": ["-l", "C-c"]})["ok"] is True
    assert execute_action("send_keys", {"target_pane": pane_id, "keys": ["Enter"]})["ok"] is True

    captured = ""

    def has_expected_output() -> bool:
        nonlocal captured
        result = isolated_tmux(["capture-pane", "-p", "-t", pane_id])
        captured = str(result.get("stdout", ""))
        return "GOT:Enter C-c" in captured

    _wait_until(has_expected_output, "send_keys output to appear in pane")
    assert "GOT:Enter C-c" in captured


def test_send_keys_delivers_leading_dash_and_trailing_semicolons_on_real_tmux(isolated_tmux):
    reader_code = "\n".join(
        [
            "import os, sys, tty",
            "fd = sys.stdin.fileno()",
            "tty.setraw(fd)",
            "os.write(1, b'READY\\r\\n')",
            "buf = bytearray()",
            "while True:",
            "    ch = os.read(fd, 1)",
            "    if not ch or ch == b'\\r':",
            "        break",
            "    buf.extend(ch)",
            "os.write(1, ('HEX:' + buf.hex() + '\\r\\n').encode())",
            "os.read(fd, 1)",
        ]
    )
    created = isolated_tmux(
        [
            "new-session",
            "-d",
            "-s",
            "work",
            "-x",
            "80",
            "-y",
            "24",
            "-P",
            "-F",
            "#{pane_id}",
            shlex.join([sys.executable, "-c", reader_code]),
        ]
    )
    assert created["ok"] is True, created
    pane_id = str(created["stdout"])

    def is_ready() -> bool:
        result = isolated_tmux(["capture-pane", "-p", "-t", pane_id])
        return "READY" in str(result.get("stdout", ""))

    _wait_until(is_ready, "raw reader pane to become ready")

    assert execute_action("send_keys", {"target_pane": pane_id, "keys": ["-l", "-n"]})["ok"] is True
    assert execute_action("send_keys", {"target_pane": pane_id, "keys": ["-l", ";"]})["ok"] is True
    assert execute_action("send_keys", {"target_pane": pane_id, "keys": ["-l", "x;"]})["ok"] is True
    assert execute_action("send_keys", {"target_pane": pane_id, "keys": ["M-;"]})["ok"] is True
    assert execute_action("send_keys", {"target_pane": pane_id, "keys": ["Enter"]})["ok"] is True

    expected_hex = b"-n;x;\x1b;".hex()
    captured = ""

    def has_expected_hex() -> bool:
        nonlocal captured
        result = isolated_tmux(["capture-pane", "-p", "-t", pane_id])
        captured = str(result.get("stdout", ""))
        return f"HEX:{expected_hex}" in captured

    _wait_until(has_expected_hex, "escaped -n, ;, x;, and M-; bytes to appear in pane")
    assert f"HEX:{expected_hex}" in captured


def test_send_keys_exits_copy_mode_and_delivers_text_on_real_tmux(
    isolated_tmux: Callable[[list[str]], dict[str, object]],
) -> None:
    created = isolated_tmux(
        [
            "new-session",
            "-d",
            "-s",
            "work",
            "-x",
            "80",
            "-y",
            "24",
            "-P",
            "-F",
            "#{pane_id}",
            "sh -c 'IFS= read -r line; printf \"GOT:[%s]\\n\" \"$line\"; cat'",
        ]
    )
    assert created["ok"] is True, created
    pane_id = str(created["stdout"])

    def pane_in_mode() -> str:
        result = isolated_tmux(["display-message", "-p", "-t", pane_id, "#{pane_in_mode}"])
        assert result["ok"] is True, result
        return str(result["stdout"])

    # The default of mode-keys depends on EDITOR/VISUAL, so fix it to keep "x" unbound.
    assert isolated_tmux(["set-option", "-w", "-t", pane_id, "mode-keys", "emacs"])["ok"] is True
    assert isolated_tmux(["copy-mode", "-t", pane_id])["ok"] is True
    assert pane_in_mode() == "1"

    # Plain send-keys reports success although copy mode swallows the key (#165).
    assert isolated_tmux(["send-keys", "-l", "-t", pane_id, "x"])["ok"] is True
    assert pane_in_mode() == "1"

    result = execute_action("send_keys", {"target_pane": pane_id, "keys": ["-l", "echo hello"]})
    assert result["ok"] is True, result
    assert pane_in_mode() == "0"
    result = execute_action("send_keys", {"target_pane": pane_id, "keys": ["Enter"]})
    assert result["ok"] is True, result

    def has_received_line() -> bool:
        captured = isolated_tmux(["capture-pane", "-p", "-t", pane_id])
        return "GOT:[echo hello]" in str(captured.get("stdout", ""))

    _wait_until(has_received_line, "text sent during copy mode to reach the pane")


def test_select_pane_switches_active_pane_on_real_tmux(isolated_tmux):
    first = isolated_tmux(["new-session", "-d", "-s", "work", "-P", "-F", "#{pane_id}"])
    assert first["ok"] is True, first
    pane1 = str(first["stdout"])

    second = isolated_tmux(["split-window", "-t", "=work:", "-P", "-F", "#{pane_id}"])
    assert second["ok"] is True, second
    pane2 = str(second["stdout"])

    before = dict(
        line.split()
        for line in str(isolated_tmux(["list-panes", "-t", "=work:", "-F", "#{pane_id} #{pane_active}"])["stdout"]).splitlines()
    )
    assert before == {pane1: "0", pane2: "1"}

    result = execute_action("select_pane", {"target_pane": pane1})

    assert result["ok"] is True, result
    after = dict(
        line.split()
        for line in str(isolated_tmux(["list-panes", "-t", "=work:", "-F", "#{pane_id} #{pane_active}"])["stdout"]).splitlines()
    )
    assert after == {pane1: "1", pane2: "0"}


def test_select_window_switches_active_window_on_real_tmux(isolated_tmux):
    first = isolated_tmux(["new-session", "-d", "-s", "work", "-P", "-F", "#{window_id}"])
    assert first["ok"] is True, first
    win1 = str(first["stdout"])

    second = isolated_tmux(["new-window", "-t", "=work:", "-P", "-F", "#{window_id}"])
    assert second["ok"] is True, second
    win2 = str(second["stdout"])

    before = dict(
        line.split()
        for line in str(isolated_tmux(["list-windows", "-t", "=work", "-F", "#{window_id} #{window_active}"])["stdout"]).splitlines()
    )
    assert before == {win1: "0", win2: "1"}

    result = execute_action("select_window", {"target_window": win1})

    assert result["ok"] is True, result
    after = dict(
        line.split()
        for line in str(isolated_tmux(["list-windows", "-t", "=work", "-F", "#{window_id} #{window_active}"])["stdout"]).splitlines()
    )
    assert after == {win1: "1", win2: "0"}


def test_switch_client_switches_attached_client_session_on_real_tmux(isolated_tmux):
    assert isolated_tmux(["new-session", "-d", "-s", "alpha"])["ok"] is True
    assert isolated_tmux(["new-session", "-d", "-s", "beta"])["ok"] is True

    with isolated_tmux.attach_client("alpha"):
        before = isolated_tmux(["list-clients", "-F", "#{client_session}"])
        assert before["ok"] is True, before
        assert before["stdout"] == "alpha"

        result = execute_action("switch_client", {"target_session": "beta"})

        assert result["ok"] is True, result
        after = isolated_tmux(["list-clients", "-F", "#{client_session}"])
        assert after["ok"] is True, after
        assert after["stdout"] == "beta"

    remaining = isolated_tmux(["list-clients", "-F", "#{client_session}"])
    assert remaining["ok"] is True, remaining
    assert remaining["stdout"] == ""


def test_kill_pane_removes_target_pane_on_real_tmux(isolated_tmux):
    first = isolated_tmux(["new-session", "-d", "-s", "work", "-P", "-F", "#{pane_id}"])
    assert first["ok"] is True, first
    pane1 = str(first["stdout"])

    second = isolated_tmux(["split-window", "-t", "=work:", "-P", "-F", "#{pane_id}"])
    assert second["ok"] is True, second
    pane2 = str(second["stdout"])

    result = execute_action("kill_pane", {"target_pane": pane2})

    assert result["ok"] is True, result
    panes = str(isolated_tmux(["list-panes", "-t", "=work:", "-F", "#{pane_id}"])["stdout"]).splitlines()
    assert panes == [pane1]


def test_kill_window_removes_target_window_on_real_tmux(isolated_tmux):
    first = isolated_tmux(["new-session", "-d", "-s", "work", "-P", "-F", "#{window_id}"])
    assert first["ok"] is True, first
    win1 = str(first["stdout"])

    second = isolated_tmux(["new-window", "-t", "=work:", "-P", "-F", "#{window_id}"])
    assert second["ok"] is True, second
    win2 = str(second["stdout"])

    result = execute_action("kill_window", {"target_window": win2})

    assert result["ok"] is True, result
    windows = str(isolated_tmux(["list-windows", "-t", "=work", "-F", "#{window_id}"])["stdout"]).splitlines()
    assert windows == [win1]


def test_kill_session_removes_target_session_on_real_tmux(isolated_tmux):
    assert isolated_tmux(["new-session", "-d", "-s", "keep"])["ok"] is True
    assert isolated_tmux(["new-session", "-d", "-s", "drop"])["ok"] is True

    result = execute_action("kill_session", {"target_session": "drop"})

    assert result["ok"] is True, result
    sessions = str(isolated_tmux(["list-sessions", "-F", "#{session_name}"])["stdout"]).splitlines()
    assert sessions == ["keep"]


def test_new_window_adds_named_window_to_session_on_real_tmux(isolated_tmux):
    assert isolated_tmux(["new-session", "-d", "-s", "work", "-n", "main"])["ok"] is True

    result = execute_action("new_window", {"target_session": "work", "window_name": "logs"})

    assert result["ok"] is True, result
    windows = str(isolated_tmux(["list-windows", "-t", "=work", "-F", "#{window_name}"])["stdout"]).splitlines()
    assert windows == ["main", "logs"]


@pytest.mark.parametrize(
    ("direction", "percentage"),
    [("vertical", "25"), ("horizontal", "30")],
)
def test_split_window_respects_direction_and_percentage_on_real_tmux(isolated_tmux, direction, percentage):
    created = isolated_tmux(["new-session", "-d", "-s", "work", "-x", "100", "-y", "40", "-P", "-F", "#{pane_id}"])
    assert created["ok"] is True, created
    pane_id = str(created["stdout"])

    initial = isolated_tmux(["list-panes", "-t", "=work:", "-F", "#{pane_width} #{pane_height}"])
    assert initial["ok"] is True, initial
    initial_width, initial_height = (int(part) for part in str(initial["stdout"]).split())

    result = execute_action(
        "split_window",
        {"target_pane": pane_id, "direction": direction, "percentage": percentage},
    )

    assert result["ok"] is True, result
    raw_panes = str(
        isolated_tmux(
            ["list-panes", "-t", "=work:", "-F", "#{pane_left} #{pane_top} #{pane_width} #{pane_height}"]
        )["stdout"]
    ).splitlines()
    panes = sorted(
        (tuple(int(part) for part in line.split()) for line in raw_panes),
        key=lambda item: (item[0], item[1]),
    )
    assert len(panes) == 2
    first_left, first_top, first_width, first_height = panes[0]
    second_left, second_top, second_width, second_height = panes[1]

    if direction == "vertical":
        assert first_left == 0 and second_left == 0
        assert first_width == initial_width and second_width == initial_width
        assert first_top == 0
        assert second_top == first_height + 1
        assert first_height + second_height + 1 == initial_height
        assert second_height < first_height
        assert abs(second_height - round(initial_height * int(percentage) / 100)) <= 2
    else:
        assert first_top == 0 and second_top == 0
        assert first_height == initial_height and second_height == initial_height
        assert first_left == 0
        assert second_left == first_width + 1
        assert first_width + second_width + 1 == initial_width
        assert second_width < first_width
        assert abs(second_width - round(initial_width * int(percentage) / 100)) <= 2
