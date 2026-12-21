# Flask アプリケーション初期化 (`backend/tmux_dashboard/app.py`)

## 目的・役割
設定・認証サービス・アクション実行関数・各 collector 関数を組み立て、Flask アプリケーションインスタンス（`app`）を生成する。

## 動作の概要と主要な判定ロジック・フロー
- `create_app()` は `load_config()` で `AppConfig` を読み込み、`AuthService(cfg)` を初期化する。
- `register_routes()` へ `execute_action`, `collect_tmux_state`, `collect_network_state`, `collect_pane_detail`, `collect_session_windows` を依存注入してルーティングを登録する。
- モジュールレベルで `app = create_app()` を公開する。

## 統合ポイント
- 呼び出し先: `backend/tmux_dashboard/config.py`, `backend/tmux_dashboard/auth.py`, `backend/tmux_dashboard/actions.py`, `backend/tmux_dashboard/collectors.py`, `backend/tmux_dashboard/routes.py`
- テスト: `backend/tests/test_app.py`

## 根拠コード
- `backend/tmux_dashboard/app.py:1-35`
