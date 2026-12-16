# ペイン詳細画面

認証済みのユーザーが tmux ペインの直近出力を確認し、選択中のペインにキーを送信する画面。

- 出力はビューポート全幅の領域で独立してスクロールする。ペインを開くと最初に取得した出力の末尾を表示する。以降の定期取得では末尾に戻さない。出力の下端に重ねた丸型ボタンで、左からダッシュボードに戻る、最新出力へ移動する、入力欄を開閉する。出力領域の下に余白を確保し、末尾に移動したときに最終行がボタンの上に見える。
- ウィンドウ名のメニューで同じセッション内のウィンドウを切り替える。切り替え先のアクティブペインがあれば開き、なければ最初のペインを開く。
- 入力欄とキー操作は初期状態で閉じており、右側のキーボードボタンで開閉しても入力値を保持する。開いた入力欄の高さをビューポートに応じて制限する。入力欄の開閉と末尾への移動にはアニメーションを使い、動きを減らす設定が有効なら即時に切り替える。
- 入力欄の操作は Send Key、Clear、ESC の順に一段で並ぶ。Send が成功すると入力欄が閉じ、更新された出力の末尾まで移動する。送信先ペインの出力が送信後に更新されると、出力の上にSend Enter と Cancelが表示される。Send Enter で Enter を送り、Cancel で空欄の Send Key と同じ Ctrl+U を送る。いずれも成功すると両ボタンが閉じる。Send Enter は送信後に編集した下書きを保持する。送信後に表示するボタンの高さは 44 px で、下の丸型ボタンから 16 px 離す。
- クイック送信はボタンの文字だけを送る。送信が成功すると入力欄を閉じ、Send Enter と Close を表示する。出力は表示中も約3秒ごとに更新する。Send Enter は明示的に押した場合に Enter を送り、Close はボタンを片付ける。どちらでも入力欄の下書きを保持する。
- ダッシュボードと同じ API クライアントでログイン状態、ペイン詳細、スナップショットを取得する。色付きのキャプチャがあるときは ANSI の文字色と背景色を再現する。拡張カラーの配色があれば、明示的な色指定のない出力にもその既定色を使う。プレーンテキストのキャプチャも表示できる。入力欄のフォーカス中は定期取得を抑止する。キー操作はスナップショットの許可設定と処理中の状態に従う。

根拠コード

- `frontend/app/pane/[paneId]/page.tsx:79-268`
- `frontend/app/pane/[paneId]/page.tsx:272-352`
- `frontend/app/pane/[paneId]/page.tsx:393-629`

## 変更履歴（git log より自動生成）

- c12f3af feat(#63): refine pane controls and start at the latest output
- 89a772f feat(#61): separate sending pane input from confirmation (#62)
- 3a5ac2d feat(#59): float pane controls over terminal output (#60)
- ea7e00c feat(#57): expand pane output and collapse input (#58)
- 3106998 fix: clear keys textbox after send enter
- 98e718d fix: remove duplicate red circle emoji in window label
- f198236 fix: show pane window label
- b4f2b84 feat: add OK quick-send button to pane detail page
- 533b8b6 style: make quick-send buttons full-width 4-column grid
- 84b5c07 feat: add quick-send buttons (1, 2, 3, Yes) above send key input
