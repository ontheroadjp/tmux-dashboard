# ダッシュボードテーマプロバイダー（`frontend/app/_components/DashboardThemeProvider.tsx`）

MUI の `ThemeProvider`（`dashboardTheme`）と `CssBaseline` を 1 箇所に集約する最小限の Client Component ラッパー。

- Server Component である `frontend/app/layout.tsx` から呼び出されることで、各ページでの重複した `ThemeProvider` / `CssBaseline` マウントを不要にする。

根拠コード

- `frontend/app/_components/DashboardThemeProvider.tsx:1-18`
