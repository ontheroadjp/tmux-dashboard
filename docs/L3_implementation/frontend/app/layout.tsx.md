# ルートレイアウト（`frontend/app/layout.tsx`）

全ページ共通の HTML シェル・メタデータ・Web フォント読み込み・MUI キャッシュ/テーマプロバイダーを構成する Next.js App Router の Server Component。

- `metadata`（タイトル・説明）をエクスポートし、Server Component のまま維持する。
- `AppRouterCacheProvider` の配下にクライアント境界ラッパー `DashboardThemeProvider` を 1 箇所のみマウントし、全ルートで共通の `dashboardTheme` と `CssBaseline` を適用する。

根拠コード

- `frontend/app/layout.tsx:1-30`
