# tmux-dashboard

ローカル Mac 上の tmux セッションを、スマートフォンを含むブラウザから確認・操作する Web ダッシュボードです。

## Features

- tmux session / window / pane の状態を 3 秒 polling で表示
- 稼働中の AI エージェントペイン（Claude Code / Codex / Gemini / Antigravity CLI `agy`）とローカル Slack 通知履歴を一覧表示する `/agents` ページ
- pane PID の process 情報と直近出力を表示（ペイン詳細画面では、出力の文字を選択・コピーするための表示に切り替え可能）
- listening server、SSH connection、SSH tunnel 候補を表示
- ペイン詳細画面のサイドバーに任意の pane をピン留めして常時表示（ブラウザごとに保存）
- キー送信、pane/window 選択・削除、session 切替、window 作成、pane 分割、専用セッション `tmux-dashboard` への新規ペイン作成、シェルペイン向け GUI ディレクトリピッカーによる `cd` 実行
- `DASHBOARD_ALLOWED_ACTIONS` による操作許可の制限
- ID/password + Bearer token によるアプリ認証と、Tailscale Serve による tailnet 内限定の HTTPS アクセス（VPS Nginx mTLS/CRL は任意構成）
- bootstrap、doctor、monitor、test、launchd 運用 script

実装根拠: `backend/tmux_dashboard/collectors.py`, `backend/tmux_dashboard/actions.py`, `scripts/`

## Installation

Prerequisites:

- Python 3
- Node.js + npm
- tmux 3.1a 以降
- 別端末からアクセスする場合は Tailscale（標準）
- 任意の VPS/mTLS 構成を使う場合のみ autossh と macOS launchd

非破壊 bootstrap:

```bash
./scripts/bootstrap.sh
```

既存 `.env` は上書きせず、service の start/stop/reload も行いません。frontend build まで行う場合:

```bash
./scripts/bootstrap.sh --build
```

既存 backend venv の Python バージョンが作成時と異なる場合、bootstrap は依存関係の導入を停止します。`./scripts/doctor.sh` でバージョンと backend 依存関係の読み込みを診断できます。

手動 install:

```bash
cd backend
python3 -m venv venv
./venv/bin/pip install -r requirements.txt

cd ../frontend
npm install

cd ..
cp backend/.env.dev.example backend/.env.dev
cp frontend/.env.dev.example frontend/.env.dev
```

## Usage

Frontend development:

```bash
cd frontend
npm run dev
```

Frontend は `http://127.0.0.1:4000` で起動します。接続先 backend は `frontend/.env.dev` の `BACKEND_API_BASE` で選択します。

Backend development:

```bash
cd backend
./venv/bin/python run.py
```

Backend は既定で `http://127.0.0.1:5001` に bind します。

Test:

```bash
./scripts/test.sh
./scripts/test.sh backend
./scripts/test.sh frontend
cd frontend && npm test
bash scripts/tests/test_venv.sh
```

コンテナ外でのローカル実行では、実際の tmux を使う backend test は理由付きで skip されます（詳細は `docs/L2_development/test.md` を参照）。

診断と状態表示:

```bash
./scripts/doctor.sh
./scripts/doctor.sh --logs
./scripts/monitor.sh
```

Production (macOS):

```bash
cd frontend && npm run build
cd ..
./launchd/render-prod-files.sh
```

生成した plist を `~/Library/LaunchAgents/` へ配置して load します。詳細は `launchd/README.md` を参照してください。tunnel は任意の VPS/mTLS 構成でのみ使います。

```bash
./launchd/status-prod.sh
./launchd/restart-prod.sh backend
./launchd/restart-prod.sh frontend
./launchd/stop-prod.sh all
```

Docker (Linux host, single container; see `docker/README.md`):

```bash
cp docker/.env.example docker/.env   # edit credentials, uid/gid, tmux version
docker compose -f docker/compose.yml --env-file docker/.env up -d --build
```

Production (Linux):

```bash
cd frontend && npm run build
cd ..
bash systemd/install.sh
systemctl --user start tmux-dashboard-backend tmux-dashboard-frontend
```

別端末からのアクセス（標準: Tailscale）:

```bash
tailscale serve --bg 4000   # Linux。macOS は 10322、Docker は DASHBOARD_PUBLISH_PORT
tailscale serve status      # アクセス先の HTTPS URL を表示
```

Linux では、事前に一度だけ `sudo tailscale set --operator=$USER` を実行するか、`tailscale serve --bg` に `sudo` を付けてください。

ビルドから別の Tailscale 端末でのログインまでの手順は `docs/manual/tailscale.md` にまとめています。VPS Nginx + mTLS を使う任意構成は `docs/manual/tunnel-and-nginx.md` を参照してください。

Manual frontend restart on Linux:

```bash
cd frontend && npm run restart
```

## Design Principles

- **ローカルサービスを直接公開しない**: production の Flask と Next.js は host の `127.0.0.1` だけで待ち受け、外部アクセスは標準で Tailscale Serve を経由します。VPS Nginx と autossh reverse tunnel は任意構成です。
- **多重防御**: tailnet への参加、アプリ認証、login rate limit を組み合わせます。任意の VPS 構成では mTLS と CRL も使います。
- **token を browser JavaScript に渡さない**: Next.js Route Handler が backend token を HttpOnly cookie に保存します。
- **最小権限の tmux 操作**: action は allowlist で制限し、失敗 response に stdout/stderr を含めません。
- **機密情報を表示しない**: process/SSH command の password、token、secret、API key、Bearer token をマスクします。
- **No database**: token は署名付きで自己完結し、runtime state は tmux/OS から都度取得します。
- **template が source of truth**: launchd の生成済み start script/plist ではなく `launchd/templates/` を編集します。

詳細: `docs/L0_concept/policy.md`

## Architecture

```text
[Browser / Tailscale 端末]
    |
    | HTTPS (tailnet 内)
    v
[Tailscale Serve]
    |
    | HTTP (loopback)
    v
[Next.js 127.0.0.1:4000 Linux prod / 127.0.0.1:10322 macOS prod / :4000 dev]
    |
    | HTTP
    v
[Flask 127.0.0.1:10323 prod / :5001 dev]
    |
    | tmux / ps / lsof
    v
[macOS / Linux]
```

任意の VPS/mTLS 構成では、Tailscale Serve の代わりに次の経路を使います。

```text
[Browser] -- HTTPS + mTLS --> [VPS Nginx] -- autossh reverse tunnel --> [Next.js]
```

| Layer | Technology |
|---|---|
| Frontend | Next.js 15, React 19, TypeScript, MUI 7 |
| Backend | Python, Flask 3.1, itsdangerous, gunicorn |
| Runtime | macOS: launchd / Linux: systemd / Linux: Docker (`docker/`) |
| External ingress | 標準: Tailscale Serve (HTTPS) / 任意: autossh + VPS Nginx (HTTPS, mTLS, CRL) |

## Configuration

Git 追跡対象の template:

| File | Purpose |
|---|---|
| `backend/.env.dev.example` | backend development |
| `backend/.env.prod.example` | backend production |
| `frontend/.env.dev.example` | Next.js backend 接続先 |
| `frontend/.env.prod.example` | production backend 接続先 |
| `tunnel/.env.dev.example` | development reverse tunnel（任意: VPS/mTLS 構成） |
| `tunnel/.env.prod.example` | production reverse tunnel（任意: VPS/mTLS 構成） |

主要 backend 設定:

- `DASHBOARD_AUTH_USER`
- `DASHBOARD_AUTH_PASSWORD`
- `DASHBOARD_AUTH_SECRET`（production 必須）
- `DASHBOARD_AUTH_TOKEN_TTL_SEC`
- `DASHBOARD_ALLOWED_ACTIONS`
- `DASHBOARD_SESSION_WIDTH`（専用セッション `tmux-dashboard` の初期幅。既定 `70`）
- `DASHBOARD_SESSION_HEIGHT`（専用セッション `tmux-dashboard` の初期高さ。既定 `200`）
- `DASHBOARD_SESSION_MAX_PANES`（専用セッション `tmux-dashboard` のウィンドウあたり最大ペイン数。既定 `6`）
- `DASHBOARD_PANE_OUTPUT_COLOR_MODE`（`plain`、`standard`、`alacritty`）
- `DASHBOARD_PANE_OUTPUT_COLOR`（従来の設定。モードが未指定なら `0` でプレーン、`1` または未指定で標準カラー）
- `DASHBOARD_ALACRITTY_CONFIG`（拡張カラーで読み込む TOML のパス。既定は `~/.config/alacritty/alacritty.toml`。`XDG_CONFIG_HOME` があればそちらを使用）
- `DASHBOARD_CORS_ORIGINS`
- `DASHBOARD_LOGIN_ATTEMPT_LIMIT`
- `DASHBOARD_LOGIN_WINDOW_SEC`
- `DASHBOARD_LOGIN_LOCK_SEC`

### ペイン出力の配色

バックエンドの環境設定に `DASHBOARD_PANE_OUTPUT_COLOR_MODE` を指定する。通常起動では `backend/.env.dev` または `backend/.env.prod` を更新してバックエンドを再起動する。Docker は [Docker の設定手順](docker/README.md)を参照する。

| 値 | 表示 |
|---|---|
| `plain` | プレーンテキスト |
| `standard` | ダッシュボードの標準カラー |
| `alacritty` | Alacritty の既定の文字色・背景色と ANSI 16 色を読み取り専用で参照 |

`alacritty` は TOML のインポート順と親ファイルの上書きを反映する。設定を読み込めない場合は標準カラーを使う。テーマの変更を反映するにはバックエンドを再起動する。

## API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/health` | No | health check |
| POST | `/api/auth/login` | No | login and token issue |
| GET | `/api/auth/session` | Bearer | session verification |
| POST | `/api/auth/logout` | No | logout acknowledgement |
| GET | `/api/snapshot` | Bearer | tmux/network snapshot |
| GET | `/api/panes/<pane_id>` | Bearer | pane metadata, output, and allowed actions |
| GET | `/api/sessions/<session_name>/windows` | Bearer | lightweight tmux window/pane list for a session |
| GET | `/api/directories` | Bearer | read-only subdirectory listing for GUI directory picker |
| POST | `/api/actions/<action>` | Bearer | allowed tmux action |

詳細: `docs/L3_implementation/api.md`

## Documentation

- `docs/L0_concept/`: 目的と設計ポリシー
- `docs/L1_project/`: 全体像と repository 構造
- `docs/L2_development/`: 開発、運用、CI、test
- `docs/L3_implementation/`: 実装仕様と API
- `docs/manual/runbook.md`: 詳細運用ガイドの index
