from pathlib import Path
import time
from typing import Callable

import pytest

from tmux_dashboard.collectors import (
    PaneCapture,
    _capture_pane_output,
    _mask_sensitive_text,
    _trim_trailing_blank_lines,
    collect_pane_detail,
    collect_session_windows,
    collect_tmux_state,
)

POLL_TIMEOUT_SEC = 5.0
POLL_INTERVAL_SEC = 0.05


def _wait_until(predicate: Callable[[], bool], description: str) -> None:
    deadline = time.monotonic() + POLL_TIMEOUT_SEC
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(POLL_INTERVAL_SEC)
    raise AssertionError(f"timed out waiting for {description}")


@pytest.mark.parametrize("source,expected", [
    ("Authorization: Bearer abc", "Authorization: Bearer [REDACTED]"),
    ("Pwd = abc", "Pwd=[REDACTED]"),
    ("api-key: abc", "api-key:[REDACTED]"),
    ("Bearer abc", "Bearer [REDACTED]"),
    ("password=a token=b", "password=[REDACTED] token=[REDACTED]"),
    ("echo public", "echo public"),
])
def test_mask_exact(source: str, expected: str) -> None:
    assert _mask_sensitive_text(source) == expected


def test_mask_sensitive_text_redacts_secret_like_values():
    text = "python app.py password=abc token=xyz api_key=qwe"
    masked = _mask_sensitive_text(text)
    assert "password=abc" not in masked
    assert "token=xyz" not in masked
    assert "api_key=qwe" not in masked
    assert "password=[REDACTED]" in masked
    assert "token=[REDACTED]" in masked
    assert "api_key=[REDACTED]" in masked


def test_mask_sensitive_text_redacts_bearer_token():
    text = "Authorization: Bearer this-is-secret"
    masked = _mask_sensitive_text(text)
    assert "this-is-secret" not in masked
    assert "Bearer [REDACTED]" in masked


def test_collect_pane_detail_returns_detail_from_single_pane_query(monkeypatch):
    pane_id = "%42"
    monkeypatch.setattr("tmux_dashboard.collectors._collect_pane_meta", lambda _pane_id: None)
    monkeypatch.setattr(
        "tmux_dashboard.collectors.collect_tmux_state",
        lambda: {
            "available": True,
            "running": True,
            "sessions": [
                {
                    "name": "session-a",
                    "attached": True,
                    "windows": [
                        {
                            "id": "@9",
                            "index": 3,
                            "name": "window-3",
                            "active": True,
                            "panes": [
                                {
                                    "id": pane_id,
                                    "index": 1,
                                    "active": True,
                                    "pid": "1234",
                                    "current_command": "zsh",
                                    "current_path": "/tmp",
                                    "title": "title-a",
                                    "process": {"command": "zsh"},
                                }
                            ],
                        }
                    ],
                }
            ],
            "error": "",
        },
    )
    monkeypatch.setattr("tmux_dashboard.collectors._capture_pane_output", lambda *_args, **_kwargs: PaneCapture("hello\n"))

    detail = collect_pane_detail(pane_id)
    assert detail is not None
    assert detail["session"]["name"] == "session-a"
    assert detail["session"]["attached"] is True
    assert detail["window"]["id"] == "@9"
    assert detail["window"]["index"] == 3
    assert detail["pane"]["id"] == pane_id
    assert detail["pane"]["process"]["command"] == "zsh"
    assert detail["output"] == "hello\n"


def test_collect_pane_detail_returns_none_when_tmux_has_no_target(monkeypatch):
    monkeypatch.setattr("tmux_dashboard.collectors._run_command", lambda _args: "")
    monkeypatch.setattr("tmux_dashboard.collectors._capture_pane_output", lambda *_args, **_kwargs: PaneCapture("ignored"))

    assert collect_pane_detail("%404") is None


TARGET_PANE_ROW = "dev\t1\t@1\t3\teditor\t1\t%2\t1\t0\t202\tpython\t/work\tapi"
OTHER_PANE_ROW = "dev\t1\t@1\t3\teditor\t1\t%1\t0\t1\t101\tzsh\t/other\tshell"


def _stub_pane_commands(monkeypatch, pane_rows: list[str], snapshot_panes: str = "") -> list[list[str]]:
    commands = []

    def fake_run(args):
        commands.append(args)
        if args[0] == "ps":
            return f"{args[2]} 10 alice 01:23 python app.py token=secret123"
        if args[1] == "list-sessions":
            return "$1\tdev\t1\t1"
        if args[1] == "list-windows":
            return "dev\t@1\t3\teditor\t1\t2"
        if args[1] == "list-panes":
            return snapshot_panes if "-a" in args else "\n".join(pane_rows)
        raise AssertionError(f"unexpected command: {args}")

    monkeypatch.setattr("tmux_dashboard.collectors.shutil.which", lambda _name: "/usr/bin/tmux")
    monkeypatch.setattr("tmux_dashboard.collectors._run_command", fake_run)
    monkeypatch.setattr(
        "tmux_dashboard.collectors._capture_pane_output", lambda *_args, **_kwargs: PaneCapture("hello\n")
    )
    return commands


TARGET_PANE_DETAIL = {
    "session": {"name": "dev", "attached": True},
    "window": {"id": "@1", "index": 3, "name": "editor", "active": True},
    "pane": {
        "id": "%2",
        "index": 1,
        "active": False,
        "pid": "202",
        "current_command": "python",
        "current_path": "/work",
        "title": "api",
        "process": {
            "pid": "202",
            "ppid": "10",
            "user": "alice",
            "elapsed": "01:23",
            "command": "python app.py token=[REDACTED]",
        },
    },
    "output": "hello\n",
}


@pytest.mark.parametrize(
    "pane_rows",
    [
        [TARGET_PANE_ROW, OTHER_PANE_ROW],
        [OTHER_PANE_ROW, TARGET_PANE_ROW],
        ["dev\t1\t@1", TARGET_PANE_ROW],
        ["dev\t1\t@1\tbad\teditor\t1\t%2\t1\t0\t999\tzsh\t/work\tapi", TARGET_PANE_ROW],
        ["dev\t1\t@1\t3\teditor\t1\t%2\tbad\t0\t999\tzsh\t/work\tapi", TARGET_PANE_ROW],
    ],
    ids=["first-row", "after-other-pane", "after-short-row", "after-bad-window-index", "after-bad-pane-index"],
)
def test_collect_pane_detail_finds_target_row_without_full_snapshot(monkeypatch, pane_rows):
    commands = _stub_pane_commands(monkeypatch, pane_rows)

    assert collect_pane_detail("%2") == TARGET_PANE_DETAIL
    assert [command[:3] for command in commands] == [["tmux", "list-panes", "-t"], ["ps", "-p", "202"]]


@pytest.mark.parametrize(
    "pane_rows",
    [[], [OTHER_PANE_ROW], ["dev\t1\t@1\t3\teditor\t1\t%2\tbad\t0\t999\tzsh\t/work\tapi"]],
    ids=["empty", "no-match", "unusable-match"],
)
def test_collect_pane_detail_falls_back_to_snapshot_without_usable_row(monkeypatch, pane_rows):
    _stub_pane_commands(monkeypatch, pane_rows, "dev\t@1\t%2\t1\t0\t202\tpython\t/work\tapi")
    assert collect_pane_detail("%2") == TARGET_PANE_DETAIL

    _stub_pane_commands(monkeypatch, pane_rows, "dev\t@1\t%1\t0\t1\t101\tzsh\t/other\tshell")
    assert collect_pane_detail("%2") is None


def test_collect_pane_detail_includes_ansi_only_when_enabled(monkeypatch):
    from subprocess import CompletedProcess

    monkeypatch.setattr(
        "tmux_dashboard.collectors._collect_pane_meta",
        lambda _pane_id: {"session": {}, "window": {}, "pane": {}},
    )
    commands = []
    colored = "\x1b[31;44mhello\x1b[0m\n"

    def capture(command, **_kwargs):
        commands.append(command)
        return CompletedProcess(command, 0, colored if "-e" in command else "hello\n")

    monkeypatch.setattr("tmux_dashboard.collectors.subprocess.run", capture)
    assert collect_pane_detail("%42") == {
        "session": {}, "window": {}, "pane": {}, "output_ansi": colored,
    }
    assert len(commands) == 1
    assert commands[0].count("-e") == 1

    commands.clear()
    assert collect_pane_detail("%42", color_mode="plain") == {
        "session": {}, "window": {}, "pane": {}, "output": "hello\n",
    }
    assert len(commands) == 1
    assert "-e" not in commands[0]

    colored = "hello\n"
    commands.clear()
    assert collect_pane_detail("%42") == {
        "session": {}, "window": {}, "pane": {}, "output": "hello\n",
    }
    assert len(commands) == 1


@pytest.mark.parametrize(
    ("mode", "expects_color_flag", "output_key"),
    [("plain", False, "output"), ("standard", True, "output_ansi"), ("alacritty", True, "output_ansi")],
)
def test_collect_pane_detail_captures_once_in_every_color_mode(
    tmp_path, monkeypatch, mode, expects_color_flag, output_key
):
    from subprocess import CompletedProcess

    monkeypatch.setattr(
        "tmux_dashboard.collectors._collect_pane_meta",
        lambda _pane_id: {"session": {}, "window": {}, "pane": {}},
    )
    commands = []

    def capture(command, **_kwargs):
        commands.append(command)
        return CompletedProcess(command, 0, "\x1b[31mhello\x1b[39m\n" if "-e" in command else "hello\n")

    monkeypatch.setattr("tmux_dashboard.collectors.subprocess.run", capture)

    detail = collect_pane_detail("%42", color_mode=mode, alacritty_config_path=tmp_path / "missing.toml")

    assert len(commands) == 1
    assert ("-e" in commands[0]) is expects_color_flag
    assert {"output", "output_ansi"} & detail.keys() == {output_key}


@pytest.mark.parametrize(
    ("captured", "expected"),
    [
        ("a \x0elqqk\x0f b\n", "a lqqk b\n"),
        ("x \x1b]8;;uri:demo\x1b\\link\x1b]8;;\x1b\\ y\n", "x link y\n"),
        ("x \x1b]8;;uri:demo\x07link\x1b]8;;\x07 y\n", "x link y\n"),
        ("hello\n\x0f\n", "hello\n"),
    ],
)
def test_collect_pane_detail_strips_non_color_controls_from_plain_fallback(monkeypatch, captured, expected):
    monkeypatch.setattr(
        "tmux_dashboard.collectors._collect_pane_meta",
        lambda _pane_id: {"session": {}, "window": {}, "pane": {}},
    )
    monkeypatch.setattr("tmux_dashboard.collectors._capture_pane_output", lambda *_args, **_kwargs: PaneCapture(captured))

    detail = collect_pane_detail("%42")

    assert detail["output"] == expected
    assert "output_ansi" not in detail


def test_trim_trailing_blank_lines_preserves_interior_blanks_and_strips_ansi_blank_tail():
    assert _trim_trailing_blank_lines("") == ""
    assert _trim_trailing_blank_lines("hello") == "hello"
    assert _trim_trailing_blank_lines("hello\n\n\n") == "hello\n"
    assert _trim_trailing_blank_lines("line1\n\nline2\n   \n\t\n") == "line1\n\nline2\n"
    assert _trim_trailing_blank_lines("\x1b[32mprompt$\x1b[0m\n\x1b[0m\n   \x1b[39m\n\n") == "\x1b[32mprompt$\x1b[0m\n"
    assert _trim_trailing_blank_lines("\n\n   \n\x1b[0m\n") == ""


def test_capture_pane_output_trims_trailing_blank_lines_for_plain_and_color(monkeypatch):
    from subprocess import CompletedProcess

    def fake_run(command, **_kwargs):
        assert [command[i + 1] for i, arg in enumerate(command) if arg == "-S"] == ["-400", "-400"]
        assert "-J" in command
        if "-e" in command:
            stdout = "\x1b[32m[18:20 ~ ]$\x1b[39m\n\x1b[0m\n" + ("\n" * 50)
        else:
            stdout = "[18:20 ~ ]$\n\n" + ("\n" * 50)
        return CompletedProcess(command, 0, stdout)

    monkeypatch.setattr("tmux_dashboard.collectors.subprocess.run", fake_run)

    assert _capture_pane_output("%70").text == "[18:20 ~ ]$\n"
    assert _capture_pane_output("%70", color=True).text == "\x1b[32m[18:20 ~ ]$\x1b[39m\n"


def _stub_tmux_captures(monkeypatch, display: str, joined: str, width: str = "10"):
    from subprocess import CompletedProcess

    commands = []

    def fake_run(command, **_kwargs):
        commands.append(command)
        marker = next(arg for arg in command if arg.endswith(" #{pane_width}")).split(" ")[0]
        return CompletedProcess(command, 0, f"{display}{marker} {width}\n{joined}")

    monkeypatch.setattr(
        "tmux_dashboard.collectors._collect_pane_meta",
        lambda _pane_id: {"session": {}, "window": {}, "pane": {}},
    )
    monkeypatch.setattr("tmux_dashboard.collectors.subprocess.run", fake_run)
    return commands


@pytest.mark.parametrize(
    ("display", "joined", "soft_wraps", "full_lines"),
    [
        ("0123456789\nabcdefghij\nk\n", "0123456789abcdefghijk\n", [0, 1], None),
        ("012345678\nnext\n", "012345678 next\n", None, None),
        ("0123456789\n next\n", "0123456789 next\n", None, None),
        ("0123456789\n  next\n", "0123456789\n  next\n", None, [0]),
        ("012345678\n  next\n", "012345678 \n  next   \n", None, None),
        ("日本語abcd\nef\n日本語abcd\n x\n", "日本語abcdef\n日本語abcd\n x\n", [0], [2]),
        ("a\n\n0123456789\nb\n\n\n", "a  \n\n0123456789b\n\n\n", [2], None),
        # A wrap into a blank line looks like a full line; the following lines must stay aligned.
        ("0123456789\n\n0123456789\nab\n", "0123456789   \n0123456789ab\n", [2], [0]),
    ],
    ids=["three-rows", "space-before-break", "space-after-break", "application-break", "short-line",
         "wide-characters", "blank-lines", "blank-continuation"],
)
@pytest.mark.parametrize("mode", ["plain", "standard", "alacritty"])
def test_collect_pane_detail_reports_line_breaks(
    tmp_path, monkeypatch, mode, display, joined, soft_wraps, full_lines
):
    commands = _stub_tmux_captures(monkeypatch, display, joined)

    detail = collect_pane_detail("%42", color_mode=mode, alacritty_config_path=tmp_path / "missing.toml")

    assert detail.get("output_soft_wraps") == soft_wraps
    assert detail.get("output_full_lines") == full_lines
    assert detail["output"] == display.rstrip("\n") + "\n"
    assert len(commands) == 1


def test_collect_pane_detail_ignores_control_sequences_when_finding_line_breaks(monkeypatch):
    display = "\x1b[31m01234\x1b]8;;https://example.com\x1b\\56789\nab\x1b]8;;\x1b\\\x1b[39m\n"
    _stub_tmux_captures(monkeypatch, display, "0123456789ab\n")

    detail = collect_pane_detail("%42")

    assert detail["output_ansi"] == display
    assert detail["output_soft_wraps"] == [0]


@pytest.mark.parametrize(
    ("joined", "width"),
    [("changed\n", "10"), ("0123456789", "10"), ("", "10"), ("0123456789ab\n", "")],
)
def test_collect_pane_detail_omits_line_breaks_when_captures_disagree(monkeypatch, joined, width):
    _stub_tmux_captures(monkeypatch, "0123456789\nab\n", joined, width)

    assert collect_pane_detail("%42") == {
        "session": {}, "window": {}, "pane": {}, "output": "0123456789\nab\n",
    }


def test_pane_detail_applies_alacritty_palette_to_unstyled_output(tmp_path, monkeypatch):
    config = tmp_path / "alacritty.toml"
    config.write_text('[colors.primary]\nbackground = "#242C43"\n')
    monkeypatch.setattr(
        "tmux_dashboard.collectors._collect_pane_meta",
        lambda _pane_id: {"session": {}, "window": {}, "pane": {}},
    )
    monkeypatch.setattr(
        "tmux_dashboard.collectors._capture_pane_output",
        lambda *_args, **_kwargs: PaneCapture("unstyled\n"),
    )

    detail = collect_pane_detail("%42", color_mode="alacritty", alacritty_config_path=config)
    assert detail["output"] == "unstyled\n"
    assert "output_ansi" not in detail
    assert detail["output_palette"]["background"] == "#242c43"

    for path in (tmp_path / "missing.toml", Path("~tmux-dashboard-test-no-user/alacritty.toml")):
        assert "output_palette" not in collect_pane_detail("%42", color_mode="alacritty", alacritty_config_path=path)


def test_collect_session_windows_returns_windows_and_panes_without_ps(monkeypatch):
    commands = []

    monkeypatch.setattr("tmux_dashboard.collectors.shutil.which", lambda _name: "/usr/bin/tmux")

    def fake_run(args):
        commands.append(args)
        if args[1] == "list-windows":
            return "@1\t0\teditor\t1\t2\n@2\t1\tlogs\t0\t1"
        if args[1] == "list-panes":
            return (
                "@1\t%1\t0\t1\t100\tvim\t/workspace\tpage.tsx\n"
                "@1\t%2\t1\t0\t101\tzsh\t/workspace\tshell\n"
                "@2\t%3\t0\t1\t200\ttail\t/var/log\tserver.log"
            )
        return ""

    monkeypatch.setattr("tmux_dashboard.collectors._run_command", fake_run)
    monkeypatch.setattr(
        "tmux_dashboard.collectors._ps_details",
        lambda _pid: (_ for _ in ()).throw(AssertionError("_ps_details should not be called")),
    )

    result = collect_session_windows("dev")
    assert result is not None
    assert result["session"] == "dev"
    assert len(result["windows"]) == 2
    assert result["windows"][0]["id"] == "@1"
    assert result["windows"][0]["active"] is True
    assert len(result["windows"][0]["panes"]) == 2
    assert result["windows"][0]["panes"][0]["id"] == "%1"
    assert result["windows"][0]["panes"][0]["process"] == {}
    assert result["windows"][1]["id"] == "@2"
    assert result["windows"][1]["panes"][0]["id"] == "%3"
    assert commands[0][:4] == ["tmux", "list-windows", "-t", "=dev"]
    assert commands[1][:5] == ["tmux", "list-panes", "-s", "-t", "=dev"]


def test_collect_session_windows_returns_none_when_missing_or_blank(monkeypatch):
    monkeypatch.setattr("tmux_dashboard.collectors.shutil.which", lambda _name: "/usr/bin/tmux")
    monkeypatch.setattr("tmux_dashboard.collectors._run_command", lambda _args: "")

    assert collect_session_windows("") is None
    assert collect_session_windows("   ") is None
    assert collect_session_windows("missing") is None


def test_collect_tmux_state_batches_ps_lookup_into_single_call(monkeypatch):
    commands = []

    monkeypatch.setattr("tmux_dashboard.collectors.shutil.which", lambda _name: "/usr/bin/tmux")

    def fake_run(args):
        commands.append(args)
        if args[:2] == ["tmux", "list-sessions"]:
            return "$1\tdev\t1\t1"
        if args[:2] == ["tmux", "list-windows"]:
            return "dev\t@1\t0\tmain\t1\t5"
        if args[:2] == ["tmux", "list-panes"]:
            return "\n".join(
                [
                    "dev\t@1\t%1\t0\t1\t101\tpython\t/work\tapi",
                    "dev\t@1\t%2\t1\t0\t202\tzsh\t/work\tshell",
                    "dev\t@1\t%3\t2\t0\t101\tpython\t/work\tdup-pid",
                    "dev\t@1\t%4\t3\t0\t0\t\t/work\tzero-pid",
                    "dev\t@1\t%5\t4\t0\t\t\t/work\tempty-pid",
                    "dev\t@1\t%6\t5\t0\t999\tdefunct\t/work\texited-pid",
                ]
            )
        if args[0] == "ps":
            return "\n".join(
                [
                    "  101    10 alice 01:23 python app.py token=secret123",
                    "  202    10 bob   00:05 -zsh",
                ]
            )
        return ""

    monkeypatch.setattr("tmux_dashboard.collectors._run_command", fake_run)

    state = collect_tmux_state()
    assert state["available"] is True
    assert state["running"] is True

    ps_calls = [cmd for cmd in commands if cmd[0] == "ps"]
    assert len(ps_calls) == 1
    assert ps_calls[0] == ["ps", "-p", "101,202,999", "-o", "pid=,ppid=,user=,etime=,command="]

    panes = state["sessions"][0]["windows"][0]["panes"]
    assert len(panes) == 6
    assert panes[0]["process"] == {
        "pid": "101",
        "ppid": "10",
        "user": "alice",
        "elapsed": "01:23",
        "command": "python app.py token=[REDACTED]",
    }
    assert panes[1]["process"] == {
        "pid": "202",
        "ppid": "10",
        "user": "bob",
        "elapsed": "00:05",
        "command": "-zsh",
    }
    assert panes[2]["process"] == panes[0]["process"]
    assert panes[2]["process"] is not panes[0]["process"]
    assert panes[3]["process"] == {}
    assert panes[4]["process"] == {}
    assert panes[5]["process"] == {}


def test_collect_tmux_state_skips_ps_when_no_valid_pids(monkeypatch):
    commands = []

    monkeypatch.setattr("tmux_dashboard.collectors.shutil.which", lambda _name: "/usr/bin/tmux")

    def fake_run(args):
        commands.append(args)
        if args[:2] == ["tmux", "list-sessions"]:
            return "$1\tdev\t1\t1"
        if args[:2] == ["tmux", "list-windows"]:
            return "dev\t@1\t0\tmain\t1\t2"
        if args[:2] == ["tmux", "list-panes"]:
            return "\n".join(
                [
                    "dev\t@1\t%1\t0\t1\t0\tzsh\t/work\tzero",
                    "dev\t@1\t%2\t1\t0\t\tzsh\t/work\tempty",
                    "dev\t@1\t%3\t2\t0\tnot-a-pid\tzsh\t/work\tinvalid",
                ]
            )
        return ""

    monkeypatch.setattr("tmux_dashboard.collectors._run_command", fake_run)

    state = collect_tmux_state()
    assert state["running"] is True
    assert all(cmd[0] != "ps" for cmd in commands)
    panes = state["sessions"][0]["windows"][0]["panes"]
    assert [pane["process"] for pane in panes] == [{}, {}, {}]


def test_collect_tmux_state_reads_isolated_server_and_enriches_ps_on_real_tmux(isolated_tmux, tmp_path):
    # Before starting a session on the isolated socket, no default server may leak through.
    empty_state = collect_tmux_state()
    assert empty_state == {
        "available": True,
        "running": False,
        "sessions": [],
        "error": "no running tmux server",
    }

    beta_dir = tmp_path.resolve()
    beta_created = isolated_tmux(
        [
            "new-session",
            "-d",
            "-s",
            "beta",
            "-n",
            "main",
            "-c",
            str(beta_dir),
            "-P",
            "-F",
            "#{pane_id}",
        ]
    )
    assert beta_created["ok"] is True, beta_created
    beta_pane_id = str(beta_created["stdout"])

    alpha_created = isolated_tmux(
        [
            "new-session",
            "-d",
            "-s",
            "alpha",
            "-n",
            "editor",
            "-P",
            "-F",
            "#{window_id}\t#{pane_id}",
        ]
    )
    assert alpha_created["ok"] is True, alpha_created
    alpha_win1, alpha_pane1 = str(alpha_created["stdout"]).split("\t")

    alpha_split = isolated_tmux(["split-window", "-t", "=alpha:", "-P", "-F", "#{pane_id}"])
    assert alpha_split["ok"] is True, alpha_split
    alpha_pane2 = str(alpha_split["stdout"])

    alpha_second_win = isolated_tmux(
        [
            "new-window",
            "-t",
            "=alpha:",
            "-n",
            "logs",
            "-P",
            "-F",
            "#{window_id}\t#{pane_id}",
        ]
    )
    assert alpha_second_win["ok"] is True, alpha_second_win
    alpha_win2, alpha_pane3 = str(alpha_second_win["stdout"]).split("\t")

    state = collect_tmux_state()

    assert state["available"] is True
    assert state["running"] is True
    assert state["error"] == ""
    assert [session["name"] for session in state["sessions"]] == ["alpha", "beta"]

    alpha_session, beta_session = state["sessions"]
    assert alpha_session["window_count"] == 2
    assert alpha_session["attached"] is False
    assert [window["id"] for window in alpha_session["windows"]] == [alpha_win1, alpha_win2]
    assert [window["name"] for window in alpha_session["windows"]] == ["editor", "logs"]
    assert [window["pane_count"] for window in alpha_session["windows"]] == [2, 1]
    assert [pane["id"] for pane in alpha_session["windows"][0]["panes"]] == [alpha_pane1, alpha_pane2]
    assert [pane["id"] for pane in alpha_session["windows"][1]["panes"]] == [alpha_pane3]

    assert beta_session["window_count"] == 1
    assert beta_session["attached"] is False
    assert len(beta_session["windows"]) == 1
    assert beta_session["windows"][0]["name"] == "main"
    beta_pane = beta_session["windows"][0]["panes"][0]
    assert beta_pane["id"] == beta_pane_id
    assert Path(str(beta_pane["current_path"])).resolve() == beta_dir

    all_panes = [
        pane
        for session in state["sessions"]
        for window in session["windows"]
        for pane in window["panes"]
    ]
    assert len(all_panes) == 4
    for pane in all_panes:
        assert str(pane["pid"]).isdigit()
        assert pane["process"]["pid"] == pane["pid"]
        assert pane["process"]["user"] != ""
        assert pane["process"]["command"] != ""


def test_collect_session_windows_reads_exact_session_without_ps_on_real_tmux(isolated_tmux):
    created = isolated_tmux(
        [
            "new-session",
            "-d",
            "-s",
            "dev",
            "-n",
            "editor",
            "-P",
            "-F",
            "#{window_id}\t#{pane_id}",
        ]
    )
    assert created["ok"] is True, created
    win1, pane1 = str(created["stdout"]).split("\t")

    split = isolated_tmux(["split-window", "-t", "=dev:", "-P", "-F", "#{pane_id}"])
    assert split["ok"] is True, split
    pane2 = str(split["stdout"])

    second_win = isolated_tmux(
        [
            "new-window",
            "-t",
            "=dev:",
            "-n",
            "logs",
            "-P",
            "-F",
            "#{window_id}\t#{pane_id}",
        ]
    )
    assert second_win["ok"] is True, second_win
    win2, pane3 = str(second_win["stdout"]).split("\t")

    # A prefix-similar session must not match exact session lookup (=dev).
    assert isolated_tmux(["new-session", "-d", "-s", "dev-other", "-n", "ignored"])["ok"] is True

    result = collect_session_windows("dev")

    assert result is not None
    assert result["session"] == "dev"
    assert [window["id"] for window in result["windows"]] == [win1, win2]
    assert [window["name"] for window in result["windows"]] == ["editor", "logs"]
    assert [window["active"] for window in result["windows"]] == [False, True]
    assert [window["pane_count"] for window in result["windows"]] == [2, 1]
    assert [pane["id"] for pane in result["windows"][0]["panes"]] == [pane1, pane2]
    assert [pane["id"] for pane in result["windows"][1]["panes"]] == [pane3]
    for window in result["windows"]:
        for pane in window["panes"]:
            assert pane["process"] == {}

    assert collect_session_windows("missing-session") is None


def test_collect_pane_detail_reads_wrapped_and_full_lines_on_real_tmux(isolated_tmux):
    created = isolated_tmux(
        [
            "new-session",
            "-d",
            "-s",
            "detail",
            "-n",
            "inspect",
            "-x",
            "20",
            "-y",
            "10",
            "-P",
            "-F",
            "#{window_id}\t#{pane_id}",
            "sh -c 'printf \"0123456789abcdefghijWRAP\\n01234567890123456789\\nDONE\\n\"; cat'",
        ]
    )
    assert created["ok"] is True, created
    win_id, pane_id = str(created["stdout"]).split("\t")

    detail = None

    def has_done_line() -> bool:
        nonlocal detail
        detail = collect_pane_detail(pane_id)
        return detail is not None and "DONE\n" in str(detail.get("output", ""))

    _wait_until(has_done_line, "wrapped pane output to appear")
    assert detail is not None
    assert detail["session"] == {"name": "detail", "attached": False}
    assert detail["window"]["id"] == win_id
    assert detail["window"]["name"] == "inspect"
    assert detail["window"]["active"] is True
    assert detail["pane"]["id"] == pane_id
    assert str(detail["pane"]["pid"]).isdigit()
    assert detail["pane"]["process"]["pid"] == detail["pane"]["pid"]
    assert detail["output"] == "0123456789abcdefghij\nWRAP\n01234567890123456789\nDONE\n"
    assert "output_ansi" not in detail
    assert detail["output_soft_wraps"] == [0]
    assert detail["output_full_lines"] == [2]


def test_collect_pane_detail_reads_second_pane_without_snapshot_on_real_tmux(isolated_tmux, monkeypatch):
    created = isolated_tmux(["new-session", "-d", "-s", "split", "-P", "-F", "#{pane_id}"])
    assert created["ok"] is True, created
    split = isolated_tmux(["split-window", "-t", "=split:", "-P", "-F", "#{pane_id}\t#{pane_index}\t#{pane_pid}"])
    assert split["ok"] is True, split
    pane_id, pane_index, pane_pid = str(split["stdout"]).split("\t")
    monkeypatch.setattr(
        "tmux_dashboard.collectors.collect_tmux_state",
        lambda: pytest.fail("full snapshot should not be collected"),
    )

    detail = collect_pane_detail(pane_id)

    assert detail is not None
    assert detail["session"]["name"] == "split"
    assert detail["pane"]["id"] == pane_id
    assert detail["pane"]["index"] == int(pane_index)
    assert detail["pane"]["pid"] == pane_pid
    assert detail["pane"]["process"]["pid"] == pane_pid


def test_capture_pane_output_includes_over_200_history_lines(isolated_tmux: Callable) -> None:
    created = isolated_tmux([
        "new-session", "-d", "-y", "10", "-P", "-F", "#{pane_id}",
        "sh -c 'seq 1 350; echo DONE; cat'",
    ])
    assert created["ok"] is True, created
    pane = str(created["stdout"])
    _wait_until(lambda: "DONE" in _capture_pane_output(pane).text, "history to fill")
    assert _capture_pane_output(pane, color=True).text.splitlines() == [
        *map(str, range(1, 351)), "DONE",
    ]


def test_collect_pane_detail_captures_ansi_and_missing_pane_on_real_tmux(isolated_tmux):
    created = isolated_tmux(
        [
            "new-session",
            "-d",
            "-s",
            "color",
            "-x",
            "40",
            "-y",
            "10",
            "-P",
            "-F",
            "#{pane_id}",
            "sh -c 'printf \"\\033[31mRED\\033[0m\\nDONE\\n\"; cat'",
        ]
    )
    assert created["ok"] is True, created
    pane_id = str(created["stdout"])

    detail = None

    def has_ansi_output() -> bool:
        nonlocal detail
        detail = collect_pane_detail(pane_id)
        return detail is not None and "DONE\n" in str(detail.get("output_ansi", ""))

    _wait_until(has_ansi_output, "ANSI pane output to appear")
    assert detail is not None
    assert "output" not in detail
    assert "\x1b[31m" in str(detail["output_ansi"])
    assert "RED" in str(detail["output_ansi"])
    assert collect_pane_detail("%999999") is None
