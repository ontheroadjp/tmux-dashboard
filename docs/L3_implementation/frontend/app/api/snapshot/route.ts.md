# スナップショットプロキシ Route Handler (`frontend/app/api/snapshot/route.ts`)

## 目的・役割
`GET /api/snapshot` をバックエンド `/api/snapshot` へ認証付きでプロキシする。

## 動作の概要と主要な判定ロジック・フロー
- `proxyToBackend(req, "/api/snapshot")` に委譲し、認証 Cookie の Bearer 変換・レスポンス転送・502 エラー応答を共通処理で行う。

## 統合ポイント
- 呼び出し先: `frontend/app/api/_shared.ts`, Backend `GET /api/snapshot`

## 根拠コード
- `frontend/app/api/snapshot/route.ts:1-6`
