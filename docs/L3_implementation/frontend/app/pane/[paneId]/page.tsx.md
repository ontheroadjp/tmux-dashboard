# ペイン詳細画面

認証済みのユーザーが tmux ペインの直近出力を確認し、選択中のペインにキーを送信する画面。

- 出力はビューポート全幅の領域で独立してスクロールする。ペインを開くと最初に取得した出力の末尾を表示する。以降の定期取得では末尾に戻さない。出力の上端左に重ねた丸型ボタンでウィンドウ・ペイン切り替え用の左サイドバーを開き、下端に重ねた丸型ボタンで左からダッシュボードに戻る、最新出力へ移動する、入力欄を開閉する。出力領域の上下に余白を確保し、先頭行や最終行がボタンに重ならずに見える。
- 左サイドバー（`Drawer`）には現在のセッション名、同一セッション内のウィンドウを選択するセレクトボックス、選択中ウィンドウに属するペイン一覧（index 順、ID・current/active 状態・コマンド・タイトルアイコンとタイトル）を表示する。サイドバーを開くと現在表示中のウィンドウが選択状態になり、セレクトボックスで別ウィンドウを選ぶと配下のペイン一覧が切り替わる。ペインを選ぶとそのペイン詳細画面へ遷移してサイドバーを閉じる。
- フッター上部に「コマンド」ボタンを配置する。押下でコマンドポップアップ（`Dialog`）が開き、「AIエージェント」（`/clear`, `/compact`, `/exit`, `/btw`, `/help`, `/status`, `/model`, `/new`, `/resume`）と「zsh」（`ls`, `cd`, `pwd`）の2タブを切り替えてコマンドボタンを選べる。いずれのコマンドボタンも押下するとポップアップを閉じ、クイック送信と同じ経路で文字列をリテラル送信する。
- 入力欄とキー操作は初期状態で閉じており、右側のキーボードボタンで開閉しても入力値を保持する。開いた入力欄の高さをビューポートに応じて制限する。入力欄の開閉と末尾への移動にはアニメーションを使い、動きを減らす設定が有効なら即時に切り替える。
- 入力欄の操作は Send Key、Clear、ESC の順に一段で並ぶ。文字を入力して Send が成功すると入力欄が閉じ、更新された出力の末尾まで移動し、送信先ペインの出力が送信後に更新されると出力の上に Send Enter と Cancel が表示される。Send Enter で Enter を送り、Cancel で空欄の Send Key と同じ Ctrl+U を送る。いずれも成功すると両ボタンが閉じる。Send Enter は送信後に編集した下書きを保持する。入力欄が空（空白のみを含む）のまま Send Key を押した場合は Ctrl+U を送って入力欄を閉じ、出力の末尾へ移動し、Send Enter と Cancel は表示しない（直前の送信後ボタンがあれば閉じる）。送信後に表示するボタンの高さは 44 px で、下の丸型ボタンから 16 px 離す。
- クイック送信（入力欄の `1, 2, 3, OK, Yes` およびコマンドポップアップ内のボタン）はボタンの文字だけを送る。送信が成功すると入力欄を閉じ、Send Enter と Close を表示する。出力は表示中も約3秒ごとに更新する。Send Enter は明示的に押した場合に Enter を送り、Close はボタンを片付ける。どちらでも入力欄の下書きを保持する。
- ダッシュボードと同じ API クライアントでログイン状態、ペイン詳細、スナップショットを取得する。色付きのキャプチャがあるときは ANSI の文字色と背景色を再現する。拡張カラーの配色があれば、明示的な色指定のない出力にもその既定色を使う。プレーンテキストのキャプチャも表示できる。入力欄のフォーカス中は定期取得を抑止する。キー操作はスナップショットの許可設定と処理中の状態に従う。

根拠コード

- `frontend/app/pane/[paneId]/page.tsx:88-100`
- `frontend/app/pane/[paneId]/page.tsx:101-375`
- `frontend/app/pane/[paneId]/page.tsx:376-420`
- `frontend/app/pane/[paneId]/page.tsx:450-835`

## 変更履歴（git log より自動生成）

- f90819f fix(#71): hide Send Enter and Cancel buttons on empty Send Key
- fcc4a15 feat(#69): add pane sidebar switcher and quick command popup (#70)
- a1eb5d3 fix: allow text selection in pane output on iOS
- 08f1ef5 feat(#67): add an opt-in Alacritty pane palette (#68)
- c1cfb70 feat(#65): preserve terminal colors in pane output (#66)
- 81d3527 feat(#63): refine pane controls and start at the latest output (#64)
- 89a772f feat(#61): separate sending pane input from confirmation (#62)
- 3a5ac2d feat(#59): float pane controls over terminal output (#60)
- ea7e00c feat(#57): expand pane output and collapse input (#58)
- 3106998 fix: clear keys textbox after send enter
