# PaneSwitcherDrawer

ペイン詳細画面の左サイドバー（`Drawer`）として、同一セッション内のウィンドウ選択とペイン切り替えを提供するコンポーネント。

## 目的・役割
- 現在のセッション名、同一セッション内のウィンドウを選択するセレクトボックス、選択中ウィンドウ配下のペイン一覧を表示する。
- ペイン選択時に親へ `onSelectPane(paneId)` を通知する。

## 動作の概要と主要な判定ロジック・フロー
- `windows` を `index` 昇順でソートし、選択中ウィンドウに属する `panes` も `index` 昇順で表示する。
- ユーザーがセレクトボックスで切り替えたウィンドウ ID（`manualWindowId`）を内部保持し、ドロワーを閉じる操作（`handleClose`）またはペイン選択（`handleSelectPane`）時に `null` へリセットすることで、次回オープン時に現在表示中ウィンドウ（`activeWindowId`）へ戻る。
- 各ペイン行に `pane No.<index>`、`pane.id`、`current` / `active` チップ、`current_command`、`titleIcon(pane.title, { active: isCurrent })` およびタイトルを表示する。

## 統合ポイント
- 呼び出し元: `frontend/app/pane/[paneId]/page.tsx`
- 呼び出し先: `frontend/lib/titleIcon.tsx`（`titleIcon`）、`frontend/app/pane/[paneId]/usePanePolling.ts`（`WindowTab` 型）

## 根拠コード
- `frontend/app/pane/[paneId]/PaneSwitcherDrawer.tsx:1-150`

## 変更履歴（git log より自動生成）

- 246ad7b refactor(#79): split PanePage into dedicated components and hooks
