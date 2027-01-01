# Specification Summary

## Backend Composition

`create_app()` は config を読み、`AuthService` を生成し、collector/action/directory 関数を `register_routes()` へ注入する。test ではこの境界を差し替えられる。

起動時に確定した `AppConfig` から、ペイン詳細取得にはカラーモードと Alacritty 設定パス、専用ペイン作成にはセッション設定を渡す。配色ファイルの内容はペイン詳細取得時に読み込む。

根拠: `backend/tmux_dashboard/app.py:19-40`, `backend/tmux_dashboard/collectors.py:536-559`

### Configuration

`load_config()` は `DASHBOARD_ENV_FILE` を優先し、未指定なら `DASHBOARD_ENV=prod` で `.env.prod`、それ以外で `.env.dev` を読む。既存 process env は env file より優先される。

根拠: `backend/tmux_dashboard/config.py:98-124`

主要設定:

| Key | 仕様 | 根拠 |
|---|---|---|
| `DASHBOARD_ALLOWED_ACTIONS` | `all` または空で全 default action、その他は comma-separated | `backend/tmux_dashboard/config.py:126-131` |
| `DASHBOARD_AUTH_USER/PASSWORD` | 必須 | `backend/tmux_dashboard/config.py:132-135` |
| `DASHBOARD_AUTH_SECRET` | prod では既定で必須、dev は未指定時に process 単位で生成 | `backend/tmux_dashboard/config.py:136-142` |
| `DASHBOARD_AUTH_TOKEN_TTL_SEC` | 既定 86400、最小 60 | `backend/tmux_dashboard/config.py:169` |
| `DASHBOARD_CORS_ORIGINS` | comma-separated allowlist | `backend/tmux_dashboard/config.py:145-149` |
| `DASHBOARD_SESSION_WIDTH/HEIGHT/MAX_PANES` | 専用セッション `tmux-dashboard` の仮想サイズと最大ペイン数（既定 70 / 200 / 6） | `backend/tmux_dashboard/config.py:23-29,154-164` |
| login limit/window/lock | 既定 5 回 / 600 秒 / 900 秒 | `backend/tmux_dashboard/config.py:173-175` |

### Authentication

ログイン時はユーザー名とパスワードの両方を UTF-8 バイト列に変換して `hmac.compare_digest` で個別に照合する。根拠: `backend/tmux_dashboard/routes.py:129-139`

token payload は `{"sub": user}` で、itsdangerous の timed serializer が署名と期限検証を行う。login failure と lock は client IP key の process memory に保存する。

根拠: `backend/tmux_dashboard/auth.py:12-55`

### Collectors

- tmux session/window/pane を tab-separated format で取得し、nested JSON を構築する。根拠: `backend/tmux_dashboard/collectors.py:112-221`
- 単一セッション向けの軽量一覧収集 `collect_session_windows()` は `tmux list-windows -t =<session>` と `tmux list-panes -s -t =<session>` のみを実行し、network 収集やペイン毎の `ps` を行わない。根拠: `backend/tmux_dashboard/collectors.py:223-302`
- `collect_tmux_state()` は有効な全 pane PID をまとめて最大 1 回の `ps -p <pid1,pid2,...>` 呼び出しで補完し、sensitive text を `[REDACTED]` へ置換する。根拠: `backend/tmux_dashboard/collectors.py:11-109`, `backend/tmux_dashboard/collectors.py:193-212`
- `lsof` と `ps` から listening server、SSH connection、tunnel 候補を取得する。根拠: `backend/tmux_dashboard/collectors.py:304-354`
- pane detail は `tmux list-panes -t <pane_id>` が返すウィンドウ内の全行から、対象 ID の有効な行を探し、そのペインの PID だけを `ps` で補完する。有効な行がなければ snapshot search へ fallback する。表示中の画面と最大 400 行の履歴（`-S -400`）を 1 回の tmux 呼び出しで取得し、末尾に続く空行（空白文字・ANSI CSI シーケンスのみの行）を除去して返す。`plain` 以外では `-e` 付きで取得し、ANSI CSI シーケンスを含めば `output_ansi` だけを、含まなければ OSC シーケンスと SO/SI を除いた `output` だけを返す。`alacritty` では読み取り専用で取得した配色を追加する。同じ tmux 呼び出しで `capture-pane -J` の結果とペイン幅も取得し、ターミナルが折り返した行の番号を `output_soft_wraps`、折り返しではなく右端ちょうどで終わる行の番号を `output_full_lines` で返す。2 つの capture が一致しない場合は、どちらも返さない。根拠: `backend/tmux_dashboard/collectors.py:26-30`, `backend/tmux_dashboard/collectors.py:355-504`, `backend/tmux_dashboard/collectors.py:536-575`
- `GET /api/directories` は `list_directories()` により認証済み利用者へ指定パスのサブディレクトリ一覧のみ（ソート済み、`include_hidden` で隠しディレクトリ切替、`/` まで上位移動可、エラーは固定コードへサニタイズ）を返す。根拠: `backend/tmux_dashboard/directories.py:1-88`, `backend/tmux_dashboard/routes.py:200-209`

### Conditional Polling

`GET /api/snapshot` と `GET /api/panes/<pane_id>` は weak `ETag` を返し、`If-None-Match` が一致すれば body なしの 304 を返す。毎秒変化する `process.elapsed` は `ETag` の計算から除く。収集処理は毎回実行し、省略するのは転送と client 側の解析である。client は 304 で直前と同じデータオブジェクトを返し、React の state 更新を発生させない。

根拠: `backend/tmux_dashboard/routes.py:15-36`, `frontend/app/api/_shared.ts:71-117`, `frontend/lib/api.ts:173-247`, `frontend/app/pane/[paneId]/usePanePolling.ts`

### Actions

対応 action:

`send_keys`, `select_pane`, `select_window`, `switch_client`, `kill_pane`, `kill_window`, `kill_session`, `new_window`, `split_window`, `create_dashboard_pane`

根拠: `backend/tmux_dashboard/actions.py:238-259`

`create_dashboard_pane` は同一 tmux サーバー上の専用セッション `tmux-dashboard` に初期ディレクトリ `~/` で新規ペインを作成する。セッション未存在時（tmux サーバー未起動を含む）は `-x 70 -y 200`（環境変数で変更可能）で detached 作成し、既存時はウィンドウ分割後に `even-vertical` レイアウトを適用する。ウィンドウ内ペイン数が上限（既定 `6`、環境変数で変更可能）以上の場合は `code: "PANE_LIMIT_EXCEEDED"` で拒否する。

根拠: `backend/tmux_dashboard/actions.py:153-235`

`send_keys` の `keys=["-l", text]` は tmux literal mode として option を target より前に配置し、`--` の後ろに文字列を渡すことで `-` 始まりの文字列がオプション誤認されるのを防ぐ。また、tmux がコマンド区切りとして解釈する末尾の `;` は literal mode・キー名指定の双方で `\;` にエスケープする。

`send_keys` は送信の直前に `copy-mode -q` を実行し、対象ペインのコピーモードなど tmux のモードをすべて解除する。モード中の `send-keys` は、キーがペインのプログラムに届かなくても終了コード 0 を返すためである。解除と送信は 1 回の tmux 呼び出しで行い、解除に失敗した場合は送信せず action の失敗を返す。解除すると、そのペインのスクロール位置と選択範囲は失われる。`copy-mode -q` には tmux 3.1a 以降が必要である。

根拠: `backend/tmux_dashboard/actions.py:52-94`

subprocess timeout は 5 秒で、timeout と一般 failure を code で区別する。

根拠: `backend/tmux_dashboard/actions.py:13-45`

## Frontend Composition

### Session Proxy

browser は既定で same-origin `/api` を呼ぶ。login Route Handler は backend token を `tmux_dashboard_token` cookie に保存し、以降の handler は Bearer header に変換する。

根拠: `frontend/lib/api.ts:1-21`, `frontend/app/api/auth/login/route.ts:43-50`, `frontend/app/api/_shared.ts:14-49`

backend base URL は `BACKEND_API_BASE` を優先し、未設定時は development `127.0.0.1:5001`、production `127.0.0.1:10323` である。

根拠: `frontend/app/api/_shared.ts:3-5`

### Dashboard

root layout（`frontend/app/layout.tsx`）で `DashboardThemeProvider`（`ThemeProvider` + `CssBaseline`）を 1 箇所のみマウントする。トップページとペイン詳細ページは共通フック `useAuthSession` で初期 session 確認・認証状態管理を行い、共通フック `useDocumentVisibility` でブラウザタブの可視状態（`document.visibilityState !== "hidden"`）を監視する。トップページは未認証時に `LoginCard` を表示し、認証後かつタブ可視時のみ 3 秒ごとに snapshot を更新して `TmuxPanel`（session/window/pane）と `NetworkPanel`（network state）を表示する（タブ非表示中はポーリングを停止し、再表示時に即時再取得する）。`TmuxPanel` はヘッダーに `Create New Pane` ボタンを備え、tmux サーバー未起動時でも `create_dashboard_pane` を実行して `/pane/<new_pane_id>` へ遷移でき、`PANE_LIMIT_EXCEEDED` エラー時は「これ以上新規ペインは作成できません」を表示する。

根拠: `frontend/app/layout.tsx:1-30`, `frontend/app/_components/DashboardThemeProvider.tsx:1-18`, `frontend/lib/useAuthSession.ts:1-96`, `frontend/lib/useDocumentVisibility.ts:1-22`, `frontend/app/page.tsx:1-190`, `frontend/app/_components/LoginCard.tsx:1-66`, `frontend/app/_components/TmuxPanel.tsx:1-232`, `frontend/app/_components/NetworkPanel.tsx:1-49`

### Pane Detail

`page.tsx` は画面の構成を担い、取得とポーリングを `usePanePolling`、ターンの選択と移動を `useTurnNavigation`、下書き・送信・フォローアップ・`cd` の確定を `usePaneInput`、出力の描画を `TerminalOutput` に委譲する。出力の解析結果は、出力・折り返し・配色が変わらない限り再利用するため、下書きの編集では解析し直さない。ターンの移動では、各マーカーの位置をスクロール前に1回だけ測る。ペインの選択が変わると、`usePaneInput` がフォローアップ、キーパッド、ディレクトリ選択を描画前に閉じる。

出力下部の左の ↓ で次のターンへ、右の ↑ で前のターンへ移動する。中央は末尾へ移動する。いずれも滑らかにスクロールし、動きを減らす設定では瞬時に移動する。上下ボタンは選択中のターンを基準に1ターンずつ進むか戻り、押したボタンの上に `選択したターン/全ターン数`（最新は `N/N`）を表示する。表示は最後に押してから1秒後に消える。末尾の数ターンが同じスクロール位置になる場合は、画面が動かなくても選択と番号だけが進む。

押しても選べるターンがない方向のボタンは無効化する。選択中は最初のターンで ↑、最新のターンで ↓ が無効になる。選択がない場合は実際の位置から判定し、最下部では ↓ が無効になる。端に着いた押下の番号は、ボタンが無効になっても1秒間表示する。無効化の状態は、押下、スクロール、末尾への移動、出力の更新、ペイン切替、出力領域のサイズ変更のたびに更新する。端の無効化には、キーボードのフォーカスを失わないように `disabled` ではなく `aria-disabled` を使う。

手動スクロール、末尾への移動、ペイン切替で選択を破棄する。スクロールイベントが 300ms 以上途切れたら移動が終わったとみなし、その後に位置が移動先から 1px を超えてずれた場合を手動スクロールとして扱う。選択がない場合は実際の位置から最も近いターンを選ぶ。ただし最下部では最新ターンを起点とし、↑ は、その開始行が画面内にあれば1つ前のターンを、画面より上にあれば最新ターンの開始行を選ぶ。出力の更新で古いターンが履歴から消えた場合は、開始行の並びを照合して選択を引き継ぎ、照合できなければ破棄する。

各ターンの開始行にはコピー内容に含まれない帯を表示する。マーカーがない場合は上下ボタンを `disabled` にする。

`frontend/lib/terminal-turns.ts` は折り返しの継続行を除き、行頭の記号に通常の空白と非空白文字が続く行を判定する。Claude Code は `❯`、Codex は dim の `›` を対象とする。ANSI がない場合は最後の `›` 行を入力欄とみなして除外する。Antigravity は直前に横罫線がある `>` 行を対象とし、空行までに閉じ罫線がある入力欄を除外する。画面の表記に基づくため、同じ形式の本文も対象になり得る。

ペイン詳細画面は 3 秒ごとに `GET /api/panes/<pane_id>` のみをポーリングし（通常ポーリングでは `GET /api/snapshot` を呼ばない）、同レスポンスの `allowed_actions` で操作権限を判定する。出力の左上に重ねた丸型ボタンで左サイドバー（`Drawer`）を開くと、最上部にトップページ（`/`）へのリンク、その下に `tmux-dashboard` 専用セクション（`Create New Pane` ボタンと `tmux-dashboard` ペイン一覧）を常時表示する。トップページへの導線はこのリンクだけなので、サイドバーのボタンは `detail` 未取得時や取得失敗時も有効にする。専用セクションでは、カードの外に小見出しを表示する。ウィンドウ名がシェル名の場合はペインごとに現在のディレクトリ名を、それ以外の場合はウィンドウごとにウィンドウ名を表示する。出力の右上端（左上ボタンと対称位置）には、出力の文字を選択・コピーするための丸型ボタンを常に表示する（`detail` 未取得時は無効）。その左隣には、`send_keys` が許可されており `pane.current_command` が認識対象シェル（`zsh`/`bash`/`sh`/`fish`/`dash`/`ksh`/`tcsh`/`csh`/`ash`、先頭 `-` やパス付き表記を含む）の場合のみ丸型 `cd` ボタンを表示する。`cd` ボタンから `DirectoryPickerDialog`（`Directory List` / `Bookmarks` の 2 タブ構成、開放時は常に `Directory List` を初期選択）を `pane.current_path` 起点で開き、フォルダ一覧・親ディレクトリボタン・パンくずリスト・隠しディレクトリ表示切替チェックボックス・現在ディレクトリのブックマーク登録/解除ボタンで移動先を探索できる。ブックマークはブラウザの `localStorage`（`tmux-dashboard.directory-bookmarks.v1`）へ正規化パスで重複排除して永続化され、`Bookmarks` タブから削除または選択（`Directory List` タブへ切り替えて対象ディレクトリを読み込み、即座には `cd` 送信しない）できる。Confirm すると、既存 `send_keys` 経由で `C-u` → `-l` による `cd '<single-quote-escaped-path>'`（`-` 始まりのパスのみ `cd -- '...'`） → `Enter` を即時送信してダイアログを閉じ、ペイン出力を更新する。非 `tmux-dashboard` ペイン表示時は `GET /api/sessions/<session_name>/windows` と `GET /api/sessions/tmux-dashboard/windows` をオンデマンド並列取得し、下部セクションに現在セッションのウィンドウ・ペイン一覧を表示する（`tmux-dashboard` 未作成の 404 は空一覧扱い）。`tmux-dashboard` ペイン表示時はサイドバー開放時にオンデマンドで `GET /api/snapshot` を 1 回取得し、下部セクションに非 `tmux-dashboard` セッションの選択可能カード一覧を表示し、カード選択後はカードを非表示にしてそのセッションのウィンドウ・ペイン一覧を表示する。サイドバーの各ペイン行のピンボタンで任意のペインをピン留め・解除でき、ピンが 1 件以上あれば専用セクションと下部セクションの間に `Pinned` セクションを表示する（元の一覧にも残る）。ピンはウィンドウごとにまとめ、カードの外にウィンドウ名の小見出しと `<セッション名> / #<ウィンドウ番号>` を表示する。ウィンドウの並びは最初にピン留めした順、ウィンドウ内はピン留め順とする。ウィンドウ表示名のないピンはセッション名を小見出しにする。ピンはブラウザの `localStorage`（`tmux-dashboard.pinned-panes.v1`）にペイン ID・PID・セッション名・ウィンドウ表示名（任意項目）・タイトルで保存し、tmux 再起動後のペイン ID 再利用に備えて ID と PID の両方で同一ペインを判定する。ピンがある場合、非 `tmux-dashboard` ペイン表示時もウィンドウ一覧の取得後に `GET /api/snapshot` を 1 回取得して全セッションから解決する。現存するピンは最新のウィンドウ情報を表示する。snapshot に存在しないピンは `Ended`、snapshot 未取得で解決できないピンは `Checking` と保存時の情報で表示し、どちらも解除のみ可能とする。全幅の出力領域は独立してスクロールする。ANSI 出力がある場合は文字色と背景色を表示する。Alacritty の配色が返された場合は、その配色で既定色と ANSI 16 色を描画する。出力中の OSC シーケンスと SO/SI は表示しない。OSC 8 のリンク先と、本文に見える URL は、`http:` / `https:` の場合だけ新しいタブで開くリンクとして描画し、リンク先を `title` で示す。本文の URL は ASCII の URL 文字だけを対象とする。ターミナルが折り返した行（`output_soft_wraps`）は次の行とつなげて URL を検出し、各行の断片を URL 全体へのリンクにする。アプリが右端ちょうどで改行した行（`output_full_lines`）は、次の行が字下げされ、続きがクエリ文字列またはパーセントエンコーディングと判断できる場合だけつなげる。単語・ハッシュ・パスは無関係な文字列と区別できず、誤った URL を開くおそれがあるため、つなげない。それ以外の改行では URL が終わる。backend が OSC 8 を除去する `output` では、本文に見える URL だけがリンクになる。ペインを開くと出力の末尾から表示し、その後の定期更新では末尾に戻さない。出力の右上端のボタンは、その時点の出力から制御シーケンスを除いた文字を、全画面ダイアログ（`OutputTextDialog`）の読み取り専用テキスト欄に末尾から表示する。iOS では出力を長押ししても選択が始まらず、定期更新も出力の要素を書き換えるため、選択とコピーはこのテキスト欄で行う。開いている間は定期更新の内容を反映せず、開き直すと最新の出力になる。出力の下端中央に重ねたボタンで末尾へ移動する。スクロールと開閉は動きを減らす設定に従う。フッター上部は入力欄の開閉状態に関係なく 1 行 3 ボタン（左:「コマンド」、中央:「キーパッド」、右: 入力欄開閉ボタン）を等幅で常時表示する（`detail` 未取得時は無効）。3 ボタンはアイコンだけを中央に表示し、名称は `aria-label` で示す。この 3 ボタンと入力欄の下の 3 ボタン（`Send Key`・`Clear`・`ESC`）の高さは、いずれも 50px とする。右の入力欄開閉ボタンは下書きを保持したまま入力欄を開閉する。「キーパッド」ボタンからダイアログ（`KeypadDialog`、初期レイアウト「基本」に `↑`・`↓`・`Enter`・`1`・`2`・`3`・`OK`・`Yes` をこの順で配置、既定は `↑`・`↓` がクイックオフ、それ以外がクイックオン）を開き、タブ単位で複数レイアウトを作成・切替・削除できる。編集モードでは A〜Z・0〜9・代表 ASCII 記号・Space・矢印・Enter・Tab・Esc・BS・Del・Ins・Home・End・PgUp・PgDn・F1〜F12 と `Shift` / `Ctrl` / `Alt` 修飾キーの組み合わせ（tmux が区別できない組み合わせは無効化、`Shift+Tab` は `BTab`）および前後空白を保持する任意文字列を登録でき、並べ替え・削除・キーごとのクイックオン/オフ切替の内容は `localStorage`（`tmux-dashboard.keypad-presets.v1`）に永続化される。文字項目はクイックオンで `["-l", text]` を即時送信してキーパッドと入力欄を閉じ `Send Enter` / `Close` を表示し、クイックオフでは送信せず下書き末尾へ追記してキーパッドを閉じ入力欄を開いたままにする。特殊・修飾キー項目はクイックオンで `[tmuxKey]` を即時送信してキーパッドと入力欄を閉じ（フォローアップなし）、クイックオフでは送信後もキーパッドを開いたままにして連続入力を可能にし入力欄の開閉を変えない。送信中（`busy`）はキーパッド内のすべてのキーを無効化し、送信後の確認ボタン（`Send Enter` / `Close` または `Send Enter` / `Cancel`）が表示されている間はフッターの「キーパッド」ボタンおよびキーパッド内のすべてのキーを無効化する（レイアウトの編集と閉じる操作、ならびに `send_keys` 権限なし時のクイックオフ文字キーは利用可能）。「コマンド」ボタンからポップアップ（初期値は「AIエージェント」と「zsh」の2タブ構成）を開き、登録済みコマンドを選ぶとポップアップを閉じて入力欄へセットし入力欄を開く。ポップアップ内の編集モードからコマンドの追加・削除・並べ替えおよびタブの作成・削除が可能で、変更内容はブラウザの `localStorage` に永続化される。キー送信は、選択中のペインの詳細を読み込んで表示し、その `allowed_actions` に `send_keys` がある場合だけ、そのペインに対して行う。ペインを切り替えてから読み込みが終わるまでと、読み込みに失敗した間は、直前のペインの出力が残っていても、`Send Key`・`ESC`・キーパッドの送信キー・フォローアップ・`cd` のいずれからも送信しない。元のペインに戻った場合も、改めて読み込むまで送信しない。下書きの編集、`Clear`、コマンドの挿入、キーパッドのクイックオフ文字キーは、下書きだけを変えるためこの間も使える。`cd` の確定後にペインを切り替えた場合、残りの送信は確定時のペインに行う。入力欄のフォーカス中およびブラウザタブの非表示中（`document.visibilityState === "hidden"`）はポーリングを停止する。タブが再表示された際は入力欄フォーカス中でなければ即座に再取得しポーリングを再開する。文字を入力して Send が成功すると入力欄を閉じて出力の末尾に移動し、出力上に Send Enter と Cancel を表示する。Send Enter は Enter を送り、Cancel は空欄の Send Key と同じ Ctrl+U を送る。空欄（空白のみを含む）のまま Send Key を送信した場合は Ctrl+U を送って入力欄を閉じ出力の末尾に移動し、Send Enter と Cancel は表示しない。クイック送信の成功後は Send Enter と Close を表示し、出力を約3秒ごとに更新する。Close はボタンを片付ける操作で、tmux へのキー送信は行わない。

根拠: `frontend/app/pane/[paneId]/page.tsx`, `frontend/app/pane/[paneId]/usePanePolling.ts`, `frontend/app/pane/[paneId]/useTurnNavigation.ts`, `frontend/app/pane/[paneId]/usePaneInput.ts`, `frontend/app/pane/[paneId]/TerminalOutput.tsx`, `frontend/app/pane/[paneId]/PaneSwitcherDrawer.tsx`, `frontend/app/pane/[paneId]/PaneInputPanel.tsx`, `frontend/app/pane/[paneId]/CommandDialog.tsx`, `frontend/app/pane/[paneId]/KeypadDialog.tsx`, `frontend/app/pane/[paneId]/DirectoryPickerDialog.tsx`, `frontend/app/pane/[paneId]/OutputTextDialog.tsx`, `frontend/lib/command-presets.ts`, `frontend/lib/keypad-presets.ts`, `frontend/lib/directory-bookmarks.ts`, `frontend/lib/pinned-panes.ts`, `frontend/lib/shell.ts`, `frontend/lib/terminal-colors.ts`, `frontend/lib/terminal-links.ts`, `frontend/lib/useDocumentVisibility.ts`

## Runtime

**外部アクセス:** 標準は Tailscale Serve で、tailnet 内の HTTPS を host loopback の frontend へ中継する。VPS Nginx + mTLS + autossh は任意構成である。どちらの経路でもアプリのログインを必要とする。手順は `docs/manual/tailscale.md` を参照する。

根拠: `backend/tmux_dashboard/routes.py`, `frontend/app/api/_shared.ts`, `docker/compose.yml`, `systemd/templates/start-frontend-prod.sh.tmpl:26`

**macOS (launchd):** production backend は gunicorn で `127.0.0.1:10323`、frontend は Next.js で `127.0.0.1:10322` に bind する。任意の VPS/mTLS 構成では、autossh が VPS port 10322 を local frontend 10322 へ reverse forward する。

根拠: `launchd/templates/start-backend-prod.sh.tmpl:25-31`, `launchd/templates/start-frontend-prod.sh.tmpl:28-34`, `launchd/templates/start-tunnel-prod.sh.tmpl:21-34`

**Linux (systemd):** production backend は gunicorn で `127.0.0.1:10323`、frontend は Next.js で `127.0.0.1:4000` に bind する。

bootstrap は既存 backend venv の作成時と実行時の Python major/minor が異なる場合、依存関係の導入を停止する。doctor はバージョン不一致と Gunicorn・Flask の import 失敗を診断する。

根拠: `scripts/bootstrap.sh:82-95`, `scripts/doctor.sh:108-135`

根拠: `systemd/templates/tmux-dashboard-backend.service.tmpl`, `systemd/templates/tmux-dashboard-frontend.service.tmpl`

**Linux (Docker):** 単一 container で backend（gunicorn、container loopback `127.0.0.1:10323`）と frontend（`next start`、container 内 `0.0.0.0:4000`）を動かす。host へは `127.0.0.1:${DASHBOARD_PUBLISH_PORT:-4000}` のみ公開する。host の tmux socket directory を bind mount して host の tmux server を操作し、image には host と同一 version の tmux を build して含める。process 情報と SSH 候補は `docker/compose.host.yml`（`pid: host` / `network_mode: host`）を重ねた場合のみ取得できる。

根拠: `docker/Dockerfile`, `docker/compose.yml`, `docker/compose.host.yml`, `docker/entrypoint.sh`, `docker/README.md`

## Data Model

永続 database model はない。API response の中心は runtime snapshot であり、session -> windows -> panes の nested structure と network collections を持つ。

根拠: `backend/tmux_dashboard/collectors.py:97-154`, `frontend/lib/api.ts:23-86`

## 未確認事項

- frontend action UI が backend の全 action を操作可能にするか。理由: backend dispatch と UI の control set は独立している。確認先: `frontend/app/pane/[paneId]/page.tsx` と `backend/tmux_dashboard/actions.py`。
- browser の reconnect/offline UX。理由: polling error 表示はあるが要件文書がない。確認先: `frontend/app/page.tsx`, `frontend/app/pane/[paneId]/page.tsx`。
