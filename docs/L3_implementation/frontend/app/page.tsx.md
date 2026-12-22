# トップページ（`frontend/app/page.tsx`）

認証状態に応じて読み込み表示・ログイン画面・ダッシュボード本体を切り替えるトップ画面のオーケストレーター。

- `useAuthSession` で初期セッション確認・ログイン・ログアウト・未認証化（`markUnauthorized`）を行う。
- 認証済みかつブラウザタブが可視状態（`useDocumentVisibility()` が `true`）のときのみ 3 秒間隔（`POLL_MS`）で `fetchSnapshot` をポーリングし、`"unauthorized"` エラー受信時は `markUnauthorized()` とスナップショット破棄によりログイン画面へ戻す。
- タブが非表示（`document.visibilityState === "hidden"`）の間はインターバルを解除してポーリングを停止し、再表示時に即座に `fetchSnapshot` を実行してポーリングを再開する。
- UI セクションは `LoginCard`、`TmuxPanel`、`NetworkPanel` に委譲し、`AppBar` と `Allowed Actions` カード・全体グリッドレイアウトを構成する。
- `TmuxPanel` からの `onCreatePane` 要求を受けて `postAction("create_dashboard_pane", {})` を実行し、成功時は新規ペイン詳細ページ `/pane/<new_pane_id>` へ遷移する。`PANE_LIMIT_EXCEEDED` エラー時は `formatActionError` による日本語エラーメッセージを `TmuxPanel` へ渡す。
- テーマ適用はルートレイアウト（`DashboardThemeProvider`）に委譲し、ページ個別の `ThemeProvider` / `CssBaseline` は持たない。

根拠コード

- `frontend/app/page.tsx:1-190`

## 変更履歴（git log より自動生成）

- 5771eff feat(#100): add create new pane feature with dedicated tmux-dashboard session
- d9168aa feat(#90): pause dashboard polling when browser tab is hidden (#95)
- 196c4cd refactor(#78): centralize theme provider, auth session hook, and split top page (#85)
- 2bb406d Revert "Merge pull request #32 from ontheroadjp/feat/cert-dashboard-phase1"
- e552836 [/task:wip] Phase 1 complete
- c2dea3d [/task:wip] Phase 1 complete
- a41cc7a [/task:wip] Phase 1 complete
- bff9e18 [/task:wip] Phase 1 complete
- de83a1b [/task:wip] Phase 1 complete
- 54b867a [/task:wip] Phase 1 complete
