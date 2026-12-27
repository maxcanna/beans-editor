# AGENTS.md

The [README](README.md) says what Beans Editor is, how to [set it up](README.md#getting-started) and which [scripts](README.md#scripts) to run. This file adds the rules for changing it.

## Every change

- Use Yarn 4 only: never `npm` or `npx` (use `yarn dlx`).
- `yarn validate` and `yarn test:e2e` pass before you push. If WebKit isn't available, run e2e in Chromium only and leave WebKit to CI ([how](docs/testing.md)).
- Add or update tests with the change. Never skip, disable or loosen a test to get green.
- Raise `version` in `package.json` once per PR: **minor** for a new user-facing feature, **patch** for anything else. A change that breaks backups, shared links or files for users is **major**, or minor while the version is `0.x`. CI fails without a bump, and on leftover `fixup!`, `squash!` or `amend!` commits.
- Never commit real user data. Test fixtures are synthetic or anonymized.
- Never lose user data: keep unknown keys and files when writing a backup, and never silently drop stored data that is invalid.

## Read only when the task needs it

- [docs/code-style.md](docs/code-style.md): before writing code or adding a dependency.
- [docs/ui.md](docs/ui.md): before touching any component, style or user-visible text.
- [docs/architecture.md](docs/architecture.md): service worker, sharing, updates, lazy loading, stored drafts, hosting, headers.
- [docs/testing.md](docs/testing.md): writing tests, or a sandbox where Yarn or the browsers won't install.
- [docs/renovate.md](docs/renovate.md): dependency updates. Never commit to Renovate's branch.
- [docs/spec.md](docs/spec.md): what the app does. Before changing behaviour, read only the section that covers it: §0 user flows, §1 backup format, §2 features, §3 offline and sharing, §4 unsaved work, §6 performance, §9 planned.

When a change makes one of these files wrong, update it in the same PR. Put new detail there, not here.
