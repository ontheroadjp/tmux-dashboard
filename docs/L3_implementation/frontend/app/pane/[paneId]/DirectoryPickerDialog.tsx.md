# ディレクトリピッカーダイアログ (`frontend/app/pane/[paneId]/DirectoryPickerDialog.tsx`)

## 目的・役割
ペイン詳細画面から対話的にディレクトリを探索またはブックマークから選択し、確定した移動先パスを親コンポーネントへ返す 2 タブ構成の MUI ダイアログコンポーネント。

## 動作の概要と主要な判定ロジック・フロー
- 2 タブ構成（`Directory List` / `Bookmarks`）を持つ。ダイアログ開放時（`open` が `false` → `true` に遷移したときのみ）に `activeTab` を必ず `"directory"` へ初期化し、`loadDirectoryBookmarks()` で `localStorage` からブックマーク一覧を読み込み、`initialPath`（`pane.current_path`）と `includeHidden=false` で `fetchDirectories` を呼び出す。`onClose` / `onUnauthorized` / `initialPath` は ref 経由で参照し、親の 3 秒ポーリング再レンダーで選択中タブ・ナビゲーション状態・`includeHidden` がリセットされないようにしている。リクエストシーケンス番号（`requestSeqRef`）で古い非同期応答を破棄し、連続遷移やクローズ後のレースを防ぐ。
- `Directory List` タブ: パンくずリスト（`/` から現在パスまでの各階層）、親ディレクトリボタン（`/` では無効化）、現在表示中ディレクトリ（`listing.path`）のブックマーク登録・解除トグルボタン、隠しディレクトリ表示切替チェックボックス（`Show hidden directories`）、フォルダアイコン付きサブディレクトリ一覧を提供する。
- `Bookmarks` タブ: `localStorage` に保存されたブックマーク一覧（未登録時は `No bookmarked directories`）と各行の削除ボタンを表示する。ブックマーク項目をクリックすると `Directory List` タブへ切り替えて `loadDirectory(bookmarkPath, includeHidden)` を実行し、即座に `onConfirm`（`cd`）は送信せず確認・追加遷移後に Confirm できる。
- `localStorage` への保存に失敗した場合は警告 `Alert` を表示する。API が `unauthorized` を返した場合は `onUnauthorized()` と `onClose()` を呼び出す。その他のエラーは `Directory List` タブ内のエラー `Alert` に表示する。
- Confirm ボタン押下で現在表示中ディレクトリ（`listing.path`）を `onConfirm` へ渡す。ローディング中・送信中・一覧未取得時は無効化する。

## 統合ポイント
- 呼び出し元: `frontend/app/pane/[paneId]/page.tsx`
- 呼び出し先: `frontend/lib/api.ts`（`fetchDirectories`）、`frontend/lib/directory-bookmarks.ts`（`loadDirectoryBookmarks`, `saveDirectoryBookmarks`, `hasDirectoryBookmark`, `toggleDirectoryBookmark`, `removeDirectoryBookmark`）
- テスト: `frontend/app/pane/[paneId]/DirectoryPickerDialog.test.tsx`

## 根拠コード
- `frontend/app/pane/[paneId]/DirectoryPickerDialog.tsx:1-474`

## 変更履歴（git log より自動生成）

- 5a5e7f9 feat(#104): add directory bookmarks tab with localStorage persistence
- 5b708a3 feat(#103): add directory listing API and GUI cd picker dialog (#108)
