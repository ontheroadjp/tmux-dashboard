# Next.js Route Handler 共通ヘルパー (`frontend/app/api/_shared.ts`)

## 目的・役割
Next.js Route Handlers（`frontend/app/api/`）間で共有するバックエンド URL 解決、認証 Cookie 読み書き・削除、Bearer ヘッダ付与、JSON ボディ読み取り、バックエンドプロキシ転送および 502 エラー応答を集約する。

## 動作の概要と主要な判定ロジック・フロー
- `BACKEND_API_BASE` は `process.env.BACKEND_API_BASE` が未設定の場合、`NODE_ENV === "development"` なら `http://127.0.0.1:5001`、それ以外は `http://127.0.0.1:10323` を既定値とする。
- `setAuthCookie` / `clearAuthCookie` は `authCookieOptions` を共有し、`HttpOnly`, `SameSite=lax`, `Path=/`, `Secure`（呼び出し時の `process.env.NODE_ENV === "production"` で判定）を統一設定する。`setAuthCookie` の `maxAge` は下限 60 秒（`MIN_AUTH_MAX_AGE_SECONDS`）、既定 86400 秒（`DEFAULT_AUTH_MAX_AGE_SECONDS`）。
- `backendErrorResponse` はネットワーク障害時に HTTP 502 と `{ ok: false, ...extra, error: "backend request failed: <message>" }` を返す。
- `readJsonBody` はリクエスト JSON を解析し、空ボディや不正 JSON では `{}` にフォールバックする。
- `proxyToBackend` は `getAuthToken` と `withAuthHeader` を使って GET/POST をバックエンドへ `cache: "no-store"` で転送し、ステータスコードと `Content-Type`（既定 `application/json`）を維持して返却する。GET では `If-None-Match` を転送し、`ETag` と body なしの 304 をそのまま返す。通信失敗時は `backendErrorResponse` を返す。

## 統合ポイント
- 呼び出し元: `frontend/app/api/{snapshot,panes/[paneId],actions/[action],auth/login,auth/logout,auth/session}/route.ts`
- テスト: `frontend/app/api/_shared.test.ts`

## 根拠コード
- `frontend/app/api/_shared.ts:1-49`（定数・URL・認証ヘッダ・Cookie ヘルパー）
- `frontend/app/api/_shared.ts:51-117`（`backendErrorResponse`, `readJsonBody`, `proxyToBackend`）

## 変更履歴（git log より自動生成）

- 91c14f9 refactor(#77): consolidate frontend API client and route handler helpers
- dc5eb8a Separate dev/prod ports and add dev-up script
- c2dea3d [/task:wip] Phase 1 complete
