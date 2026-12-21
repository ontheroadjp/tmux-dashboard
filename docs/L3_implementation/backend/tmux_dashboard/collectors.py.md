# tmux・ネットワーク・ペイン収集 (`backend/tmux_dashboard/collectors.py`)

## 目的・役割
tmux セッション・ウィンドウ・ペイン情報、ネットワーク状態（`lsof` / `ps -axo`）、単一ペイン詳細・出力をコマンド実行経由で収集し、機密トークンを `[REDACTED]` でマスクして返す。

## 動作の概要と主要な判定ロジック・フロー
- `collect_tmux_state()`: 全セッション・ウィンドウ・ペインおよび各ペインの `_ps_details` を収集する（`/api/snapshot` 用）。
- `collect_session_windows(session_name)`: 単一セッション向けに `tmux list-windows -t =<session_name>` と `tmux list-panes -s -t =<session_name>` のみを実行し、ネットワーク収集・他セッション収集・ペイン毎の `_ps_details` 呼び出しを行わずにウィンドウ・ペイン一覧を返す（未存在時は `None`）。
- `collect_network_state()`: `lsof` と `ps -axo` から待ち受けポート・SSH 接続・SSH トンネルを収集する。
- `collect_pane_detail(pane_id)`: ペイン詳細は従来のプレーンテキストを `output` に返す。色付き取得が有効な場合は `capture-pane -e` を使い、制御シーケンスを含む結果を `output_ansi` に追加する。拡張カラーで配色を読み込めた場合は、色指定のない出力にも適用できるよう `output_palette` を返す。

## 重要な設計判断とその理由
- `collect_session_windows` では `-t =<session_name>` の完全一致ターゲット指定を使い、前方一致による別セッション誤取得を防いでいる。また `PaneSwitcherDrawer` で使わない `process` 情報（`ps -p`）を省略してサブプロセス数を 2 回（`list-windows`, `list-panes`）に抑えている。

## 根拠コード

- `backend/tmux_dashboard/collectors.py:155-234`（`collect_session_windows`）
- `backend/tmux_dashboard/collectors.py:407-434`（`collect_pane_detail`）

## 変更履歴（git log より自動生成）

- 5a894ea feat(#89): stop polling /api/snapshot on pane detail page
- 08f1ef5 feat(#67): add an opt-in Alacritty pane palette (#68)
- c1cfb70 feat(#65): preserve terminal colors in pane output (#66)
- 695ddb9 [/performance] Add pane-detail fast path to avoid full tmux snapshot
- b24214b fix(security): harden auth, action errors, and command handling
- a41cc7a [/task:wip] Phase 1 complete
- 54b867a [/task:wip] Phase 1 complete
- 70c4827 [/task:wip] Phase 1 complete
