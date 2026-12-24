import pytest

from tmux_dashboard.collectors import (
    _capture_pane_output,
    _mask_sensitive_text,
    _trim_trailing_blank_lines,
    collect_pane_detail,
    collect_session_windows,
    collect_tmux_state,
)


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
    monkeypatch.setattr("tmux_dashboard.collectors._capture_pane_output", lambda *_args, **_kwargs: "hello\n")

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
    monkeypatch.setattr("tmux_dashboard.collectors._capture_pane_output", lambda *_args, **_kwargs: "ignored")

    assert collect_pane_detail("%404") is None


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
    monkeypatch.delenv("DASHBOARD_PANE_OUTPUT_COLOR", raising=False)
    assert collect_pane_detail("%42") == {
        "session": {}, "window": {}, "pane": {}, "output_ansi": colored,
    }
    assert len(commands) == 1
    assert commands[0][-1] == "-e"

    monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR", "0")
    commands.clear()
    assert collect_pane_detail("%42") == {
        "session": {}, "window": {}, "pane": {}, "output": "hello\n",
    }
    assert len(commands) == 1
    assert "-e" not in commands[0]

    monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR", "1")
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
    monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR_MODE", mode)
    monkeypatch.setenv("DASHBOARD_ALACRITTY_CONFIG", str(tmp_path / "missing.toml"))
    commands = []

    def capture(command, **_kwargs):
        commands.append(command)
        return CompletedProcess(command, 0, "\x1b[31mhello\x1b[39m\n" if "-e" in command else "hello\n")

    monkeypatch.setattr("tmux_dashboard.collectors.subprocess.run", capture)

    detail = collect_pane_detail("%42")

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
    monkeypatch.setattr("tmux_dashboard.collectors._capture_pane_output", lambda *_args, **_kwargs: captured)
    monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR_MODE", "standard")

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
        if "-e" in command:
            stdout = "\x1b[32m[18:20 ~ ]$\x1b[39m\n\x1b[0m\n" + ("\n" * 50)
        else:
            stdout = "[18:20 ~ ]$\n\n" + ("\n" * 50)
        return CompletedProcess(command, 0, stdout)

    monkeypatch.setattr("tmux_dashboard.collectors.subprocess.run", fake_run)

    assert _capture_pane_output("%70") == "[18:20 ~ ]$\n"
    assert _capture_pane_output("%70", color=True) == "\x1b[32m[18:20 ~ ]$\x1b[39m\n"


def test_pane_color_mode_precedence_and_legacy_fallback(monkeypatch):
    from tmux_dashboard.config import pane_output_color_mode

    monkeypatch.delenv("DASHBOARD_PANE_OUTPUT_COLOR_MODE", raising=False)
    monkeypatch.delenv("DASHBOARD_PANE_OUTPUT_COLOR", raising=False)
    assert pane_output_color_mode() == "standard"

    monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR", "0")
    assert pane_output_color_mode() == "plain"
    for mode in ("plain", "standard", "alacritty"):
        monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR_MODE", mode)
        assert pane_output_color_mode() == mode


def test_pane_detail_applies_alacritty_palette_to_unstyled_output(tmp_path, monkeypatch):
    config = tmp_path / "alacritty.toml"
    config.write_text('[colors.primary]\nbackground = "#242C43"\n')
    monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR_MODE", "alacritty")
    monkeypatch.setenv("DASHBOARD_ALACRITTY_CONFIG", str(config))
    monkeypatch.setattr(
        "tmux_dashboard.collectors._collect_pane_meta",
        lambda _pane_id: {"session": {}, "window": {}, "pane": {}},
    )
    monkeypatch.setattr(
        "tmux_dashboard.collectors._capture_pane_output",
        lambda *_args, **_kwargs: "unstyled\n",
    )

    detail = collect_pane_detail("%42")
    assert detail["output"] == "unstyled\n"
    assert "output_ansi" not in detail
    assert detail["output_palette"]["background"] == "#242c43"

    monkeypatch.setenv("DASHBOARD_ALACRITTY_CONFIG", str(tmp_path / "missing.toml"))
    assert "output_palette" not in collect_pane_detail("%42")

    monkeypatch.setenv("DASHBOARD_ALACRITTY_CONFIG", "~tmux-dashboard-test-no-user/alacritty.toml")
    assert "output_palette" not in collect_pane_detail("%42")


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
