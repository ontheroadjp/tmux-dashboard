# Flask アプリケーション初期化 (`backend/tmux_dashboard/app.py`)

## 目的・役割
設定・認証サービス・アクション実行関数・各 collector 関数を組み立て、Flask アプリケーションインスタンス（`app`）を生成する。

## 動作の概要と主要な判定ロジック・フロー
- `create_app()` は `load_config()` で `AppConfig` を読み込み、`AuthService(cfg)` を初期化する。
- `register_routes()` へ `execute_action`, `collect_tmux_state`, `collect_network_state`, `collect_pane_detail`, `collect_session_windows`, `list_directories` を依存注入してルーティングを登録する。
- モジュールレベルで `app = create_app()` を公開する。

## 統合ポイント
- 呼び出し先: `backend/tmux_dashboard/config.py`, `backend/tmux_dashboard/auth.py`, `backend/tmux_dashboard/actions.py`, `backend/tmux_dashboard/collectors.py`, `backend/tmux_dashboard/directories.py`, `backend/tmux_dashboard/routes.py`
- テスト: `backend/tests/test_app.py`

## 根拠コード
- `backend/tmux_dashboard/app.py:1-37`

## 変更履歴（git log より自動生成）

- d3aa416 feat(#103): add directory listing API and GUI cd picker dialog
- 5a894ea feat(#89): stop polling /api/snapshot on pane detail page
- 2bb406d Revert "Merge pull request #32 from ontheroadjp/feat/cert-dashboard-phase1"
- e552836 [/task:wip] Phase 1 complete
- 73317ec refactor(backend): split app wiring and action dispatch
- b24214b fix(security): harden auth, action errors, and command handling
- 1f0f324 Use backend/frontend env profiles for dev and prod runtime
- 54b867a [/task:wip] Phase 1 complete
- e502911 feat(auth): switch dashboard to backend token authentication
- 70c4827 [/task:wip] Phase 1 complete
