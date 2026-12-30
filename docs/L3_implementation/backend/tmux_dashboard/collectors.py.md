# tmux・ネットワーク・ペイン収集 (`backend/tmux_dashboard/collectors.py`)

## 目的・役割
tmux セッション・ウィンドウ・ペイン情報、ネットワーク状態（`lsof` / `ps -axo`）、単一ペイン詳細・出力をコマンド実行経由で収集し、機密トークンを `[REDACTED]` でマスクして返す。

## 動作の概要と主要な判定ロジック・フロー
- `collect_tmux_state()`: 全セッション・ウィンドウ・ペインを収集し、有効なウィンドウ配下の全ペイン PID をまとめて `_ps_details_map` に渡すことで、ペイン数にかかわらず `ps` 呼び出しを最大 1 回（有効 PID が 0 件なら 0 回）に抑える（`/api/snapshot` 用）。
- `_ps_details_map(pids)` / `_ps_details(pid)`: `_normalize_pid` で ASCII 数字かつ正の PID のみに正規化・重複排除し、`ps -p <pid1,pid2,...> -o pid=,ppid=,user=,etime=,command=`（Linux/macOS 両対応）を 1 回実行して各行を `_parse_ps_line` でパース・`_mask_sensitive_text` でマスクする。`_ps_details(pid)` は単一ペイン向け（`_collect_pane_meta`）のラッパーとして `_ps_details_map` を再利用する。
- `collect_session_windows(session_name)`: 単一セッション向けに `tmux list-windows -t =<session_name>` と `tmux list-panes -s -t =<session_name>` のみを実行し、ネットワーク収集・他セッション収集・ペイン毎の `_ps_details` 呼び出しを行わずにウィンドウ・ペイン一覧を返す（未存在時は `None`）。
- `collect_network_state()`: `lsof` と `ps -axo` から待ち受けポート・SSH 接続・SSH トンネルを収集する。
- `collect_pane_detail(pane_id)`: ペイン出力は tmux を 1 回だけ呼び出して取得し、`output` と `output_ansi` のどちらか一方を返す。色付き取得が有効な場合は `-e` を付け、結果に ANSI CSI シーケンスがあれば `output_ansi` に、なければ `output` に設定する。拡張カラーで配色を読み込めた場合は、色指定のない出力にも適用できるよう `output_palette` を返す。`_capture_pane_output` は `_trim_trailing_blank_lines` / `_is_blank_output_line` により、プレーン出力・ANSI 出力の双方から末尾に続く空行（空白文字および ANSI CSI シーケンスのみの行）を除去する（途中の空行と最終非空行の末尾改行は保持、全空行は `""`）。
- `_capture_pane_output` は、表示用の capture、乱数の区切りとペイン幅、`-J` 付きの capture を 1 つの tmux コマンド列で取得する。`_find_line_breaks` が 2 つの capture を照合し、折り返し行を `output_soft_wraps`、右端ちょうどで終わる行を `output_full_lines` の行番号にする（該当行がなければ省略）。

## 重要な設計判断とその理由
- `collect_tmux_state` の `ps` 一括取得では、非数値・空文字・`0` 以下の PID が混入すると `ps -p` 全体がエラー終了するため、`_normalize_pid` で事前にフィルタリング・重複排除している。また同一 PID を持つペイン間で同じ dict インスタンスを共有しないようコピーを割り当てている。
- `collect_session_windows` では `-t =<session_name>` の完全一致ターゲット指定を使い、前方一致による別セッション誤取得を防いでいる。また `PaneSwitcherDrawer` で使わない `process` 情報（`ps -p`）を省略してサブプロセス数を 2 回（`list-windows`, `list-panes`）に抑えている。
- `_capture_pane_output` では `tmux capture-pane` がペイン全高分（`tmux-dashboard` セッションでは既定 200 行）の末尾未使用空行を出力する仕様を吸収するため、末尾空行のみをトリムしている。これによりフロントエンドの初期末尾スクロールでプロンプトや直近出力が画面外へ押し出される現象を防ぐ。
- `collect_pane_detail` で `output_ansi` を返すときは、`output` を空文字にせず省略する。空文字はペインの表示内容が空の場合にも使われ、区別できなくなるためである。
- `capture-pane -e` は、色がなくても OSC 8 ハイパーリンクや罫線文字の SO/SI を出力する。`output` をプレーン取得と同じ内容に保つため、`NON_CSI_CONTROL_PATTERN` で除去し、末尾空行を再度トリムする。`output_ansi` には適用しない。
- 折り返しは行の長さから推測せず、`-J` の結果と照合して判定する。2 つの capture が一致しない場合は行番号を返さず、表示用の出力だけを返す。API には行番号だけを返し、連結済みの文字列とペイン幅は返さない。

## 根拠コード

- `backend/tmux_dashboard/collectors.py:53-109`（`_normalize_pid`, `_parse_ps_line`, `_ps_details_map`, `_ps_details`）
- `backend/tmux_dashboard/collectors.py:112-221`（`collect_tmux_state`）
- `backend/tmux_dashboard/collectors.py:223-302`（`collect_session_windows`）
- `backend/tmux_dashboard/collectors.py:357-446`（`_is_blank_output_line`, `_trim_trailing_blank_lines`, `_display_width`, `_find_line_breaks`, `_capture_pane_output`）
- `backend/tmux_dashboard/collectors.py:536-575`（`collect_pane_detail`）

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
