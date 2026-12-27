# AGENTS.md

Beans Editor is a backend-free, offline-first PWA (Svelte 5 with runes, strict TypeScript, Vite; no SvelteKit) that edits [Beanconqueror](https://beanconqueror.com) backup zips in the browser. The zip is the only supported format, and files never leave the device.

## Commands

| Task                  | Command                                                     |
| --------------------- | ----------------------------------------------------------- |
| Install               | `corepack enable && yarn install` (Node as in `.nvmrc`)     |
| Dev server            | `yarn dev` (no service worker)                              |
| All checks except e2e | `yarn validate` (types, lint, unit tests, build, size)      |
| One check             | `yarn check`, `yarn lint`, `yarn test`; `yarn format` fixes |
| E2E tests             | `yarn test:e2e`                                             |

Yarn 4 only: never `npm` or `npx` (use `yarn dlx`).

## Every change

- `yarn validate` and `yarn test:e2e` pass before you push. If WebKit isn't available, run e2e in Chromium only and leave WebKit to CI ([how](docs/testing.md)).
- Add or update tests with the change. Never skip, disable or loosen a test to get green.
- Raise `version` in `package.json` once per PR: **minor** for a new user-facing feature, **patch** for anything else. A change that breaks backups, shared links or files for users is **major**, or minor while the version is `0.x`. CI fails without a bump, and on leftover `fixup!`, `squash!` or `amend!` commits.
- Never commit real user data. Test fixtures are synthetic or anonymized.
- Don't add runtime dependencies without a reason. Check their size and whether they work in a worker.
- Prefer small pure functions with unit tests over logic inside components.
- Never lose user data: keep unknown keys and files when writing a backup, and never silently drop stored data that is invalid.

## Read only when the task needs it

- [docs/ui.md](docs/ui.md): before touching any component, style or user-visible text.
- [docs/architecture.md](docs/architecture.md): service worker, sharing, updates, lazy loading, stored drafts, hosting, headers.
- [docs/testing.md](docs/testing.md): writing tests, or a sandbox where Yarn or the browsers won't install.
- [docs/renovate.md](docs/renovate.md): dependency updates. Never commit to Renovate's branch.
- [docs/spec.md](docs/spec.md): what the app does. Before changing behaviour, read only the section that covers it: §0 user flows, §1 backup format, §2 features, §3 offline and sharing, §4 unsaved work, §6 performance, §9 planned.

When a change makes one of these files wrong, update it in the same PR. Put new detail there, not here.
