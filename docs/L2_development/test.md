# Test

## Test Strategy

Backend は pytest で API、認証、action、collector の振る舞いを検証する。Frontend は TypeScript typecheck、Vitest + React Testing Library による unit/component test、Next.js production build を CI gate とする。

根拠: `.github/workflows/ci.yml:9-51`, `backend/tests/`, `frontend/package.json:scripts`, `frontend/vitest.config.ts`

## 実行方法

全体:

```bash
./scripts/test.sh
```

backend のみ:

```bash
./scripts/test.sh backend
```

frontend のみ:

```bash
./scripts/test.sh frontend
```

根拠: `scripts/test.sh:7-65`

CI 相当の個別 command:

```bash
cd backend && ./venv/bin/pytest -q
cd frontend && npm run typecheck
cd frontend && npm test
cd frontend && npm run build
```

根拠: `.github/workflows/ci.yml:29-30`, `.github/workflows/ci.yml:46-51`

## Backend Coverage

- health、認証必須 endpoint、login failure/rate limit、token lifecycle。根拠: `backend/tests/test_app.py`
- proxy header を使う client IP 解決。根拠: `backend/tests/test_app.py`
- allowed action 制御と action error response の sanitization。根拠: `backend/tests/test_app.py`
- `send_keys` literal mode と必須 target。根拠: `backend/tests/test_actions.py`
- `create_dashboard_pane` の新規作成、既存 session への pane 追加、上限、timeout。既存 session への追加は実際の tmux でも検証する。根拠: `backend/tests/test_actions.py`
- command 内 secret masking、pane detail 取得、折り返し行の判定。根拠: `backend/tests/test_collectors.py`

### 実際の tmux を使う test

`isolated_tmux` fixture は、一時ディレクトリの専用 socket（`-S`）と空の設定（`-f /dev/null`）で action の tmux command を実行し、test 後に server と一時ディレクトリを削除する。利用者の tmux server には接続しない。tmux がない環境では、この fixture を使う test だけを skip する。CI は tmux を導入して実行する。

根拠: `backend/tests/conftest.py:isolated_tmux`, `.github/workflows/ci.yml:19-23`

## Frontend Coverage

`npm run typecheck` は strict TypeScript check、`npm test` は Vitest + `jsdom` + React Testing Library による unit/component test、`npm run build` は Next.js production build を検証する。

- ANSI SGR カラーパーサ、OSC 8 のリンク先と制御文字の除去、デフォルト配色計算。根拠: `frontend/lib/terminal-colors.test.ts`
- 本文の URL 検出、複数行にわたる URL の連結条件、リンク先の制限。根拠: `frontend/lib/terminal-links.test.ts`
- コマンドプリセットのパース、ストレージ入出力、タブ/コマンド操作。根拠: `frontend/lib/command-presets.test.ts`
- `CommandDialog` のタブ切替、コマンド選択、編集モード CRUD/並べ替え/削除確認、保存失敗警告。根拠: `frontend/app/pane/[paneId]/CommandDialog.test.tsx`

根拠: `frontend/package.json:5-34`, `frontend/tsconfig.json:2-19`, `frontend/vitest.config.ts:1-12`

## Coverage Policy

coverage threshold や coverage report command は定義されていない。変更時は blast radius に応じて既存 pytest・Vitest テストを追加し、frontend は typecheck/test/build を通す。

## 未確認事項

- frontend の E2E テスト方針。理由: E2E framework がない。確認先: 将来の `frontend/package.json:scripts` と CI workflow。
- 数値 coverage 目標。理由: pytest/Vitest の coverage threshold が CI に定義されていない。確認先: `backend/requirements.txt`、`frontend/vitest.config.ts`、`.github/workflows/ci.yml`。
