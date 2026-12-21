# コマンドプリセット管理

ペイン詳細画面のコマンドポップアップで使用するタブ・コマンド一覧のデータ構造、デフォルト定義、`localStorage` 永続化、および純粋な状態更新関数を提供するモジュール。

- データ構造: 各タブ（`CommandTab`）は一意な `id`、表示名 `label`、`CommandItem`（一意な `id` と文字列 `text`）の配列を持つ。初期値は「AIエージェント」（`/clear`, `/compact`, `/exit`, `/btw`, `/help`, `/status`, `/model`, `/new`, `/resume`）と「zsh」（`ls`, `cd`, `pwd`）の 2 タブ。
- 永続化とフォールバック: ストレージキー `tmux-dashboard.command-presets.v1` に JSON 配列として保存する。読み込み時（`parseCommandTabs` / `loadCommandTabs`）は型・非空文字列・ID 重複を検証し、未保存・破損・ストレージアクセス例外時は初期プリセットへフォールバックする。空配列 `[]` はユーザーが全タブを削除した正当な状態として保持する。保存失敗時（容量超過や無効環境）は `false` を返し例外を投げない。
- 状態更新関数:
  - `addCommandTab`: 空白のみのラベルを拒否し、新しい空タブを末尾へ追加して作成 ID を返す。
  - `deleteCommandTab`: 指定タブを削除し、削除位置または直前のタブを次の選択タブ ID として返す（0 件時は空文字）。
  - `addCommandToTab`: 空白のみのコマンドや存在しないタブ ID を拒否し、対象タブ末尾へ追加する。
  - `deleteCommandFromTab`: 対象タブから指定 ID のコマンドを削除する。
  - `moveCommandInTab`: 対象タブ内で指定 ID のコマンドを 1 つ上または下へ移動する（境界外は無変更）。
- 設計判断: DB を持たないリポジトリ方針（`docs/L0_concept/policy.md`）に従い、永続化先をブラウザの `localStorage` に限定した。また React の list key 衝突を防ぐため、タブとコマンドの両方に一意な `id` を付与している。
- 統合ポイント: `frontend/app/pane/[paneId]/CommandDialog.tsx` から呼び出される。

根拠コード

- `frontend/lib/command-presets.ts:1-45`
- `frontend/lib/command-presets.ts:47-146`
- `frontend/lib/command-presets.ts:148-247`

## 変更履歴（git log より自動生成）

- 61c5ca1 feat(#73): allow editing tabs and commands in quick command popup
