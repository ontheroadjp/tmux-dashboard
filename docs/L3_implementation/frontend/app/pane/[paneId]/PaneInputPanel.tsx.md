# PaneInputPanel

ペイン詳細画面のフッターに配置され、コマンドポップアップ起動ボタンと折りたたみ式キー入力フォームを提供するコンポーネント。

## 目的・役割
- フッター上部の 2 行を 5 列グリッドで構成し、`expanded` に関係なく常時表示する。1 行目は左（1〜2 列目）に `CommandDialog` を開く「コマンド」ボタン、右寄せ（3〜5 列目＝下の `3, OK, Yes` の真上）に上矢印・下矢印・エンター（`Up`, `Down`, `Enter`）のクイック送信アイコンボタンを、2 行目はテキストクイック送信ボタン（`1, 2, 3, OK, Yes`）を配置する。
- `expanded` に応じて `#pane-input` 領域を CSS Grid トランジションで開閉し（閉じている間は `inert`）、`keys` テキスト入力欄、`Send Key` / `Clear` / `ESC` 操作を提供する。

## 動作の概要と主要な判定ロジック・フロー
- `canSendKeys`（`allowed.has("send_keys") && !busy`）が `false` の場合、フッター上部の `Up` / `Down` / `Enter` クイック送信ボタンとテキストクイック送信ボタン、および展開領域内の `Send Key` / `Clear` / `ESC` ボタンを無効化する。
- `TextField` のフォーカス・ブラー状態を `onKeysFocusChange` で親へ通知し、入力中の自動ポーリング抑止と連動する。
- `prefers-reduced-motion: reduce` 環境では開閉アニメーションを無効化する。

## 統合ポイント
- 呼び出し元: `frontend/app/pane/[paneId]/page.tsx`

## 根拠コード
- `frontend/app/pane/[paneId]/PaneInputPanel.tsx:1-162`

## 変更履歴（git log より自動生成）

- ac182ff feat(#97): add quick-send Up, Down, and Enter buttons to pane footer
- f575c27 refactor(#79): split PanePage into dedicated components and hooks (#86)
