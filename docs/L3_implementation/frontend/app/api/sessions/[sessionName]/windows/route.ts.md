# セッション別ウィンドウ・ペイン一覧プロキシ (`frontend/app/api/sessions/[sessionName]/windows/route.ts`)

## 目的・役割
ブラウザからの `GET /api/sessions/[sessionName]/windows` リクエストを、認証 cookie（`tmux_dashboard_token`）を Bearer ヘッダへ変換したうえでバックエンドの `GET /api/sessions/<session_name>/windows` へプロキシする。

## 動作の概要と主要な判定ロジック・フロー
- Next.js 15 App Router の `params` を `await` で解決し、`encodeURIComponent(sessionName)` でパスを安全にエンコードして `proxyToBackend` へ委譲する。

## 統合ポイント
- 呼び出し元: `frontend/lib/api.ts`（`fetchSessionWindows`）
- 呼び出し先: `frontend/app/api/_shared.ts`（`proxyToBackend`）→ Flask `GET /api/sessions/<session_name>/windows`

## 根拠コード
- `frontend/app/api/sessions/[sessionName]/windows/route.ts:1-10`

## 変更履歴（git log より自動生成）

- 5a894ea feat(#89): stop polling /api/snapshot on pane detail page
