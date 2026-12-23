# シェル判定・パスエスケープヘルパー (`frontend/lib/shell.ts`)

## 目的・役割
ペインのフォアグラウンドコマンドが対話シェルかどうかを安全に判定し、ディレクトリ移動用の `cd` コマンド文字列をシングルクォートエスケープ付きで組み立てる。

## 動作の概要と主要な判定ロジック・フロー
- `RECOGNIZED_SHELLS`: `zsh`, `bash`, `sh`, `fish`, `dash`, `ksh`, `tcsh`, `csh`, `ash` の 9 種を認識対象として定義する。
- `isRecognizedShell(command)`: 前後空白を除去し、ログインシェル由来の先頭 `-` を取り除き、パス区切り `/` がある場合は末尾ベース名を小文字化して `RECOGNIZED_SHELLS` に含まれるか判定する。
- `escapeShellSingleQuoted(value)`: 文字列をシングルクォートで囲み、内部の `'` を `'\''` へ置換する。
- `buildCdCommand(path)`: `path` が `-` で始まる場合のみ `--` を付けて `cd -- ${escapeShellSingleQuoted(path)}`、それ以外（ディレクトリピッカーが渡す `/` 始まりの絶対パス等）は `cd ${escapeShellSingleQuoted(path)}` を生成する。

## 統合ポイント
- 呼び出し元: `frontend/app/pane/[paneId]/page.tsx`
- テスト: `frontend/lib/shell.test.ts`

## 根拠コード
- `frontend/lib/shell.ts:1-34`

## 変更履歴（git log より自動生成）

- d3aa416 feat(#103): add directory listing API and GUI cd picker dialog
