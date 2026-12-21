# frontend/vitest.config.ts

## Purpose

Configures Vitest for unit and React component testing in the `frontend/` workspace.

## Behavior

- Enables `@vitejs/plugin-react` so JSX/TSX components transform under Vitest while `frontend/tsconfig.json` keeps `"jsx": "preserve"` for Next.js.
- Uses `jsdom` as the test environment.
- Loads `./vitest.setup.ts` before each test file to register `@testing-library/jest-dom/vitest` matchers and run `@testing-library/react` `cleanup()` after each test.
- Discovers `**/*.test.{ts,tsx}` and excludes `node_modules` and `.next`.

## Design Notes

- `globals` is left disabled (`false` by default) so test files explicitly import Vitest APIs without polluting global TypeScript types checked by `tsc --noEmit` and `next build`.
- `vitest.setup.ts` calls `cleanup()` explicitly in `afterEach` because Testing Library's automatic cleanup only hooks into global `afterEach`.

## Integration Points

- Executed via `npm test` (`vitest run`) in `frontend/package.json`.
- Invoked by `scripts/test.sh` (`run_frontend`) and `.github/workflows/ci.yml` (`frontend-checks`).

## Caveats

- Because `frontend/tsconfig.json` includes `**/*.ts` and `**/*.tsx`, test files and Vitest config are type-checked by `npm run typecheck`.

## Code References

- `frontend/vitest.config.ts:1-12`
- `frontend/vitest.setup.ts:1-7`

## 変更履歴（git log より自動生成）

- 293990c feat(#76): add frontend Vitest and React Testing Library test suite
