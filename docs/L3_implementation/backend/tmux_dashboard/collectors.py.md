# tmux・ネットワーク・ペイン収集 (`backend/tmux_dashboard/collectors.py`)

## 目的・役割
tmux セッション・ウィンドウ・ペイン情報、ネットワーク状態（`lsof` / `ps -axo`）、単一ペイン詳細・出力をコマンド実行経由で収集し、機密トークンを `[REDACTED]` でマスクして返す。

## 動作の概要と主要な判定ロジック・フロー
- `collect_tmux_state()`: 全セッション・ウィンドウ・ペインを収集し、有効なウィンドウ配下の全ペイン PID をまとめて `_ps_details_map` に渡すことで、ペイン数にかかわらず `ps` 呼び出しを最大 1 回（有効 PID が 0 件なら 0 回）に抑える（`/api/snapshot` 用）。
- `_ps_details_map(pids)` / `_ps_details(pid)`: `_normalize_pid` で ASCII 数字かつ正の PID のみに正規化・重複排除し、`ps -p <pid1,pid2,...> -o pid=,ppid=,user=,etime=,command=`（Linux/macOS 両対応）を 1 回実行して各行を `_parse_ps_line` でパース・`_mask_sensitive_text` でマスクする。`_ps_details(pid)` は単一ペイン向け（`_collect_pane_meta`）のラッパーとして `_ps_details_map` を再利用する。
- `collect_session_windows(session_name)`: 単一セッション向けに `tmux list-windows -t =<session_name>` と `tmux list-panes -s -t =<session_name>` のみを実行し、ネットワーク収集・他セッション収集・ペイン毎の `_ps_details` 呼び出しを行わずにウィンドウ・ペイン一覧を返す（未存在時は `None`）。
- `collect_network_state()`: `lsof` と `ps -axo` から待ち受けポート・SSH 接続・SSH トンネルを収集する。
- `collect_pane_detail(pane_id)`: ペイン詳細は従来のプレーンテキストを `output` に返す。色付き取得が有効な場合は `capture-pane -e` を使い、制御シーケンスを含む結果を `output_ansi` に追加する。拡張カラーで配色を読み込めた場合は、色指定のない出力にも適用できるよう `output_palette` を返す。`_capture_pane_output` は `_trim_trailing_blank_lines` / `_is_blank_output_line` により、プレーン出力・ANSI 出力の双方から末尾に続く空行（空白文字および ANSI CSI シーケンスのみの行）を除去する（途中の空行と最終非空行の末尾改行は保持、全空行は `""`）。

## 重要な設計判断とその理由
- `collect_tmux_state` の `ps` 一括取得では、非数値・空文字・`0` 以下の PID が混入すると `ps -p` 全体がエラー終了するため、`_normalize_pid` で事前にフィルタリング・重複排除している。また同一 PID を持つペイン間で同じ dict インスタンスを共有しないようコピーを割り当てている。
- `collect_session_windows` では `-t =<session_name>` の完全一致ターゲット指定を使い、前方一致による別セッション誤取得を防いでいる。また `PaneSwitcherDrawer` で使わない `process` 情報（`ps -p`）を省略してサブプロセス数を 2 回（`list-windows`, `list-panes`）に抑えている。
- `_capture_pane_output` では `tmux capture-pane` がペイン全高分（`tmux-dashboard` セッションでは既定 200 行）の末尾未使用空行を出力する仕様を吸収するため、末尾空行のみをトリムしている。これによりフロントエンドの初期末尾スクロールでプロンプトや直近出力が画面外へ押し出される現象を防ぐ。

## 根拠コード

- `backend/tmux_dashboard/collectors.py:42-98`（`_normalize_pid`, `_parse_ps_line`, `_ps_details_map`, `_ps_details`）
- `backend/tmux_dashboard/collectors.py:101-210`（`collect_tmux_state`）
- `backend/tmux_dashboard/collectors.py:212-291`（`collect_session_windows`）
- `backend/tmux_dashboard/collectors.py:346-381`（`_is_blank_output_line`, `_trim_trailing_blank_lines`, `_capture_pane_output`）
- `backend/tmux_dashboard/collectors.py:473-500`（`collect_pane_detail`）

## 変更履歴（git log より自動生成）

- 2c9d4ac fix(#106): trim trailing blank lines from captured pane output
- 315c127 feat(#91): batch ps lookup in collect_tmux_state (#96)
- d140769 feat(#89): stop polling /api/snapshot on pane detail page (#94)
- 08f1ef5 feat(#67): add an opt-in Alacritty pane palette (#68)
- c1cfb70 feat(#65): preserve terminal colors in pane output (#66)
- 695ddb9 [/performance] Add pane-detail fast path to avoid full tmux snapshot
- b24214b fix(security): harden auth, action errors, and command handling
- a41cc7a [/task:wip] Phase 1 complete
- 54b867a [/task:wip] Phase 1 complete
- 70c4827 [/task:wip] Phase 1 complete
