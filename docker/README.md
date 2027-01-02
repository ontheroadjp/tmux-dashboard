# tmux-dashboard (Docker)

Run tmux-dashboard in a single container on a Linux host. The container observes and controls the **host** tmux server by bind-mounting the host tmux socket directory. All Docker-related files live in this directory; the non-Docker setup (launchd / systemd) is unchanged.

## Prerequisites

- Linux host with Docker Engine and the Compose plugin
- A running tmux server on the host
- macOS Docker Desktop is not supported (the tmux socket cannot be shared across its VM)

## Quick start

```bash
cp docker/.env.example docker/.env
# edit docker/.env: credentials, DASHBOARD_UID/GID (`id -u` / `id -g`), TMUX_VERSION (`tmux -V`)
docker compose -f docker/compose.yml --env-file docker/.env up -d --build
```

Open `http://127.0.0.1:4000` (or `DASHBOARD_PUBLISH_PORT`). Stop with:

```bash
docker compose -f docker/compose.yml --env-file docker/.env down
```

## Files

| File | Purpose |
|---|---|
| `Dockerfile` | multi-stage image: Next.js build, tmux build, runtime (gunicorn + `next start`) |
| `Dockerfile.dockerignore` | build-context exclusions (picked up by BuildKit next to the Dockerfile) |
| `compose.yml` | default service definition (bridge network, loopback-only port) |
| `compose.host.yml` | opt-in override sharing the host PID and network namespaces |
| `compose.notify-history.yml` | opt-in override bind-mounting the host `notify-history/` directory read-only |
| `entrypoint.sh` | starts backend and frontend, exits when either stops |
| `.env.example` | template for `docker/.env` (git-ignored) |

## Configuration (`docker/.env`)

| Variable | Default | Meaning |
|---|---|---|
| `DASHBOARD_AUTH_USER` / `DASHBOARD_AUTH_PASSWORD` | required | login credentials |
| `DASHBOARD_AUTH_SECRET` | required | token signing secret (the image runs with `DASHBOARD_ENV=prod`) |
| `DASHBOARD_ALLOWED_ACTIONS` | `all` | allowed tmux actions |
| `DASHBOARD_PANE_OUTPUT_COLOR_MODE` | unset | `plain`, `standard`, or `alacritty` |
| `DASHBOARD_PANE_OUTPUT_COLOR` | `1` | Legacy fallback if no mode is selected. Set to `0` for plain text. |
| `DASHBOARD_ALACRITTY_CONFIG` | unset | Container path to the Alacritty TOML file when using `alacritty` mode. |
| `DASHBOARD_NOTIFY_HISTORY_PATH` | unset | Container path to `notify-slack.sh`'s `history.jsonl` (set automatically by `compose.notify-history.yml`). |
| `NOTIFY_HISTORY_DIR` | unset | Host `notify-history/` directory for `compose.notify-history.yml` (e.g. `~/.local/state/claude-code-kit/notify-history`). |
| `DASHBOARD_UID` / `DASHBOARD_GID` | `1000` | uid/gid of the host user owning the tmux server; the container user is remapped to it at build time |
| `TMUX_VERSION` | `3.6` | tmux release built into the image; must match the host `tmux -V` |
| `TMUX_SOCKET_DIR` | `/tmp/tmux-1000` | host socket directory (`/tmp/tmux-<uid>`, or under `$TMUX_TMPDIR`) |
| `DASHBOARD_PUBLISH_PORT` | `4000` | host loopback port for the web UI |

For `alacritty` mode, use a Compose override to mount the host's Alacritty configuration and any imported themes read-only at paths resolvable inside the container. Set `DASHBOARD_ALACRITTY_CONFIG` to the main TOML's container path. Absolute imports need matching container paths and `~/` imports resolve under the backend user's container home. Run Compose `up -d` with the same env file and compose options to recreate the container after changing the settings.

Changing `DASHBOARD_UID`, `DASHBOARD_GID` or `TMUX_VERSION` requires a rebuild (`--build`).

## Optional: Slack notification history (`/agents`)

By default the container does not mount host state directories, so `/agents` still lists running AI agent panes but reports that no notification history is available. To expose `core-toolkit-for-claude`'s `notify-slack.sh` history read-only inside the container, set `NOTIFY_HISTORY_DIR` in `docker/.env` to the existing host `notify-history/` directory (for example `/home/<user>/.local/state/claude-code-kit/notify-history`) and include `docker/compose.notify-history.yml`:

```bash
docker compose -f docker/compose.yml -f docker/compose.notify-history.yml --env-file docker/.env up -d
```

Mount the `notify-history/` directory rather than `history.jsonl` directly so atomic `os.replace` updates from the host remain visible inside the container. Ensure the host directory already exists before starting Compose so Docker does not create it as root.

## Optional: host PID and network namespaces

By default the container has its own PID and network namespaces, so process details of pane processes and SSH connection/tunnel candidates are not available (they appear empty). To see them:

```bash
docker compose -f docker/compose.yml -f docker/compose.host.yml --env-file docker/.env up -d --build
```

This sets `pid: host` and `network_mode: host`, which weakens container isolation. The frontend then listens on `127.0.0.1:${DASHBOARD_FRONTEND_PORT:-4000}` and the backend on `127.0.0.1:${DASHBOARD_BACKEND_PORT:-10323}` of the host. Set these variables if a native tmux-dashboard already uses those ports. `DASHBOARD_PUBLISH_PORT` is not used in this mode.

## Behavior summary

| Feature | default | with `compose.host.yml` |
|---|---|---|
| session / window / pane listing, key sending, pane output | yes | yes |
| AI agent pane listing (`/agents`) | yes | yes |
| Slack notification history (`/agents`) | with `compose.notify-history.yml` | with `compose.notify-history.yml` |
| process info per pane (`ps`) | not available | yes |
| SSH connections / tunnels | not available | yes (as the container user) |

## Security notes

- Mounting the tmux socket lets the container control the host tmux server. This is the purpose of the dashboard; restrict it with `DASHBOARD_ALLOWED_ACTIONS`.
- The web UI is published on host loopback only. For remote access, use Tailscale Serve, the standard path (see `docs/manual/tailscale.md`). A VPS Nginx reverse proxy is an optional alternative (see `docs/manual/tunnel-and-nginx.md`). The login cookie is `Secure`, so use `http://127.0.0.1` / `localhost` or HTTPS.
- The container runs as a non-root user with `no-new-privileges` and all capabilities dropped.
- Never commit `docker/.env`.

## Limitations

- Linux hosts only.
- The image bundles its own tmux; a version mismatch with the host server makes tmux fail with "server exited unexpectedly".
- Registry publishing and CI image builds are not provided.
