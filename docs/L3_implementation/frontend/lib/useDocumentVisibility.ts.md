# useDocumentVisibility

ブラウザタブの可視状態（`document.visibilityState`）を購読し、表示中か否かを `boolean` で返す共通カスタムフック。

## 目的・役割
- 複数画面のポーリング処理（トップページ・ペイン詳細ページ）で共通利用する可視性判定を提供する。
- タブが非表示（`"hidden"`）の間の不要な定期ポーリングを抑止し、再表示時の即時更新トリガーとして利用できるようにする。

## 動作の概要と主要な判定ロジック・フロー
- `useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)` を用いて `document.visibilityState !== "hidden"` を購読する。
- `subscribe` は `document.addEventListener("visibilitychange", onStoreChange)` を登録し、アンマウント時に `removeEventListener` で解除する。
- `getServerSnapshot` は SSR 時のフォールバックとして `true` を返す。

## 重要な設計判断とその理由
- `useState` + `useEffect` ではなく `useSyncExternalStore` を採用した。SSR / Hydration 時の `document` 参照を回避しつつ、初期マウント時点で既に `"hidden"` の場合でも 1 フレームの取りこぼしなく同期的な初期値を返せるため。

## 統合ポイント
- 呼び出し元:
  - `frontend/app/page.tsx`
  - `frontend/app/pane/[paneId]/usePanePolling.ts`
- テスト: `frontend/lib/useDocumentVisibility.test.ts`

## 根拠コード
- `frontend/lib/useDocumentVisibility.ts:1-22`

## 変更履歴（git log より自動生成）

- 5c81e33 feat(#90): pause dashboard polling when browser tab is hidden
