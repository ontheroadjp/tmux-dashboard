# トップページ（`frontend/app/page.tsx`）

認証状態に応じて読み込み表示・ログイン画面・ダッシュボード本体を切り替えるトップ画面のオーケストレーター。

- `useAuthSession` で初期セッション確認・ログイン・ログアウト・未認証化（`markUnauthorized`）を行う。
- 認証済み時は 3 秒間隔（`POLL_MS`）で `fetchSnapshot` をポーリングし、`"unauthorized"` エラー受信時は `markUnauthorized()` とスナップショット破棄によりログイン画面へ戻す。
- UI セクションは `LoginCard`、`TmuxPanel`、`NetworkPanel` に委譲し、`AppBar` と `Allowed Actions` カード・全体グリッドレイアウトを構成する。
- テーマ適用はルートレイアウト（`DashboardThemeProvider`）に委譲し、ページ個別の `ThemeProvider` / `CssBaseline` は持たない。

根拠コード

- `frontend/app/page.tsx:1-147`
