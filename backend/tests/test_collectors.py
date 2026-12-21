from tmux_dashboard.collectors import _mask_sensitive_text, collect_pane_detail, collect_session_windows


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
        "session": {}, "window": {}, "pane": {}, "output": "hello\n", "output_ansi": colored,
    }
    assert commands[-1][-1] == "-e"

    monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR", "0")
    commands.clear()
    assert collect_pane_detail("%42") == {
        "session": {}, "window": {}, "pane": {}, "output": "hello\n",
    }
    assert len(commands) == 1
    assert "-e" not in commands[0]

    monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR", "1")
    colored = "hello\n"
    assert collect_pane_detail("%42") == {
        "session": {}, "window": {}, "pane": {}, "output": "hello\n",
    }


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
