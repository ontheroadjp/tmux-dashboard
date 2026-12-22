# バックエンド設定 (`backend/tmux_dashboard/config.py`)

- `DEFAULT_ACTIONS` は既定で許可する tmux アクション一覧（`send_keys`, `select_pane`, `select_window`, `switch_client`, `kill_pane`, `kill_window`, `kill_session`, `new_window`, `split_window`, `create_dashboard_pane`）を定義する。
- `DASHBOARD_SESSION_WIDTH`（既定 `70`、最小 `20`）、`DASHBOARD_SESSION_HEIGHT`（既定 `200`、最小 `10`）、`DASHBOARD_SESSION_MAX_PANES`（既定 `6`、最小 `1`）で専用セッション `tmux-dashboard` の仮想サイズと最大ペイン数を制御する。
- `DASHBOARD_PANE_OUTPUT_COLOR_MODE` は `plain`、`standard`、`alacritty` を選択する。未指定時は従来の `DASHBOARD_PANE_OUTPUT_COLOR` を使い、既定は標準カラー。拡張カラーの TOML は `DASHBOARD_ALACRITTY_CONFIG` で指定できる。

根拠コード

- `backend/tmux_dashboard/config.py:10-108`

## 変更履歴（git log より自動生成）

- 5771eff feat(#100): add create new pane feature with dedicated tmux-dashboard session
- 08f1ef5 feat(#67): add an opt-in Alacritty pane palette (#68)
- c1cfb70 feat(#65): preserve terminal colors in pane output (#66)
- 2bb406d Revert "Merge pull request #32 from ontheroadjp/feat/cert-dashboard-phase1"
- e552836 [/task:wip] Phase 1 complete
- b24214b fix(security): harden auth, action errors, and command handling
- 1f0f324 Use backend/frontend env profiles for dev and prod runtime
- 6b9314f fix(security): require explicit auth credentials and patch next
- d0bf5fe feat(auth): auto-generate auth secret when env is missing
- e502911 feat(auth): switch dashboard to backend token authentication
