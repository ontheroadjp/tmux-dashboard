# ログアウト Route Handler (`frontend/app/api/auth/logout/route.ts`)

## 目的・役割
バックエンド `/api/auth/logout` へのベストエフォート失効通知を行い、フロントエンドの認証 Cookie を確実に削除する。

## 動作の概要と主要な判定ロジック・フロー
- `getAuthToken` でトークンが存在する場合のみ `withAuthHeader` 付きでバックエンドへ POST する（バックエンド通信失敗時はフロントエンド Cookie 削除を正として握り潰す）。
- `clearAuthCookie` で認証 Cookie を `Max-Age=0` で削除し、`{ ok: true }` を返す。

## 統合ポイント
- 呼び出し先: `frontend/app/api/_shared.ts`, Backend `POST /api/auth/logout`

## 根拠コード
- `frontend/app/api/auth/logout/route.ts:1-23`

## 変更履歴（git log より自動生成）

- 91c14f9 refactor(#77): consolidate frontend API client and route handler helpers
- c2dea3d [/task:wip] Phase 1 complete
- e502911 feat(auth): switch dashboard to backend token authentication
