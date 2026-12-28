# PaneSwitcherDrawer

ペイン詳細画面の左サイドバー（`Drawer`）として、常時表示の `tmux-dashboard` 専用セクションと、下部セクションのウィンドウ・ペイン／他セッション切り替えを提供するコンポーネント。

## 目的・役割
- 最上部に、トップページ（`/`）へのリンク（`next/link`）を表示する。
- その下の専用セクションに `tmux-dashboard` の `Create New Pane` ボタン、作成エラー表示、および `tmux-dashboard` セッション内のペイン一覧を常時表示する。
  - ウィンドウ名がシェル名（`isRecognizedShell`）なら、ペインごとにカードの外へ `current_path` の末尾のディレクトリ名を小見出しとして表示する（`/` は `/`、空は `(no directory)`）。それ以外はウィンドウごとにウィンドウ名を小見出しとして表示する。
- 専用セクションの直下に、ピン留めしたペインをウィンドウごとにまとめて表示する（0 件なら非表示）。グループの並びとグループ内の並びは `pinnedPanes` の順に従う。
- 下部セクションでは、非 `tmux-dashboard` ペイン表示時は現在セッションのウィンドウ選択とペイン一覧を表示する。`tmux-dashboard` ペイン表示時は初期状態で非 `tmux-dashboard` セッションの選択可能カード一覧を表示し、カード選択後はカードを非表示にしてそのセッションのウィンドウ選択とペイン一覧を表示する（「戻る」ボタンなし）。
- ペイン選択時に親へ `onSelectPane(paneId)`、`Create New Pane` 押下時に `onCreatePane()`、ピンボタン押下時に `onTogglePin(pane)` を通知する。

## 動作の概要と主要な判定ロジック・フロー
- `windows` を `index` 昇順でソートし、選択中ウィンドウに属する `panes` も `index` 昇順で表示する。他セッションカードは `TmuxPanel.tsx` の `sortSessions` で自然順ソートする。
- ユーザーがセレクトボックスで切り替えたウィンドウ ID（`manualWindowId`）および選択した他セッション名（`selectedOtherSessionName`）を内部保持し、ドロワーを閉じる操作（`handleClose`）またはペイン選択（`handleSelectPane`）時に `null` へリセットする。
- 各ペイン行に `pane No.<index>`、`pane.id`、`current` / `active` チップ、`current_command`、`titleIcon(pane.title, { active: isCurrent })` 、タイトル、ピン留め切り替えボタンを表示する。ピン留めセクションでは、カードの外にウィンドウ名の小見出しと `<セッション名> / #<ウィンドウ番号>` を表示する。同名のウィンドウはセッション名とウィンドウ番号で区別する。
- `snapshotSessions`・`windows`・`dashboardWindows` から現存ペインを引き、ID と PID が一致したピンだけを選択可能にする。一致しないピンは `snapshotSessions` 取得済みなら `Ended`、未取得なら `Checking` と表示し、解除のみ可能とする。この場合のウィンドウ表示は保存時の `windowLabel` を使い、値がなければセッション名を小見出しにする。
- `pinSaveFailed` が真なら保存失敗の警告を表示する。

## 統合ポイント
- 呼び出し元: `frontend/app/pane/[paneId]/page.tsx`
- 呼び出し先: `frontend/lib/api.ts`（`DASHBOARD_SESSION_NAME`）、`frontend/lib/titleIcon.tsx`（`titleIcon`）、`frontend/lib/pinned-panes.ts`（`isPanePinned`, `PinnedPane` 型）、`frontend/lib/shell.ts`（`isRecognizedShell`）、`frontend/app/_components/TmuxPanel.tsx`（`sortSessions`）、`frontend/app/pane/[paneId]/usePanePolling.ts`（`PaneTab`, `SidebarSession`, `WindowTab` 型）

## 根拠コード
- `frontend/app/pane/[paneId]/PaneSwitcherDrawer.tsx:1-505`

## 変更履歴（git log より自動生成）

- 5771eff feat(#100): add create new pane feature with dedicated tmux-dashboard session
- f575c27 refactor(#79): split PanePage into dedicated components and hooks (#86)
