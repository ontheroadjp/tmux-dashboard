from __future__ import annotations

import os
import subprocess
from typing import Callable, Dict, List

from .config import DASHBOARD_SESSION_NAME, DashboardSessionConfig

TMUX_COMMAND_TIMEOUT_SEC = 5
PANE_LIMIT_EXCEEDED_CODE = "PANE_LIMIT_EXCEEDED"


def _run_tmux(args: List[str]) -> Dict[str, object]:
    try:
        completed = subprocess.run(
            ["tmux", *args],
            check=False,
            capture_output=True,
            text=True,
            timeout=TMUX_COMMAND_TIMEOUT_SEC,
        )
    except subprocess.TimeoutExpired as e:
        return {
            "ok": False,
            "stdout": (e.stdout or "").strip(),
            "stderr": (e.stderr or "tmux command timed out").strip(),
            "returncode": 124,
            "code": "TMUX_ACTION_TIMEOUT",
        }
    if completed.returncode != 0:
        return {
            "ok": False,
            "stdout": completed.stdout.strip(),
            "stderr": completed.stderr.strip(),
            "returncode": completed.returncode,
            "code": "TMUX_ACTION_FAILED",
        }

    return {
        "ok": True,
        "stdout": completed.stdout.strip(),
        "stderr": completed.stderr.strip(),
        "returncode": 0,
    }


def _required_text(payload: Dict[str, object], key: str) -> str:
    value = str(payload.get(key, "")).strip()
    return value


def _escape_tmux_trailing_semicolon(value: str) -> str:
    # tmux's argv parser treats a trailing ';' (including standalone ';') as a
    # command separator unless escaped as '\;' (#140).
    if value.endswith(";"):
        return f"{value[:-1]}\\;"
    return value


def _action_send_keys(payload: Dict[str, object]) -> Dict[str, object]:
    target = _required_text(payload, "target_pane")
    keys = payload.get("keys", "")
    if not target:
        return {"ok": False, "error": "target_pane is required"}

    if isinstance(keys, list):
        key_args = [str(item) for item in keys]
    else:
        key_args = [str(keys)]

    # While a pane is in copy mode, send-keys feeds the mode instead of the program and still
    # exits with 0, so the loss is invisible. 'copy-mode -q' does nothing outside a mode. Both
    # commands share one tmux call so that a failed exit also cancels the send (#165).
    exit_mode_args = ["copy-mode", "-q", "-t", target, ";"]

    # Literal mode is expressed as ["-l", "<text>"] from frontend.
    # Place '--' before the literal payload so strings starting with '-' are not
    # parsed as tmux flags, and escape trailing ';' (#140).
    if key_args and key_args[0] == "-l":
        literal_text = key_args[1] if len(key_args) > 1 else ""
        return _run_tmux(
            [
                *exit_mode_args,
                "send-keys",
                "-l",
                "-t",
                target,
                "--",
                _escape_tmux_trailing_semicolon(literal_text),
            ]
        )

    escaped_keys = [_escape_tmux_trailing_semicolon(item) for item in key_args]
    return _run_tmux([*exit_mode_args, "send-keys", "-t", target, *escaped_keys])


def _make_single_target_action(
    tmux_command: str, target_key: str,
) -> Callable[[Dict[str, object]], Dict[str, object]]:
    def run(payload: Dict[str, object]) -> Dict[str, object]:
        target = _required_text(payload, target_key)
        if not target:
            return {"ok": False, "error": f"{target_key} is required"}
        return _run_tmux([tmux_command, "-t", target])

    return run


def _action_new_window(payload: Dict[str, object]) -> Dict[str, object]:
    args = ["new-window"]
    target_session = _required_text(payload, "target_session")
    window_name = _required_text(payload, "window_name")
    command = _required_text(payload, "command")
    if target_session:
        args.extend(["-t", target_session])
    if window_name:
        args.extend(["-n", window_name])
    if command:
        args.append(command)
    return _run_tmux(args)


def _action_split_window(payload: Dict[str, object]) -> Dict[str, object]:
    args = ["split-window"]
    target_pane = _required_text(payload, "target_pane")
    direction = _required_text(payload, "direction") or "vertical"
    percentage = _required_text(payload, "percentage")
    command = _required_text(payload, "command")

    if direction == "horizontal":
        args.append("-h")
    else:
        args.append("-v")

    if target_pane:
        args.extend(["-t", target_pane])
    if percentage:
        args.extend(["-p", percentage])
    if command:
        args.append(command)

    return _run_tmux(args)


def _first_nonempty_line(value: object) -> str:
    for line in str(value or "").splitlines():
        stripped = line.strip()
        if stripped:
            return stripped
    return ""


def _action_create_dashboard_pane(session: DashboardSessionConfig) -> Dict[str, object]:
    home_dir = os.path.expanduser("~")
    # split-window and select-layout reject an exact-match name without the trailing colon (#135).
    target_session = f"={DASHBOARD_SESSION_NAME}:"

    has_result = _run_tmux(["has-session", "-t", target_session])
    if has_result.get("code") == "TMUX_ACTION_TIMEOUT":
        return has_result

    if not has_result.get("ok"):
        created = _run_tmux(
            [
                "new-session",
                "-d",
                "-s",
                DASHBOARD_SESSION_NAME,
                "-x",
                str(session.width),
                "-y",
                str(session.height),
                "-c",
                home_dir,
                "-P",
                "-F",
                "#{pane_id}",
            ]
        )
        if not created.get("ok"):
            return created
        pane_id = _first_nonempty_line(created.get("stdout", ""))
        if not pane_id:
            return {
                "ok": False,
                "code": "TMUX_ACTION_FAILED",
                "error": "failed to determine created pane id",
            }
        return {"ok": True, "pane_id": pane_id, "session": DASHBOARD_SESSION_NAME}

    panes_result = _run_tmux(["list-panes", "-t", target_session, "-F", "#{pane_id}"])
    if not panes_result.get("ok"):
        return panes_result

    pane_ids = [
        line.strip()
        for line in str(panes_result.get("stdout", "")).splitlines()
        if line.strip()
    ]
    if len(pane_ids) >= session.max_panes:
        return {
            "ok": False,
            "code": PANE_LIMIT_EXCEEDED_CODE,
            "error": "pane limit exceeded",
        }

    created = _run_tmux(
        [
            "split-window",
            "-v",
            "-t",
            target_session,
            "-c",
            home_dir,
            "-P",
            "-F",
            "#{pane_id}",
        ]
    )
    if not created.get("ok"):
        return created

    pane_id = _first_nonempty_line(created.get("stdout", ""))
    if not pane_id:
        return {
            "ok": False,
            "code": "TMUX_ACTION_FAILED",
            "error": "failed to determine created pane id",
        }

    layout_result = _run_tmux(["select-layout", "-t", target_session, "even-vertical"])
    if not layout_result.get("ok"):
        return layout_result

    return {"ok": True, "pane_id": pane_id, "session": DASHBOARD_SESSION_NAME}


ACTION_HANDLERS: Dict[str, Callable[[Dict[str, object]], Dict[str, object]]] = {
    "send_keys": _action_send_keys,
    "select_pane": _make_single_target_action("select-pane", "target_pane"),
    "select_window": _make_single_target_action("select-window", "target_window"),
    "switch_client": _make_single_target_action("switch-client", "target_session"),
    "kill_pane": _make_single_target_action("kill-pane", "target_pane"),
    "kill_window": _make_single_target_action("kill-window", "target_window"),
    "kill_session": _make_single_target_action("kill-session", "target_session"),
    "new_window": _action_new_window,
    "split_window": _action_split_window,
}


def execute_action(
    action: str, payload: Dict[str, object], *, session: DashboardSessionConfig = DashboardSessionConfig(),
) -> Dict[str, object]:
    if action == "create_dashboard_pane":
        return _action_create_dashboard_pane(session)
    handler = ACTION_HANDLERS.get(action)
    if handler is None:
        return {"ok": False, "error": f"unsupported action: {action}"}
    return handler(payload)
