from __future__ import annotations

import os
import secrets
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Set


DEFAULT_ACTIONS = {
    "send_keys",
    "select_pane",
    "select_window",
    "switch_client",
    "kill_pane",
    "kill_window",
    "kill_session",
    "new_window",
    "split_window",
    "create_dashboard_pane",
}

DASHBOARD_SESSION_NAME = "tmux-dashboard"
DEFAULT_DASHBOARD_SESSION_WIDTH = 70
DEFAULT_DASHBOARD_SESSION_HEIGHT = 200
DEFAULT_DASHBOARD_SESSION_MAX_PANES = 6
MIN_DASHBOARD_SESSION_WIDTH = 20
MIN_DASHBOARD_SESSION_HEIGHT = 10
MIN_DASHBOARD_SESSION_MAX_PANES = 1


PaneColorMode = Literal["plain", "standard", "alacritty"]


@dataclass(frozen=True)
class DashboardSessionConfig:
    width: int = DEFAULT_DASHBOARD_SESSION_WIDTH
    height: int = DEFAULT_DASHBOARD_SESSION_HEIGHT
    max_panes: int = DEFAULT_DASHBOARD_SESSION_MAX_PANES


@dataclass(frozen=True)
class AppConfig:
    dashboard_session: DashboardSessionConfig
    pane_output_color_mode: PaneColorMode
    alacritty_config_path: Path
    notify_history_path: Path
    allowed_actions: Set[str]
    auth_user: str
    auth_password: str
    auth_secret: str
    auth_token_ttl_sec: int
    auth_require_secret_in_prod: bool
    debug: bool
    cors_origins: Set[str]
    login_attempt_limit: int
    login_window_sec: int
    login_lock_sec: int


def _backend_root() -> str:
    return os.path.dirname(os.path.dirname(__file__))


def _parse_bool(value: str, default: bool = False) -> bool:
    raw = value.strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "on"}


def _parse_int(env_key: str, default: int, minimum: int) -> int:
    raw = os.getenv(env_key, "").strip()
    if not raw:
        return default
    try:
        parsed = int(raw)
    except ValueError:
        return default
    return max(parsed, minimum)


def _load_color_mode() -> PaneColorMode:
    mode = os.getenv("DASHBOARD_PANE_OUTPUT_COLOR_MODE", "").strip().lower()
    if mode in ("plain", "standard", "alacritty"):
        return mode
    legacy_color = _parse_bool(os.getenv("DASHBOARD_PANE_OUTPUT_COLOR", ""), default=True)
    return "standard" if legacy_color else "plain"


def _load_alacritty_path() -> Path:
    path = os.getenv("DASHBOARD_ALACRITTY_CONFIG", "").strip()
    if path:
        return Path(path)
    config_root = os.getenv("XDG_CONFIG_HOME") or "~/.config"
    return Path(config_root) / "alacritty" / "alacritty.toml"


def _load_notify_history_path() -> Path:
    # Matches the default state-directory precedence of core-toolkit-for-claude's notify-slack.sh.
    path = os.getenv("DASHBOARD_NOTIFY_HISTORY_PATH", "").strip()
    if path:
        return Path(path)
    state_home = os.getenv("CLAUDE_CODE_KIT_STATE_HOME", "").strip()
    if state_home:
        return Path(state_home) / "notify-history" / "history.jsonl"
    xdg_state_home = os.getenv("XDG_STATE_HOME", "").strip()
    if xdg_state_home:
        return Path(xdg_state_home) / "claude-code-kit" / "notify-history" / "history.jsonl"
    return Path("~/.local/state/claude-code-kit/notify-history/history.jsonl")


def _load_env_file() -> None:
    env_file = os.getenv("DASHBOARD_ENV_FILE", "").strip()
    if not env_file:
        env_name = os.getenv("DASHBOARD_ENV", "dev").strip().lower()
        file_name = ".env.prod" if env_name == "prod" else ".env.dev"
        env_file = os.path.join(_backend_root(), file_name)

    if not os.path.exists(env_file):
        return

    with open(env_file, encoding="utf-8") as f:
        for line in f:
            raw = line.strip()
            if not raw or raw.startswith("#") or "=" not in raw:
                continue
            key, value = raw.split("=", 1)
            key = key.strip()
            value = value.strip()
            if (value.startswith('"') and value.endswith('"')) or (value.startswith("'") and value.endswith("'")):
                value = value[1:-1]
            if key:
                os.environ.setdefault(key, value)


def load_config() -> AppConfig:
    _load_env_file()
    env_name = os.getenv("DASHBOARD_ENV", "dev").strip().lower()

    raw = os.getenv("DASHBOARD_ALLOWED_ACTIONS", "all").strip()
    if not raw or raw.lower() == "all":
        allowed = set(DEFAULT_ACTIONS)
    else:
        allowed = {item.strip() for item in raw.split(",") if item.strip()}

    auth_user = os.getenv("DASHBOARD_AUTH_USER", "").strip()
    auth_password = os.getenv("DASHBOARD_AUTH_PASSWORD", "").strip()
    if not auth_user or not auth_password:
        raise ValueError("DASHBOARD_AUTH_USER and DASHBOARD_AUTH_PASSWORD must be set")
    auth_secret = os.getenv("DASHBOARD_AUTH_SECRET", "").strip()
    auth_require_secret_in_prod = _parse_bool(os.getenv("DASHBOARD_AUTH_REQUIRE_SECRET_IN_PROD", "1"), default=True)
    if not auth_secret:
        if env_name == "prod" and auth_require_secret_in_prod:
            raise ValueError("DASHBOARD_AUTH_SECRET must be set in production")
        # Generate a strong per-process secret when env is not supplied.
        auth_secret = secrets.token_urlsafe(48)

    debug = _parse_bool(os.getenv("DASHBOARD_DEBUG", ""), default=False)
    cors_raw = os.getenv("DASHBOARD_CORS_ORIGINS", "").strip()
    if cors_raw:
        cors_origins = {item.strip() for item in cors_raw.split(",") if item.strip()}
    else:
        cors_origins = set()

    return AppConfig(
        pane_output_color_mode=_load_color_mode(),
        alacritty_config_path=_load_alacritty_path(),
        notify_history_path=_load_notify_history_path(),
        dashboard_session=DashboardSessionConfig(
            width=_parse_int(
                "DASHBOARD_SESSION_WIDTH", DEFAULT_DASHBOARD_SESSION_WIDTH, MIN_DASHBOARD_SESSION_WIDTH,
            ),
            height=_parse_int(
                "DASHBOARD_SESSION_HEIGHT", DEFAULT_DASHBOARD_SESSION_HEIGHT, MIN_DASHBOARD_SESSION_HEIGHT,
            ),
            max_panes=_parse_int(
                "DASHBOARD_SESSION_MAX_PANES", DEFAULT_DASHBOARD_SESSION_MAX_PANES, MIN_DASHBOARD_SESSION_MAX_PANES,
            ),
        ),
        allowed_actions=allowed,
        auth_user=auth_user,
        auth_password=auth_password,
        auth_secret=auth_secret,
        auth_token_ttl_sec=_parse_int("DASHBOARD_AUTH_TOKEN_TTL_SEC", 86400, 60),
        auth_require_secret_in_prod=auth_require_secret_in_prod,
        debug=debug,
        cors_origins=cors_origins,
        login_attempt_limit=_parse_int("DASHBOARD_LOGIN_ATTEMPT_LIMIT", 5, 1),
        login_window_sec=_parse_int("DASHBOARD_LOGIN_WINDOW_SEC", 600, 60),
        login_lock_sec=_parse_int("DASHBOARD_LOGIN_LOCK_SEC", 900, 60),
    )
