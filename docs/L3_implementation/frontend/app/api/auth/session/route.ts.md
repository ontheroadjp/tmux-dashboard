# セッション確認 Route Handler (`frontend/app/api/auth/session/route.ts`)

## 目的・役割
認証 Cookie のトークンをバックエンド `/api/auth/session` で検証し、無効な場合は Cookie をクリアする。

## 動作の概要と主要な判定ロジック・フロー
- Cookie にトークンが無い場合は即座に HTTP 401（`authenticated: false`）を返す。
- バックエンド応答が非 2xx の場合は `clearAuthCookie` で Cookie を削除してエラー応答を返す。
- 通信失敗時は `backendErrorResponse(error, { authenticated: false })` で HTTP 502 を返す。

## 統合ポイント
- 呼び出し先: `frontend/app/api/_shared.ts`, Backend `GET /api/auth/session`

## 根拠コード
- `frontend/app/api/auth/session/route.ts:1-46`

## 変更履歴（git log より自動生成）

- 91c14f9 refactor(#77): consolidate frontend API client and route handler helpers
- b2f4b2a [/security:wip] Phase 5 complete
- c2dea3d [/task:wip] Phase 1 complete
- e502911 feat(auth): switch dashboard to backend token authentication
