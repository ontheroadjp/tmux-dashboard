# コマンドポップアップダイアログ

ペイン詳細画面のフッター上部「コマンド」ボタンから開くポップアップ（`Dialog`）を実装するクライアントコンポーネント。登録済みコマンドの選択（入力欄への反映）と、タブ・コマンドの編集 UI を提供する。

- 通常モード: スクロール可能なタブバー（`Tabs`、`variant="scrollable"`）でタブを切り替え、3 列グリッドのボタン押下でダイアログを閉じて `onSelectCommand` を呼び出す。タブやコマンドが 0 件のときは編集モードへの案内を表示する。
- 編集モード: ヘッダーの「編集 / 完了」ボタンで切り替える。
  - 新しいタブの作成: タブ名入力フォームから空タブを追加し、即座にそのタブを選択状態にする。
  - タブごとの削除: 選択中タブの削除ボタン押下でダイアログ内にインライン確認（`Alert`）を表示し、確定後に削除する。全タブ削除後も新規タブ作成フォームから再構築できる。
  - コマンドの追加・削除・並べ替え: 選択中タブに対してコマンド追加フォーム、および各コマンド行の上移動・下移動・削除アイコンボタンを提供する。モバイル操作の安定性を優先し、ドラッグ＆ドロップではなく上下移動ボタンを採用している。
- 永続化と SSR 安全性: 初期描画は `createDefaultCommandTabs()` で行い、`useEffect` でクライアントマウント後に `loadCommandTabs()` を読み込むことで Next.js のハイドレーション不整合を防ぐ。保存失敗時はダイアログ内に警告 `Alert` を表示する。ダイアログを閉じると編集モードや確認状態・入力欄をリセットする。
- 統合ポイント: `frontend/app/pane/[paneId]/page.tsx` から `open`・`onClose`・`onSelectCommand` を受け取り、`frontend/lib/command-presets.ts` の永続化・更新関数を利用する。

根拠コード

- `frontend/app/pane/[paneId]/CommandDialog.tsx:39-143`
- `frontend/app/pane/[paneId]/CommandDialog.tsx:145-416`

## 変更履歴（git log より自動生成）

- d7f0756 feat(#81): insert selected popup command into input field
- 2ba4c8a feat(#73): allow editing tabs and commands in quick command popup (#74)
