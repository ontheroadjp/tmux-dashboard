"""Collect running AI agent tmux panes paired with their local Slack notification history."""

from __future__ import annotations

import json
import logging
import os
import re
import stat
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Literal, Tuple

from .collectors import is_tmux_available, mask_sensitive_text, run_tmux_command

logger = logging.getLogger(__name__)

AgentKind = Literal["claude_code", "codex", "gemini", "agy"]
HistoryStatus = Literal["available", "missing", "unreadable"]

SUPPORTED_HISTORY_SCHEMA = 1
MAX_MESSAGES_PER_PANE = 10
# notify-slack.sh caps history.jsonl at 512 KiB; 2 MiB guards against misconfigured paths.
MAX_HISTORY_FILE_BYTES = 2 * 1024 * 1024

PANE_ID_PATTERN = re.compile(r"^%[0-9]+$")
VERSION_BINARY_PATTERN = re.compile(r"^\d+\.\d+\.\d+(?:[.-][0-9a-zA-Z]+)*$")
# Claude Code's native binary uses its version as comm and prefixes dynamic titles with ✳ or a braille spinner.
CLAUDE_SPINNER_TITLE_PATTERN = re.compile(r"^(?:[\u2800-\u28ff]|\u2733)\s+\S")

RECOGNIZED_SHELLS: frozenset[str] = frozenset(
    {"zsh", "bash", "sh", "fish", "dash", "ksh", "tcsh", "csh", "ash", "nu", "pwsh"}
)
# Runtimes that can host an agent CLI whose identity is only reflected in the pane title.
AGENT_HOST_RUNTIMES: frozenset[str] = frozenset(
    {"node", "nodejs", "bun", "deno", "npm", "npx", "pnpm", "yarn", "electron"}
)

AGENT_LABELS: Dict[AgentKind, str] = {
    "claude_code": "Claude Code",
    "codex": "Codex",
    "gemini": "Gemini",
    "agy": "Antigravity CLI",
}


@dataclass(frozen=True)
class AgentRule:
    kind: AgentKind
    exact_commands: frozenset[str]
    command_prefixes: Tuple[str, ...]
    title_pattern: re.Pattern[str]


AGENT_RULES: Tuple[AgentRule, ...] = (
    AgentRule(
        kind="claude_code",
        exact_commands=frozenset({"claude", "claude-code"}),
        command_prefixes=(),
        title_pattern=re.compile(r"\bclaude\s+code\b", re.IGNORECASE),
    ),
    AgentRule(
        kind="codex",
        exact_commands=frozenset({"codex"}),
        # Linux truncates process comm to 15 chars (e.g. codex-x86_64-un, codex-aarch64-a).
        command_prefixes=("codex-",),
        title_pattern=re.compile(r"\bcodex\b", re.IGNORECASE),
    ),
    AgentRule(
        kind="gemini",
        exact_commands=frozenset({"gemini", "gemini-cli"}),
        command_prefixes=(),
        title_pattern=re.compile(r"\bgemini\b", re.IGNORECASE),
    ),
    AgentRule(
        kind="agy",
        exact_commands=frozenset({"agy", "antigravity", "antigravity-cli"}),
        command_prefixes=("antigravity-",),
        title_pattern=re.compile(r"\b(?:antigravity|agy)\b", re.IGNORECASE),
    ),
)

TMUX_LIST_AGENT_PANES_FORMAT = "\t".join(
    (
        "#{pid}",
        "#{session_name}",
        "#{window_id}",
        "#{window_index}",
        "#{window_name}",
        "#{pane_id}",
        "#{pane_index}",
        "#{pane_active}",
        "#{pane_current_command}",
        "#{pane_title}",
    )
)


@dataclass(frozen=True)
class HistoryRecord:
    timestamp: str
    service: str
    event_type: str
    text: str
    pane_id: str
    tmux_server_pid: int
    delivered: bool


@dataclass(frozen=True)
class HistoryLoadResult:
    status: HistoryStatus
    records: Tuple[HistoryRecord, ...] = ()


@dataclass(frozen=True)
class LiveAgentPane:
    server_pid: int
    session_name: str
    window_id: str
    window_index: int
    window_name: str
    pane_id: str
    pane_index: int
    pane_active: bool
    agent: AgentKind
    title: str


def _normalize_command_name(current_command: str) -> str:
    trimmed = current_command.strip()
    if not trimmed:
        return ""
    without_login_prefix = trimmed[1:] if trimmed.startswith("-") else trimmed
    base_name = without_login_prefix.rsplit("/", 1)[-1]
    return base_name.lower()


def detect_agent(current_command: str, title: str) -> AgentKind | None:
    """Identify a running supported AI agent from tmux pane metadata.

    Shells always return None so an exited agent that left a stale OSC title behind
    is immediately removed from the list (#170).
    """
    cmd = _normalize_command_name(current_command)
    if not cmd or cmd in RECOGNIZED_SHELLS:
        return None

    for rule in AGENT_RULES:
        if cmd in rule.exact_commands or any(cmd.startswith(prefix) for prefix in rule.command_prefixes):
            return rule.kind

    is_version_binary = VERSION_BINARY_PATTERN.fullmatch(cmd) is not None
    if cmd in AGENT_HOST_RUNTIMES or is_version_binary:
        for rule in AGENT_RULES:
            if rule.title_pattern.search(title):
                return rule.kind
        if is_version_binary and CLAUDE_SPINNER_TITLE_PATTERN.search(title.strip()):
            return "claude_code"

    return None


def _is_strict_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _parse_history_line(line: str) -> HistoryRecord | None:
    try:
        parsed = json.loads(line)
    except json.JSONDecodeError:
        return None
    if not isinstance(parsed, dict):
        return None

    schema = parsed.get("schema")
    if not _is_strict_int(schema) or schema != SUPPORTED_HISTORY_SCHEMA:
        return None

    pane_id = parsed.get("pane_id")
    server_pid = parsed.get("tmux_server_pid")
    if not isinstance(pane_id, str) or PANE_ID_PATTERN.fullmatch(pane_id) is None:
        return None
    if not _is_strict_int(server_pid) or server_pid <= 0:
        return None

    timestamp = parsed.get("timestamp")
    service = parsed.get("service")
    event_type = parsed.get("event_type")
    text = parsed.get("text")
    delivered = parsed.get("delivered")
    if (
        not isinstance(timestamp, str)
        or not timestamp
        or not isinstance(service, str)
        or not service
        or not isinstance(event_type, str)
        or not event_type
        or not isinstance(text, str)
        or not isinstance(delivered, bool)
    ):
        return None

    return HistoryRecord(
        timestamp=timestamp,
        service=service,
        event_type=event_type,
        text=mask_sensitive_text(text),
        pane_id=pane_id,
        tmux_server_pid=server_pid,
        delivered=delivered,
    )


def load_notification_history(history_path: Path) -> HistoryLoadResult:
    """Read local notification history read-only without exposing host paths in results."""
    expanded = history_path.expanduser()
    try:
        st = os.stat(expanded)
    except FileNotFoundError:
        return HistoryLoadResult(status="missing")
    except OSError:
        logger.warning("Notification history stat failed; treating history as unreadable")
        return HistoryLoadResult(status="unreadable")

    if not stat.S_ISREG(st.st_mode) or st.st_size > MAX_HISTORY_FILE_BYTES:
        logger.warning("Notification history is not a bounded regular file; treating history as unreadable")
        return HistoryLoadResult(status="unreadable")

    try:
        with expanded.open("rb") as handle:
            raw = handle.read(MAX_HISTORY_FILE_BYTES + 1)
    except FileNotFoundError:
        return HistoryLoadResult(status="missing")
    except OSError:
        logger.warning("Notification history read failed; treating history as unreadable")
        return HistoryLoadResult(status="unreadable")

    if len(raw) > MAX_HISTORY_FILE_BYTES:
        logger.warning("Notification history exceeded size bound while reading; treating history as unreadable")
        return HistoryLoadResult(status="unreadable")

    try:
        decoded = raw.decode("utf-8")
    except UnicodeDecodeError:
        logger.warning("Notification history is not valid UTF-8; treating history as unreadable")
        return HistoryLoadResult(status="unreadable")

    records: List[HistoryRecord] = []
    for raw_line in decoded.splitlines():
        stripped = raw_line.strip()
        if not stripped:
            continue
        record = _parse_history_line(stripped)
        if record is not None:
            records.append(record)

    return HistoryLoadResult(status="available", records=tuple(records))


def _parse_live_agent_panes(raw_rows: str) -> List[LiveAgentPane]:
    panes: List[LiveAgentPane] = []
    for row in raw_rows.splitlines():
        parts = row.split("\t")
        if len(parts) != 10:
            continue
        (
            server_pid_raw,
            session_name,
            window_id,
            window_index_raw,
            window_name,
            pane_id,
            pane_index_raw,
            pane_active_raw,
            current_command,
            pane_title,
        ) = parts

        if (
            not server_pid_raw.isdecimal()
            or not window_index_raw.isdecimal()
            or not pane_index_raw.isdecimal()
            or PANE_ID_PATTERN.fullmatch(pane_id) is None
        ):
            continue

        server_pid = int(server_pid_raw)
        if server_pid <= 0:
            continue

        agent = detect_agent(current_command, pane_title)
        if agent is None:
            continue

        panes.append(
            LiveAgentPane(
                server_pid=server_pid,
                session_name=session_name,
                window_id=window_id,
                window_index=int(window_index_raw),
                window_name=window_name,
                pane_id=pane_id,
                pane_index=int(pane_index_raw),
                pane_active=pane_active_raw == "1",
                agent=agent,
                title=mask_sensitive_text(pane_title),
            )
        )

    panes.sort(key=lambda item: (item.session_name, item.window_index, item.pane_index, item.pane_id))
    return panes


def _group_notifications(
    records: Tuple[HistoryRecord, ...],
    max_messages_per_pane: int,
) -> Dict[Tuple[int, str], List[Dict[str, object]]]:
    grouped: Dict[Tuple[int, str], List[Dict[str, object]]] = {}
    for record in records:
        key = (record.tmux_server_pid, record.pane_id)
        grouped.setdefault(key, []).append(
            {
                "timestamp": record.timestamp,
                "service": record.service,
                "event_type": record.event_type,
                "text": record.text,
                "delivered": record.delivered,
            }
        )

    for key, items in grouped.items():
        recent = items[-max_messages_per_pane:] if max_messages_per_pane > 0 else items
        # history.jsonl is appended chronologically; reverse so callers receive newest first (#172).
        grouped[key] = list(reversed(recent))
    return grouped


def collect_agent_panes(
    history_path: Path,
    *,
    max_messages_per_pane: int = MAX_MESSAGES_PER_PANE,
) -> Dict[str, object]:
    """Return running AI agent panes with their reverse-chronological Slack notification history.

    Intentionally excludes pane_current_path, ps output, tmux_server_pid, and history_path
    from the API payload so host file paths and internal identifiers never leak (#170).
    """
    history = load_notification_history(history_path)
    history_meta: Dict[str, object] = {
        "status": history.status,
        "max_messages_per_pane": max_messages_per_pane,
    }

    if not is_tmux_available():
        return {
            "ok": True,
            "tmux": {"available": False, "running": False, "error": "tmux command not found"},
            "history": history_meta,
            "panes": [],
        }

    raw_rows = run_tmux_command(["list-panes", "-a", "-F", TMUX_LIST_AGENT_PANES_FORMAT])
    if not raw_rows:
        return {
            "ok": True,
            "tmux": {"available": True, "running": False, "error": "no running tmux server"},
            "history": history_meta,
            "panes": [],
        }

    live_panes = _parse_live_agent_panes(raw_rows)
    notifications_by_pane = _group_notifications(history.records, max_messages_per_pane)

    serialized_panes: List[Dict[str, object]] = [
        {
            "pane_id": pane.pane_id,
            "pane_index": pane.pane_index,
            "pane_active": pane.pane_active,
            "session_name": pane.session_name,
            "window_id": pane.window_id,
            "window_index": pane.window_index,
            "window_name": pane.window_name,
            "agent": pane.agent,
            "agent_label": AGENT_LABELS[pane.agent],
            "title": pane.title,
            "notifications": notifications_by_pane.get((pane.server_pid, pane.pane_id), []),
        }
        for pane in live_panes
    ]

    return {
        "ok": True,
        "tmux": {"available": True, "running": True, "error": ""},
        "history": history_meta,
        "panes": serialized_panes,
    }
