# scripts/test.sh

## Purpose

Provides the unified local test entry point for backend pytest and frontend checks (`typecheck`, `test`, `build`).

## Behavior

- Accepts target `all` (default), `backend`, `frontend`, or `-h`/`--help`.
- `run_backend`: verifies `backend/venv/bin/pytest` is executable and runs `./venv/bin/pytest -q` from `backend/`.
- `run_frontend`: verifies `frontend/node_modules/.bin/next` and `frontend/node_modules/.bin/vitest` are executable, then runs `npm run typecheck`, `npm test`, and `npm run build` from `frontend/`.

## Design Notes

- Runs with `set -euo pipefail` so any failed step aborts immediately.
- Checks for local `next` and `vitest` binaries before invoking npm scripts to emit actionable setup hints when `npm install` has not been run.

## Integration Points

- Referenced in `README.md`, `docs/.ai/repo.profile.json`, and `docs/L2_development/test.md`.
- Mirrors the checks performed in `.github/workflows/ci.yml`.

## Caveats

- Does not install dependencies automatically; requires `backend/venv` and `frontend/node_modules` to be provisioned first.
- When run outside a container (without `/.dockerenv` or `GITHUB_ACTIONS=true`), backend tests that use a real tmux server are skipped with a reason without starting tmux (see `docs/L2_development/test.md`).

## Code References

- `scripts/test.sh:1-66`

## 変更履歴（git log より自動生成）

- 293990c feat(#76): add frontend Vitest and React Testing Library test suite
- 902afe7 feat(test): add local test runner and CI workflow
