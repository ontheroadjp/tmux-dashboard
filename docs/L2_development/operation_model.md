# Operation Model

## 前提

- Python 3。CI は Python 3.12 を使用する。根拠: `.github/workflows/ci.yml:16-30`
- Node.js と npm。CI は Node.js 20 と `npm ci` を使用する。根拠: `.github/workflows/ci.yml:39-49`
- tmux 3.1a 以降。collector と action が CLI を実行し、`send_keys` が `copy-mode -q` を使う。根拠: `backend/tmux_dashboard/collectors.py:58-95`, `backend/tmux_dashboard/actions.py:13-94`
- macOS production には macOS launchd が必要。根拠: `launchd/templates/*.plist.tmpl`
- 別端末からのアクセスには Tailscale を標準で使う。手順: `docs/manual/tailscale.md`
- autossh は任意の VPS/mTLS 構成でのみ必要。根拠: `launchd/templates/start-tunnel-prod.sh.tmpl:10-34`
- Linux production には systemd user service が必要。根拠: `systemd/templates/`, `systemd/install.sh`
- Linux の Docker 実行には Docker Engine と Compose plugin が必要。根拠: `docker/compose.yml`, `docker/README.md`

## 初期セットアップ

推奨入口:

```bash
./scripts/bootstrap.sh
```

既存 env を上書きせず、不足 env の作成、backend venv/dependency、frontend dependency、launchd runtime file の生成を行う。service の start/stop/reload は行わない。frontend build も必要な場合は `./scripts/bootstrap.sh --build` を使う。

既存 backend venv の作成時と実行時の Python major/minor が異なる場合は依存関係の導入を停止し、再作成を案内する。`--skip-install` ではこの確認を行わない。

根拠: `scripts/bootstrap.sh:8-20`, `scripts/bootstrap.sh:58-125`

手動セットアップ:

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

根拠: `scripts/bootstrap.sh:73-108`, `backend/requirements.txt`, `frontend/package.json`

## Development

通常の frontend 開発:

```bash
cd frontend
npm run dev
```

`frontend/.env.dev` の `BACKEND_API_BASE` で backend を選択する。template の既定は `http://127.0.0.1:5001` である。

根拠: `frontend/package.json:scripts.dev`, `frontend/.env.dev.example:1-7`

backend も開発起動する場合:

```bash
cd backend
./venv/bin/python run.py
```

Flask は既定で `127.0.0.1:5001` に bind する。

根拠: `backend/run.py:7-10`

## Build And Test

```bash
./scripts/test.sh
./scripts/test.sh backend
./scripts/test.sh frontend
```

全体 test は backend pytest、frontend typecheck、frontend test、frontend build の順で実行する。コンテナ外でのローカル実行では、実際の tmux を使う backend test は理由付きで skip される（詳細は `docs/L2_development/test.md`）。

根拠: `scripts/test.sh:17-57`, `backend/tests/conftest.py:isolated_tmux`

個別 command:

```bash
cd backend && ./venv/bin/pytest -q
cd frontend && npm run typecheck
cd frontend && npm test
cd frontend && npm run build
```

根拠: `.github/workflows/ci.yml:29-30`, `.github/workflows/ci.yml:46-51`

## Command Inventory

`docs/.ai/repo.profile.json` の command は以下の実体に対応する。

| Profile key | Command | 実体 |
|---|---|---|
| `backend:install` | `cd backend && python3 -m venv venv && ./venv/bin/pip install -r requirements.txt` | `scripts/bootstrap.sh:82-97` |
| `backend:run` | `cd backend && ./venv/bin/python run.py` | `backend/run.py:7-10` |
| `backend:test` | `cd backend && ./venv/bin/pytest -q` | `.github/workflows/ci.yml:29-30` |
| `frontend:install` | `cd frontend && npm install` | `scripts/bootstrap.sh:99-108` |
| `frontend:install:ci` | `cd frontend && npm ci` | `.github/workflows/ci.yml:44-45` |
| `frontend:dev` | `cd frontend && npm run dev` | `frontend/package.json:scripts.dev` |
| `frontend:build` | `cd frontend && npm run build` | `frontend/package.json:scripts.build` |
| `frontend:start` | `cd frontend && npm run start` | `frontend/package.json:scripts.start` |
| `frontend:restart` | `cd frontend && npm run restart` | `frontend/package.json:scripts.restart` |
| `frontend:typecheck` | `cd frontend && npm run typecheck` | `frontend/package.json:scripts.typecheck` |
| `frontend:test` | `cd frontend && npm test` | `frontend/package.json:scripts.test` |
| `test` | `./scripts/test.sh` | `scripts/test.sh:46-50` |
| `test:backend` | `./scripts/test.sh backend` | `scripts/test.sh:51-53` |
| `test:frontend` | `./scripts/test.sh frontend` | `scripts/test.sh:54-56` |
| `bootstrap` | `./scripts/bootstrap.sh` | `scripts/bootstrap.sh` |
| `bootstrap:build` | `./scripts/bootstrap.sh --build` | `scripts/bootstrap.sh:26-30`, `scripts/bootstrap.sh:116-125` |
| `doctor` | `./scripts/doctor.sh` | `scripts/doctor.sh` |
| `doctor:logs` | `./scripts/doctor.sh --logs` | `scripts/doctor.sh:19-24`, `scripts/doctor.sh:195-203` |
| `monitor` | `./scripts/monitor.sh` | `scripts/monitor.sh` |
| `launchd:render` | `./launchd/render-prod-files.sh` | `launchd/render-prod-files.sh` |
| `launchd:status` | `./launchd/status-prod.sh` | `launchd/status-prod.sh` |
| `launchd:restart` | `./launchd/restart-prod.sh all` | `launchd/restart-prod.sh:15-20` |
| `launchd:stop` | `./launchd/stop-prod.sh all` | `launchd/stop-prod.sh:16-21` |

## Production

### 別端末からのアクセス

- 標準: Tailscale Serve。手順は `docs/manual/tailscale.md` を正本とする。
- 任意: VPS Nginx + mTLS + autossh。手順は `docs/manual/tunnel-and-nginx.md` と `docs/manual/mtls-guide.md` を参照する。

### macOS (launchd)

1. dependency と frontend build を準備する。
2. `backend/.env.prod`、`frontend/.env.prod` を作成する。任意の VPS/mTLS 構成では `tunnel/.env.prod` も作成する。
3. `./launchd/render-prod-files.sh` で runtime file を生成する。
4. plist を `~/Library/LaunchAgents/` へ配置して load する。

詳細手順: `launchd/README.md`

production endpoint:

- frontend: `127.0.0.1:10322`
- backend: `127.0.0.1:10323`
- autossh remote port（任意: VPS/mTLS）: 既定 `10322`

根拠: `launchd/templates/start-frontend-prod.sh.tmpl:28-34`, `launchd/templates/start-backend-prod.sh.tmpl:25-31`, `launchd/templates/start-tunnel-prod.sh.tmpl:21-34`

### Linux (Docker)

1. `cp docker/.env.example docker/.env` し、認証情報、uid/gid、tmux version を設定する。
2. `docker compose -f docker/compose.yml --env-file docker/.env up -d --build` で起動する。
3. process 情報・SSH 候補が必要な場合のみ `-f docker/compose.host.yml` を追加する。

詳細手順: `docker/README.md`

根拠: `docker/compose.yml`, `docker/compose.host.yml`, `docker/entrypoint.sh`

### Linux (systemd)

1. dependency と frontend build を準備する。
2. `backend/.env.prod` を作成する。
3. `bash systemd/install.sh` で unit file を生成・有効化し、service を start する。

手順: `docs/manual/tailscale.md`

> **注意**　稼働中の環境でフロントエンドを再ビルドしたら、ビルド成功後に必ずフロントエンドサービスを再起動する。
>
> ```bash
> systemctl --user restart tmux-dashboard-frontend
> ```
>
> 再起動を省くと、起動中の Next.js が古いビルドの JavaScript を参照し続け、Slack 通知からペイン詳細ページを開いたときに `loading...` のまま止まることがある。

production endpoint:

- frontend: `127.0.0.1:4000`
- backend: `127.0.0.1:10323`

根拠: `systemd/templates/tmux-dashboard-frontend.service.tmpl`, `systemd/templates/tmux-dashboard-backend.service.tmpl`

## 診断と操作

```bash
./scripts/doctor.sh
./scripts/doctor.sh --logs
./scripts/monitor.sh
./launchd/status-prod.sh
./launchd/restart-prod.sh backend
./launchd/restart-prod.sh frontend
./launchd/stop-prod.sh all
```

`doctor.sh` は read-only 診断である。`monitor.sh` は port、launchd、build、env の状態を表示する。restart/stop は launchd state を変更する。`./launchd/restart-prod.sh all` は tunnel も再起動するため、tunnel を load していない場合はエラーで終了する。

`doctor.sh` は backend venv の Python バージョン不一致と Gunicorn・Flask の import 失敗も検出する。

根拠: `scripts/doctor.sh:8-16`, `scripts/monitor.sh:154-214`, `launchd/restart-prod.sh:10-39`, `launchd/stop-prod.sh:10-40`

## 未確認事項

- container や他 OS 向けの production runtime 定義。理由: 現時点では macOS launchd と Linux systemd のみ定義されている。
