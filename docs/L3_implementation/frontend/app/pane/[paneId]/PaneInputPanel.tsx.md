# PaneInputPanel

ペイン詳細画面のフッターに配置され、コマンドポップアップ起動ボタンと折りたたみ式キー入力フォームを提供するコンポーネント。

## 目的・役割
- フッター上部に、`CommandDialog` を開く「コマンド」、`KeypadDialog` を開く「キーパッド」、入力欄の開閉の 3 ボタンを等幅で配置し、`expanded` に関係なく常時表示する。いずれもアイコンだけを中央に表示し、名称は `aria-label` で示す。
- `expanded` に応じて `#pane-input` 領域を CSS Grid トランジションで開閉し（閉じている間は `inert`）、`keys` テキスト入力欄、`Send Key` / `Clear` / `ESC` 操作を提供する。

## 動作の概要と主要な判定ロジック・フロー
- `canSendKeys`（`sendPaneId !== null && !busy`）が `false` の場合、展開領域内の `Send Key` / `ESC` ボタンを無効化する。`Clear` は下書きを消すだけで送信しないため、無効化しない。フッター上部の 3 ボタンは `hasDetail` が `false` の場合に無効化し、「キーパッド」は `keypadDisabled` でも無効化する。
- フッター上部の 3 ボタンと `Send Key` / `Clear` / `ESC` は `footerButtonSx` を共有し、高さを 50px にそろえる。
- `TextField` のフォーカス・ブラー状態を `onKeysFocusChange` で親へ通知し、入力中の自動ポーリング抑止と連動する。
- `prefers-reduced-motion: reduce` 環境では開閉アニメーションを無効化する。

## 統合ポイント
- 呼び出し元: `frontend/app/pane/[paneId]/page.tsx`

## 根拠コード
- `frontend/app/pane/[paneId]/PaneInputPanel.tsx:1-174`

## 変更履歴（git log より自動生成）

- ac182ff feat(#97): add quick-send Up, Down, and Enter buttons to pane footer
- f575c27 refactor(#79): split PanePage into dedicated components and hooks (#86)
