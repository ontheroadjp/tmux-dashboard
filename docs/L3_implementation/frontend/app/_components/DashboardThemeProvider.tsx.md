# ダッシュボードテーマプロバイダー（`frontend/app/_components/DashboardThemeProvider.tsx`）

MUI の `ThemeProvider`（`dashboardTheme`）と `CssBaseline` を 1 箇所に集約する最小限の Client Component ラッパー。

- Server Component である `frontend/app/layout.tsx` から呼び出されることで、各ページでの重複した `ThemeProvider` / `CssBaseline` マウントを不要にする。

根拠コード

- `frontend/app/_components/DashboardThemeProvider.tsx:1-18`

## 変更履歴（git log より自動生成）

- c6eb235 refactor(#78): centralize theme provider, auth session hook, and split top page
