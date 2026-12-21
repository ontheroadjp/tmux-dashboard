# ペイン詳細画面

認証済みのユーザーが tmux ペインの直近出力を確認し、選択中のペインにキーを送信する画面。

- 出力はビューポート全幅の領域で独立してスクロールする。ペインを開くと最初に取得した出力の末尾を表示する。以降の定期取得では末尾に戻さない。出力の上端左に重ねた丸型ボタンでウィンドウ・ペイン切り替え用の左サイドバーを開き、下端に重ねた丸型ボタンで左からダッシュボードに戻る、最新出力へ移動する、入力欄を開閉する。出力領域の上下に余白を確保し、先頭行や最終行がボタンに重ならずに見える。
- 左サイドバー（`Drawer`）には現在のセッション名、同一セッション内のウィンドウを選択するセレクトボックス、選択中ウィンドウに属するペイン一覧（index 順、ID・current/active 状態・コマンド・タイトルアイコンとタイトル）を表示する。サイドバーを開くと現在表示中のウィンドウが選択状態になり、セレクトボックスで別ウィンドウを選ぶと配下のペイン一覧が切り替わる。ペインを選ぶとそのペイン詳細画面へ遷移してサイドバーを閉じる。
- フッター上部に「コマンド」ボタンを配置する。押下でコマンドポップアップ（`CommandDialog`）が開き、タブを切り替えて登録済みコマンドを選択できる。ポップアップ内の編集モードから、コマンドの追加・削除・並べ替えおよびタブの作成・削除が可能で、変更内容はブラウザの `localStorage` に永続化される（初期値は「AIエージェント」と「zsh」の 2 タブ）。いずれのコマンドボタンも押下するとポップアップを閉じ、直接 `send_keys` を送信せずに入力欄（`keys`）へコマンド文字列をセットして入力欄を開く。
- 入力欄とキー操作は初期状態で閉じており、右側のキーボードボタンで開閉しても入力値を保持する。開いた入力欄の高さをビューポートに応じて制限する。入力欄の開閉と末尾への移動にはアニメーションを使い、動きを減らす設定が有効なら即時に切り替える。
- 入力欄の操作は Send Key、Clear、ESC の順に一段で並ぶ。文字を入力して Send が成功すると入力欄が閉じ、更新された出力の末尾まで移動し、送信先ペインの出力が送信後に更新されると出力の上に Send Enter と Cancel が表示される。Send Enter で Enter を送り、Cancel で空欄の Send Key と同じ Ctrl+U を送る。いずれも成功すると両ボタンが閉じる。Send Enter は送信後に編集した下書きを保持する。入力欄が空（空白のみを含む）のまま Send Key を押した場合は Ctrl+U を送って入力欄を閉じ、出力の末尾へ移動し、Send Enter と Cancel は表示しない（直前の送信後ボタンがあれば閉じる）。送信後に表示するボタンの高さは 44 px で、下の丸型ボタンから 16 px 離す。
- クイック送信（入力欄上部の `1, 2, 3, OK, Yes` ボタン）はボタンの文字だけを送る。送信が成功すると入力欄を閉じ、Send Enter と Close を表示する。出力は表示中も約3秒ごとに更新する。Send Enter は明示的に押した場合に Enter を送り、Close はボタンを片付ける。どちらでも入力欄の下書きを保持する。
- 認証状態の初期化および未認証化は共通フック `useAuthSession` に委譲し、テーマはルートレイアウト（`DashboardThemeProvider`）から継承する。ペイン詳細、スナップショット、キー送信はダッシュボードと同じ API クライアントを使用する。色付きのキャプチャがあるときは ANSI の文字色と背景色を再現する。拡張カラーの配色があれば、明示的な色指定のない出力にもその既定色を使う。プレーンテキストのキャプチャも表示できる。入力欄のフォーカス中は定期取得を抑止する。キー操作はスナップショットの許可設定と処理中の状態に従う。

根拠コード

- `frontend/app/pane/[paneId]/page.tsx:76-360`
- `frontend/app/pane/[paneId]/page.tsx:361-749`

## 変更履歴（git log より自動生成）

- c6eb235 refactor(#78): centralize theme provider, auth session hook, and split top page
- 1e06a90 feat(#81): insert selected popup command into input field (#82)
- 2ba4c8a feat(#73): allow editing tabs and commands in quick command popup (#74)
- be15318 fix(#71): hide Send Enter and Cancel buttons on empty Send Key (#72)
- fcc4a15 feat(#69): add pane sidebar switcher and quick command popup (#70)
- a1eb5d3 fix: allow text selection in pane output on iOS
- 08f1ef5 feat(#67): add an opt-in Alacritty pane palette (#68)
- c1cfb70 feat(#65): preserve terminal colors in pane output (#66)
- 81d3527 feat(#63): refine pane controls and start at the latest output (#64)
- 89a772f feat(#61): separate sending pane input from confirmation (#62)
