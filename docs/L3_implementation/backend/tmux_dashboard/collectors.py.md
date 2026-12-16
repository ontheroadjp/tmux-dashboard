# ペイン出力の取得

ペイン詳細は従来のプレーンテキストを `output` に返す。色付き取得が有効な場合は `capture-pane -e` を使い、制御シーケンスを含む結果を `output_ansi` に追加する。拡張カラーで配色を読み込めた場合は、色指定のない出力にも適用できるよう `output_palette` を返す。

根拠コード

- `backend/tmux_dashboard/collectors.py:326-353`
