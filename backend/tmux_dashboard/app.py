from __future__ import annotations

from functools import partial

from flask import Flask

from .actions import execute_action
from .agents import collect_agent_panes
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
        execute_action_fn=partial(execute_action, session=cfg.dashboard_session),
        collect_tmux_state_fn=collect_tmux_state,
        collect_network_state_fn=collect_network_state,
        collect_pane_detail_fn=partial(
            collect_pane_detail,
            color_mode=cfg.pane_output_color_mode,
            alacritty_config_path=cfg.alacritty_config_path,
        ),
        collect_session_windows_fn=collect_session_windows,
        collect_agent_panes_fn=partial(
            collect_agent_panes,
            history_path=cfg.notify_history_path,
        ),
        list_directories_fn=list_directories,
    )
    return app


app = create_app()
