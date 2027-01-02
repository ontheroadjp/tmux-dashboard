from __future__ import annotations

import json
import os
import shutil
import stat
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Callable, List

import pytest

from tmux_dashboard.agents import (
    MAX_HISTORY_FILE_BYTES,
    MAX_MESSAGES_PER_PANE,
    collect_agent_panes,
    detect_agent,
    load_notification_history,
)
from tmux_dashboard.app import create_app

REPO_ROOT = Path(__file__).resolve().parents[2]
REAL_NOTIFY_HOOK = REPO_ROOT / ".toolkit" / "hooks" / "notify-slack.sh"


def _login_and_get_token(client) -> str:
    resp = client.post("/api/auth/login", json={"user": "test-user", "password": "test-password"})
    assert resp.status_code == 200
    token = resp.get_json()["token"]
    assert token
    return str(token)


def _pane_row(
    *,
    server_pid: int = 12345,
    session_name: str = "dev",
    window_id: str = "@1",
    window_index: int = 0,
    window_name: str = "workspace",
    pane_id: str = "%1",
    pane_index: int = 0,
    pane_active: bool = True,
    current_command: str = "claude",
    pane_title: str = "Claude Code",
) -> str:
    return "\t".join(
        (
            str(server_pid),
            session_name,
            window_id,
            str(window_index),
            window_name,
            pane_id,
            str(pane_index),
            "1" if pane_active else "0",
            current_command,
            pane_title,
        )
    )


def _history_record(
    *,
    timestamp: str = "2027-01-02T12:00:00.000Z",
    service: str = "Claude Code",
    event_type: str = "approval",
    text: str = "🔔 Approval needed\nReview plan\nrepo @ main (session abc12345)",
    pane_id: str | None = "%1",
    tmux_server_pid: int | None = 12345,
    delivered: bool = True,
    schema: object = 1,
) -> str:
    return json.dumps(
        {
            "schema": schema,
            "timestamp": timestamp,
            "service": service,
            "event_type": event_type,
            "text": text,
            "pane_id": pane_id,
            "tmux_server_pid": tmux_server_pid,
            "delivered": delivered,
        },
        ensure_ascii=False,
    )


@pytest.mark.parametrize(
    "current_command,title,expected",
    [
        ("claude", "workspace", "claude_code"),
        ("/usr/local/bin/claude", "", "claude_code"),
        ("claude-code", "", "claude_code"),
        ("codex", "terminal", "codex"),
        ("codex-x86_64-un", "", "codex"),
        ("codex-aarch64-a", "", "codex"),
        ("gemini", "", "gemini"),
        ("gemini-cli", "", "gemini"),
        ("agy", "", "agy"),
        ("antigravity", "", "agy"),
        ("antigravity-cli", "", "agy"),
        ("node", "✳ Claude Code", "claude_code"),
        ("node", "Codex - repo", "codex"),
        ("bun", "✦ Gemini", "gemini"),
        ("npx", "Antigravity CLI", "agy"),
        ("node", "agy session", "agy"),
        ("2.1.81", "Claude Code", "claude_code"),
        ("2.1.81", "✳ Fix login bug", "claude_code"),
        ("2.1.81", "⠋ Working on tests", "claude_code"),
        # Exited agents back at a shell must never match even when OSC title is stale.
        ("zsh", "Claude Code", None),
        ("-bash", "codex", None),
        ("/bin/fish", "Gemini", None),
        ("sh", "Antigravity", None),
        ("nu", "agy", None),
        # Unrelated non-shell tools must not match stale titles either.
        ("vim", "Claude Code", None),
        ("git", "codex", None),
        ("tail", "Gemini", None),
        # Generic runtimes without an agent title (or partial word "pedagogy") must not match.
        ("node", "next-server", None),
        ("node", "pedagogy notes", None),
        ("", "Claude Code", None),
    ],
)
def test_detect_agent(current_command: str, title: str, expected: str | None) -> None:
    assert detect_agent(current_command, title) == expected


def test_load_notification_history_missing_and_unreadable(tmp_path: Path) -> None:
    missing = tmp_path / "does-not-exist.jsonl"
    assert load_notification_history(missing).status == "missing"

    assert load_notification_history(tmp_path).status == "unreadable"

    bad_utf8 = tmp_path / "bad.jsonl"
    bad_utf8.write_bytes(b"\xff\xfe\x00")
    assert load_notification_history(bad_utf8).status == "unreadable"

    oversized = tmp_path / "huge.jsonl"
    oversized.write_bytes(b"a" * (MAX_HISTORY_FILE_BYTES + 1))
    assert load_notification_history(oversized).status == "unreadable"

    if os.geteuid() != 0:
        no_perm = tmp_path / "secret.jsonl"
        no_perm.write_text(_history_record() + "\n", encoding="utf-8")
        no_perm.chmod(0o000)
        try:
            assert load_notification_history(no_perm).status == "unreadable"
        finally:
            no_perm.chmod(0o600)


def test_load_notification_history_filters_invalid_records_and_masks_secrets(tmp_path: Path) -> None:
    history_path = tmp_path / "history.jsonl"
    synthetic_gh = "ghp_" + "1234567890abcdef"
    synthetic_tok = "tok" + "en=secret123"
    history_path.write_text(
        "\n".join(
            [
                "{not-json",
                _history_record(schema=2, text="future schema"),
                _history_record(pane_id=None, text="outside tmux"),
                _history_record(tmux_server_pid=None, text="no server pid"),
                json.dumps(
                    {
                        "schema": 1,
                        "timestamp": "2027-01-02T12:00:00.000Z",
                        "service": "Claude Code",
                        "event_type": "approval",
                        "text": "bool pid",
                        "pane_id": "%1",
                        "tmux_server_pid": True,
                        "delivered": True,
                    }
                ),
                _history_record(
                    timestamp="2027-01-02T12:01:00.000Z",
                    text=f"{synthetic_tok} Authorization: Bearer mybearerval {synthetic_gh}",
                    pane_id="%3",
                    tmux_server_pid=42,
                ),
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    loaded = load_notification_history(history_path)
    assert loaded.status == "available"
    assert len(loaded.records) == 1
    record = loaded.records[0]
    assert record.pane_id == "%3"
    assert record.tmux_server_pid == 42
    assert "secret123" not in record.text
    assert "mybearerval" not in record.text
    assert synthetic_gh not in record.text
    assert "[REDACTED]" in record.text


def test_collect_agent_panes_filters_agents_handles_exit_restart_and_limit(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    history_path = tmp_path / "history.jsonl"
    lines: List[str] = [
        # Recorded before a tmux server restart (old PID 99999) for the same pane_id %1.
        _history_record(
            timestamp="2027-01-02T10:00:00.000Z",
            text="stale message from old tmux server",
            pane_id="%1",
            tmux_server_pid=99999,
        ),
        # Recorded for an agent pane (%4) that later exited back to zsh.
        _history_record(
            timestamp="2027-01-02T11:00:00.000Z",
            text="exited agent message",
            pane_id="%4",
            tmux_server_pid=12345,
        ),
        # Recorded for Codex pane %2.
        _history_record(
            timestamp="2027-01-02T11:05:00.000Z",
            service="Codex",
            event_type="complete",
            text="✅ Work complete\nFinished patch\nrepo @ feat (session 11223344)",
            pane_id="%2",
            tmux_server_pid=12345,
            delivered=False,
        ),
    ]
    # Add 25 messages for pane %1 on the current server so only the most recent 10 remain, newest first.
    for idx in range(25):
        lines.append(
            _history_record(
                timestamp=f"2027-01-02T12:{idx:02d}:00.000Z",
                text=f"message-{idx:02d}",
                pane_id="%1",
                tmux_server_pid=12345,
            )
        )
    history_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    tmux_rows = "\n".join(
        [
            _pane_row(window_index=0, window_name="🔔 claude-win", pane_id="%1", current_command="claude", pane_title="Claude Code"),
            _pane_row(window_index=1, window_name="codex-win", pane_id="%2", current_command="codex-x86_64-un", pane_title="Codex"),
            _pane_row(window_index=2, window_name="gemini-win", pane_id="%3", current_command="node", pane_title="✦ Gemini"),
            _pane_row(window_index=3, window_name="exited-win", pane_id="%4", current_command="zsh", pane_title="Claude Code"),
            _pane_row(window_index=4, window_name="editor-win", pane_id="%5", current_command="vim", pane_title="codex notes"),
            _pane_row(window_index=5, window_name="agy-win", pane_id="%6", current_command="agy", pane_title="Antigravity"),
        ]
    )
    monkeypatch.setattr("tmux_dashboard.agents.is_tmux_available", lambda: True)
    monkeypatch.setattr("tmux_dashboard.agents.run_tmux_command", lambda _args: tmux_rows)

    result = collect_agent_panes(history_path)

    assert result["ok"] is True
    assert result["tmux"] == {"available": True, "running": True, "error": ""}
    assert result["history"] == {"status": "available", "max_messages_per_pane": MAX_MESSAGES_PER_PANE}

    panes = result["panes"]
    assert isinstance(panes, list)
    assert [(p["pane_id"], p["window_name"], p["agent"]) for p in panes] == [
        ("%1", "🔔 claude-win", "claude_code"),
        ("%2", "codex-win", "codex"),
        ("%3", "gemini-win", "gemini"),
        ("%6", "agy-win", "agy"),
    ]

    assert MAX_MESSAGES_PER_PANE == 10
    claude_messages = [item["text"] for item in panes[0]["notifications"]]
    assert len(claude_messages) == MAX_MESSAGES_PER_PANE
    assert claude_messages == [f"message-{idx:02d}" for idx in range(24, 14, -1)]
    assert "stale message from old tmux server" not in claude_messages

    assert panes[1]["notifications"] == [
        {
            "timestamp": "2027-01-02T11:05:00.000Z",
            "service": "Codex",
            "event_type": "complete",
            "text": "✅ Work complete\nFinished patch\nrepo @ feat (session 11223344)",
            "delivered": False,
        }
    ]
    assert panes[2]["notifications"] == []
    assert panes[3]["notifications"] == []


def test_collect_agent_panes_keeps_pane_list_when_history_missing_or_unreadable(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    tmux_rows = _pane_row(window_name="ai-win", pane_id="%7", current_command="claude", pane_title="Claude Code")
    monkeypatch.setattr("tmux_dashboard.agents.is_tmux_available", lambda: True)
    monkeypatch.setattr("tmux_dashboard.agents.run_tmux_command", lambda _args: tmux_rows)

    missing_res = collect_agent_panes(tmp_path / "missing.jsonl")
    assert missing_res["history"] == {"status": "missing", "max_messages_per_pane": MAX_MESSAGES_PER_PANE}
    assert len(missing_res["panes"]) == 1
    assert missing_res["panes"][0]["window_name"] == "ai-win"
    assert missing_res["panes"][0]["notifications"] == []

    unreadable_res = collect_agent_panes(tmp_path)
    assert unreadable_res["history"] == {"status": "unreadable", "max_messages_per_pane": MAX_MESSAGES_PER_PANE}
    assert len(unreadable_res["panes"]) == 1
    assert unreadable_res["panes"][0]["notifications"] == []


def test_collect_agent_panes_handles_tmux_unavailable_and_not_running(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    history_path = tmp_path / "missing.jsonl"

    monkeypatch.setattr("tmux_dashboard.agents.is_tmux_available", lambda: False)
    unavailable = collect_agent_panes(history_path)
    assert unavailable["tmux"] == {"available": False, "running": False, "error": "tmux command not found"}
    assert unavailable["panes"] == []

    monkeypatch.setattr("tmux_dashboard.agents.is_tmux_available", lambda: True)
    monkeypatch.setattr("tmux_dashboard.agents.run_tmux_command", lambda _args: "")
    not_running = collect_agent_panes(history_path)
    assert not_running["tmux"] == {"available": True, "running": False, "error": "no running tmux server"}
    assert not_running["panes"] == []


def test_collect_agent_panes_parses_schema_v1_hook_fixture(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    history_path = tmp_path / "history.jsonl"
    # Mirrors exact JSONL lines emitted by core-toolkit-for-claude notify-slack.sh (schema 1).
    fixture_lines = [
        '{"schema":1,"timestamp":"2027-01-02T14:00:00.123Z","service":"Claude Code","event_type":"approval","text":"🔔 Approval needed\\nReview A &amp; B &lt;plan&gt;\\ntmux-dashboard @ main (session 11112222)","pane_id":"%10","tmux_server_pid":54321,"delivered":true}',
        '{"schema":1,"timestamp":"2027-01-02T14:01:00.456Z","service":"Codex","event_type":"answer","text":"💬 Answer needed\\nChoose option &gt; 1\\ntmux-dashboard @ main (session aaaabbbb)","pane_id":"%20","tmux_server_pid":54321,"delivered":false}',
        '{"schema":1,"timestamp":"2027-01-02T14:02:00.789Z","service":"Claude Code","event_type":"complete","text":"✅ Work complete\\nAll checks passed\\ntmux-dashboard @ main (session 11112222)","pane_id":"%10","tmux_server_pid":54321,"delivered":true}',
        '{"schema":1,"timestamp":"2027-01-02T14:03:00.000Z","service":"Claude Code","event_type":"notification","text":"Outside tmux","pane_id":null,"tmux_server_pid":null,"delivered":true}',
    ]
    history_path.write_text("\n".join(fixture_lines) + "\n", encoding="utf-8")

    tmux_rows = "\n".join(
        [
            _pane_row(server_pid=54321, window_index=0, window_name="claude-win", pane_id="%10", current_command="claude", pane_title="Claude Code"),
            _pane_row(server_pid=54321, window_index=1, window_name="codex-win", pane_id="%20", current_command="codex", pane_title="Codex"),
        ]
    )
    monkeypatch.setattr("tmux_dashboard.agents.is_tmux_available", lambda: True)
    monkeypatch.setattr("tmux_dashboard.agents.run_tmux_command", lambda _args: tmux_rows)

    result = collect_agent_panes(history_path)
    panes = result["panes"]
    assert [n["event_type"] for n in panes[0]["notifications"]] == ["complete", "approval"]
    assert panes[0]["notifications"][0]["text"] == (
        "✅ Work complete\nAll checks passed\ntmux-dashboard @ main (session 11112222)"
    )
    assert panes[0]["notifications"][1]["text"] == (
        "🔔 Approval needed\nReview A &amp; B &lt;plan&gt;\ntmux-dashboard @ main (session 11112222)"
    )
    assert panes[1]["notifications"] == [
        {
            "timestamp": "2027-01-02T14:01:00.456Z",
            "service": "Codex",
            "event_type": "answer",
            "text": "💬 Answer needed\nChoose option &gt; 1\ntmux-dashboard @ main (session aaaabbbb)",
            "delivered": False,
        }
    ]


def test_api_agents_requires_auth_supports_etag_and_leaks_no_paths_or_secrets(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    history_path = tmp_path / "private-host-dir" / "history.jsonl"
    history_path.parent.mkdir(parents=True)
    synthetic_pwd = "pass" + "word=super-redacted-val"
    synthetic_sk = "sk-" + "1234567890abcdef"
    synthetic_title_tok = "tok" + "en=pane-redacted-val"
    history_path.write_text(
        _history_record(
            pane_id="%9",
            tmux_server_pid=777,
            text=f"Review {synthetic_pwd} and {synthetic_sk}",
        )
        + "\n",
        encoding="utf-8",
    )

    tmux_rows = _pane_row(
        server_pid=777,
        window_name="agent-win",
        pane_id="%9",
        current_command="claude",
        pane_title=f"Claude Code {synthetic_title_tok}",
    )
    monkeypatch.setenv("DASHBOARD_NOTIFY_HISTORY_PATH", str(history_path))
    monkeypatch.setattr("tmux_dashboard.agents.is_tmux_available", lambda: True)
    monkeypatch.setattr("tmux_dashboard.agents.run_tmux_command", lambda _args: tmux_rows)

    client = create_app().test_client()

    unauth = client.get("/api/agents")
    assert unauth.status_code == 401
    assert unauth.get_json()["ok"] is False

    auth_bearer = _login_and_get_token(client)
    headers = {"Authorization": f"Bearer {auth_bearer}"}

    resp = client.get("/api/agents", headers=headers)
    assert resp.status_code == 200
    assert resp.headers.get("ETag")
    raw_body = resp.get_data(as_text=True)

    assert "private-host-dir" not in raw_body
    assert str(tmp_path) not in raw_body
    assert "super-redacted-val" not in raw_body
    assert synthetic_sk not in raw_body
    assert "pane-redacted-val" not in raw_body
    assert "current_path" not in raw_body
    assert "tmux_server_pid" not in raw_body

    not_modified = client.get("/api/agents", headers={**headers, "If-None-Match": resp.headers["ETag"]})
    assert not_modified.status_code == 304


@pytest.mark.skipif(
    not REAL_NOTIFY_HOOK.is_file() or shutil.which("jq") is None or shutil.which("curl") is None,
    reason="real notify-slack.sh hook and jq/curl are required",
)
def test_api_agents_reads_real_notify_slack_hook_output_newest_first(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    received: List[dict[str, object]] = []

    class RelayHandler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:  # noqa: N802
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length).decode("utf-8")
            received.append(json.loads(body))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"ok":true}')

        def log_message(self, format: str, *args: object) -> None:
            # Silence BaseHTTPRequestHandler stderr noise during pytest runs.
            return

    server = ThreadingHTTPServer(("127.0.0.1", 0), RelayHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    try:
        xdg_config = tmp_path / "xdg-config"
        token_file = xdg_config / "notify-server" / "token"
        token_file.parent.mkdir(parents=True)
        token_file.write_text("a" * 64 + "\n", encoding="utf-8")
        token_file.chmod(0o600)

        state_home = tmp_path / "state-home"
        codex_hook = tmp_path / ".codex" / "hooks" / "notify-slack.sh"
        codex_hook.parent.mkdir(parents=True)
        codex_hook.symlink_to(REAL_NOTIFY_HOOK)

        base_env = {
            **os.environ,
            "XDG_CONFIG_HOME": str(xdg_config),
            "CLAUDE_CODE_KIT_STATE_HOME": str(state_home),
            "NOTIFY_PORT": str(port),
            "TMUX": "/tmp/tmux-1000/default,54321,0",
        }
        base_env.pop("CLAUDE_CODE_KIT_CONTAINER_WORKER", None)
        base_env.pop("TMUX_DASHBOARD_BASE_URL", None)

        invocations = [
            (
                str(REAL_NOTIFY_HOOK),
                "%10",
                {
                    "hook_event_name": "Stop",
                    "cwd": str(REPO_ROOT),
                    "session_id": "1111222233334444",
                    "last_assistant_message": "Plan ready.\n[workflow-status:approval] Approve plan A & B",
                },
            ),
            (
                str(codex_hook),
                "%20",
                {
                    "hook_event_name": "PermissionRequest",
                    "cwd": str(REPO_ROOT),
                    "session_id": "aaaabbbbccccdddd",
                    "tool_name": "Bash",
                },
            ),
            (
                str(REAL_NOTIFY_HOOK),
                "%10",
                {
                    "hook_event_name": "Stop",
                    "cwd": str(REPO_ROOT),
                    "session_id": "1111222233334444",
                    "last_assistant_message": "Done.\n[workflow-status:complete] All checks passed",
                },
            ),
        ]

        for script_path, pane_id, hook_payload in invocations:
            completed = subprocess.run(
                [script_path],
                input=json.dumps(hook_payload),
                text=True,
                capture_output=True,
                env={**base_env, "TMUX_PANE": pane_id},
                check=False,
                timeout=15,
            )
            assert completed.returncode == 0, completed.stderr

        assert len(received) == 3

        history_path = state_home / "notify-history" / "history.jsonl"
        assert history_path.is_file()

        tmux_rows = "\n".join(
            [
                _pane_row(server_pid=54321, window_index=0, window_name="claude-win", pane_id="%10", current_command="claude", pane_title="Claude Code"),
                _pane_row(server_pid=54321, window_index=1, window_name="codex-win", pane_id="%20", current_command="codex", pane_title="Codex"),
            ]
        )
        monkeypatch.setenv("DASHBOARD_NOTIFY_HISTORY_PATH", str(history_path))
        monkeypatch.setattr("tmux_dashboard.agents.is_tmux_available", lambda: True)
        monkeypatch.setattr("tmux_dashboard.agents.run_tmux_command", lambda _args: tmux_rows)

        client = create_app().test_client()
        auth_bearer = _login_and_get_token(client)
        resp = client.get("/api/agents", headers={"Authorization": f"Bearer {auth_bearer}"})
        assert resp.status_code == 200
        body = resp.get_json()

        assert body["history"]["status"] == "available"
        panes = body["panes"]
        assert [p["pane_id"] for p in panes] == ["%10", "%20"]

        claude_notifs = panes[0]["notifications"]
        assert [n["event_type"] for n in claude_notifs] == ["complete", "approval"]
        assert [n["text"] for n in claude_notifs] == [received[2]["text"], received[0]["text"]]
        assert all(n["delivered"] is True for n in claude_notifs)

        codex_notifs = panes[1]["notifications"]
        assert [n["event_type"] for n in codex_notifs] == ["approval"]
        assert [n["service"] for n in codex_notifs] == ["Codex"]
        assert [n["text"] for n in codex_notifs] == [received[1]["text"]]
    finally:
        server.shutdown()
        server.server_close()


def test_collect_agent_panes_on_real_tmux(isolated_tmux: Callable, tmp_path: Path) -> None:
    fake_claude = tmp_path / "claude"
    fake_claude.write_text("#!/bin/sh\nsleep 30\n", encoding="utf-8")
    fake_claude.chmod(stat.S_IRWXU)

    created = isolated_tmux(
        [
            "new-session",
            "-d",
            "-s",
            "agents-real",
            "-n",
            "ai-work",
            "-P",
            "-F",
            "#{pid}\t#{pane_id}",
            str(fake_claude),
        ]
    )
    assert created["ok"] is True, created
    server_pid_raw, agent_pane_id = str(created["stdout"]).split("\t")
    server_pid = int(server_pid_raw)

    shell_win = isolated_tmux(
        [
            "new-window",
            "-t",
            "=agents-real",
            "-n",
            "plain-shell",
            "-P",
            "-F",
            "#{pane_id}",
            "/bin/sh",
        ]
    )
    assert shell_win["ok"] is True, shell_win

    history_path = tmp_path / "history.jsonl"
    history_path.write_text(
        "\n".join(
            [
                _history_record(pane_id=agent_pane_id, tmux_server_pid=server_pid + 99999, text="old server msg"),
                _history_record(pane_id=agent_pane_id, tmux_server_pid=server_pid, text="current server msg"),
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    deadline = time.monotonic() + 5.0
    result = collect_agent_panes(history_path)
    while not result["panes"] and time.monotonic() < deadline:
        time.sleep(0.05)
        result = collect_agent_panes(history_path)

    assert len(result["panes"]) == 1
    pane = result["panes"][0]
    assert pane["pane_id"] == agent_pane_id
    assert pane["window_name"] == "ai-work"
    assert pane["agent"] == "claude_code"
    assert [n["text"] for n in pane["notifications"]] == ["current server msg"]
