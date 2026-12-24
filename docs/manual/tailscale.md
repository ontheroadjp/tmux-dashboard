# Tailscale Access Manual

## 目的

- tmux-dashboard をビルドし、別の Tailscale 端末のブラウザから HTTPS でログインできるようにする。
- これが標準のアクセス経路である。VPS/mTLS は任意構成（`docs/manual/tunnel-and-nginx.md`）。

## 前提

- ホストに `README.md` の Prerequisites（Python 3、Node.js + npm、tmux）を導入している。Docker の場合は `docker/README.md` の Prerequisites を参照する。
- ホストと接続端末の両方に Tailscale を導入し、同じ tailnet に参加している。
- tailnet で MagicDNS と HTTPS Certificates を有効にしている（管理画面の DNS ページ）。
- HTTPS を有効にすると、端末名と tailnet の DNS 名が公開台帳に載る。端末名に機密情報を含めない。
- ホストで `tailscale` コマンドを使える。macOS での準備は「macOS（launchd）」を参照する。

参考: [Enabling HTTPS](https://tailscale.com/kb/1153/enabling-https), [Tailscale Serve](https://tailscale.com/kb/1312/serve), [Tailscale CLI](https://tailscale.com/kb/1080/cli)

以下は Linux（systemd）の手順である。macOS と Docker は「他の環境」の差分を適用する。

## 1. セットアップとビルド

```bash
cd <REPO_ROOT>
./scripts/bootstrap.sh --build
```

不足している env file を template から作成する。既存の env file は上書きしない。

## 2. 認証情報の設定

`backend/.env.prod` を編集し、次の値を必ず設定する。template の仮の値のまま使わない。

- `DASHBOARD_AUTH_USER`
- `DASHBOARD_AUTH_PASSWORD`
- `DASHBOARD_AUTH_SECRET`（長いランダムな文字列）

空白や記号を含む値は `'...'` で囲む。macOS の起動 script はこの file を shell として読み込むためである。

## 3. サービスの起動

```bash
bash systemd/install.sh
systemctl --user start tmux-dashboard-backend tmux-dashboard-frontend
```

すでに稼働中の環境で再ビルドや設定変更をした場合は、`start` の代わりに `restart` を使う。

## 4. ホスト上での確認

```bash
curl -i http://127.0.0.1:10323/api/health
curl -I http://127.0.0.1:4000
```

## 5. tailnet への公開

Linux では、一般ユーザーが Serve を設定できるように、最初に一度だけ operator を設定する。

```bash
sudo tailscale set --operator=$USER
```

operator を設定しない場合は、以下の `tailscale serve` による設定と停止に `sudo` を付ける。

既存の Serve 設定を確認する。

```bash
tailscale serve status
```

443 番 port が使われていなければ、そのまま公開する。

```bash
tailscale serve --bg 4000
tailscale serve status
```

443 番 port が他の用途で使われている場合は、空いている別の port を指定する。URL にもその port が付く。

```bash
tailscale serve --bg --https=8443 4000
tailscale serve status
```

- 既定で HTTPS を使う。ログイン cookie は `Secure` のため、HTTPS でのアクセスが必要である。
- `--bg` を付けると background で動き続け、再起動後も自動で再開する。付けない場合は foreground で動く。
- インターネットへ公開する `tailscale funnel` は使わない。

## 6. 別の端末からのアクセス

1. 接続端末で Tailscale を有効にする。
2. `tailscale serve status` が表示した `https://` の URL をブラウザで開く。
3. `backend/.env.prod`（Docker は `docker/.env`）に設定した user と password でログインする。

tailnet に参加していても、アプリのログインは必要である。

## 他の環境

### macOS（launchd）

`tailscale` コマンドの準備:

- Standalone 版: アプリの設定から CLI を install する（macOS 13 以降）。`/usr/local/bin/tailscale` に入る。
- App Store 版: CLI はアプリに同梱されている。次の alias を shell の設定に追加する。

```bash
alias tailscale="/Applications/Tailscale.app/Contents/MacOS/Tailscale"
```

手順の差分:

1. 手順 1・2 を同じように行う。`bootstrap.sh --build` は依存関係の導入、env file の作成、launchd runtime file の生成、frontend build まで行う。
2. 手順 3 の代わりに、`launchd/README.md` の「6. Install Production LaunchAgents」と「7. Load and start」だけを行う。1〜5 は不要である。
3. `./launchd/status-prod.sh` で backend と frontend が load されていることを確認する。tunnel は `not loaded` のままでよい。
4. 手順 4・5 の frontend port `4000` を `10322` に読み替える。operator の設定は Linux だけの手順なので行わない。

### Linux（Docker）

1. 手順 1〜3 の代わりに、`docker/README.md` の Quick start に従う。認証情報は `docker/.env` に設定する。
2. 手順 4・5 の frontend port は `DASHBOARD_PUBLISH_PORT`（既定 `4000`）に読み替える。`docker/compose.host.yml` を重ねる場合は `DASHBOARD_FRONTEND_PORT`（既定 `4000`）を使う。
3. 既定構成では backend port を host に公開しないため、手順 4 の `10323` の確認は省く。

## 停止

公開時と同じ HTTPS port を指定する。別の port で公開した場合は `443` をその port に置き換える。

```bash
tailscale serve --https=443 off
```

`tailscale serve reset` はそのホストの Serve 設定をすべて消すため、他の用途でも Serve を使っている場合は注意する。

根拠: `scripts/bootstrap.sh`, `systemd/install.sh`, `systemd/templates/`, `launchd/render-prod-files.sh`, `launchd/templates/`, `docker/compose.yml`, `frontend/app/api/_shared.ts:25-33`
