# AI エージェントのミス記録

## 目的

AI エージェント（親・サブエージェント・レビュアー）が作業中に犯したミスを記録する。ある程度溜まった時点で内容を分析し、ミスが起きないように skill / command / hook を改善するための一次データとして使う。

## 運用ルール

- 末尾に追記するだけにする。既存エントリは編集も削除もしない。例外として、改善後に `status` だけは更新してよい。
- ファイルを増やさない。このファイル 1 つに追記し続ける。
- 観測した事実だけを書く。憶測は書かない。原因が分からない場合は `root_cause: 不明` とする。
- 個人情報、秘密情報、ユーザー固有の絶対パス・ホームディレクトリ名は書かない。
- 書き込むのは AI だけで、人間は読むだけにする。AI は `/work` の実行中に、承認済みプランの最終項目に従って自動で追記する。追記の契約の正本は `commands/work.md` の「ミス・停止ログへの自動追記（共有契約）」。
- 雛形の「（まだありません…）」行は、最初の追記時に限り削除してよい。

## 記録対象

- 記録する: AI のミス。ユーザーやレビュアー、CI、hook の指摘で発覚したものを含む。
- 記録しない: 設計どおりの承認待ち、正常な完了、ユーザーの方針変更。
- ワークフローが完了せず停止した事例は `log_workflow_stops.md` に記録する。

## エントリ形式

1 エントリは 1 つの `###` 見出しとし、下のキーを固定の順序で書く。見出しは `YYYY-MM-DD-NN <一行要約>`（NN は同日内の連番）。

```text
### YYYY-MM-DD-NN <一行要約>
date:
agent:            # 親 / サブエージェント名 / レビュアー
workflow:         # work / task / task-manager / docs-sync / git-pr / review-merge など
step:             # command 仕様上の位置。例: task Phase 1 Step 2
issue_pr:         # 例: #123 / PR #124 / none
category:         # 下記の語彙から 1 つ
detected_by:      # self | user | reviewer | ci | hook
what_happened:    # 事実のみ
root_cause:       # 仕様の曖昧さ | 仕様の欠落 | 仕様に従わなかった | 文脈不足 | ツール制約 | 不明
impact:           # 手戻り規模。例: 再作業、誤 commit、報告漏れ
preventable_by:   # skill_change | hook | doc | none | unknown
improvement:      # 具体的な改善案。対象ファイルと変更内容
status:           # open | addressed(#issue) | wontfix
```

### category の語彙

- `plan_deviation`: 承認済みプランからの逸脱
- `scope_creep`: 範囲を超えた変更
- `wrong_branch_or_git_state`: 誤ったブランチや git 状態での操作
- `ownership_violation`: 委譲境界の越境（親が行うべきことを他が行った、またはその逆）
- `misreport`: 誤報告・報告漏れ
- `wrong_assumption`: 確認せずに置いた誤った前提
- `language_policy`: 言語指示（日本語対応など）の違反
- `tool_misuse`: ツールの誤用
- `other`: 上記以外

## エントリ


### 2026-12-16-01 開発サーバーと本番ビルドが生成先を共有した
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 1 Step 3.2
issue_pr: "#57"
category: tool_misuse
detected_by: self
what_happened: 本番ビルド実行中に同じ作業ツリーで開発サーバーを起動し、本番ビルドが生成ファイルの ENOENT で終了した。
root_cause: 文脈不足
impact: 本番ビルドの再実行
preventable_by: none
improvement: 開発サーバーを終了してから本番ビルドを開始する。
status: open

### 2026-12-16-02 ブラウザー検証がスクロールバーの幅を引いて比較した
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 1 Step 3.2
issue_pr: "#57"
category: tool_misuse
detected_by: self
what_happened: 全幅の検証で出力領域の clientWidth を比較し、縦スクロールバー分の差でアサーションが失敗した。
root_cause: 文脈不足
impact: 一時検証スクリプトの修正と再実行
preventable_by: none
improvement: 全幅の検証はスクロール領域の外接矩形で行う。
status: open

### 2026-12-16-03 ブラウザー検証で拡張機能のページに接続した
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 1 Step 3.2
issue_pr: "#59"
category: tool_misuse
detected_by: self
what_happened: 検証スクリプトが DevTools の一覧の先頭を選び、画面検証用タブの代わりに拡張機能のページに接続した。
root_cause: 文脈不足
impact: 一時検証スクリプトの修正と再実行
preventable_by: none
improvement: DevTools の対象は page 種別と検証用タブの URL で絞り込む。
status: open

### 2026-12-16-04 ウィンドウ遷移の完了前にキー送信を検証した
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 1 Step 3.2
issue_pr: "#59"
category: tool_misuse
detected_by: self
what_happened: ブラウザー検証でウィンドウ名と出力の更新だけを待って ESC ボタンを押したところ、モバイル表示の確認で期待した送信を捕捉できずタイムアウトした。
root_cause: 文脈不足
impact: 一時検証スクリプトの修正と再実行
preventable_by: none
improvement: 切り替え先の URL、メニューの閉鎖、入力欄とボタンの操作可能状態を確認してから押す。
status: open

### 2026-12-16-05 承認ファイルの親ディレクトリが存在しなかった
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 1 Step 2
issue_pr: "#61"
category: tool_misuse
detected_by: self
what_happened: session-approved の親ディレクトリが存在する前提でファイルをコピーし、コピーが失敗した。
root_cause: 文脈不足
impact: 親ディレクトリを作成して承認範囲の検証を再実行
preventable_by: none
improvement: 承認ファイルの親ディレクトリを用意してから書き込む。
status: open

### 2026-12-16-06 送信先と表示中のペインがずれる経路があった
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 3 レビュー1回目
issue_pr: "#61 / PR #62"
category: other
detected_by: reviewer
what_happened: ペイン切り替え前の取得結果が遅れて届く場合や、送信後の取得が失敗した場合も、表示された出力と確定先の一致を確認せずに確定ボタンを表示していた。
root_cause: 文脈不足
impact: 対象ペインと取得結果を照合する修正とブラウザー再検証
preventable_by: none
improvement: ペイン切り替え時の応答順序と送信直後の出力取得失敗を検証する。
status: addressed(#61)

### 2026-12-16-07 Send Enter で後から編集した下書きも消えた
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 3 レビュー2回目
issue_pr: "#61 / PR #62"
category: other
detected_by: reviewer
what_happened: 送信後に作成した下書きが、前の入力に対する Send Enter で消える経路があった。
root_cause: 文脈不足
impact: 送信時の下書きの版を確認する修正とブラウザー再検証
preventable_by: none
improvement: 確定前の入力欄再開と下書き変更を組み合わせて確認する。
status: addressed(#61)

### 2026-12-16-08 クイック送信後に Enter を送れない経路が残った
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 3 レビュー3回目
issue_pr: "#61 / PR #62"
category: other
detected_by: reviewer
what_happened: クイック送信後は Send Enter が表示されず、空欄で通常の Send を押すと既存仕様の Ctrl+U が送られて行が消える。停止記録「2026-12-16-01 クイック送信の回帰がレビュー上限で残った」を参照。
root_cause: 文脈不足
impact: PR のマージと本番反映を停止
preventable_by: none
improvement: 旧 Send Enter を取り除く際に、その前段でキーを送るすべての導線を調べ、クイック送信から Enter までを検証する。
status: open

### 2026-12-16-09 ブラウザー検証が DOM 要素を値として取得した
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 3 修正後検証
issue_pr: "#61 / PR #62"
category: tool_misuse
detected_by: self
what_happened: 下書きのブラウザー検証で表示待ちの述語が DOM 要素を返し、DevTools の値変換でエラーになった。
root_cause: 文脈不足
impact: 一時検証スクリプトの述語を修正し、再実行
preventable_by: none
improvement: 表示待ちの述語は真偽値を返す。
status: addressed(#61)

### 2026-12-16-10 クイック送信の比較タイマーが初回取得に依存した
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 3 再開後レビュー1回目
issue_pr: "#61 / PR #62"
category: other
detected_by: reviewer
what_happened: クイック送信後の最初の取得が遅いと3秒後の比較開始も遅れ、比較で送信文字に加えて任意の行末空白を除外していた。
root_cause: 文脈不足
impact: 初回取得と比較タイマーを分離し、比較条件を修正
preventable_by: none
improvement: 初回取得を遅らせるケースと、送信文字以外の差分をブラウザーで確認する。
status: addressed(#61)

### 2026-12-16-11 プロンプト末尾の空白を含むエコーを識別できなかった
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 3 再開後レビュー2回目
issue_pr: "#61 / PR #62"
category: other
detected_by: reviewer
what_happened: tmux が入力前に省略するプロンプト末尾の空白を、文字入力後の出力変化と判定した。
root_cause: 文脈不足
impact: 一般的なプロンプトの末尾空白を扱う条件を追加
preventable_by: none
improvement: 比較ケースを実際の tmux キャプチャと照合する。
status: addressed(#61)

### 2026-12-16-12 定期取得が比較用取得を追い越すと判定が失われた
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 3 再開後レビュー3回目
issue_pr: "#61 / PR #62"
category: other
detected_by: reviewer
what_happened: 後発の定期取得が先に完了すると、比較用取得が描画順序の判定で破棄され、同じ出力でも確定・取り消しが表示されない。停止記録「2026-12-16-02 クイック送信の取得競合がレビュー上限で残った」を参照。
root_cause: 文脈不足
impact: マージと本番反映を停止
preventable_by: none
improvement: 描画への反映と出力の比較を分離し、取得完了順を逆転させて検証する。
status: open

### 2026-12-16-13 後発の取得が成功しても保留中の比較を待った
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 3 再開後レビュー1回目
issue_pr: "#61 / PR #62"
category: other
detected_by: reviewer
what_happened: 比較用の取得を待っていたため、新しい定期取得が成功しても比較用の取得が保留中は確定・取り消しが表示されなかった。
root_cause: 文脈不足
impact: 完了した取得を判定に使う修正とブラウザー再検証
preventable_by: none
improvement: 比較用取得を保留したまま定期取得を完了させて検証する。
status: addressed(#61)

### 2026-12-16-14 末尾の折り返しによるスクロールを判定できなかった
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 3 再開後レビュー2回目
issue_pr: "#61 / PR #62"
category: other
detected_by: reviewer
what_happened: 折り返し先の空行がないとき、1行スクロールでキャプチャの行境界が変化したケースを判定できなかった。
root_cause: 文脈不足
impact: キャプチャ境界の移動に対応する修正と検証
preventable_by: none
improvement: 履歴上限の前後で tmux の実際の出力を採取して検証する。
status: addressed(#61)

### 2026-12-16-15 同じ内容の行が並ぶと折り返し判定に進まなかった
date: 2026-12-16
agent: 親
workflow: task
step: task Phase 3 再開後レビュー3回目
issue_pr: "#61 / PR #62"
category: other
detected_by: reviewer
what_happened: スクロールで押し出された行と新しい折り返し行が偶然一致したケースでは、単一行の判定が失敗すると折り返し判定へ進まなかった。停止記録「2026-12-16-03 同じ行が続く折り返しケースがレビュー上限で残った」を参照。
root_cause: 文脈不足
impact: マージと本番反映を停止
preventable_by: none
improvement: 単一行でエコーを確定できなかった場合も折り返しを照合し、同一内容の行を含むキャプチャで検証する。
status: open

### 2026-12-22-01 git commit 失敗時に && なしで繋いだ後続コマンドが実行された
date: 2026-12-22
agent: 親
workflow: task
step: task Phase 1 Step 3.2 -> Phase 2 Step 0
issue_pr: #100
category: tool_misuse
detected_by: self
what_happened: git commit と gh issue comment、Phase 2 ガード確認、verify-session-approved.sh release を && なしで改行区切りで1回のコマンドに繋いで実行した。pre-commit フックで git commit が失敗したにもかかわらず、後続の gh issue comment と verify-session-approved.sh release がそのまま実行された。
root_cause: 仕様に従わなかった
impact: コミット前に Phase 1 ガードマーカーが解除され、ユーザーへ --no-verify 確認を行った後に改めてコミットと Phase 2 ガード確認をやり直した。
preventable_by: doc
improvement: コミットと後続の Phase 遷移コマンドを同一シェル呼び出しで連結する場合は必ず &&（または set -e）で依存関係を明示する。
status: open
