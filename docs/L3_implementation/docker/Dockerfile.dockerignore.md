# docker/Dockerfile.dockerignore / docker/.env.example

## Dockerfile.dockerignore

build context（repository root）から VCS、AI 設定、`node_modules`、`.next`、venv、`.env*`（`*.example` を除く）、docs、非 Docker 運用ディレクトリを除外する。secret（`.env`）が image に入らないようにする目的を含む。根拠: `docker/Dockerfile.dockerignore`

## .env.example

`docker/.env` の template。必須変数（`DASHBOARD_AUTH_USER` / `DASHBOARD_AUTH_PASSWORD` / `DASHBOARD_AUTH_SECRET`）はプレースホルダ値。実ファイル `docker/.env` は `.gitignore` の `*.env` で追跡対象外。根拠: `docker/.env.example`
