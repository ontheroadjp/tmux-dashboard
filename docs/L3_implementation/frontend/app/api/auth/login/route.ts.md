# ログイン Route Handler (`frontend/app/api/auth/login/route.ts`)

## 目的・役割
ブラウザからのログイン要求をバックエンド `/api/auth/login` へ転送し、発行されたトークンを `HttpOnly` Cookie に保存してブラウザ JS へトークンを露出させない。

## 動作の概要と主要な判定ロジック・フロー
- `readJsonBody` でリクエスト JSON を取得し、`x-forwarded-for` / `x-real-ip` ヘッダを引き継いでバックエンドへ POST する。
- バックエンド応答が非 2xx または `token` 欠落の場合はエラー JSON をそのまま返す。
- 成功時は `setAuthCookie` で認証 Cookie を設定し、`{ ok: true, user, expires_in }` を返す。
- 通信失敗時は `backendErrorResponse` で HTTP 502 を返す。

## 統合ポイント
- 呼び出し先: `frontend/app/api/_shared.ts`, Backend `POST /api/auth/login`

## 根拠コード
- `frontend/app/api/auth/login/route.ts:1-56`

## 変更履歴（git log より自動生成）

- 91c14f9 refactor(#77): consolidate frontend API client and route handler helpers
- b2f4b2a [/security:wip] Phase 5 complete
- c2dea3d [/task:wip] Phase 1 complete
- e502911 feat(auth): switch dashboard to backend token authentication
