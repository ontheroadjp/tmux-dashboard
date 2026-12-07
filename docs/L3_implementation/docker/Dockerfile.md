# docker/Dockerfile

Linux ホスト向け単一コンテナ image の定義。build context は repository root（`docker/compose.yml` の `context: ..`）。

## 構成

3 stage。根拠: `docker/Dockerfile`

1. `frontend-build`: `npm ci` → `npm run build` → `npm prune --omit=dev`。
2. `tmux-build`: `TMUX_VERSION`（既定 3.6）の tmux を source から build し `/opt/tmux` へ install する。
3. runtime（`node:22-bookworm-slim`）: python3 + venv、procps（ps）、lsof を apt で導入し、backend venv に `backend/requirements.txt` を install。frontend build 成果物と tmux binary を copy する。

## 設計判断

- **tmux を source build する**: tmux client/server は version が一致しないと通信できない（不一致時は "server exited unexpectedly"）。ホストの tmux server を操作するため、distro package ではなく host version に合わせて build できるようにした。
- **非 root 実行**: image 既定の `node` user を build arg `APP_UID` / `APP_GID` でホスト user の uid/gid に remap する。tmux socket（mode 0700 の `/tmp/tmux-<uid>`）へ到達するため。
- `DASHBOARD_ENV=prod` / `NODE_ENV=production` を固定する。`DASHBOARD_AUTH_SECRET` が必須になり、frontend の cookie は `Secure` になる。

## 統合ポイント

- 起動は `docker/entrypoint.sh`、build/run 設定は `docker/compose.yml`。
- build context から除外するものは `docker/Dockerfile.dockerignore`（BuildKit が Dockerfile 隣接の `<Dockerfile>.dockerignore` を優先する）。

## 注意事項

- host の tmux version を変えたら `TMUX_VERSION` を合わせて rebuild する。
- build 時に GitHub から tmux release tarball を取得する（network 必須）。
