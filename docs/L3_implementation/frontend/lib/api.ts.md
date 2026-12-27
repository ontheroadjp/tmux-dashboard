# Frontend API クライアント (`frontend/lib/api.ts`)

## 目的・役割
ブラウザから same-origin `/api`（または `NEXT_PUBLIC_API_BASE`）経由でバックエンド API を呼び出す型付きクライアント関数と共有レスポンス型を提供する。

## 動作の概要と主要な判定ロジック・フロー
- 共有型 `ProcessInfo`, `PaneInfo`, `SessionWindow` を単一定義し、`Snapshot`・`SessionWindows`・`PaneDetail` で共通利用する。
- `requestApi` が URL 組み立てと `fetch` のネットワークエラー捕捉（`<label> request failed: <msg> (<url>)`）を担当する。
- `assertAuthorizedAndOk` が HTTP 401 を `Error("unauthorized")` に統一し、その他の非 2xx 応答を HTTP ステータスと任意エラーコード（`code`）を保持する `ApiError` へ変換する。
- `DASHBOARD_SESSION_NAME` (`"tmux-dashboard"`)、`PANE_LIMIT_EXCEEDED_CODE` (`"PANE_LIMIT_EXCEEDED"`)、`PANE_LIMIT_EXCEEDED_MESSAGE` (`"これ以上新規ペインは作成できません"`)、および `formatActionError` を公開し、上限超過エラーを共通メッセージへ変換する。
- `parseJsonSafely` がレスポンス JSON の安全な解析（失敗時 `{}`）を共通化する。
- `fetchSnapshot` と `fetchPaneDetail` は `createConditionalGet` で最新 1 件の `ETag` とデータを保持し、同じ path の次の request に `If-None-Match` を付ける。304 では同じデータオブジェクトを返す。保持内容は `logout` と 401 で破棄する。
- `fetchPaneDetail` は `output` と `output_ansi`（いずれも文字列型のみ採用し、それ以外は `undefined`。`output_ansi` がある応答では `output` は省略される）、`output_soft_wraps` と `output_full_lines`（整数だけの配列へ正規化し、配列でなければ `undefined`）、`output_palette`、`allowed_actions`（文字列配列へ正規化）を返す。
- `fetchSessionWindows` は `/api/sessions/<encodedSessionName>/windows` を `cache: "no-store"` で取得し、対象セッションのウィンドウ・ペイン一覧を返す。
- `fetchDirectories` は `/api/directories` へ `path` / `include_hidden` クエリ付きで `cache: "no-store"` リクエストし、`DirectoryListing`（`path`, `parent`, `directories`）を返す。非 2xx 応答ではサーバーの `error` / `code` を保持した `ApiError`（401 は `Error("unauthorized")`）を送出する。
- `postAction` のエラー詳細優先順位は `stderr` → `error` → `stdout` → ステータス付きフォールバックで、`code` が返された場合は `ApiError.code` に保持する。成功レスポンスには `pane_id` / `session` を含み得る。
- `login` / `fetchSession` / `logout` は認証系エンドポイントを呼び出し、`fetchSession` は非 2xx 時に `{ authenticated: false, user: "" }` を返す。

## 統合ポイント
- 呼び出し元: `frontend/app/page.tsx`, `frontend/app/pane/[paneId]/page.tsx`, `frontend/app/pane/[paneId]/usePanePolling.ts`, `frontend/app/pane/[paneId]/DirectoryPickerDialog.tsx`
- 呼び出し先: Next.js Route Handlers (`/api/snapshot`, `/api/panes/[paneId]`, `/api/sessions/[sessionName]/windows`, `/api/directories`, `/api/actions/[action]`, `/api/auth/{login,session,logout}`)
- テスト: `frontend/lib/api.test.ts`

## 根拠コード
- `frontend/lib/api.ts:46-135`（共有型 `ProcessInfo`, `PaneInfo`, `SessionWindow`, `SessionWindows`, `Snapshot`, `AuthSession`, `PaneDetail`, `DirectoryEntry`, `DirectoryListing`）
- `frontend/lib/api.ts:137-239`（共通ヘルパー `requestApi`, `assertAuthorizedAndOk`, `parseJsonSafely`, `createConditionalGet`, `parseLineNumbers`）
- `frontend/lib/api.ts:241-381`（公開 API 関数）

## 変更履歴（git log より自動生成）

- d3aa416 feat(#103): add directory listing API and GUI cd picker dialog
- 5771eff feat(#100): add create new pane feature with dedicated tmux-dashboard session
- d140769 feat(#89): stop polling /api/snapshot on pane detail page (#94)
- 666cea5 refactor(#77): consolidate frontend API client and route handler helpers (#84)
- 08f1ef5 feat(#67): add an opt-in Alacritty pane palette (#68)
- c1cfb70 feat(#65): preserve terminal colors in pane output (#66)
- 8b74407 [/task:wip] Phase 1 complete
- 54b867a [/task:wip] Phase 1 complete
- e502911 feat(auth): switch dashboard to backend token authentication
- 437c98f [/task:wip] Phase 1 complete
- 0d97855 [/task:wip] Phase 1 complete
