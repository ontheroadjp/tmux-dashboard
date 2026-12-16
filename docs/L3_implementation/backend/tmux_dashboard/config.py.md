# ペイン出力の設定

`DASHBOARD_PANE_OUTPUT_COLOR_MODE` は `plain`、`standard`、`alacritty` を選択する。未指定時は従来の `DASHBOARD_PANE_OUTPUT_COLOR` を使い、既定は標準カラー。拡張カラーの TOML は `DASHBOARD_ALACRITTY_CONFIG` で指定できる。

根拠コード

- `backend/tmux_dashboard/config.py:49-62`
