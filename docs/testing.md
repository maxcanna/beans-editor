# Testing

- **Unit tests** (`yarn test`, Vitest, `src/**/*.test.ts`) cover parsing, writing and state.
- **E2E tests** (`yarn test:e2e`, Playwright, `e2e/`) cover user flows, on a production build. The projects are `chromium`, `android`, `webkit` and `iphone`. A new screen joins `e2e/accessibility.spec.ts`.
- **Types** (`yarn check`) covers the app with svelte-check, and the config, the e2e tests and the unit tests with tsc.

## In a sandbox

- Corepack can't reach repo.yarnpkg.com: set `COREPACK_NPM_REGISTRY=https://registry.npmjs.org`.
- Chromium is preinstalled instead of coming from `yarn playwright install`: set `PW_CHROMIUM_PATH` to its executable.
- No WebKit: run `yarn test:e2e --project=chromium --project=android`. CI runs the other two.
