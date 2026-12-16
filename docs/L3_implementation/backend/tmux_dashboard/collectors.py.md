# ペイン出力の取得

ペイン詳細は従来のプレーンテキストを `output` に返す。色付き取得が有効な場合は `capture-pane -e` を使い、制御シーケンスを含む結果を `output_ansi` に追加する。色付き取得に失敗してもプレーンテキストを表示できる。

根拠コード

- `backend/tmux_dashboard/collectors.py:212-232`
- `backend/tmux_dashboard/collectors.py:323-347`
