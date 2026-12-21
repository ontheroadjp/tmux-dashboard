# 認証セッションフック（`frontend/lib/useAuthSession.ts`）

トップページとペイン詳細ページで共有する認証状態管理フック。

- マウント時に `fetchSession` を呼び出して `isAuthenticated` / `currentUser` / `authReady` を初期化する（アンマウント後の状態更新は `cancelled` フラグで抑止し、通信失敗時は未認証フォールバックのうえ `authReady` を `true` にする）。
- `signIn(username, password)` で前後空白トリム・空欄バリデーション・`login` 呼び出し・`authBusy` / `loginError` 更新を行う。
- `signOut()` で `logout` API を呼び出して認証状態をリセットし、`markUnauthorized()` で API から 401 相当を受け取った際の未認証遷移を提供する。

根拠コード

- `frontend/lib/useAuthSession.ts:1-96`

## 変更履歴（git log より自動生成）

- c6eb235 refactor(#78): centralize theme provider, auth session hook, and split top page
