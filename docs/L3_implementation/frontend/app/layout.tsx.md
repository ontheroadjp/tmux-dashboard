# ルートレイアウト（`frontend/app/layout.tsx`）

全ページ共通の HTML シェル・メタデータ・Web フォント読み込み・MUI キャッシュ/テーマプロバイダーを構成する Next.js App Router の Server Component。

- `metadata`（タイトル・説明）をエクスポートし、Server Component のまま維持する。
- `AppRouterCacheProvider` の配下にクライアント境界ラッパー `DashboardThemeProvider` を 1 箇所のみマウントし、全ルートで共通の `dashboardTheme` と `CssBaseline` を適用する。

根拠コード

- `frontend/app/layout.tsx:1-30`

## 変更履歴（git log より自動生成）

- c6eb235 refactor(#78): centralize theme provider, auth session hook, and split top page
- 0eb1e8c fix(frontend): disable mobile format auto-detection
- 53e779a [/task:wip] Phase 1 complete
- 222b6ea [/task:wip] Phase 1 complete
- 70c4827 [/task:wip] Phase 1 complete
