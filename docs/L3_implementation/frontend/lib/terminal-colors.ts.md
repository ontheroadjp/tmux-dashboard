# 端末の色指定

tmux の SGR をテキスト断片と CSS の文字色・背景色に変換する。拡張カラーは既定の文字色・背景色と ANSI 16 色の割り当てを上書きする。16 番以降のインデックス色と RGB 指定は元のロジックで変換する。OSC シーケンスと SO/SI は除去し、OSC 8 のリンク先は `http:` / `https:` の場合だけ断片の `href` に設定する。

根拠コード

- `frontend/lib/terminal-colors.ts:15-129`
