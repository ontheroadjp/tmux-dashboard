# HTTP ルーティング (`backend/tmux_dashboard/routes.py`)

## 目的・役割
Flask アプリケーション上の全 `/api/*` エンドポイント、CORS ヘッダ付与、Bearer トークン認証、ログインレート制限用クライアント IP 解決を提供する。

## 動作の概要と主要な判定ロジック・フロー
- 認証: `Authorization: Bearer <token>` を `AuthService.authenticate_bearer_token` で検証し、未認証時は `401` を返す。
- `GET /api/health`: 認証不要のヘルスチェック。
- `POST /api/auth/login` / `GET /api/auth/session` / `POST /api/auth/logout`: 認証セッション管理。ループバックプロキシ経由時は `X-Real-IP` を優先し、`X-Forwarded-For` をフォールバックとしてレート制限キーに用いる。
- `GET /api/snapshot`: tmux 状態・ネットワーク状態・`allowed_actions` を一括返却（トップページ用）。
- `GET /api/panes/<pane_id>`: 指定ペインの詳細・出力に加え、インメモリの `allowed_actions`（ソート済みリスト）を同梱して返却する。未存在時は `404`。
- 上記 2 つの `GET` は `_conditional_json_response` で weak `ETag` を付け、`If-None-Match` が一致すれば `304` を返す。
- `GET /api/sessions/<session_name>/windows`: 指定セッションのウィンドウ・ペイン一覧のみを軽量に返却する（ネットワーク収集や他セッション収集なし）。未存在時は `404`。
- `GET /api/directories`: 認証必須の読み取り専用ディレクトリ一覧取得。`path` と `include_hidden` クエリを `list_directories_fn` へ渡し、正規化パス・親パス・サブディレクトリ一覧、またはサニタイズ済み構造化エラーを返却する。
- `POST /api/actions/<action>`: `cfg.allowed_actions` に含まれるアクションのみ実行し、失敗時は内部出力を伏せたサニタイズ済み `400` レスポンスを返す。

## 重要な設計判断とその理由
- `GET /api/panes/<pane_id>` に `allowed_actions` を同梱することで、ペイン詳細画面の 3 秒ポーリングから `/api/snapshot` への依存を除去し、追加 HTTP リクエストなしでアクション権限ゲートを維持している。
- 毎秒変化する `process.elapsed` を `ETag` の計算から除き、内容が同じポーリングを `304` にする。body が完全一致しない場合があるため weak `ETag` を使う。
- `GET /api/sessions/<session_name>/windows` を独立エンドポイントとすることで、`PaneSwitcherDrawer` 開放時のみ対象セッションの tmux 一覧をオンデマンド取得できる。

## 統合ポイント
- 呼び出し元: `backend/tmux_dashboard/app.py`
- 呼び出し先: `backend/tmux_dashboard/auth.py`, `backend/tmux_dashboard/config.py`, `backend/tmux_dashboard/directories.py`, 注入された collector / action / directory 関数
- テスト: `backend/tests/test_app.py`

## 根拠コード
- `backend/tmux_dashboard/routes.py:15-239`

## 変更履歴（git log より自動生成）

- d3aa416 feat(#103): add directory listing API and GUI cd picker dialog
- 5a894ea feat(#89): stop polling /api/snapshot on pane detail page
- c9263c9 fix(security): prefer X-Real-IP over X-Forwarded-For for rate limit IP resolution
- 2bb406d Revert "Merge pull request #32 from ontheroadjp/feat/cert-dashboard-phase1"
- e552836 [/task:wip] Phase 1 complete
- 19364c4 [/refactor] Extract route-level helper functions in backend routes
- b2f4b2a [/security:wip] Phase 5 complete
- 73317ec refactor(backend): split app wiring and action dispatch
