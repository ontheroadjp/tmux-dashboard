# ログインカード（`frontend/app/_components/LoginCard.tsx`）

未認証時のトップ画面に表示するログインフォームコンポーネント。

- ユーザー名・パスワードの入力状態（`loginUser`, `loginPass`）をコンポーネント内に閉じ込め、送信時に `onLogin(username, password)` を呼び出す。
- ログイン成功時（`onLogin` が `true` を返した場合）のみパスワード入力をクリアする。
- 親から受け取る `busy`（送信中無効化・ラベル切り替え）と `error`（`Alert` 表示）を UI に反映する。

根拠コード

- `frontend/app/_components/LoginCard.tsx:1-66`

## 変更履歴（git log より自動生成）

- c6eb235 refactor(#78): centralize theme provider, auth session hook, and split top page
