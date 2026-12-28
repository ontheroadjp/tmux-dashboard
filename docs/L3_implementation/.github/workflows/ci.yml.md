# .github/workflows/ci.yml

## Purpose

Defines GitHub Actions CI checks for pushes to `main` and all pull requests.

## Behavior

- `backend-tests`: sets up Python 3.12, installs tmux with apt (and prints its version), installs `backend/requirements.txt` into a venv, and runs `./venv/bin/pytest -q`.
- `frontend-checks`: sets up Node.js 20 with npm cache on `frontend/package-lock.json`, runs `npm ci`, `npm run typecheck`, `npm test`, and `npm run build`.

## Design Notes

- `npm test` runs after `npm run typecheck` and before `npm run build` so type errors and behavioral regressions fail fast before the full Next.js production build.
- tmux is installed in `backend-tests` so tests that use the `isolated_tmux` fixture run instead of being skipped.

## Integration Points

- Mirrors local verification in `scripts/test.sh`.
- Documented in `docs/L2_development/test.md`.

## Caveats

- CI runs on Node.js 20 (`ubuntu-latest`); frontend devDependencies (Vitest, jsdom, Testing Library) must stay compatible with Node.js 20.

## Code References

- `.github/workflows/ci.yml:1-63`

## 変更履歴（git log より自動生成）

- 293990c feat(#76): add frontend Vitest and React Testing Library test suite
- 902afe7 feat(test): add local test runner and CI workflow
