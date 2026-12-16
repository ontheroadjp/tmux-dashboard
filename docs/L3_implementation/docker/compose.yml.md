# docker/compose.yml / docker/compose.host.yml

## compose.yml

単一 service `tmux-dashboard` の既定定義。根拠: `docker/compose.yml`

- 認証情報 3 変数は `${VAR:?}` で必須化し、未設定なら起動前に失敗させる。
- `ports` は `127.0.0.1:${DASHBOARD_PUBLISH_PORT:-4000}:4000` で host loopback のみに公開する。container 内の frontend は `0.0.0.0` で listen するが、host 側公開面は loopback に限定される（backend は container loopback のみで公開しない）。
- host の tmux socket directory（`TMUX_SOCKET_DIR`）を `/tmp/tmux-<DASHBOARD_UID>` に bind mount する。これによりホストの tmux server を操作する。
- `no-new-privileges` と `cap_drop: ALL` を適用する。
- `DASHBOARD_PANE_OUTPUT_COLOR` の既定値は `1`。`0` でプレーンテキスト表示に切り替える。
- モード選択の `DASHBOARD_PANE_OUTPUT_COLOR_MODE` と TOML パスの `DASHBOARD_ALACRITTY_CONFIG` もコンテナに渡す。拡張カラーを使う場合は TOML と読み込み先をコンテナから読めるようにする。
- 実値は git 管理外の `docker/.env`（`--env-file docker/.env`）から渡す。

## compose.host.yml

`pid: host` と `network_mode: host` を有効にする opt-in override。根拠: `docker/compose.host.yml`

- host PID namespace で pane process の `ps` 情報が、host network namespace で SSH connection/tunnel 候補が取得できる。
- host network では `ports` が無効になるため `ports: !reset []` で外し、`DASHBOARD_FRONTEND_HOST=127.0.0.1` で frontend を loopback に限定する（既定 `0.0.0.0` のままだと host の全 interface に露出するため）。
- 既存の native 運用と port が衝突し得るため `DASHBOARD_FRONTEND_PORT` / `DASHBOARD_BACKEND_PORT` で変更できる。

## 注意事項

- `pid: host` / `network_mode: host` は isolation を弱める。既定は無効。
- `!reset` は Docker Compose v2.24 以降が必要。
