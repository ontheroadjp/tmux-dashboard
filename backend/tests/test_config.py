from pathlib import Path

import pytest

from tmux_dashboard.config import load_config


@pytest.fixture(autouse=True)
def isolated_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("DASHBOARD_ENV_FILE", str(tmp_path / "missing.env"))


@pytest.mark.parametrize("raw,expected", [
    (None, (86400, 5, 600, 900, 70, 200, 6)),
    ("", (86400, 5, 600, 900, 70, 200, 6)),
    ("bad", (86400, 5, 600, 900, 70, 200, 6)),
    ("0", (60, 1, 60, 60, 20, 10, 1)),
    (" 123 ", (123, 123, 123, 123, 123, 123, 123)),
])
def test_integer_settings(monkeypatch: pytest.MonkeyPatch, raw: str | None, expected: tuple[int, ...]) -> None:
    for key in (
        "AUTH_TOKEN_TTL_SEC", "LOGIN_ATTEMPT_LIMIT", "LOGIN_WINDOW_SEC", "LOGIN_LOCK_SEC",
        "SESSION_WIDTH", "SESSION_HEIGHT", "SESSION_MAX_PANES",
    ):
        if raw is None:
            monkeypatch.delenv("DASHBOARD_" + key, raising=False)
        else:
            monkeypatch.setenv("DASHBOARD_" + key, raw)
    cfg = load_config()
    session = cfg.dashboard_session
    assert (
        cfg.auth_token_ttl_sec, cfg.login_attempt_limit, cfg.login_window_sec, cfg.login_lock_sec,
        session.width, session.height, session.max_panes,
    ) == expected


def test_pane_color_mode_precedence_and_legacy_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DASHBOARD_PANE_OUTPUT_COLOR_MODE", raising=False)
    monkeypatch.delenv("DASHBOARD_PANE_OUTPUT_COLOR", raising=False)
    assert load_config().pane_output_color_mode == "standard"
    monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR", "0")
    assert load_config().pane_output_color_mode == "plain"
    monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR_MODE", "unknown")
    assert load_config().pane_output_color_mode == "plain"
    for mode in ("plain", "standard", "alacritty"):
        monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR_MODE", mode)
        assert load_config().pane_output_color_mode == mode


def test_palette_path(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.delenv("DASHBOARD_ALACRITTY_CONFIG", raising=False)
    monkeypatch.delenv("XDG_CONFIG_HOME", raising=False)
    assert load_config().alacritty_config_path == Path("~/.config/alacritty/alacritty.toml")
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    assert load_config().alacritty_config_path == tmp_path / "alacritty/alacritty.toml"
    monkeypatch.setenv("DASHBOARD_ALACRITTY_CONFIG", " custom.toml ")
    assert load_config().alacritty_config_path == Path("custom.toml")


def test_notify_history_path_precedence(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    for key in ("DASHBOARD_NOTIFY_HISTORY_PATH", "CLAUDE_CODE_KIT_STATE_HOME", "XDG_STATE_HOME"):
        monkeypatch.delenv(key, raising=False)

    assert load_config().notify_history_path == Path(
        "~/.local/state/claude-code-kit/notify-history/history.jsonl"
    )

    xdg_state = tmp_path / "xdg-state"
    monkeypatch.setenv("XDG_STATE_HOME", str(xdg_state))
    assert load_config().notify_history_path == xdg_state / "claude-code-kit/notify-history/history.jsonl"

    kit_state = tmp_path / "kit-state"
    monkeypatch.setenv("CLAUDE_CODE_KIT_STATE_HOME", str(kit_state))
    assert load_config().notify_history_path == kit_state / "notify-history/history.jsonl"

    explicit = tmp_path / "custom-history.jsonl"
    monkeypatch.setenv("DASHBOARD_NOTIFY_HISTORY_PATH", f" {explicit} ")
    assert load_config().notify_history_path == explicit
