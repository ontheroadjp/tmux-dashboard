from __future__ import annotations

import hashlib
import hmac
import ipaddress
import json
from typing import Callable

from flask import Flask, jsonify, request

from .auth import AuthService
from .config import AppConfig
from .directories import list_directories, parse_include_hidden


# ps elapsed time advances every second, so hashing it would make every poll look modified (#93).
VOLATILE_ETAG_KEYS = frozenset({"elapsed"})


def _without_volatile_keys(value: object) -> object:
    if isinstance(value, dict):
        return {
            key: _without_volatile_keys(item)
            for key, item in value.items()
            if key not in VOLATILE_ETAG_KEYS
        }
    if isinstance(value, list):
        return [_without_volatile_keys(item) for item in value]
    return value


def _conditional_json_response(req, payload: dict[str, object]):
    canonical = json.dumps(_without_volatile_keys(payload), sort_keys=True)
    response = jsonify(payload)
    # Weak: bodies sharing an ETag may still differ in the volatile keys.
    response.set_etag(hashlib.sha256(canonical.encode("utf-8")).hexdigest(), weak=True)
    return response.make_conditional(req)


def _is_loopback_ip(value: str) -> bool:
    try:
        return ipaddress.ip_address(value).is_loopback
    except ValueError:
        return False


def _resolve_client_ip(req) -> str:
    remote_addr = (req.remote_addr or "").strip()
    if _is_loopback_ip(remote_addr):
        # Prefer X-Real-IP set by Nginx ($remote_addr) — not spoofable by the client.
        # Fall back to X-Forwarded-For only when X-Real-IP is absent.
        real_ip = req.headers.get("X-Real-IP", "").strip()
        if real_ip:
            return real_ip
        forwarded_for = req.headers.get("X-Forwarded-For", "").strip()
        if forwarded_for:
            forwarded_ip = forwarded_for.split(",")[0].strip()
            if forwarded_ip:
                return forwarded_ip
    return remote_addr or "unknown"


def _authenticate_request(req, auth: AuthService) -> str | None:
    return auth.authenticate_bearer_token(req.headers.get("Authorization", ""))


def _add_cors_headers(req, response, cfg: AppConfig):
    origin = req.headers.get("Origin", "")
    if cfg.cors_origins and origin in cfg.cors_origins:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type,Authorization,If-None-Match"
        response.headers["Access-Control-Expose-Headers"] = "ETag"
        response.headers["Access-Control-Allow-Methods"] = "GET,POST,OPTIONS"
    return response


def _action_failed_response(code: str):
    return (
        jsonify(
            {
                "ok": False,
                "error": "action failed",
                "code": code,
            }
        ),
        400,
    )


def register_routes(
    app: Flask,
    cfg: AppConfig,
    auth: AuthService,
    *,
    execute_action_fn: Callable[[str, dict[str, object]], dict[str, object]],
    collect_tmux_state_fn: Callable[[], dict[str, object]],
    collect_network_state_fn: Callable[[], dict[str, object]],
    collect_pane_detail_fn: Callable[[str], dict[str, object] | None],
    collect_session_windows_fn: Callable[[str], dict[str, object] | None],
    collect_agent_panes_fn: Callable[[], dict[str, object]],
    list_directories_fn: Callable[..., tuple[dict[str, object], int]] = list_directories,
) -> None:
    def client_ip() -> str:
        return _resolve_client_ip(request)

    def authenticate_request() -> str | None:
        return _authenticate_request(request, auth)

    @app.after_request
    def add_cors_headers(response):
        return _add_cors_headers(request, response, cfg)

    @app.route("/api/health", methods=["GET"])
    def health():
        return jsonify({"ok": True})

    @app.route("/api/auth/login", methods=["POST"])
    def auth_login():
        ip = client_ip()
        now_ts = auth.now()
        if auth.is_login_locked(ip, now_ts):
            app.logger.warning("auth.login.locked ip=%s", ip)
            return jsonify({"ok": False, "error": "too many attempts, try again later"}), 429

        payload = request.get_json(silent=True) or {}
        user = str(payload.get("user", "")).strip()
        password = str(payload.get("password", "")).strip()

        # Compare both fields even on a username mismatch. JSON can contain lone surrogates (#80).
        user_matches = hmac.compare_digest(
            user.encode("utf-8", errors="surrogatepass"), cfg.auth_user.encode("utf-8", errors="surrogatepass"),
        )
        password_matches = hmac.compare_digest(
            password.encode("utf-8", errors="surrogatepass"), cfg.auth_password.encode("utf-8", errors="surrogatepass"),
        )
        if not (user_matches and password_matches):
            auth.register_login_failure(ip, now_ts)
            app.logger.warning("auth.login.failed ip=%s user=%s", ip, user or "<empty>")
            return jsonify({"ok": False, "error": "invalid credentials"}), 401

        token = auth.issue_token(user)
        auth.register_login_success(ip)
        app.logger.info("auth.login.success ip=%s user=%s", ip, user)
        return jsonify(
            {
                "ok": True,
                "token": token,
                "token_type": "Bearer",
                "expires_in": cfg.auth_token_ttl_sec,
                "user": user,
            }
        )

    @app.route("/api/auth/session", methods=["GET"])
    def auth_session():
        user = authenticate_request()
        if not user:
            return jsonify({"ok": False, "authenticated": False, "error": "unauthorized"}), 401

        return jsonify({"ok": True, "authenticated": True, "user": user})

    @app.route("/api/auth/logout", methods=["POST"])
    def auth_logout():
        return jsonify({"ok": True})

    @app.route("/api/snapshot", methods=["GET"])
    def snapshot():
        user = authenticate_request()
        if not user:
            return jsonify({"ok": False, "error": "unauthorized"}), 401

        return _conditional_json_response(
            request,
            {
                "tmux": collect_tmux_state_fn(),
                "network": collect_network_state_fn(),
                "allowed_actions": sorted(cfg.allowed_actions),
            },
        )

    @app.route("/api/agents", methods=["GET"])
    def agents():
        user = authenticate_request()
        if not user:
            return jsonify({"ok": False, "error": "unauthorized"}), 401

        return _conditional_json_response(request, collect_agent_panes_fn())

    @app.route("/api/panes/<pane_id>", methods=["GET"])
    def pane_detail(pane_id: str):
        user = authenticate_request()
        if not user:
            return jsonify({"ok": False, "error": "unauthorized"}), 401

        detail = collect_pane_detail_fn(pane_id)
        if detail is None:
            return jsonify({"ok": False, "error": f"pane '{pane_id}' not found"}), 404

        return _conditional_json_response(
            request,
            {"ok": True, **detail, "allowed_actions": sorted(cfg.allowed_actions)},
        )

    @app.route("/api/sessions/<session_name>/windows", methods=["GET"])
    def session_windows(session_name: str):
        user = authenticate_request()
        if not user:
            return jsonify({"ok": False, "error": "unauthorized"}), 401

        data = collect_session_windows_fn(session_name)
        if data is None:
            return jsonify({"ok": False, "error": f"session '{session_name}' not found"}), 404

        return jsonify({"ok": True, **data})

    @app.route("/api/directories", methods=["GET"])
    def directories():
        user = authenticate_request()
        if not user:
            return jsonify({"ok": False, "error": "unauthorized"}), 401

        raw_path = request.args.get("path")
        include_hidden = parse_include_hidden(request.args.get("include_hidden"))
        body, status = list_directories_fn(raw_path, include_hidden=include_hidden)
        return jsonify(body), status

    @app.route("/api/actions/<action>", methods=["POST", "OPTIONS"])
    def actions(action: str):
        if request.method == "OPTIONS":
            return ("", 204)

        user = authenticate_request()
        if not user:
            return jsonify({"ok": False, "error": "unauthorized"}), 401

        if action not in cfg.allowed_actions:
            return jsonify({"ok": False, "error": f"action '{action}' is disabled"}), 403

        payload = request.get_json(silent=True) or {}
        result = execute_action_fn(action, payload)
        if not result.get("ok"):
            app.logger.warning(
                "action.failed user=%s action=%s returncode=%s code=%s stderr=%s stdout=%s",
                user,
                action,
                result.get("returncode"),
                result.get("code", "TMUX_ACTION_FAILED"),
                result.get("stderr", ""),
                result.get("stdout", ""),
            )
            return _action_failed_response(str(result.get("code", "TMUX_ACTION_FAILED")))

        app.logger.info("action.success user=%s action=%s", user, action)

        return jsonify(result)
