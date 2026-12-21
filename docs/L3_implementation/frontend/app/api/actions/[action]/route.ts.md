# アクションプロキシ Route Handler (`frontend/app/api/actions/[action]/route.ts`)

## 目的・役割
`POST /api/actions/[action]` をバックエンド `/api/actions/<action>` へ認証付き JSON リクエストとしてプロキシし、`OPTIONS` に 204 を返す。

## 動作の概要と主要な判定ロジック・フロー
- `readJsonBody` でリクエスト JSON を取得し、`proxyToBackend(req, \`/api/actions/${action}\`, { method: "POST", body: payload })` に委譲する。
- `OPTIONS` は空ボディの HTTP 204 を返す。

## 統合ポイント
- 呼び出し先: `frontend/app/api/_shared.ts`, Backend `POST /api/actions/:action`

## 根拠コード
- `frontend/app/api/actions/[action]/route.ts:1-12`

## 変更履歴（git log より自動生成）

- 91c14f9 refactor(#77): consolidate frontend API client and route handler helpers
- b2f4b2a [/security:wip] Phase 5 complete
- c2dea3d [/task:wip] Phase 1 complete
- e502911 feat(auth): switch dashboard to backend token authentication
- 437c98f [/task:wip] Phase 1 complete
