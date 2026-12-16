# ペイン詳細画面

認証済みのユーザーが tmux ペインの直近出力を確認し、選択中のペインにキーを送信する画面。

- 出力はビューポート全幅の領域で独立してスクロールする。出力の下端に重ねた丸型ボタンで、左からダッシュボードに戻る、最新出力へ移動する、入力欄を開閉する。出力領域の下に余白を確保し、末尾に移動したときに最終行がボタンの上に見える。
- ウィンドウ名のメニューで同じセッション内のウィンドウを切り替える。切り替え先のアクティブペインがあれば開き、なければ最初のペインを開く。
- 入力欄とキー操作は初期状態で閉じており、右側のキーボードボタンで開閉しても入力値を保持する。開いた入力欄の高さをビューポートに応じて制限する。入力欄の開閉と末尾への移動にはアニメーションを使い、動きを減らす設定が有効なら即時に切り替える。
- 入力欄の操作は Send、クリア、ESC の順に一段で並ぶ。Send が成功すると入力欄が閉じ、更新された出力の末尾まで移動する。送信先ペインの出力が送信後に更新されると、出力の上に確定・取り消しボタンが表示される。Send Enter で Enter を送り、取り消しで空欄の Send と同じ Ctrl+U を送る。いずれも成功すると両ボタンが閉じる。Send Enter は送信後に編集した下書きを保持する。
- クイック送信はボタンの文字だけを送る。送信成功から約3秒後に、直後の取得の完了を待たずに同じペインの出力を取得し、送信直前の表示と比較する。比較用の取得を待たず、比較開始後に同じペインから取得できた新しい出力を比較に使う。別のペインに移動すると比較を打ち切る。出力が同じ場合と、末尾の入力行への送信文字の追加だけが差分の場合に、入力欄を閉じて Send Enter と取り消しを表示する。一般的なプロンプト記号と送信文字との間に空白が1つだけ現れた場合は、tmux が入力前の行末で省略した空白として扱う。送った文字が末尾の2行に折り返された場合も、その文字の追加と折り返しによる1行のスクロールだけなら変化として扱わない。クイック送信の確定操作は入力欄の下書きを保持する。
- ダッシュボードと同じ API クライアントでログイン状態、ペイン詳細、スナップショットを取得する。出力は直近のキャプチャ結果を表示する。入力欄のフォーカス中は定期取得を抑止する。キー操作はスナップショットの許可設定と処理中の状態に従う。

根拠コード

- `frontend/app/pane/[paneId]/page.tsx:56-301`
- `frontend/app/pane/[paneId]/page.tsx:304-399`
- `frontend/app/pane/[paneId]/page.tsx:430-652`

## 変更履歴（git log より自動生成）

- e93ee3f feat(#61): separate sending pane input from confirmation
- 3a5ac2d feat(#59): float pane controls over terminal output (#60)
- ea7e00c feat(#57): expand pane output and collapse input (#58)
- 3106998 fix: clear keys textbox after send enter
- 98e718d fix: remove duplicate red circle emoji in window label
- f198236 fix: show pane window label
- b4f2b84 feat: add OK quick-send button to pane detail page
- 533b8b6 style: make quick-send buttons full-width 4-column grid
- 84b5c07 feat: add quick-send buttons (1, 2, 3, Yes) above send key input
- 320ddc4 style: arrange send-key and send-enter buttons side by side with double height
