# ディレクトリ一覧 API プロキシ (`frontend/app/api/directories/route.ts`)

## 目的・役割
ブラウザからの `GET /api/directories` リクエストを受け取り、セッション Cookie を Bearer 認証ヘッダへ変換してバックエンドの `/api/directories` へ中継する Next.js Route Handler。

## 動作の概要と主要な判定ロジック・フロー
- `req.nextUrl.searchParams` から許可対象クエリパラメータ（`path`, `include_hidden`）のみを抽出し、`URLSearchParams` で再エンコードして転送先パスを組み立てる。
- 共通ヘルパー `proxyToBackend(req, targetPath)` へ委譲し、`tmux_dashboard_token` Cookie を `Authorization: Bearer <token>` へ付与して `cache: "no-store"` で中継する。

## 統合ポイント
- 呼び出し元: `frontend/lib/api.ts`（`fetchDirectories`）
- 呼び出し先: `frontend/app/api/_shared.ts`（`proxyToBackend`）, バックエンド `GET /api/directories`
- テスト: `frontend/app/api/directories/route.test.ts`

## 根拠コード
- `frontend/app/api/directories/route.ts:1-19`

## 変更履歴（git log より自動生成）

- d3aa416 feat(#103): add directory listing API and GUI cd picker dialog
