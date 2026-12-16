# ワークフロー停止記録

## 目的

ワークフローが最後まで完了せず途中で停止した場合に、停止した場所とその理由を記録する。ある程度溜まった時点で内容を分析し、不要な停止を減らす方向で skill / command / hook を改善するための一次データとして使う。

## 運用ルール

- 末尾に追記するだけにする。既存エントリは編集も削除もしない。例外として、改善後に `status` だけは更新してよい。
- ファイルを増やさない。このファイル 1 つに追記し続ける。
- 観測した事実だけを書く。憶測は書かない。
- 個人情報、秘密情報、ユーザー固有の絶対パス・ホームディレクトリ名は書かない。
- 書き込むのは AI だけで、人間は読むだけにする。AI は `/work` の実行中に、承認済みプランの最終項目に従って自動で追記する。追記の契約の正本は `commands/work.md` の「ミス・停止ログへの自動追記（共有契約）」。
- 雛形の「（まだありません…）」行は、最初の追記時に限り削除してよい。

## 記録対象

- 記録する: 想定外の停止、失敗による停止、不要だった確認・承認要求。
- 記録しない: 設計どおりの承認待ち（plan 承認、merge 承認など）、正常な完了。
- AI のミスそのものは `log_ai_mistakes.md` に記録する。停止の原因がミスだった場合は両方に記録し、互いの見出しを参照する。

## エントリ形式

1 エントリは 1 つの `###` 見出しとし、下のキーを固定の順序で書く。見出しは `YYYY-MM-DD-NN <一行要約>`（NN は同日内の連番）。

```text
### YYYY-MM-DD-NN <一行要約>
date:
workflow:         # work / task / task-manager / docs-sync / git-pr / review-merge など
stopped_at:       # command 仕様上の位置。例: task Phase 3 merge 前検証
issue_pr:         # 例: #123 / PR #124 / none
stop_type:        # 下記の語彙から 1 つ
stop_reason:      # 停止条件と、その根拠になった仕様の箇所
was_necessary:    # yes（安全上必須） | no（回避可能だった） | unclear
could_avoid_by:   # skill_change | hook | doc | none | unknown
avoidance_idea:   # 停止せず進める、または自動回復する具体案。安全なデフォルトがあれば明記
user_action:      # ユーザーが次に取った行動
resumed:          # yes | no | partial
status:           # open | addressed(#issue) | wontfix
```

### stop_type の語彙

- `unnecessary_approval`: 不要だった承認・確認要求
- `preflight_gate`: preflight で停止
- `conflict`: branch / worktree / PR / merge の競合
- `review_limit_exceeded`: レビュー最大回数を超過
- `ci_failure_or_timeout`: CI の失敗または待機の上限超過
- `tool_or_permission_block`: ツールや権限の拒否
- `hook_block`: hook によるブロック
- `spec_ambiguity`: 仕様の曖昧さで判断不能
- `environment_error`: 環境要因のエラー
- `other`: 上記以外

## エントリ


### 2026-12-16-01 クイック送信の回帰がレビュー上限で残った
date: 2026-12-16
workflow: task
stopped_at: task Phase 3 レビュー3回目
issue_pr: "#61 / PR #62"
stop_type: review_limit_exceeded
stop_reason: 3回目のレビューでクイック送信後に Send Enter が使えない回帰が残り、task.md のループ上限に達した。ミス記録「2026-12-16-08 クイック送信後に Enter を送れない経路が残った」を参照。
was_necessary: yes
could_avoid_by: none
avoidance_idea: クイック送信からも送信後の操作を使えるようにし、Enter までをブラウザーで検証する。
user_action: なし
resumed: no
status: open

### 2026-12-16-02 クイック送信の取得競合がレビュー上限で残った
date: 2026-12-16
workflow: task
stopped_at: task Phase 3 再開後レビュー3回目
issue_pr: "#61 / PR #62"
stop_type: review_limit_exceeded
stop_reason: 3回目のレビューで定期取得と比較用取得の応答順序による回帰が残り、task.md のループ上限に達した。ミス記録「2026-12-16-12 定期取得が比較用取得を追い越すと判定が失われた」を参照。
was_necessary: yes
could_avoid_by: none
avoidance_idea: 比較には、同じペインの検証取得またはそれ以降に反映された結果を使い、応答順の逆転を検証する。
user_action: なし
resumed: no
status: open

### 2026-12-16-03 同じ行が続く折り返しケースがレビュー上限で残った
date: 2026-12-16
workflow: task
stopped_at: task Phase 3 再開後レビュー3回目
issue_pr: "#61 / PR #62"
stop_type: review_limit_exceeded
stop_reason: 3回目のレビューで、スクロール前後に同じ行がある場合に折り返し判定へ進まないケースが残った。ミス記録「2026-12-16-15 同じ内容の行が並ぶと折り返し判定に進まなかった」を参照。
was_necessary: yes
could_avoid_by: none
avoidance_idea: 単一行の候補に一致しなければ、折り返し候補の検証を続ける。
user_action: なし
resumed: no
status: open
