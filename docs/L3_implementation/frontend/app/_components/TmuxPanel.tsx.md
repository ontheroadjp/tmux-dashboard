# tmux パネル（`frontend/app/_components/TmuxPanel.tsx`）

トップページで tmux セッション・ウィンドウ・ペイン一覧を表示し、選択とペイン詳細画面への遷移トリガーを担うコンポーネント。

- セッション名の数値接尾辞を優先した自然順ソート（`sessionOrder` / `sortSessions`）およびウィンドウの `index` 順ソートを行う（`sortSessions` は `PaneSwitcherDrawer` からも再利用される）。
- ヘッダーに `Create New Pane` ボタンを配置する。`tmux.available !== false` かつ `canCreatePane` が真であれば、tmux サーバー未起動（`tmux.running === false`）時でも操作可能とし、作成エラー時は `createPaneError` をアラート表示する。
- 選択中のセッション名（`selectedSessionName`）とウィンドウ ID（`selectedWindowId`）を内部状態で管理し、ポーリング更新で選択対象が消滅した場合は先頭要素へフォールバックする。
- `tmux` 未取得時は `loading...`、利用不可時は warning、サーバー未起動時は info アラートを表示する。
- 各ペインカード押下時に `onSelectPane(pane.id)` を呼び出す。

根拠コード

- `frontend/app/_components/TmuxPanel.tsx:1-232`

## 変更履歴（git log より自動生成）

- 5771eff feat(#100): add create new pane feature with dedicated tmux-dashboard session
- 196c4cd refactor(#78): centralize theme provider, auth session hook, and split top page (#85)
