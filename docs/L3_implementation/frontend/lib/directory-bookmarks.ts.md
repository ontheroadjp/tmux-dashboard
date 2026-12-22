# ディレクトリブックマーク永続化ヘルパー (`frontend/lib/directory-bookmarks.ts`)

## 目的・役割
`cd` ピッカーダイアログで使用するディレクトリブックマーク一覧をブラウザの `localStorage` に永続化・読み込み・検証・操作する純粋ヘルパーモジュール。リポジトリの No-database 方針に従い、コマンドプリセット（`frontend/lib/command-presets.ts`）と同じ規約でブラウザ側のみに状態を保持する。

## 動作の概要と主要な判定ロジック・フロー
- ストレージキー: `DIRECTORY_BOOKMARKS_STORAGE_KEY = "tmux-dashboard.directory-bookmarks.v1"`。
- `normalizeBookmarkPath(rawPath)`: 制御文字（`\0`, `\r`, `\n`）を含む値・空文字列・`/` 始まりでない相対パスを `null` として拒否し、連続スラッシュを単一 `/` に圧縮、`/` 以外の末尾スラッシュを除去した正規化済み POSIX 絶対パスを返す。
- `parseDirectoryBookmarks(raw)`: JSON 配列を厳格検証し、各要素を `normalizeBookmarkPath` で正規化して順序を保ったまま重複排除する。非 JSON・非配列・不正要素を含む場合は `null` を返す。
- `loadDirectoryBookmarks(storage?)` / `saveDirectoryBookmarks(bookmarks, storage?)`: `storage` 省略時は `window.localStorage` を参照する。ストレージ未提供・破損データ・例外発生時は、読み込みは空配列 `[]` へフォールバックし、保存は `false` を返す。
- `hasDirectoryBookmark` / `addDirectoryBookmark` / `removeDirectoryBookmark` / `toggleDirectoryBookmark`: 正規化パス比較により重複排除・存在判定・追加・削除・トグルをイミュータブルに行う。

## 重要な設計判断とその理由
- `rawPath.trim()` より前に制御文字チェックを行うことで、末尾改行を含む不正パスがトリムで黙って通らないようにしている。
- ストレージ引数 `storage?` を DI 可能にすることで、ユニットテストから `window.localStorage` 非依存で破損・例外系を網羅できるようにしている。

## 統合ポイント
- 呼び出し元: `frontend/app/pane/[paneId]/DirectoryPickerDialog.tsx`
- テスト: `frontend/lib/directory-bookmarks.test.ts`

## 根拠コード
- `frontend/lib/directory-bookmarks.ts:1-129`

## 変更履歴（git log より自動生成）

- 5a5e7f9 feat(#104): add directory bookmarks tab with localStorage persistence
