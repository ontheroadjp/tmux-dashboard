# AI エージェントのミス記録

## 目的

AI エージェント（親・サブエージェント・レビュアー）が作業中に犯したミスを記録する。ある程度溜まった時点で内容を分析し、ミスが起きないように skill / command / hook を改善するための一次データとして使う。

## 運用ルール

- 配置先はリポジトリルート直下の `logs/log_ai_mistakes.md` とする（`docs/` 配下には置かない）。
- 末尾に追記するだけにする。既存エントリは編集も削除もしない。例外として、改善後に `status` だけは更新してよい。
- ファイルを増やさない。このファイル 1 つに追記し続ける。
- 観測した事実だけを書く。憶測は書かない。原因が分からない場合は `root_cause: 不明` とする。
- 個人情報、秘密情報、ユーザー固有の絶対パス・ホームディレクトリ名は書かない。
- 書き込むのは AI だけで、人間は読むだけにする。AI は `/work` の実行中に、承認済みプランの最終項目に従って自動で追記する。追記の契約の正本は `commands/work.md` の「ミス・停止ログへの自動追記（共有契約）」。
- 雛形の「（まだありません…）」行は、最初の追記時に限り削除してよい。

## 記録対象

- 記録する: AI のミス。ユーザーやレビュアー、CI、hook の指摘で発覚したものを含む。
- 記録しない: 設計どおりの承認待ち、正常な完了、ユーザーの方針変更。
- ワークフローが完了せず停止した事例は `logs/log_workflow_stops.md` に記録する。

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

### 2026-12-24-01 稼働中の本番フロントエンドと同じ出力先でビルドを実行した
date: 2026-12-24
agent: 親
workflow: task
step: task Phase 1 Step 3.2
issue_pr: #93
category: wrong_assumption
detected_by: self
what_happened: 検証として `./scripts/test.sh` を実行した。含まれる `next build` が、稼働中の本番フロントエンドも使う `frontend/.next` を上書きした。実行前に本番サービスの稼働と出力先の共有を確認していなかった。
root_cause: 文脈不足
impact: 稼働中のトップページが参照する JS chunk 1 件が 400 を返すようになった。復旧には本番フロントエンドの再起動が必要。
preventable_by: doc
improvement: `scripts/test.sh` のビルドを本番と別の出力先で行う、または本番サービス稼働時に警告する。
status: open

### 2026-12-25-01 docs 更新スクリプトの失敗後も処理が続き、docs 未完のまま PR を作成した
date: 2026-12-25
agent: 親
workflow: docs-sync
step: docs-sync Phase 3 Step 1
issue_pr: #118 / PR #119
category: tool_misuse
detected_by: self
what_happened: docs 更新、commit、push、PR 作成を `set -e` 付きの 1 コマンドにまとめて実行した。docs 更新スクリプトが途中で失敗したが後続が実行され、6 ファイル中 1 ファイルだけ更新した状態で PR を作成した。
root_cause: 不明
impact: PR 本文と実際の docs が一時的に食い違った。レビュー前に追加 commit で解消した。
preventable_by: skill_change
improvement: docs 更新と push・PR 作成を別のコマンドに分け、更新結果を確認してから push する。
status: open

### 2026-12-25-02 稼働中の本番と同じ出力先でのビルドを再び実行した
date: 2026-12-25
agent: 親
workflow: task
step: task Phase 1 Step 3.2
issue_pr: #118 / PR #119
category: wrong_assumption
detected_by: self
what_happened: 本ログの 2026-12-24-01 と同じく、検証の `./scripts/test.sh` に含まれる `next build` で、稼働中の本番フロントエンドが使う `frontend/.next` を上書きした。実行前に本ログを確認していなかった。
root_cause: 文脈不足
impact: ビルドから本番フロントエンドを再起動するまでの約 6 分間、稼働中のプロセスと出力ファイルが一致しない状態だった。
preventable_by: hook
improvement: `scripts/test.sh` のビルドを本番と別の出力先で行う。
status: open

### 2026-12-29-01 期限切れのスクロール先が後のスクロールで復活する実装を commit した
date: 2026-12-29
agent: container task-worker
workflow: task
step: task Phase 1 Step 3.2
issue_pr: #153
category: other
detected_by: self
what_happened: ターン移動の記録の期限をタップ時だけ判定し、`scroll` イベントでは期限切れの記録も更新していた。移動が終わった後の別のスクロールで古い移動先が再び有効になる状態で、最初の実装を commit した。commit 後の差分の見直しで発見し、失敗するテストを追加してから修正した。
root_cause: 不明
impact: 追加の修正 commit 1 件。push 前に解消した。
preventable_by: none
improvement: 期限付きの状態は、更新する処理でも期限を判定し、期限切れ後の更新をテストに含める。
status: open

### 2026-12-31-064730439 ツールキット更新を main 上でコミットしようとした
date: 2026-12-31
agent: 親
workflow: work
step: work Phase 1 G-1
issue_pr: #159 / PR #162
category: wrong_branch_or_git_state
detected_by: hook
what_happened: 作業再開に先立ち AGENTS.md を個別にコミットする際、main 上で git commit を試み、フックが拒否した。
root_cause: 文脈不足
impact: main に変更は入らず、専用ブランチを作成してコミットと push を行った。
preventable_by: doc
improvement: AGENTS.md のリポジトリ制約に main への反映は PR 経由であることを明記する。
status: open
