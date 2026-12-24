# Tailscale Access Manual

## 目的

- tmux-dashboard をビルドし、別の Tailscale 端末のブラウザから HTTPS でログインできるようにする。
- これが標準のアクセス経路である。VPS/mTLS は任意構成（`docs/manual/tunnel-and-nginx.md`）。

## 前提

- ホストと接続端末の両方に Tailscale を導入し、同じ tailnet に参加している。
- tailnet で MagicDNS と HTTPS Certificates を有効にしている（管理画面の DNS ページ）。
- HTTPS を有効にすると、端末名と tailnet の DNS 名が公開台帳に載る。端末名に機密情報を含めない。

参考: [Enabling HTTPS](https://tailscale.com/kb/1153/enabling-https), [Tailscale Serve](https://tailscale.com/kb/1312/serve)

以下は Linux（systemd）の手順である。macOS と Docker は「他の環境」の差分を適用する。

## 1. セットアップとビルド

```bash
cd <REPO_ROOT>
./scripts/bootstrap.sh --build
```

## 2. 認証情報の設定

`backend/.env.prod` を編集し、次の値を必ず設定する。template の仮の値のまま使わない。

- `DASHBOARD_AUTH_USER`
- `DASHBOARD_AUTH_PASSWORD`
- `DASHBOARD_AUTH_SECRET`（長いランダムな文字列）

## 3. サービスの起動

```bash
bash systemd/install.sh
systemctl --user start tmux-dashboard-backend tmux-dashboard-frontend
```

## 4. ホスト上での確認

```bash
curl -i http://127.0.0.1:10323/api/health
curl -I http://127.0.0.1:4000
```

## 5. tailnet への公開

既存の Serve 設定がないか確認してから公開する。

```bash
tailscale serve status
tailscale serve --bg 4000
tailscale serve status
```

- 既定で HTTPS を使う。ログイン cookie は `Secure` のため、HTTPS でのアクセスが必要である。
- `--bg` を付けると background で動き続け、再起動後も自動で再開する。付けない場合は foreground で動く。
- インターネットへ公開する `tailscale funnel` は使わない。

## 6. 別の端末からのアクセス

1. 接続端末で Tailscale を有効にする。
2. `tailscale serve status` が表示した `https://` の URL をブラウザで開く。
3. `backend/.env.prod` に設定した user と password でログインする。

tailnet に参加していても、アプリのログインは必要である。

## 他の環境

| 環境 | 手順 1〜3 の代わり | 手順 4・5 の frontend port |
|---|---|---|
| macOS（launchd） | 手順 1・2 の後、`launchd/README.md` に従い backend と frontend だけを load する | `10322` |
| Linux（Docker） | `docker/README.md` の Quick start に従う。認証情報は `docker/.env` に設定する | `DASHBOARD_PUBLISH_PORT`（既定 `4000`）。`compose.host.yml` を重ねる場合は `DASHBOARD_FRONTEND_PORT`（既定 `4000`） |

Docker の既定構成では backend port を host に公開しないため、手順 4 の health 確認は省く。

## 停止

```bash
tailscale serve --https=443 off
```

`tailscale serve reset` はそのホストの Serve 設定をすべて消すため、他の用途でも Serve を使っている場合は注意する。

根拠: `scripts/bootstrap.sh`, `systemd/install.sh`, `systemd/templates/`, `docker/compose.yml`, `frontend/app/api/_shared.ts:25-33`
