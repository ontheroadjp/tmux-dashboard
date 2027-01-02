# Design Decisions

Cross-cutting design decisions, rejected alternatives, and external constraints that are not obvious from a single code file.

## AI Agent Panes & Slack Notification History (`/agents`, `#170`)

- **Local history contract instead of `tmux capture-pane` reconstruction** (根拠: `backend/tmux_dashboard/agents.py`, `backend/tmux_dashboard/config.py`):
  - Adopted reading the local schema-v1 JSONL history written by `core-toolkit-for-claude`'s `notify-slack.sh` (`notify-history/history.jsonl`).
  - Rejected reconstructing Slack notifications from `tmux capture-pane` output because event types and message titles cannot be recovered reliably from terminal scrollback.
- **Tmux server restart isolation and shell exclusion** (根拠: `backend/tmux_dashboard/agents.py`, `backend/tmux_dashboard/routes.py`):
  - `GET /api/agents` queries `tmux list-panes -a` including `#{pid}` (tmux server PID) directly instead of reusing `collect_tmux_state()`. This matches history records by `(tmux_server_pid, pane_id)` so messages recorded before a tmux server restart never appear on reused pane IDs, works in standard Docker without `pid: host`, and structurally excludes host paths (`pane_current_path`, `ps` command lines, and `history_path`) from the API response.
  - Recognized shells are unconditionally excluded from agent detection so exited agents disappear immediately even when a stale OSC pane title remains.
- **Opt-in read-only directory mount in Docker** (根拠: `docker/compose.notify-history.yml`, `docker/compose.yml`, `docker/README.md`):
  - Provided `docker/compose.notify-history.yml` as an opt-in override rather than adding an unconditional bind mount to `docker/compose.yml`, because Docker creates missing bind-mount host targets as `root:root` (which would break host `notify-slack.sh` writes on hosts without the directory).
  - Mounted the `notify-history/` directory read-only (`:ro`) rather than `history.jsonl` directly, because `notify-slack.sh` updates `history.jsonl` via atomic `os.replace`; a single-file bind mount stays pinned to the unlinked inode and stops seeing updates.
