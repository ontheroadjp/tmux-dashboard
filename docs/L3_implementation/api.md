# API

## 通信モデル

browser は通常 Next.js の same-origin `/api/*` を呼び、Route Handler が Flask の同名 endpoint へ中継する。認証 token は browser では HttpOnly cookie、Flask への request では `Authorization: Bearer` header として扱う。

根拠: `frontend/lib/api.ts:1-16`, `frontend/app/api/_shared.ts:11-20`

## Endpoints

| Method | Flask path | 認証 | 成功 response | 根拠 |
|---|---|---|---|---|
| GET | `/api/health` | 不要 | `{"ok": true}` | `backend/tmux_dashboard/routes.py:112-114` |
| POST | `/api/auth/login` | 不要 | token、type、expiry、user | `backend/tmux_dashboard/routes.py:116-144` |
| GET | `/api/auth/session` | Bearer | authenticated、user | `backend/tmux_dashboard/routes.py:146-152` |
| POST | `/api/auth/logout` | 実質不要 | `{"ok": true}` | `backend/tmux_dashboard/routes.py:154-156` |
| GET | `/api/snapshot` | Bearer | tmux、network、allowed_actions | `backend/tmux_dashboard/routes.py:158-171` |
| GET | `/api/panes/<pane_id>` | Bearer | session、window、pane、output、allowed_actions | `backend/tmux_dashboard/routes.py:173-186` |
| GET | `/api/sessions/<session_name>/windows` | Bearer | session、windows（window・pane 一覧） | `backend/tmux_dashboard/routes.py:188-198` |
| GET | `/api/directories` | Bearer | 正規化済み path、parent（`/` では `null`）、ソート済み directories 一覧 | `backend/tmux_dashboard/routes.py:200-209` |
| POST | `/api/actions/<action>` | Bearer | tmux action result | `backend/tmux_dashboard/routes.py:211-239` |
| OPTIONS | `/api/actions/<action>` | 不要 | 204 | `backend/tmux_dashboard/routes.py:211-214` |

## Authentication

### Login Request

```json
{
  "user": "string",
  "password": "string"
}
```

invalid credentials は 401、IP lock 中は 429。Next.js login handler は `X-Forwarded-For` と `X-Real-IP` を backend へ転送し、成功 token を cookie に保存する。

根拠: `backend/tmux_dashboard/routes.py:116-144`, `frontend/app/api/auth/login/route.ts:4-55`

### Cookie

- name: `tmux_dashboard_token`
- HttpOnly
- production のみ Secure
- SameSite Lax
- path `/`
- max age は backend expiry、最低 60 秒

根拠: `frontend/app/api/_shared.ts:5`, `frontend/app/api/auth/login/route.ts:49-55`

logout は backend call の成否にかかわらず cookie を削除する。backend 自体は server-side revocation list を持たない。

根拠: `frontend/app/api/auth/logout/route.ts:4-28`, `backend/tmux_dashboard/routes.py:154-156`

## Conditional Requests

`GET /api/snapshot` と `GET /api/panes/<pane_id>` の 200 response は weak `ETag` を持つ。request の `If-None-Match` が一致すると、body なしの 304 を返す。認証は比較より先に行い、未認証は 401 となる。

`ETag` は `process.elapsed` を除いた response 内容から計算する。`elapsed` だけが変化した場合も 304 になるため、client が保持する `elapsed` は最後の 200 の値のままになる。

Next.js Route Handler は `If-None-Match`、`ETag`、304 を中継する。browser client は snapshot と直近の 1 ペインについて `ETag` とデータを保持し、304 では保持したデータを返す。保持内容は logout 時と 401 受信時に破棄する。

根拠: `backend/tmux_dashboard/routes.py:15-36`, `frontend/app/api/_shared.ts:71-117`, `frontend/lib/api.ts:170-238`

## Snapshot Response

```json
{
  "tmux": {
    "available": true,
    "running": true,
    "sessions": []
  },
  "network": {
    "listening_servers": [],
    "ssh_connections": [],
    "ssh_tunnels": []
  },
  "allowed_actions": []
}
```

詳細型の根拠: `frontend/lib/api.ts:17-59`, collector の生成根拠: `backend/tmux_dashboard/collectors.py:58-207`

## Pane Detail Response

```json
{
  "ok": true,
  "session": {},
  "window": {},
  "pane": {},
  "output": "string",
  "allowed_actions": []
}
```

`output`（プレーンテキスト）と `output_ansi`（ANSI 制御シーケンスを含む色付き出力）は、どちらか一方だけを返す。色付き取得が有効で、キャプチャに ANSI CSI シーケンスが含まれる場合は `output_ansi` を返し、`output` は省略する。それ以外は `output` を返す。`output` の空文字は、ペインの表示内容が空であるか取得に失敗したことを表す。いずれも末尾に続く空行（空白文字および ANSI CSI シーケンスのみの行）は除去される。拡張カラーの読み取りに成功すると `output_palette` に `foreground`、`background`、`ansi`（通常色から高輝度色までの順に 16 要素）を含める。TOML で省略された要素は Alacritty の組み込み既定色で補う。`output_soft_wraps` と `output_full_lines` は、返した出力の 0 始まりの行番号の配列で、該当行がなければ省略する。前者はターミナルが折り返し、次の行に直接続く行、後者は折り返しではなくペインの右端ちょうどで終わる行を表す。`allowed_actions` は許可済み action 名のソート済み配列。pane が存在しない場合は 404。

根拠: `backend/tmux_dashboard/routes.py:173-186`, `backend/tmux_dashboard/collectors.py:357-446`, `backend/tmux_dashboard/collectors.py:539-577`

## Session Windows Response

```json
{
  "ok": true,
  "session": "string",
  "windows": [
    {
      "id": "@1",
      "index": 0,
      "name": "string",
      "active": true,
      "pane_count": 1,
      "panes": []
    }
  ]
}
```

対象セッションのみの window / pane 一覧を tmux から直接収集して返す軽量エンドポイント（network 収集・他セッション収集・ペイン毎の `ps` 実行を行わない）。session が存在しない場合は 404。Next.js Route Handler は `/api/sessions/[sessionName]/windows` で中継する。

根拠: `backend/tmux_dashboard/routes.py:188-198`, `backend/tmux_dashboard/collectors.py:155-234`, `frontend/app/api/sessions/[sessionName]/windows/route.ts:1-10`

## Directories Response

```json
{
  "ok": true,
  "path": "/workspace/repo",
  "parent": "/workspace",
  "directories": [
    {
      "name": "backend",
      "path": "/workspace/repo/backend"
    }
  ]
}
```

クエリパラメータ `path`（省略時はホームディレクトリ、`..` を含む `/` までの親移動を正規化）と `include_hidden`（`1`/`true`/`yes` で `.` 始まりの隠しディレクトリを含める）を受け取り、通常ファイルを除外したソート済みサブディレクトリのみを返す。不正・存在しない・非ディレクトリ・権限不足・読み取り不可パスに対しては OS エラー詳細を返さず構造化エラー（`INVALID_PATH`: 400, `DIRECTORY_NOT_FOUND`: 404, `NOT_A_DIRECTORY`: 400, `PERMISSION_DENIED`: 403, `DIRECTORY_UNREADABLE`: 400）を返す。Next.js Route Handler は `/api/directories` で中継する。

根拠: `backend/tmux_dashboard/routes.py:200-209`, `backend/tmux_dashboard/directories.py:1-88`, `frontend/app/api/directories/route.ts:1-19`

## Action Request

action ごとの payload:

| Action | Payload |
|---|---|
| `send_keys` | `target_pane`, `keys` |
| `select_pane` | `target_pane` |
| `select_window` | `target_window` |
| `switch_client` | `target_session` |
| `kill_pane` | `target_pane` |
| `kill_window` | `target_window` |
| `kill_session` | `target_session` |
| `new_window` | optional `target_session`, `window_name`, `command` |
| `split_window` | optional `target_pane`, `direction`, `percentage`, `command` |
| `create_dashboard_pane` | `{}`（専用セッション `tmux-dashboard` に新規ペインを作成し、`pane_id` と `session` を返却。上限超過時は 400 + `code: "PANE_LIMIT_EXCEEDED"`） |

根拠: `backend/tmux_dashboard/actions.py:55-259`

許可外 action は 403。tmux 実行失敗は 400 と `{ok:false,error:"action failed",code}` を返し、stdout/stderr は response に含めない。

根拠: `backend/tmux_dashboard/routes.py:219-239`

## CORS And Client IP

`DASHBOARD_CORS_ORIGINS` が設定され、request Origin が allowlist と一致する場合だけ CORS header を付与する。request header `If-None-Match` を許可し、response header `ETag` を公開する。client IP の proxy header は Flask の direct peer が loopback の場合だけ利用し、`X-Real-IP` を優先する。

根拠: `backend/tmux_dashboard/routes.py:39-75`

## 未確認事項

- API versioning 方針。理由: path に version がなく、互換性ポリシー文書もない。確認先: 将来の API policy。
- OpenAPI schema。理由: schema file と生成設定がない。確認先: repository へ追加される OpenAPI 定義。
