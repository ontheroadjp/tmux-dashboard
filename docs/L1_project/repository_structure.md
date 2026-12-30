# Repository Structure

## 構成

このリポジトリは単一プロダクトを frontend、backend、macOS/Linux runtime、任意の VPS ingress に分けた構成であり、独立 package を共有する一般的な `apps/` / `packages/` 型モノレポではない。

根拠: top-level tracked files、`frontend/package.json`, `backend/requirements.txt`

| パス | 責務 | 実装根拠 |
|---|---|---|
| `backend/` | Flask API、認証、tmux action、状態収集、pytest | `backend/tmux_dashboard/app.py:12-26`, `backend/tests/` |
| `frontend/` | Next.js App Router UI と backend proxy Route Handler | `frontend/app/page.tsx`, `frontend/app/pane/[paneId]/page.tsx`, `frontend/app/api/` |
| `launchd/` | macOS LaunchAgent template、runtime file renderer、start/stop/status 操作 | `launchd/render-prod-files.sh:4-24`, `launchd/templates/`, `launchd/restart-prod.sh` |
| `systemd/` | Linux systemd user service template、runtime file renderer、install script | `systemd/render-prod-files.sh`, `systemd/templates/`, `systemd/install.sh` |
| `docker/` | Linux 向け Docker 実行環境（Dockerfile、compose、entrypoint、README） | `docker/Dockerfile`, `docker/compose.yml`, `docker/entrypoint.sh` |
| `tunnel/` | autossh の dev/prod env template（任意: VPS/mTLS 構成） | `tunnel/.env.dev.example`, `tunnel/.env.prod.example` |
| `server/` | VPS Nginx と tunnel の公開用 example 設定（任意: VPS/mTLS 構成） | `server/nginx/tunnel.starton.jp.conf.example`, `server/tunnel.example.conf` |
| `scripts/` | bootstrap、read-only doctor、test、monitor | `scripts/bootstrap.sh`, `scripts/doctor.sh`, `scripts/test.sh`, `scripts/monitor.sh` |
| `.github/workflows/` | backend/frontend CI と server config deploy | `.github/workflows/ci.yml`, `.github/workflows/deploy-server-config.yml` |
| `docs/L0_concept/` | 目的、WHY、設計ポリシー | `docs/L0_concept/concept.md`, `docs/L0_concept/policy.md` |
| `docs/L1_project/` | プロジェクト全体像と repository 責務 | 本ファイル、`docs/L1_project/project_overview.md` |
| `docs/L2_development/` | 開発、運用、CI、test、整合性確認 | `docs/L2_development/` |
| `docs/L3_implementation/` | API と実装仕様 | `docs/L3_implementation/` |
| `docs/manual/` | Tailscale（標準アクセス）、launchd、障害対応、任意の VPS/mTLS・CRL の詳細 runbook | `docs/manual/runbook.md` |

## Backend 内部

| パス | 責務 | 根拠 |
|---|---|---|
| `backend/run.py` | Flask development server entrypoint | `backend/run.py:3-10` |
| `backend/tmux_dashboard/app.py` | application factory と依存注入 | `backend/tmux_dashboard/app.py:12-26` |
| `backend/tmux_dashboard/config.py` | env file 読込と typed config | `backend/tmux_dashboard/config.py:21-120` |
| `backend/tmux_dashboard/auth.py` | token 発行・検証と login rate limit | `backend/tmux_dashboard/auth.py:12-55` |
| `backend/tmux_dashboard/routes.py` | HTTP endpoint と認証境界 | `backend/tmux_dashboard/routes.py:90-239` |
| `backend/tmux_dashboard/collectors.py` | tmux、ps、lsof の read 処理 | `backend/tmux_dashboard/collectors.py:26-577` |
| `backend/tmux_dashboard/directories.py` | 読み取り専用ディレクトリ一覧取得とエラーサニタイズ | `backend/tmux_dashboard/directories.py:1-88` |
| `backend/tmux_dashboard/actions.py` | tmux write 操作の dispatch | `backend/tmux_dashboard/actions.py:9-163` |
| `backend/tests/` | route、action、collector、directories の pytest | `backend/tests/test_app.py`, `backend/tests/test_actions.py`, `backend/tests/test_collectors.py`, `backend/tests/test_directories.py` |

## Frontend 内部

| パス | 責務 | 根拠 |
|---|---|---|
| `frontend/app/layout.tsx` | root layout・`AppRouterCacheProvider`・`DashboardThemeProvider` のマウント | `frontend/app/layout.tsx:1-30` |
| `frontend/app/_components/` | 共通テーマプロバイダーとトップページ分割コンポーネント（`DashboardThemeProvider`, `LoginCard`, `TmuxPanel`, `NetworkPanel`） | `frontend/app/_components/` |
| `frontend/app/page.tsx` | 認証状態・snapshot ポーリング・トップ画面オーケストレーション | `frontend/app/page.tsx:1-159` |
| `frontend/app/pane/[paneId]/page.tsx` | ペイン詳細画面の構成（フローティング操作・サイドバー・各ダイアログの配置） | `frontend/app/pane/[paneId]/page.tsx` |
| `frontend/app/pane/[paneId]/TerminalOutput.tsx` | 端末出力の描画（色・リンク・ターンの帯・空出力） | `frontend/app/pane/[paneId]/TerminalOutput.tsx` |
| `frontend/app/pane/[paneId]/useTurnNavigation.ts` | ターンの検出・選択・移動、スクロール追跡、上下ボタンの状態を管理するフック | `frontend/app/pane/[paneId]/useTurnNavigation.ts` |
| `frontend/app/pane/[paneId]/usePaneInput.ts` | 下書き・キー送信・フォローアップ・キーパッド・`cd` 確定を管理するフック | `frontend/app/pane/[paneId]/usePaneInput.ts` |
| `frontend/app/pane/[paneId]/usePanePolling.ts` | ペイン詳細の3秒ポーリング、ドロワー開放時のセッション内ウィンドウ一覧オンデマンド取得、選択・レース制御フック | `frontend/app/pane/[paneId]/usePanePolling.ts` |
| `frontend/app/pane/[paneId]/PaneSwitcherDrawer.tsx` | ウィンドウ・ペイン切り替えとピン留めペイン表示用の左サイドバー `Drawer` | `frontend/app/pane/[paneId]/PaneSwitcherDrawer.tsx` |
| `frontend/app/pane/[paneId]/PaneInputPanel.tsx` | 1段3ボタン（コマンド・キーパッド・入力開閉）と折りたたみ式キー入力フォーム | `frontend/app/pane/[paneId]/PaneInputPanel.tsx` |
| `frontend/app/pane/[paneId]/CommandDialog.tsx` | コマンドポップアップ（コマンド選択・タブ/コマンド編集 UI） | `frontend/app/pane/[paneId]/CommandDialog.tsx` |
| `frontend/app/pane/[paneId]/KeypadDialog.tsx` | キーパッドダイアログ（複数レイアウトタブ・修飾キー/任意文字列登録・クイック切替 UI） | `frontend/app/pane/[paneId]/KeypadDialog.tsx` |
| `frontend/app/pane/[paneId]/DirectoryPickerDialog.tsx` | シェルペイン向け 2 タブ構成（Directory List / Bookmarks）の GUI ディレクトリピッカーダイアログ | `frontend/app/pane/[paneId]/DirectoryPickerDialog.tsx` |
| `frontend/app/pane/[paneId]/OutputTextDialog.tsx` | ペイン出力を選択・コピーするための読み取り専用テキスト欄の全画面ダイアログ | `frontend/app/pane/[paneId]/OutputTextDialog.tsx` |
| `frontend/app/api/` | backend proxy と cookie session（`/api/directories` を含む） | `frontend/app/api/_shared.ts`, `frontend/app/api/auth/login/route.ts`, `frontend/app/api/directories/route.ts` |
| `frontend/lib/api.ts` | browser-side API client と型定義 | `frontend/lib/api.ts:1-372` |
| `frontend/lib/shell.ts` | 認識対象シェル判定とシングルクォートエスケープ付き `cd` コマンド生成 | `frontend/lib/shell.ts:1-30` |
| `frontend/lib/useAuthSession.ts` | トップ画面・ペイン詳細画面で共有する認証セッション状態フック | `frontend/lib/useAuthSession.ts:1-96` |
| `frontend/lib/useDocumentVisibility.ts` | トップ画面・ペイン詳細画面で共有するブラウザタブ可視状態フック | `frontend/lib/useDocumentVisibility.ts:1-22` |
| `frontend/lib/command-presets.ts` | コマンドプリセットの状態更新と `localStorage` 永続化 | `frontend/lib/command-presets.ts` |
| `frontend/lib/keypad-presets.ts` | キーパッドのキーカタログ・修飾キー合成・状態更新と `localStorage` 永続化 | `frontend/lib/keypad-presets.ts` |
| `frontend/lib/directory-bookmarks.ts` | ディレクトリブックマークのパス正規化・状態更新と `localStorage` 永続化 | `frontend/lib/directory-bookmarks.ts` |
| `frontend/lib/pinned-panes.ts` | ピン留めペインの検証・状態更新と `localStorage` 永続化 | `frontend/lib/pinned-panes.ts` |
| `frontend/lib/terminal-colors.ts` | ANSI SGR カラーと OSC 8 リンクのパーサ、デフォルト配色計算 | `frontend/lib/terminal-colors.ts` |
| `frontend/lib/terminal-links.ts` | 端末出力の URL 検出とリンク先の検証 | `frontend/lib/terminal-links.ts` |
| `frontend/lib/theme.ts` | MUI theme | `frontend/lib/theme.ts` |
| `frontend/lib/titleIcon.tsx` | pane title に応じた icon 選択 | `frontend/lib/titleIcon.tsx` |
| `frontend/vitest.config.ts` / `vitest.setup.ts` | Vitest・jsdom・React Testing Library テスト設定 | `frontend/vitest.config.ts`, `frontend/vitest.setup.ts` |
| `frontend/**/*.test.{ts,tsx}` | frontend のユニットテスト・コンポーネントテスト | `frontend/lib/api.test.ts`, `frontend/lib/shell.test.ts`, `frontend/lib/useAuthSession.test.ts`, `frontend/lib/useDocumentVisibility.test.ts`, `frontend/app/api/_shared.test.ts`, `frontend/app/api/directories/route.test.ts`, `frontend/app/page.test.tsx`, `frontend/lib/terminal-colors.test.ts`, `frontend/lib/command-presets.test.ts`, `frontend/lib/keypad-presets.test.ts`, `frontend/lib/directory-bookmarks.test.ts`, `frontend/lib/pinned-panes.test.ts`, `frontend/app/pane/[paneId]/CommandDialog.test.tsx`, `frontend/app/pane/[paneId]/KeypadDialog.test.tsx`, `frontend/app/pane/[paneId]/DirectoryPickerDialog.test.tsx`, `frontend/app/pane/[paneId]/page.test.tsx` |

## 追跡対象と生成物

`launchd/templates/*.tmpl` および `systemd/templates/*.tmpl` は追跡対象であり、各 `render-prod-files.sh` が checkout 固有の絶対パスを埋めた start script と unit/plist を生成する。生成物、env、log、build artifact、dependency directory は `.gitignore` 対象である。

根拠: `launchd/render-prod-files.sh:4-24`, `systemd/render-prod-files.sh`, `.gitignore`

## 未確認事項

- `docs/manual/client-cert-dashboard-requirements.md` と `tmp/` の原資料との生成関係。理由: 自動生成スクリプトがない。確認先: 文書作成履歴または生成ツール定義。
