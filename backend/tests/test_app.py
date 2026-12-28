from pathlib import Path
from types import SimpleNamespace

import pytest

from tmux_dashboard.app import create_app
from tmux_dashboard.config import load_config
from tmux_dashboard.routes import _resolve_client_ip


@pytest.mark.parametrize("user,password,status", [
    ("利用者", "秘密", 200),
    ("別人", "秘密", 401),
    ("利用者", "違う", 401),
    ("\ud800", "秘密", 401),
    ("利用者", "\ud800", 401),
])
def test_login_unicode(monkeypatch: pytest.MonkeyPatch, user: str, password: str, status: int) -> None:
    monkeypatch.setenv("DASHBOARD_AUTH_USER", "利用者")
    monkeypatch.setenv("DASHBOARD_AUTH_PASSWORD", "秘密")
    response = create_app().test_client().post("/api/auth/login", json={"user": user, "password": password})
    assert response.status_code == status
    if status == 401:
        assert response.get_json() == {"ok": False, "error": "invalid credentials"}
    else:
        assert response.get_json()["user"] == user


def test_app_binds_startup_settings(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    from tmux_dashboard.collectors import PaneCapture

    path = tmp_path / "palette.toml"
    monkeypatch.setenv("DASHBOARD_PANE_OUTPUT_COLOR_MODE", "alacritty")
    monkeypatch.setenv("DASHBOARD_ALACRITTY_CONFIG", str(path))
    monkeypatch.setenv("DASHBOARD_SESSION_WIDTH", "91")
    monkeypatch.setenv("DASHBOARD_SESSION_HEIGHT", "241")
    monkeypatch.setenv("DASHBOARD_SESSION_MAX_PANES", "1")
    monkeypatch.setenv("DASHBOARD_ALLOWED_ACTIONS", "all")
    client = create_app().test_client()
    headers = {"Authorization": f"Bearer {_login_and_get_token(client)}"}
    for key in ("PANE_OUTPUT_COLOR_MODE", "ALACRITTY_CONFIG", "SESSION_WIDTH", "SESSION_HEIGHT", "SESSION_MAX_PANES"):
        monkeypatch.delenv("DASHBOARD_" + key)

    path.write_text('[colors.primary]\nbackground = "#242C43"\n')
    monkeypatch.setattr("tmux_dashboard.collectors._collect_pane_meta", lambda _: dict(session={}, window={}, pane={}))
    monkeypatch.setattr("tmux_dashboard.collectors._capture_pane_output", lambda _, color: PaneCapture("text"))
    response = client.get("/api/panes/42", headers=headers)
    assert response.get_json()["output_palette"]["background"] == "#242c43"

    created = []

    def run(args: list[str]) -> dict[str, object]:
        if args[0] == "has-session":
            return {"ok": bool(created)}
        if args[0] == "new-session":
            created.append(args)
        else:
            assert args[0] == "list-panes"
        return {"ok": True, "stdout": "%1"}

    monkeypatch.setattr("tmux_dashboard.actions._run_tmux", run)
    url = "/api/actions/create_dashboard_pane"
    assert client.post(url, json={}, headers=headers).get_json()["pane_id"] == "%1"
    assert created[0][4:8] == ["-x", "91", "-y", "241"]
    assert client.post(url, json={}, headers=headers).get_json()["code"] == "PANE_LIMIT_EXCEEDED"


def test_health_endpoint():
    app = create_app()
    client = app.test_client()

    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.get_json() == {"ok": True}


def test_snapshot_requires_auth():
    app = create_app()
    client = app.test_client()

    resp = client.get("/api/snapshot")
    assert resp.status_code == 401
    assert resp.get_json()["ok"] is False


def test_auth_login_invalid_credentials():
    app = create_app()
    client = app.test_client()

    resp = client.post("/api/auth/login", json={"user": "x", "password": "y"})
    assert resp.status_code == 401
    assert resp.get_json()["ok"] is False


def test_auth_login_rate_limit(monkeypatch):
    monkeypatch.setenv("DASHBOARD_LOGIN_ATTEMPT_LIMIT", "2")
    monkeypatch.setenv("DASHBOARD_LOGIN_WINDOW_SEC", "600")
    monkeypatch.setenv("DASHBOARD_LOGIN_LOCK_SEC", "900")
    app = create_app()
    client = app.test_client()

    resp1 = client.post("/api/auth/login", json={"user": "x", "password": "y"})
    assert resp1.status_code == 401

    resp2 = client.post("/api/auth/login", json={"user": "x", "password": "y"})
    assert resp2.status_code == 401

    resp3 = client.post("/api/auth/login", json={"user": "x", "password": "y"})
    assert resp3.status_code == 429
    assert resp3.get_json()["ok"] is False


def test_auth_login_rate_limit_uses_forwarded_ip_for_loopback_proxy(monkeypatch):
    monkeypatch.setenv("DASHBOARD_LOGIN_ATTEMPT_LIMIT", "1")
    monkeypatch.setenv("DASHBOARD_LOGIN_WINDOW_SEC", "600")
    monkeypatch.setenv("DASHBOARD_LOGIN_LOCK_SEC", "900")
    app = create_app()
    client = app.test_client()

    resp1 = client.post(
        "/api/auth/login",
        json={"user": "x", "password": "y"},
        headers={"X-Forwarded-For": "198.51.100.10"},
    )
    assert resp1.status_code == 401

    # Different forwarded client IP should not hit the lockout bucket.
    resp2 = client.post(
        "/api/auth/login",
        json={"user": "x", "password": "y"},
        headers={"X-Forwarded-For": "198.51.100.11"},
    )
    assert resp2.status_code == 401


def test_auth_login_rate_limit_ignores_forwarded_ip_when_not_loopback(monkeypatch):
    monkeypatch.setenv("DASHBOARD_LOGIN_ATTEMPT_LIMIT", "1")
    monkeypatch.setenv("DASHBOARD_LOGIN_WINDOW_SEC", "600")
    monkeypatch.setenv("DASHBOARD_LOGIN_LOCK_SEC", "900")
    app = create_app()
    client = app.test_client()

    resp1 = client.post(
        "/api/auth/login",
        json={"user": "x", "password": "y"},
        headers={"X-Forwarded-For": "198.51.100.20"},
        environ_overrides={"REMOTE_ADDR": "203.0.113.40"},
    )
    assert resp1.status_code == 401

    # For non-loopback remote addresses, lockout is keyed by remote_addr.
    resp2 = client.post(
        "/api/auth/login",
        json={"user": "x", "password": "y"},
        headers={"X-Forwarded-For": "198.51.100.21"},
        environ_overrides={"REMOTE_ADDR": "203.0.113.40"},
    )
    assert resp2.status_code == 429
    assert resp2.get_json()["ok"] is False


def _login_and_get_token(client, user: str = "test-user", password: str = "test-password") -> str:
    resp = client.post("/api/auth/login", json={"user": user, "password": password})
    assert resp.status_code == 200
    json = resp.get_json()
    assert json["ok"] is True
    assert json["token"]
    return str(json["token"])


def test_auth_session_and_snapshot_with_token(monkeypatch):
    monkeypatch.setenv("DASHBOARD_AUTH_USER", "tester")
    monkeypatch.setenv("DASHBOARD_AUTH_PASSWORD", "pass123")
    monkeypatch.setattr(
        "tmux_dashboard.app.collect_tmux_state",
        lambda: {"available": True, "running": True, "error": "", "sessions": []},
    )
    monkeypatch.setattr(
        "tmux_dashboard.app.collect_network_state",
        lambda: {"listening_servers": [], "ssh_connections": [], "ssh_tunnels": []},
    )

    app = create_app()
    client = app.test_client()
    token = _login_and_get_token(client, "tester", "pass123")
    headers = {"Authorization": f"Bearer {token}"}

    session_resp = client.get("/api/auth/session", headers=headers)
    assert session_resp.status_code == 200
    assert session_resp.get_json()["authenticated"] is True
    assert session_resp.get_json()["user"] == "tester"

    snapshot_resp = client.get("/api/snapshot", headers=headers)
    assert snapshot_resp.status_code == 200
    assert snapshot_resp.get_json()["tmux"]["available"] is True


def test_disabled_action_returns_403(monkeypatch):
    monkeypatch.setenv("DASHBOARD_ALLOWED_ACTIONS", "select_pane")
    app = create_app()
    client = app.test_client()
    token = _login_and_get_token(client)
    headers = {"Authorization": f"Bearer {token}"}

    resp = client.post("/api/actions/kill_session", json={"target_session": "x"}, headers=headers)
    assert resp.status_code == 403
    assert resp.get_json()["ok"] is False


def test_action_failure_response_is_sanitized(monkeypatch):
    monkeypatch.setattr(
        "tmux_dashboard.app.execute_action",
        lambda action, payload, **kwargs: {
            "ok": False,
            "stdout": "internal-stdout",
            "stderr": "/srv/app/private/path",
            "returncode": 1,
            "code": "TMUX_ACTION_FAILED",
        },
    )
    app = create_app()
    client = app.test_client()
    token = _login_and_get_token(client)
    headers = {"Authorization": f"Bearer {token}"}

    resp = client.post("/api/actions/send_keys", json={"target_pane": "%1", "keys": ["Enter"]}, headers=headers)
    assert resp.status_code == 400
    payload = resp.get_json()
    assert payload["ok"] is False
    assert payload["error"] == "action failed"
    assert payload["code"] == "TMUX_ACTION_FAILED"
    assert "stderr" not in payload
    assert "stdout" not in payload


def test_create_dashboard_pane_action_returns_pane_id(monkeypatch):
    monkeypatch.setattr(
        "tmux_dashboard.app.execute_action",
        lambda action, payload, **kwargs: {
            "ok": True,
            "pane_id": "%42",
            "session": "tmux-dashboard",
        },
    )
    app = create_app()
    client = app.test_client()
    token = _login_and_get_token(client)
    headers = {"Authorization": f"Bearer {token}"}

    resp = client.post("/api/actions/create_dashboard_pane", json={}, headers=headers)
    assert resp.status_code == 200
    assert resp.get_json() == {"ok": True, "pane_id": "%42", "session": "tmux-dashboard"}


def test_create_dashboard_pane_action_sanitizes_limit_exceeded_error(monkeypatch):
    monkeypatch.setattr(
        "tmux_dashboard.app.execute_action",
        lambda action, payload, **kwargs: {
            "ok": False,
            "code": "PANE_LIMIT_EXCEEDED",
            "error": "pane limit exceeded",
            "stderr": "raw-stderr",
            "stdout": "raw-stdout",
        },
    )
    app = create_app()
    client = app.test_client()
    token = _login_and_get_token(client)
    headers = {"Authorization": f"Bearer {token}"}

    resp = client.post("/api/actions/create_dashboard_pane", json={}, headers=headers)
    assert resp.status_code == 400
    payload = resp.get_json()
    assert payload == {"ok": False, "error": "action failed", "code": "PANE_LIMIT_EXCEEDED"}


def test_pane_detail_requires_auth():
    app = create_app()
    client = app.test_client()

    resp = client.get("/api/panes/%251")
    assert resp.status_code == 401
    assert resp.get_json()["ok"] is False


def test_pane_detail_returns_404_when_not_found(monkeypatch):
    monkeypatch.setattr("tmux_dashboard.app.collect_pane_detail", lambda pane_id, **kwargs: None)
    app = create_app()
    client = app.test_client()
    token = _login_and_get_token(client)

    resp = client.get("/api/panes/%251", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 404
    assert resp.get_json()["ok"] is False


def test_pane_detail_returns_detail(monkeypatch):
    monkeypatch.setenv("DASHBOARD_ALLOWED_ACTIONS", "send_keys,select_pane")
    monkeypatch.setattr(
        "tmux_dashboard.app.collect_pane_detail",
        lambda pane_id, **kwargs: {
            "session": {"name": "s0", "attached": True},
            "window": {"id": "@1", "index": 0, "name": "w0", "active": True},
            "pane": {
                "id": pane_id,
                "index": 1,
                "active": True,
                "pid": "123",
                "current_command": "zsh",
                "current_path": "/tmp",
                "title": "pane-title",
                "process": {"command": "zsh"},
            },
            "output": "line1\nline2\n",
        },
    )
    app = create_app()
    client = app.test_client()
    token = _login_and_get_token(client)

    resp = client.get("/api/panes/%251", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    payload = resp.get_json()
    assert payload["ok"] is True
    assert payload["pane"]["id"] == "%1"
    assert "line1" in payload["output"]
    assert payload["allowed_actions"] == ["select_pane", "send_keys"]


def _pane_detail_payload(*, elapsed: str = "00:01", output: str = "line1\n") -> dict[str, object]:
    return {
        "session": {"name": "s0", "attached": True},
        "window": {"id": "@1", "index": 0, "name": "w0", "active": True},
        "pane": {"id": "%1", "index": 0, "process": {"command": "zsh", "elapsed": elapsed}},
        "output": output,
    }


def _tmux_state_payload(*, elapsed: str = "00:01", title: str = "t") -> dict[str, object]:
    pane = {"id": "%1", "title": title, "process": {"command": "zsh", "elapsed": elapsed}}
    return {"running": True, "sessions": [{"name": "s0", "windows": [{"id": "@1", "panes": [pane]}]}]}


@pytest.mark.parametrize(
    ("path", "collector", "initial", "only_elapsed_changed", "content_changed"),
    [
        (
            "/api/panes/%251",
            "collect_pane_detail",
            _pane_detail_payload(),
            _pane_detail_payload(elapsed="00:04"),
            _pane_detail_payload(output="line2\n"),
        ),
        (
            "/api/snapshot",
            "collect_tmux_state",
            _tmux_state_payload(),
            _tmux_state_payload(elapsed="00:04"),
            _tmux_state_payload(title="changed"),
        ),
    ],
)
def test_polling_endpoints_support_conditional_requests(
    monkeypatch, path, collector, initial, only_elapsed_changed, content_changed
):
    current = {"value": initial}
    monkeypatch.setattr("tmux_dashboard.app.collect_network_state", lambda: {})
    monkeypatch.setattr(f"tmux_dashboard.app.{collector}", lambda *_args, **kwargs: current["value"])
    client = create_app().test_client()
    headers = {"Authorization": f"Bearer {_login_and_get_token(client)}"}

    first = client.get(path, headers=headers)
    assert first.status_code == 200
    assert "elapsed" in first.get_data(as_text=True)
    etag = first.headers["ETag"]
    assert etag.startswith('W/"')
    conditional = {**headers, "If-None-Match": etag}

    current["value"] = only_elapsed_changed
    unchanged = client.get(path, headers=conditional)
    assert unchanged.status_code == 304
    assert unchanged.data == b""
    assert unchanged.headers["ETag"] == etag

    current["value"] = content_changed
    changed = client.get(path, headers=conditional)
    assert changed.status_code == 200
    assert changed.headers["ETag"] != etag

    assert client.get(path, headers={"If-None-Match": etag}).status_code == 401


def test_cors_allows_conditional_requests(monkeypatch):
    monkeypatch.setenv("DASHBOARD_CORS_ORIGINS", "http://localhost:3000")
    client = create_app().test_client()

    resp = client.options("/api/snapshot", headers={"Origin": "http://localhost:3000"})

    assert "If-None-Match" in resp.headers["Access-Control-Allow-Headers"]
    assert resp.headers["Access-Control-Expose-Headers"] == "ETag"


def test_session_windows_requires_auth():
    app = create_app()
    client = app.test_client()

    resp = client.get("/api/sessions/dev/windows")
    assert resp.status_code == 401
    assert resp.get_json()["ok"] is False


def test_session_windows_returns_404_when_not_found(monkeypatch):
    monkeypatch.setattr("tmux_dashboard.app.collect_session_windows", lambda _session_name: None)
    app = create_app()
    client = app.test_client()
    token = _login_and_get_token(client)

    resp = client.get("/api/sessions/missing/windows", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 404
    assert resp.get_json()["ok"] is False


def test_session_windows_returns_windows(monkeypatch):
    monkeypatch.setattr(
        "tmux_dashboard.app.collect_session_windows",
        lambda session_name: {
            "session": session_name,
            "windows": [
                {
                    "id": "@1",
                    "index": 0,
                    "name": "editor",
                    "active": True,
                    "pane_count": 1,
                    "panes": [
                        {
                            "id": "%1",
                            "index": 0,
                            "active": True,
                            "pid": "123",
                            "current_command": "vim",
                            "current_path": "/tmp",
                            "title": "app.py",
                            "process": {},
                        }
                    ],
                }
            ],
        },
    )
    app = create_app()
    client = app.test_client()
    token = _login_and_get_token(client)

    resp = client.get("/api/sessions/dev/windows", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    payload = resp.get_json()
    assert payload["ok"] is True
    assert payload["session"] == "dev"
    assert len(payload["windows"]) == 1
    assert payload["windows"][0]["panes"][0]["id"] == "%1"


def test_auth_secret_is_auto_generated_when_missing(monkeypatch):
    monkeypatch.delenv("DASHBOARD_AUTH_SECRET", raising=False)
    cfg = load_config()
    assert isinstance(cfg.auth_secret, str)
    assert len(cfg.auth_secret) >= 32


def test_old_token_is_invalid_after_restart_like_reinit_when_secret_is_auto_generated(monkeypatch):
    monkeypatch.setenv("DASHBOARD_AUTH_USER", "admin")
    monkeypatch.setenv("DASHBOARD_AUTH_PASSWORD", "hogehoge")
    monkeypatch.delenv("DASHBOARD_AUTH_SECRET", raising=False)

    app1 = create_app()
    client1 = app1.test_client()
    token = _login_and_get_token(client1, "admin", "hogehoge")

    # Simulate restart-like reinitialization: no fixed secret => new secret.
    app2 = create_app()
    client2 = app2.test_client()
    resp = client2.get("/api/auth/session", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 401
    assert resp.get_json()["authenticated"] is False


def test_old_token_remains_valid_after_restart_like_reinit_when_secret_is_fixed(monkeypatch):
    monkeypatch.setenv("DASHBOARD_AUTH_USER", "admin")
    monkeypatch.setenv("DASHBOARD_AUTH_PASSWORD", "hogehoge")
    monkeypatch.setenv("DASHBOARD_AUTH_SECRET", "fixed-secret-for-tests")

    app1 = create_app()
    client1 = app1.test_client()
    token = _login_and_get_token(client1, "admin", "hogehoge")

    # Simulate restart-like reinitialization: fixed secret => token remains valid.
    app2 = create_app()
    client2 = app2.test_client()
    resp = client2.get("/api/auth/session", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.get_json()["authenticated"] is True


def test_prod_requires_auth_secret(monkeypatch):
    monkeypatch.setenv("DASHBOARD_ENV", "prod")
    monkeypatch.setenv("DASHBOARD_AUTH_USER", "admin")
    monkeypatch.setenv("DASHBOARD_AUTH_PASSWORD", "hogehoge")
    monkeypatch.setenv("DASHBOARD_ENV_FILE", "/tmp/tmux_dashboard_nonexistent.env")
    monkeypatch.delenv("DASHBOARD_AUTH_SECRET", raising=False)

    try:
        load_config()
        assert False, "load_config should raise ValueError in production when auth secret is missing"
    except ValueError as e:
        assert "DASHBOARD_AUTH_SECRET" in str(e)


def test_resolve_client_ip_prefers_real_ip_over_forwarded_for_on_loopback():
    req = SimpleNamespace(
        remote_addr="127.0.0.1",
        headers={"X-Forwarded-For": "198.51.100.10, 127.0.0.1", "X-Real-IP": "198.51.100.20"},
    )
    assert _resolve_client_ip(req) == "198.51.100.20"


def test_resolve_client_ip_falls_back_to_forwarded_for_when_real_ip_absent():
    req = SimpleNamespace(
        remote_addr="127.0.0.1",
        headers={"X-Forwarded-For": "198.51.100.10, 127.0.0.1", "X-Real-IP": ""},
    )
    assert _resolve_client_ip(req) == "198.51.100.10"


def test_resolve_client_ip_uses_real_ip_on_ipv6_loopback():
    req = SimpleNamespace(
        remote_addr="::1",
        headers={"X-Forwarded-For": "", "X-Real-IP": "198.51.100.30"},
    )
    assert _resolve_client_ip(req) == "198.51.100.30"


def test_resolve_client_ip_ignores_forwarded_headers_for_non_loopback():
    req = SimpleNamespace(
        remote_addr="203.0.113.9",
        headers={"X-Forwarded-For": "198.51.100.40", "X-Real-IP": "198.51.100.41"},
    )
    assert _resolve_client_ip(req) == "203.0.113.9"


def test_directories_requires_auth():
    app = create_app()
    client = app.test_client()

    resp = client.get("/api/directories")
    assert resp.status_code == 401
    assert resp.get_json()["ok"] is False


def test_directories_lists_subdirectories_with_auth(monkeypatch, tmp_path):
    monkeypatch.setenv("DASHBOARD_AUTH_USER", "admin")
    monkeypatch.setenv("DASHBOARD_AUTH_PASSWORD", "hogehoge")
    (tmp_path / "docs").mkdir()
    (tmp_path / ".secret").mkdir()
    (tmp_path / "readme.md").write_text("text", encoding="utf-8")

    app = create_app()
    client = app.test_client()
    token = _login_and_get_token(client, "admin", "hogehoge")

    resp = client.get(
        f"/api/directories?path={tmp_path}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    assert resp.get_json() == {
        "ok": True,
        "path": str(tmp_path),
        "parent": str(tmp_path.parent),
        "directories": [{"name": "docs", "path": str(tmp_path / "docs")}],
    }

    resp_hidden = client.get(
        f"/api/directories?path={tmp_path}&include_hidden=1",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp_hidden.status_code == 200
    assert resp_hidden.get_json()["directories"] == [
        {"name": ".secret", "path": str(tmp_path / ".secret")},
        {"name": "docs", "path": str(tmp_path / "docs")},
    ]


def test_directories_returns_structured_error_for_invalid_path(monkeypatch):
    monkeypatch.setenv("DASHBOARD_AUTH_USER", "admin")
    monkeypatch.setenv("DASHBOARD_AUTH_PASSWORD", "hogehoge")

    app = create_app()
    client = app.test_client()
    token = _login_and_get_token(client, "admin", "hogehoge")

    resp = client.get(
        "/api/directories?path=not-absolute",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 400
    assert resp.get_json() == {
        "ok": False,
        "error": "invalid path",
        "code": "INVALID_PATH",
    }
