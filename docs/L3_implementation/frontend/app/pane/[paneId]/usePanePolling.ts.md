# usePanePolling

ペイン詳細画面向けに、tmux ペインの詳細の定期取得・ドロワー開放時のセッション内ウィンドウ一覧オンデマンド取得・選択状態・レース制御を担うカスタムフック。

## 目的・役割
- 選択中ペインの詳細（`fetchPaneDetail`）のみを 3 秒間隔（`POLL_MS = 3000`）でポーリングし、通常ポーリングでは `/api/snapshot` を呼び出さない。
- `PaneSwitcherDrawer` が開かれたとき（`drawerOpen === true`）のみオンデマンドでサイドバー用データを取得する。
  - 非 `tmux-dashboard` セッション表示時: `fetchSessionWindows(currentSessionName)` と `fetchSessionWindows("tmux-dashboard")` を並列実行する（`tmux-dashboard` 未作成による 404 は空配列として扱う）。
  - `tmux-dashboard` セッション表示時: `fetchSnapshot()` をオンデマンドで 1 回実行し、`tmux-dashboard` のウィンドウ・ペイン一覧（`dashboardWindows`）と非 `tmux-dashboard` セッション一覧（`otherSessions`）を取得する。
  - 非 `tmux-dashboard` セッション表示時にピン（`loadPinnedPanes()`）が 1 件以上あれば、上記の反映後に `fetchSnapshot()` を 1 回実行し、全セッション（`snapshotSessions`）を取得する。ピンが別セッションにある場合の解決に使う。
- ペイン切り替えや非同期応答の追い越しによる古いデータの適用を防ぐ（レース制御）。
- 選択中のペイン ID（`actionPaneId`）、キーを送信できるペイン ID（`sendPaneId`、送信できない間は `null`）、`fetchPaneDetail` から取得した許可アクション集合（`allowed`）、セッション内のウィンドウ一覧（`sessionWindows`）、専用セッションのウィンドウ・ペイン一覧（`dashboardWindows`）、他セッション一覧（`otherSessions`）、snapshot の全セッション（`snapshotSessions`、未取得時は `null`）を提供する。

## 動作の概要と主要な判定ロジック・フロー
- `paneIdParam` が変化すると `selectPane(paneIdParam)` で `selectedPaneRef` と `selection` を同じ選択オブジェクトに更新し、選択が変わった場合のみ新しいオブジェクトを作る。`selection` も返し、`usePaneInput` がその変化を見てフォローアップと各ダイアログを閉じる。
- `sendPaneId` は、`loadedSelection` が `selection` と同じオブジェクトで、`detail.pane.id` が選択中の ID と一致し、`send_keys` が許可されている場合だけ ID になる。オブジェクトで照合するため、元のペインに戻った場合も、新しい読み込みが成功するまで `null` になる。
- `load(targetPaneId)` は `fetchPaneDetail(targetPaneId)` のみを呼び出し、`selectedPaneRef.current` と `nextLoadRef` / `appliedLoadRef` を照合して古い応答を破棄する。`allowedActions` は `paneDetail.allowed_actions ?? []` から更新する。
- `drawerOpen && isAuthenticated && currentSessionName` が成立したとき、`fetchSessionWindows(currentSessionName)` をオンデマンド実行し、`windowsLoadRef` とキャンセルフラグでレース制御する。取得開始時に `snapshotSessions` を `null` に戻し、古い snapshot で新しいペインを終了済みと誤判定しないようにする。閉じるアニメーション中の表示を保つため、閉じるときには戻さない。
- `sessionWindows` は取得済みの同一セッション一覧（`fetchedSessionWindows`）を基に、現在表示中ウィンドウ（`detail.window` / `detail.pane`）が未反映でもフォールバック補完して返す。
- 取得失敗時のメッセージが `"unauthorized"` の場合は `onUnauthorized()` を呼び出す。
- `useDocumentVisibility()` でブラウザタブの可視状態を監視し、`!isAuthenticated || !isVisible || pollingPaused` の間（未認証・タブ非表示・入力欄フォーカス中）は `setInterval` を解除してポーリングを停止する。タブが再表示された際は `!pollingPaused` の場合のみ即座に `load(targetPaneId)` を実行しポーリングを再開する。
- `refreshPane(targetPaneId, inBackground)` は次回 `loadId`（`nextLoadRef.current + 1`）を返し、キー送信後のフォローアップ表示条件（`outputLoad >= pendingInput.afterLoad`）の基準として利用される。`outputLoad` はこの基準に達していない間だけ更新し、内容が同じポーリングでの再描画を防ぐ。

## 統合ポイント
- 呼び出し元: `frontend/app/pane/[paneId]/page.tsx`
- 呼び出し先: `frontend/lib/api.ts`（`fetchPaneDetail`, `fetchSessionWindows`, `fetchSnapshot`）、`frontend/lib/pinned-panes.ts`（`loadPinnedPanes`）、`frontend/lib/useDocumentVisibility.ts`（`useDocumentVisibility`）
- 公開型: `PaneTab`, `PaneSelection`, `WindowTab`, `PanePolling`

## 根拠コード
- `frontend/app/pane/[paneId]/usePanePolling.ts:1-295`

## 変更履歴（git log より自動生成）

- 5771eff feat(#100): add create new pane feature with dedicated tmux-dashboard session
- d9168aa feat(#90): pause dashboard polling when browser tab is hidden (#95)
- d140769 feat(#89): stop polling /api/snapshot on pane detail page (#94)
- f575c27 refactor(#79): split PanePage into dedicated components and hooks (#86)
