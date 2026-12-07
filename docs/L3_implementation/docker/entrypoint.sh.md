# docker/entrypoint.sh

container の PID 1。backend（gunicorn）と frontend（`next start`）を起動する。根拠: `docker/entrypoint.sh`

## 動作

- backend は `127.0.0.1:${DASHBOARD_BACKEND_PORT:-10323}` に bind する（container 内 loopback のみ）。
- frontend は `${DASHBOARD_FRONTEND_HOST:-0.0.0.0}:${DASHBOARD_FRONTEND_PORT:-4000}` で listen する。
- `BACKEND_API_BASE` を backend の port から導出して export する（未設定時のみ）。frontend Route Handler が参照する（`frontend/app/api/_shared.ts`）。
- TERM/INT を trap して子プロセスへ転送する。どちらかのプロセスが終了したら残りも止め、非 0 で終了して compose の `restart` policy に再起動させる。

## 設計判断

- 1 container 2 process 構成: 両者は同一 host 上で密結合（backend は tmux を直接操作する）で、backend を外部公開しない既存方針（loopback bind）を維持しやすい。
- `wait -n` で監視するため bash が必要（`#!/bin/bash`、`set -euo pipefail`）。
