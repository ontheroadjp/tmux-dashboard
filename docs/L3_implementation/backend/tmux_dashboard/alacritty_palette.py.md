# Alacritty の配色の読み取り

Alacritty TOML のインポートを順に読み、最後に親ファイルの色指定で上書きする。既定の文字色・背景色と通常色・高輝度色の 16 色を返す。不明な色はウェブ側で標準色を使う。読み取り結果はバックエンドプロセス内でキャッシュする。

根拠コード

- `backend/tmux_dashboard/alacritty_palette.py:28-84`
