# ペイン出力の設定

`pane_output_color_enabled` は共通の真偽値パーサーで `DASHBOARD_PANE_OUTPUT_COLOR` を読む。既定で有効。`0` でプレーンテキスト表示に切り替える。アプリの初期化時に既存の環境ファイル読み込みを利用する。

根拠コード

- `backend/tmux_dashboard/config.py:38-58`
