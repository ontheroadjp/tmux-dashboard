# ペイン詳細画面

認証済みのユーザーが tmux ペインの直近出力を確認し、選択中のペインにキーを送信する画面。

## 目的・役割
- 認証状態の初期化および未認証化は `useAuthSession` に、ペイン詳細の定期取得・ドロワー開放時のセッション内ウィンドウ一覧オンデマンド取得および選択・レース制御は `usePanePolling` に委譲する（`drawerOpen: sidebarOpen` を渡す）。
- 端末出力の描画（ANSI カラー・プレーンテキスト・URL のリンク・ターンの帯・空出力）は `TerminalOutput`、ターンの選択・移動とスクロール追跡は `useTurnNavigation`、下書き・送信・フォローアップ・キーパッド・`cd` の確定は `usePaneInput` に委譲する。
- フローティング操作ボタンと送信後フォローアップ操作（`Send Enter` / `Cancel` / `Close`）を配置し、入力フッターは `PaneInputPanel`、ウィンドウ・ペイン切り替えサイドバーは `PaneSwitcherDrawer`、コマンドプリセット編集・挿入は `CommandDialog`、GUI ディレクトリ移動は `DirectoryPickerDialog`、出力の選択・コピーは `OutputTextDialog` へ委譲する。

## 動作の概要と主要な判定ロジック・フロー
- 出力はビューポート全幅の領域で独立してスクロールする。ペインを開くと最初に取得した出力の末尾を `scrollToLatest("instant")` で表示し、以降の定期取得では位置を戻さない。最新出力ボタン・空送信・フォローアップ表示時は `scrollToLatest()` を共通利用する。
- キーの送信可否と送信先は `usePanePolling` が導出する `sendPaneId` だけで決める。`usePaneInput` の `submitDraft`・`finishInput`・`sendEscape`・`pressKeypadItem` は `sendKeys` を通して送信し、`sendKeys` と `confirmDirectory` は送信の直前に、現在の選択が読み込み済みの選択と同じことを確かめる。`actionPaneId` は選択中のペイン ID で、サイドバーとフォローアップの表示に使う。
- 出力の上端左の丸型ボタンで `PaneSwitcherDrawer` を開き、上端右から2番目の丸型 `cd` ボタン（`sendPaneId` があり、かつ `isRecognizedShell(detail.pane.current_command)` が真のシェルペインのみ表示）で `DirectoryPickerDialog` を開く。上端右端の丸型ボタンは、押した時点の出力を `parseTerminalColors` で文字だけにして `OutputTextDialog` へ渡す。下端中央の丸型ボタンで最新出力へ移動する。サイドバーのボタンは、トップページへのリンクに常に到達できるよう `detail` 未取得時も有効にする。サイドバーからの `Create New Pane` 押下時は `postAction("create_dashboard_pane", {})` を実行して新規ペインへ遷移し、`PANE_LIMIT_EXCEEDED` 等のエラー時は `createPaneError` をサイドバー内に表示する。
- サイドバーを開くときに `loadPinnedPanes()` でピンを読み込み、`handleTogglePin` で切り替えて `savePinnedPanes()` で保存する。
- `DirectoryPickerDialog` で Confirm を押下すると、`send_keys` 経由で `C-u` → `["-l", buildCdCommand(targetPath)]` → `Enter` を順に即時送信し、ダイアログを閉じて `refreshPane(targetPaneId, true)` で出力を更新する。3回の送信は、途中で選択が変わっても確定時のペインに行う。ペイン切替時はダイアログを閉じる。
- 文字を入力して `Send Key` が成功すると入力欄を閉じ、送信先ペインの出力が送信後に更新されると `Send Enter` と `Cancel` を表示する。`Send Enter` で `Enter` を送り（未編集なら下書きをクリア）、`Cancel` で `C-u` を送る。空欄（空白のみ含む）の `Send Key` は `C-u` を送って入力欄を閉じ、`scrollToLatest()` で末尾へ移動し、フォローアップボタンは表示しない。
- クイック送信（`1, 2, 3, OK, Yes`）は文字のみを送信して入力欄を閉じ、`Send Enter` と `Close` を表示する（どちらも下書きを保持する）。
- フッター上部の常時表示クイック送信キー（`Up`, `Down`, `Enter`）は `onQuickSendKey` により `send_keys` で単一キーを即時送信して出力を更新し、入力欄の開閉状態と下書きを維持し、フォローアップボタンは表示しない。
- `CommandDialog` でコマンドを選択すると、直接送信せず下書きへ設定して入力欄を開く。
- テーマはルートレイアウト（`DashboardThemeProvider`）から継承する。

## 統合ポイント
- 依存フック: `frontend/lib/useAuthSession.ts`, `frontend/app/pane/[paneId]/usePanePolling.ts`, `frontend/app/pane/[paneId]/useTurnNavigation.ts`, `frontend/app/pane/[paneId]/usePaneInput.ts`
- 子コンポーネント: `frontend/app/pane/[paneId]/TerminalOutput.tsx`, `frontend/app/pane/[paneId]/PaneInputPanel.tsx`, `frontend/app/pane/[paneId]/PaneSwitcherDrawer.tsx`, `frontend/app/pane/[paneId]/CommandDialog.tsx`, `frontend/app/pane/[paneId]/DirectoryPickerDialog.tsx`, `frontend/app/pane/[paneId]/OutputTextDialog.tsx`
- 依存ライブラリ: `frontend/lib/api.ts`（`postAction`）, `frontend/lib/shell.ts`（`isRecognizedShell`）, `frontend/lib/pinned-panes.ts`（`loadPinnedPanes`, `savePinnedPanes`, `togglePinnedPane`）, `frontend/lib/terminal-colors.ts`（`parseTerminalColors`, `terminalDefaults`）
- テスト: `frontend/app/pane/[paneId]/page.test.tsx`, `frontend/app/pane/[paneId]/CommandDialog.test.tsx`, `frontend/app/pane/[paneId]/DirectoryPickerDialog.test.tsx`

## 根拠コード
- `frontend/app/pane/[paneId]/page.tsx:1-479`

## 変更履歴（git log より自動生成）

- d3aa416 feat(#103): add directory listing API and GUI cd picker dialog
- 5771eff feat(#100): add create new pane feature with dedicated tmux-dashboard session
- f46382d feat(#97): add quick-send Up, Down, and Enter buttons to pane footer (#98)
- d140769 feat(#89): stop polling /api/snapshot on pane detail page (#94)
- f575c27 refactor(#79): split PanePage into dedicated components and hooks (#86)
- 196c4cd refactor(#78): centralize theme provider, auth session hook, and split top page (#85)
- 1e06a90 feat(#81): insert selected popup command into input field (#82)
- 2ba4c8a feat(#73): allow editing tabs and commands in quick command popup (#74)
- be15318 fix(#71): hide Send Enter and Cancel buttons on empty Send Key (#72)
- fcc4a15 feat(#69): add pane sidebar switcher and quick command popup (#70)
- a1eb5d3 fix: allow text selection in pane output on iOS
