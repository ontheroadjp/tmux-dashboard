# L0 Promotion Candidates

- docs/L3_implementation/specification_summary.md:88-88 — 外部アクセスは Tailscale Serve を標準とし、VPS Nginx + mTLS + autossh は任意構成とする。loopback への公開とアプリのログインは維持する（concept.md の対象ユーザー・設計上の制約、policy.md のセキュリティ方針にある VPS 前提の記述に対応） (issue #112)
- docs/L2_development/operation_model.md:122-177 — 常駐化は macOS launchd と Linux systemd を対象とし、autossh tunnel は任意の VPS/mTLS 構成でのみ使う（policy.md の Runtime にある autossh 常駐の記述に対応） (issue #112)
