from __future__ import annotations

import re
import secrets
import shutil
import subprocess
import unicodedata
from pathlib import Path
from typing import Any, Dict, Iterable, List, NamedTuple

from .alacritty_palette import load_alacritty_palette
from .config import PaneColorMode

COMMAND_TIMEOUT_SEC = 5
PS_OUTPUT_FORMAT = "pid=,ppid=,user=,etime=,command="
SENSITIVE_PATTERNS = [
    (re.compile(r"(?i)(authorization\s*:\s*bearer)\s+([^\s]+)"), r"\1 [REDACTED]"),
    (re.compile(r"(?i)(password|passwd|pwd)\s*([=:])\s*([^\s]+)"), r"\1\2[REDACTED]"),
    (re.compile(r"(?i)(token|secret|api[_-]?key)\s*([=:])\s*([^\s]+)"), r"\1\2[REDACTED]"),
    (re.compile(r"(?i)(bearer)\s+([^\s]+)"), r"\1 [REDACTED]"),
    (re.compile(r"(?:gh[pousr]_|github_pat_|sk-|xox[baprs]-)[A-Za-z0-9_-]{12,}"), "[REDACTED]"),
    (re.compile(r"(?:AKIA|ASIA)[A-Z0-9]{16}"), "[REDACTED]"),
    (re.compile(r"eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+"), "[REDACTED]"),
]
ANSI_CSI_PATTERN = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")
# OSC sequences (e.g. OSC 8 hyperlinks) and the SO/SI charset shifts around line-drawing characters.
NON_CSI_CONTROL_PATTERN = re.compile(r"\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|[\x0e\x0f]")


class PaneCapture(NamedTuple):
    text: str
    # 0-based line numbers. Only positions leave the backend, never the joined text or the width (#131).
    soft_wraps: List[int] = []
    full_lines: List[int] = []


def mask_sensitive_text(text: str) -> str:
    masked = text
    for pattern, replacement in SENSITIVE_PATTERNS:
        masked = pattern.sub(replacement, masked)
    return masked


def _mask_sensitive_text(text: str) -> str:
    return mask_sensitive_text(text)


def is_tmux_available() -> bool:
    return shutil.which("tmux") is not None


def run_tmux_command(args: List[str]) -> str:
    # Kept inside collectors so tests using isolated_tmux patch a single subprocess boundary.
    return _run_command(["tmux", *args])


def _run_command(args: List[str]) -> str:
    try:
        completed = subprocess.run(args, check=False, capture_output=True, text=True, timeout=COMMAND_TIMEOUT_SEC)
    except subprocess.TimeoutExpired:
        return ""
    if completed.returncode != 0:
        return ""
    return completed.stdout.strip()


def _normalize_pid(raw_pid: str) -> str | None:
    pid = raw_pid.strip()
    if not pid or not pid.isascii() or not pid.isdigit():
        return None
    pid_int = int(pid)
    if pid_int <= 0:
        return None
    return str(pid_int)


def _parse_ps_line(line: str) -> tuple[str, Dict[str, str]] | None:
    parts = line.split(None, 4)
    if len(parts) < 5:
        return None
    pid = parts[0]
    return pid, {
        "pid": pid,
        "ppid": parts[1],
        "user": parts[2],
        "elapsed": parts[3],
        "command": _mask_sensitive_text(parts[4]),
    }


def _ps_details_map(pids: Iterable[str]) -> Dict[str, Dict[str, str]]:
    valid_pids: List[str] = []
    seen: set[str] = set()
    for raw_pid in pids:
        normalized = _normalize_pid(raw_pid)
        if normalized is None or normalized in seen:
            continue
        seen.add(normalized)
        valid_pids.append(normalized)

    if not valid_pids:
        return {}

    out = _run_command(["ps", "-p", ",".join(valid_pids), "-o", PS_OUTPUT_FORMAT])
    if not out:
        return {}

    details_by_pid: Dict[str, Dict[str, str]] = {}
    for line in out.splitlines():
        parsed = _parse_ps_line(line)
        if parsed is None:
            continue
        pid, details = parsed
        details_by_pid[pid] = details
    return details_by_pid


def _ps_details(pid: str) -> Dict[str, str]:
    normalized = _normalize_pid(pid)
    if normalized is None:
        return {}
    details = _ps_details_map([normalized]).get(normalized)
    return dict(details) if details is not None else {}


def collect_tmux_state() -> Dict[str, object]:
    if shutil.which("tmux") is None:
        return {
            "available": False,
            "running": False,
            "sessions": [],
            "error": "tmux command not found",
        }

    sessions_raw = _run_command(
        ["tmux", "list-sessions", "-F", "#{session_id}\t#{session_name}\t#{session_windows}\t#{session_attached}"]
    )
    if not sessions_raw:
        return {
            "available": True,
            "running": False,
            "sessions": [],
            "error": "no running tmux server",
        }

    windows_raw = _run_command(
        [
            "tmux",
            "list-windows",
            "-a",
            "-F",
            "#{session_name}\t#{window_id}\t#{window_index}\t#{window_name}\t#{window_active}\t#{window_panes}",
        ]
    )
    panes_raw = _run_command(
        [
            "tmux",
            "list-panes",
            "-a",
            "-F",
            "#{session_name}\t#{window_id}\t#{pane_id}\t#{pane_index}\t#{pane_active}\t#{pane_pid}\t#{pane_current_command}\t#{pane_current_path}\t#{pane_title}",
        ]
    )

    sessions: Dict[str, Dict[str, object]] = {}
    for line in sessions_raw.splitlines():
        parts = line.split("\t")
        if len(parts) != 4:
            continue
        _, name, window_count, attached = parts
        sessions[name] = {
            "name": name,
            "window_count": int(window_count),
            "attached": attached == "1",
            "windows": [],
        }

    windows: Dict[str, Dict[str, object]] = {}
    for line in windows_raw.splitlines():
        parts = line.split("\t")
        if len(parts) != 6:
            continue

        session_name, window_id, window_index, window_name, window_active, pane_count = parts
        window = {
            "id": window_id,
            "index": int(window_index),
            "name": window_name,
            "active": window_active == "1",
            "pane_count": int(pane_count),
            "panes": [],
        }
        windows[window_id] = window
        if session_name in sessions:
            sessions[session_name]["windows"].append(window)

    pending_panes: List[tuple[Dict[str, object], str]] = []
    for line in panes_raw.splitlines():
        parts = line.split("\t")
        if len(parts) != 9:
            continue

        _, window_id, pane_id, pane_index, pane_active, pane_pid, current_cmd, current_path, pane_title = parts
        window = windows.get(window_id)
        if not window:
            continue
        pane: Dict[str, object] = {
            "id": pane_id,
            "index": int(pane_index),
            "active": pane_active == "1",
            "pid": pane_pid,
            "current_command": current_cmd,
            "current_path": current_path,
            "title": pane_title,
            "process": {},
        }
        window["panes"].append(pane)
        pending_panes.append((pane, pane_pid))

    ps_by_pid = _ps_details_map(pane_pid for _, pane_pid in pending_panes)
    for pane, pane_pid in pending_panes:
        normalized_pid = _normalize_pid(pane_pid)
        if normalized_pid is None:
            continue
        details = ps_by_pid.get(normalized_pid)
        if details is not None:
            pane["process"] = dict(details)

    return {
        "available": True,
        "running": True,
        "sessions": sorted(sessions.values(), key=lambda item: item["name"]),
        "error": "",
    }


def collect_session_windows(session_name: str) -> Dict[str, object] | None:
    session_name = session_name.strip()
    if not session_name or shutil.which("tmux") is None:
        return None

    target = f"={session_name}"
    windows_raw = _run_command(
        [
            "tmux",
            "list-windows",
            "-t",
            target,
            "-F",
            "#{window_id}\t#{window_index}\t#{window_name}\t#{window_active}\t#{window_panes}",
        ]
    )
    if not windows_raw:
        return None

    panes_raw = _run_command(
        [
            "tmux",
            "list-panes",
            "-s",
            "-t",
            target,
            "-F",
            "#{window_id}\t#{pane_id}\t#{pane_index}\t#{pane_active}\t#{pane_pid}\t#{pane_current_command}\t#{pane_current_path}\t#{pane_title}",
        ]
    )

    windows_list: List[Dict[str, object]] = []
    windows_by_id: Dict[str, Dict[str, object]] = {}
    for line in windows_raw.splitlines():
        parts = line.split("\t")
        if len(parts) != 5:
            continue
        window_id, window_index, window_name, window_active, pane_count = parts
        window: Dict[str, object] = {
            "id": window_id,
            "index": int(window_index),
            "name": window_name,
            "active": window_active == "1",
            "pane_count": int(pane_count),
            "panes": [],
        }
        windows_by_id[window_id] = window
        windows_list.append(window)

    if not windows_list:
        return None

    for line in panes_raw.splitlines():
        parts = line.split("\t")
        if len(parts) != 8:
            continue
        window_id, pane_id, pane_index, pane_active, pane_pid, current_cmd, current_path, pane_title = parts
        window = windows_by_id.get(window_id)
        if window is None:
            continue
        panes = window["panes"]
        if isinstance(panes, list):
            panes.append(
                {
                    "id": pane_id,
                    "index": int(pane_index),
                    "active": pane_active == "1",
                    "pid": pane_pid,
                    "current_command": current_cmd,
                    "current_path": current_path,
                    "title": pane_title,
                    "process": {},
                }
            )

    return {
        "session": session_name,
        "windows": windows_list,
    }


def collect_network_state() -> Dict[str, object]:
    listening: List[Dict[str, str]] = []
    ssh_connections: List[Dict[str, str]] = []
    ssh_tunnels: List[Dict[str, object]] = []

    lsof_output = _run_command(["lsof", "-nP", "-iTCP", "-sTCP:LISTEN"])
    for idx, line in enumerate(lsof_output.splitlines()):
        if idx == 0:
            continue
        parts = line.split()
        if len(parts) < 9:
            continue
        listening.append(
            {
                "command": parts[0],
                "pid": parts[1],
                "user": parts[2],
                "address": parts[8],
            }
        )

    ps_output = _run_command(["ps", "-axo", "pid=,ppid=,user=,command="])
    for line in ps_output.splitlines():
        parts = line.split(None, 3)
        if len(parts) != 4:
            continue

        pid, ppid, user, command = parts
        if "ssh" not in command:
            continue

        masked_command = _mask_sensitive_text(command)
        record = {"pid": pid, "ppid": ppid, "user": user, "command": masked_command}
        ssh_connections.append(record)

        has_tunnel = any(flag in command for flag in (" -L ", " -R ", " -D ", " -W "))
        if has_tunnel:
            ssh_tunnels.append(
                {
                    "pid": pid,
                    "user": user,
                    "command": masked_command,
                    "kind": "tunnel",
                }
            )

    return {
        "listening_servers": listening,
        "ssh_connections": ssh_connections,
        "ssh_tunnels": ssh_tunnels,
    }


def _is_blank_output_line(line: str) -> bool:
    return ANSI_CSI_PATTERN.sub("", line).strip() == ""


def _trim_trailing_blank_lines(output: str) -> str:
    if not output:
        return ""

    lines = output.splitlines(keepends=True)
    while lines and _is_blank_output_line(lines[-1]):
        lines.pop()
    return "".join(lines)


def _display_width(text: str) -> int:
    width = 0
    for char in text:
        if unicodedata.category(char) in ("Mn", "Me", "Cf"):
            continue
        width += 2 if unicodedata.east_asian_width(char) in ("W", "F") else 1
    return width


def _find_line_breaks(display: str, joined: str, pane_width: int) -> tuple[List[int], List[int]]:
    """Return the soft-wrapped lines and the lines an application ended exactly at the right edge.

    `joined` is the same screen captured with -J, which joins only the lines wrapped by the terminal.
    It also keeps trailing spaces that `display` lacks, so spaces around a line are skipped.
    """
    soft_wraps: List[int] = []
    full_lines: List[int] = []
    position = 0

    def skip_spaces() -> None:
        nonlocal position
        while joined.startswith(" ", position):
            position += 1

    for number, raw_line in enumerate(display.removesuffix("\n").split("\n")):
        line = NON_CSI_CONTROL_PATTERN.sub("", ANSI_CSI_PATTERN.sub("", raw_line)).rstrip(" ")
        text = line.lstrip(" ")
        skip_spaces()
        if not joined.startswith(text, position):
            # The captures disagree, so no position can be trusted.
            return [], []
        position += len(text)
        text_end = position
        skip_spaces()
        if joined.startswith("\n", position):
            position += 1
            if text and _display_width(line) == pane_width:
                full_lines.append(number)
        elif text and position == text_end and position < len(joined):
            # A space at the break means the text does not continue directly.
            soft_wraps.append(number)
    return soft_wraps, full_lines


def _capture_pane_output(pane_id: str, lines: int = 400, *, color: bool = False) -> PaneCapture:
    if not pane_id:
        return PaneCapture("")

    capture = ["capture-pane", "-p", "-t", pane_id, "-S", f"-{max(lines, 1)}"]
    # A random marker cannot be confused with pane text. One command sequence keeps polling at one
    # process and the two captures as close together as possible (#131).
    marker = secrets.token_hex(16)
    command = [
        "tmux", *capture, *(["-e"] if color else []),
        ";", "display-message", "-p", "-t", pane_id, f"{marker} #{{pane_width}}",
        ";", *capture, "-J",
    ]

    try:
        completed = subprocess.run(
            command,
            check=False,
            capture_output=True,
            text=True,
            timeout=COMMAND_TIMEOUT_SEC,
        )
    except subprocess.TimeoutExpired:
        return PaneCapture("")
    if completed.returncode != 0:
        return PaneCapture("")
    display, _, rest = completed.stdout.partition(f"{marker} ")
    pane_width, _, joined = rest.partition("\n")
    text = _trim_trailing_blank_lines(display)
    if not pane_width.isdecimal():
        return PaneCapture(text)
    return PaneCapture(text, *_find_line_breaks(display, joined, int(pane_width)))


def _collect_pane_meta(pane_id: str) -> Dict[str, Any] | None:
    rows = _run_command(
        [
            "tmux",
            "list-panes",
            "-t",
            pane_id,
            "-F",
            "#{session_name}\t#{session_attached}\t#{window_id}\t#{window_index}\t#{window_name}\t#{window_active}\t#{pane_id}\t#{pane_index}\t#{pane_active}\t#{pane_pid}\t#{pane_current_command}\t#{pane_current_path}\t#{pane_title}",
        ]
    )
    # `list-panes -t <pane>` lists every pane in the window, so the target can be on any row (#161).
    for row in rows.splitlines():
        parts = row.split("\t")
        if len(parts) != 13:
            continue

        (
            session_name,
            session_attached,
            window_id,
            window_index,
            window_name,
            window_active,
            pane_id_value,
            pane_index,
            pane_active,
            pane_pid,
            pane_current_command,
            pane_current_path,
            pane_title,
        ) = parts
        if pane_id_value != pane_id or not window_index.isdecimal() or not pane_index.isdecimal():
            continue

        return {
            "session": {
                "name": session_name,
                "attached": session_attached == "1",
            },
            "window": {
                "id": window_id,
                "index": int(window_index),
                "name": window_name,
                "active": window_active == "1",
            },
            "pane": {
                "id": pane_id_value,
                "index": int(pane_index),
                "active": pane_active == "1",
                "pid": pane_pid,
                "current_command": pane_current_command,
                "current_path": pane_current_path,
                "title": pane_title,
                "process": _ps_details(pane_pid),
            },
        }
    return None


def _collect_pane_detail_from_snapshot(pane_id: str) -> Dict[str, Any] | None:
    tmux_state = collect_tmux_state()
    if not tmux_state.get("running"):
        return None

    sessions = tmux_state.get("sessions", [])
    for session in sessions:
        windows = session.get("windows", [])
        for window in windows:
            panes = window.get("panes", [])
            for pane in panes:
                if pane.get("id") != pane_id:
                    continue
                return {
                    "session": {
                        "name": session.get("name", ""),
                        "attached": bool(session.get("attached", False)),
                    },
                    "window": {
                        "id": window.get("id", ""),
                        "index": int(window.get("index", 0)),
                        "name": window.get("name", ""),
                        "active": bool(window.get("active", False)),
                    },
                    "pane": pane,
                }
    return None


def collect_pane_detail(
    pane_id: str, *, color_mode: PaneColorMode = "standard", alacritty_config_path: Path | None = None,
) -> Dict[str, Any] | None:
    pane_id = pane_id.strip()
    if not pane_id:
        return None

    detail = _collect_pane_meta(pane_id)
    if detail is None:
        # Fallback keeps behavior stable even if target tmux format/flags differ.
        detail = _collect_pane_detail_from_snapshot(pane_id)
        if detail is None:
            return None

    result = {
        "session": detail["session"],
        "window": detail["window"],
        "pane": detail["pane"],
    }
    if color_mode == "alacritty" and alacritty_config_path is not None:
        palette = load_alacritty_palette(alacritty_config_path)
        if palette is not None:
            result["output_palette"] = palette
    use_color = color_mode != "plain"
    capture = _capture_pane_output(pane_id, color=use_color)
    if capture.soft_wraps:
        result["output_soft_wraps"] = capture.soft_wraps
    if capture.full_lines:
        result["output_full_lines"] = capture.full_lines
    captured = capture.text
    if use_color and "\x1b[" in captured:
        # Omit "output" rather than sending "", which already means the pane is blank (#92).
        result["output_ansi"] = captured
        return result
    if use_color:
        # Even without colors, `capture-pane -e` emits OSC and SO/SI that a plain capture omits.
        # Trim again because removing them can leave trailing lines blank.
        captured = _trim_trailing_blank_lines(NON_CSI_CONTROL_PATTERN.sub("", captured))
    result["output"] = captured
    return result
