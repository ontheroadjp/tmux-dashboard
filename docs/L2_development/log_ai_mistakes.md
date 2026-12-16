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
