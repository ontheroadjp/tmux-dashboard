from __future__ import annotations

from flask import Flask

from .actions import execute_action
from .auth import AuthService
from .collectors import (
    collect_network_state,
    collect_pane_detail,
    collect_session_windows,
    collect_tmux_state,
)
from .config import load_config
from .directories import list_directories
from .routes import register_routes


def create_app() -> Flask:
    app = Flask(__name__)
    cfg = load_config()
    auth = AuthService(cfg)
    app.config["DASHBOARD_DEBUG"] = cfg.debug
    register_routes(
        app,
        cfg,
        auth,
        execute_action_fn=execute_action,
        collect_tmux_state_fn=collect_tmux_state,
        collect_network_state_fn=collect_network_state,
        collect_pane_detail_fn=collect_pane_detail,
        collect_session_windows_fn=collect_session_windows,
        list_directories_fn=list_directories,
    )
    return app


app = create_app()
