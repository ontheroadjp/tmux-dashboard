# ディレクトリピッカーダイアログ (`frontend/app/pane/[paneId]/DirectoryPickerDialog.tsx`)

## 目的・役割
ペイン詳細画面から対話的にディレクトリを探索し、確定した移動先パスを親コンポーネントへ返す MUI ダイアログコンポーネント。

## 動作の概要と主要な判定ロジック・フロー
- ダイアログ開放時（`open` が `false` → `true` に遷移したときのみ）に `initialPath`（`pane.current_path`）と `includeHidden=false` で `fetchDirectories` を呼び出す。`onClose` / `onUnauthorized` / `initialPath` は ref 経由で参照し、親の 3 秒ポーリング再レンダーでナビゲーション状態や `includeHidden` がリセットされないようにしている。リクエストシーケンス番号（`requestSeqRef`）で古い非同期応答を破棄し、連続遷移やクローズ後のレースを防ぐ。
- パンくずリスト（`/` から現在パスまでの各階層）、親ディレクトリボタン（`/` では無効化）、隠しディレクトリ表示切替チェックボックス（`Show hidden directories`）、フォルダアイコン付きサブディレクトリ一覧を提供する。
- API が `unauthorized` を返した場合は `onUnauthorized()` と `onClose()` を呼び出す。その他のエラーはダイアログ内 `Alert` に表示する。
- Confirm ボタン押下で現在表示中ディレクトリ（`listing.path`）を `onConfirm` へ渡す。ローディング中・送信中・一覧未取得時は無効化する。

## 統合ポイント
- 呼び出し元: `frontend/app/pane/[paneId]/page.tsx`
- 呼び出し先: `frontend/lib/api.ts`（`fetchDirectories`）
- テスト: `frontend/app/pane/[paneId]/DirectoryPickerDialog.test.tsx`

## 根拠コード
- `frontend/app/pane/[paneId]/DirectoryPickerDialog.tsx:1-342`

## 変更履歴（git log より自動生成）

- d3aa416 feat(#103): add directory listing API and GUI cd picker dialog
