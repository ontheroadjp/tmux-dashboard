# ペイン詳細プロキシ Route Handler (`frontend/app/api/panes/[paneId]/route.ts`)

## 目的・役割
`GET /api/panes/[paneId]` をバックエンド `/api/panes/<encodedPaneId>` へ認証付きでプロキシする。

## 動作の概要と主要な判定ロジック・フロー
- パスパラメータ `paneId` を `encodeURIComponent` でエンコードし、`proxyToBackend` に委譲する。

## 統合ポイント
- 呼び出し先: `frontend/app/api/_shared.ts`, Backend `GET /api/panes/:paneId`

## 根拠コード
- `frontend/app/api/panes/[paneId]/route.ts:1-7`
