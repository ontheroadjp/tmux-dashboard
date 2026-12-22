# ディレクトリ一覧取得 (`backend/tmux_dashboard/directories.py`)

## 目的・役割
ペイン詳細画面の GUI ディレクトリピッカー向けに、読み取り専用のローカルディレクトリ一覧取得と入力バリデーション・エラーサニタイズを提供する。

## 動作の概要と主要な判定ロジック・フロー
- `parse_include_hidden(raw)`: `include_hidden` クエリ文字列（`"1"`, `"true"`, `"yes"`、大小文字無視）を真偽値へ正規化する。
- `_resolve_target_path(raw_path)`:
  - 未指定・空文字時は `os.path.expanduser("~")`（絶対パスでなければ `/`）へフォールバックする。
  - NUL バイトを含むパスや相対パスは `None` を返して拒否する。
  - `os.path.normpath` で正規化し、POSIX の先頭 `//` 残存ケースも単一 `/` に統一する。`/` までの親移動（`..`）を許容する。
- `list_directories(path, *, include_hidden=False)`:
  - `os.scandir` でサブディレクトリのみを収集し、通常ファイルは除外する。
  - `include_hidden=False` の場合は `.` 始まりの隠しディレクトリを除外する。
  - 壊れたシンボリックリンクや個別エントリの `OSError` はスキップし、一覧全体が失敗しないようにする。
  - 結果は `(name.casefold(), name)` でソートし、`parent` は `/` のとき `None`、それ以外は `os.path.dirname(target)` を返す。
  - 例外は固定メッセージ・固定エラーコードへ変換し、`OSError` の詳細メッセージは返却しない（`INVALID_PATH`: 400, `DIRECTORY_NOT_FOUND`: 404, `NOT_A_DIRECTORY`: 400, `PERMISSION_DENIED`: 403, `DIRECTORY_UNREADABLE`: 400）。

## 統合ポイント
- 呼び出し元: `backend/tmux_dashboard/routes.py`, `backend/tmux_dashboard/app.py`
- テスト: `backend/tests/test_directories.py`, `backend/tests/test_app.py`

## 根拠コード
- `backend/tmux_dashboard/directories.py:1-88`

## 変更履歴（git log より自動生成）

- d3aa416 feat(#103): add directory listing API and GUI cd picker dialog
