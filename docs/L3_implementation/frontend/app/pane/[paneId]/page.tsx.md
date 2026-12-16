# ペイン詳細画面

認証済みのユーザーが tmux ペインの直近出力を確認し、選択中のペインにキーを送信する画面。

- 出力はビューポート全幅の領域で独立してスクロールする。下端の丸型ボタンでダッシュボードへ戻るか、取得済み出力の末尾へ移動できる。
- 下部のタブでペインを選び、ウィンドウ名のメニューで同じセッション内のウィンドウを切り替える。切り替え先のアクティブペインがあれば開き、なければ最初のペインを開く。
- 入力欄とキー操作は最初は展開されている。折りたたみは表示だけを切り替え、入力値を保持する。開いた入力欄の高さをビューポートに応じて制限し、短い画面でも出力領域を確保する。
- ダッシュボードと同じ API クライアントでログイン状態、ペイン詳細、スナップショットを取得する。出力は直近のキャプチャ結果を表示する。入力欄のフォーカス中は定期取得を抑止する。キー操作はスナップショットの許可設定と処理中の状態に従う。

根拠コード

- `frontend/app/pane/[paneId]/page.tsx:62-179`
- `frontend/app/pane/[paneId]/page.tsx:225-279`
- `frontend/app/pane/[paneId]/page.tsx:309-488`

## 変更履歴（git log より自動生成）

- 273d7a1 feat(#57): expand pane output and collapse input
- 3106998 fix: clear keys textbox after send enter
- 98e718d fix: remove duplicate red circle emoji in window label
- f198236 fix: show pane window label
- b4f2b84 feat: add OK quick-send button to pane detail page
- 533b8b6 style: make quick-send buttons full-width 4-column grid
- 84b5c07 feat: add quick-send buttons (1, 2, 3, Yes) above send key input
- 320ddc4 style: arrange send-key and send-enter buttons side by side with double height
- 1b1b6f1 [/task:wip] Phase 1 complete
- 5fb5455 feat(pane): add header window switch menu
