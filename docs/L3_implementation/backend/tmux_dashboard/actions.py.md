# tmux アクション実行 (`backend/tmux_dashboard/actions.py`)

## 目的・役割
許可された tmux 操作（キー送信、ペイン・ウィンドウ・セッション操作、専用セッションへの新規ペイン作成）を `subprocess.run` 経由で実行し、統一形式の結果辞書を返す。

## 動作の概要と主要な判定ロジック・フロー
- `_run_tmux(args)` は `tmux` コマンドをタイムアウト 5 秒（`TMUX_COMMAND_TIMEOUT_SEC`）で実行し、タイムアウト時は `code: "TMUX_ACTION_TIMEOUT"`、非 0 終了時は `code: "TMUX_ACTION_FAILED"` を返す。
- `ACTION_HANDLERS` に登録されたアクション（`send_keys`, `select_pane`, `select_window`, `switch_client`, `kill_pane`, `kill_window`, `kill_session`, `new_window`, `split_window`, `create_dashboard_pane`）を `execute_action()` からディスパッチする。
- `send_keys` は `keys=["-l", text]` を受け取った場合、tmux リテラルモードのオプションを `-t <target>` より前に配置する。
- `create_dashboard_pane` は専用セッション `tmux-dashboard` に対して以下を実行する:
  - `tmux has-session -t =tmux-dashboard:` で存在を確認する（タイムアウト時はそのまま返却）。
  - セッションが存在しない場合（tmux サーバー未起動を含む）: `new-session -d -s tmux-dashboard -x <width> -y <height> -c ~ -P -F "#{pane_id}"` で新規作成し、`pane_id` と `session` を返す。
  - セッションが既に存在する場合: `list-panes -t =tmux-dashboard: -F "#{pane_id}"` でペイン数を取得し、`dashboard_session_max_panes()` 以上なら `code: "PANE_LIMIT_EXCEEDED"` で拒否する。上限未満なら `split-window -v -t =tmux-dashboard: -c ~ -P -F "#{pane_id}"` で分割し、`select-layout -t =tmux-dashboard: even-vertical` を適用して `pane_id` と `session` を返す。

## 重要な設計判断とその理由
- 専用セッションのサイズと上限ペイン数は `config.py` の環境変数ヘルパー経由で都度取得し、`execute_action(action, payload)` の既存シグネチャを維持している。
- 失敗時の `stdout`/`stderr` は `routes.py` 側でサニタイズされるため、アクション層では構造化 `code`（`PANE_LIMIT_EXCEEDED` 等）を返すことでフロントエンドが安全にエラー種別を判別できる。
- 既存セッションを指すターゲットは `=tmux-dashboard:` とする。`=` で名前を完全一致させ、末尾の `:` でウィンドウ指定として解釈させる。`:` がないと `split-window` と `select-layout` が `can't find pane` で失敗する。

## 統合ポイント
- 呼び出し元: `backend/tmux_dashboard/app.py`, `backend/tmux_dashboard/routes.py`
- 呼び出し先: `backend/tmux_dashboard/config.py`
- テスト: `backend/tests/test_actions.py`（実際の tmux を使う回帰テストを含む）, `backend/tests/test_app.py`

## 根拠コード
- `backend/tmux_dashboard/actions.py:1-268`

## 変更履歴（git log より自動生成）

- 5771eff feat(#100): add create new pane feature with dedicated tmux-dashboard session
- 73317ec refactor(backend): split app wiring and action dispatch
- b24214b fix(security): harden auth, action errors, and command handling
- 8b74407 [/task:wip] Phase 1 complete
- 70c4827 [/task:wip] Phase 1 complete
