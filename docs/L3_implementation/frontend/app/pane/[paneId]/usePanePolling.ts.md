# usePanePolling

ペイン詳細画面向けに、tmux ペインの詳細とスナップショットの定期取得・選択状態・レース制御を担うカスタムフック。

## 目的・役割
- 選択中ペインの詳細（`fetchPaneDetail`）とスナップショット（`fetchSnapshot`）を並列取得し、3秒間隔（`POLL_MS = 3000`）でポーリングする。
- ペイン切り替えや非同期応答の追い越しによる古いデータの適用を防ぐ（レース制御）。
- 対象ペイン ID の単一解決結果（`actionPaneId`）と許可アクション集合（`allowed`）、セッション内のウィンドウ一覧（`sessionWindows`）を提供する。

## 動作の概要と主要な判定ロジック・フロー
- `paneIdParam` が変化すると `selectPane(paneIdParam)` で `selectedPaneRef` と `activePaneId` を更新し、選択が変わった場合のみ `onSelectionChange` を呼び出す。
- `load(targetPaneId)` は `selectedPaneRef.current` と `nextLoadRef` / `appliedLoadRef` を照合し、取得完了時に選択が変わっている応答や既に適用済みの `loadId` より古い応答を破棄する。
- スナップショットから対象セッションのウィンドウ一覧を構築し、現在ウィンドウが含まれない場合は `paneDetail.window` と `paneDetail.pane` で補完する。対象ペインが現在ウィンドウに存在しない場合は先頭ペインへフォールバックする。
- 取得失敗時のメッセージが `"unauthorized"` の場合は `onUnauthorized()` を呼び出す。
- `pollingPaused` が `true` の間（入力欄フォーカス中）は `setInterval` コールバックでの再取得を抑止する。
- `refreshPane(targetPaneId, inBackground)` は次回 `loadId`（`nextLoadRef.current + 1`）を返し、キー送信後のフォローアップ表示条件（`outputLoad >= pendingInput.afterLoad`）の基準として利用される。

## 統合ポイント
- 呼び出し元: `frontend/app/pane/[paneId]/page.tsx`
- 呼び出し先: `frontend/lib/api.ts`（`fetchPaneDetail`, `fetchSnapshot`）
- 公開型: `PaneTab`, `PaneSelection`, `WindowTab`

## 根拠コード
- `frontend/app/pane/[paneId]/usePanePolling.ts:1-161`

## 変更履歴（git log より自動生成）

- 246ad7b refactor(#79): split PanePage into dedicated components and hooks
