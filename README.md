# Beans Editor

Edit [Beanconqueror](https://beanconqueror.com) backups (`.zip`) right in your browser. The backup is the only Beanconqueror file that holds everything, so it's the only one Beans Editor reads and writes: nothing is lost on the way back into the app. There's no backend, the app works offline once installed, and your files never leave your device. Adding a bean from a URL is the one thing that uses an outside service: the product page's address goes to [Jina Reader](https://jina.ai/reader/), which fetches the page.

## Features

- Add, edit, archive and delete beans; edit and delete brews; edit grinders and methods.
- Records you don't touch are written back exactly as they were.
- Unsaved work is kept in the browser, so a reload or a closed tab loses nothing.
- Installable PWA that works fully offline.
- On Android, share a backup from any app to Beans Editor to open it straight away.
- Share a roaster's product page to Beans Editor and Beanconqueror opens its Add Bean screen, already filled in with what the page says (name, roaster, origin, price, size and so on, which you can check and correct first). No backup needed.
- Light and dark themes that follow your system.

## Getting started

```sh
corepack enable  # Yarn 4
nvm use          # Node as in .nvmrc
yarn install
yarn dev         # http://localhost:5173
```

The service worker only runs in production builds. To try offline mode and sharing:

```sh
yarn build && yarn preview
```

## Scripts

| Script          | What it does                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| `yarn validate` | Type check, lint, format check, unit tests, build and bundle-size budget                                    |
| `yarn check`    | Type check: svelte-check for the app, tsc for the config and the tests                                      |
| `yarn lint`     | ESLint and format check                                                                                     |
| `yarn format`   | Fix the formatting                                                                                          |
| `yarn test`     | Unit tests (Vitest)                                                                                         |
| `yarn size`     | Check the initial JavaScript against its budget, 100 KB gzipped (after `yarn build`)                        |
| `yarn test:e2e` | Playwright tests (Chromium and WebKit, desktop + phone emulation), including offline and share-target flows |
| `yarn deploy`   | Build and deploy to Cloudflare                                                                              |

## Deploying

Beans Editor is a static site, deployed to Cloudflare Workers as static assets (see `wrangler.jsonc`). Connect the repository with Cloudflare's Git integration (Workers Builds):

- **Build command:** `yarn build`
- **Deploy command:** `yarn wrangler deploy`
- Pushes to `master` deploy to production; other branches get Previews. Both are served on custom domains set in the Cloudflare dashboard: the `workers.dev` URLs are turned off in `wrangler.jsonc`.

### Caching

Cloudflare serves the static assets from its edge network, with the `Cache-Control` headers set in `public/_headers`:

- `/assets/*` (content-hashed JS, CSS and fonts): cached for a year, `immutable`.
- Icons: cached for a day, then revalidated.
- HTML (every route), `sw.js` and `manifest.webmanifest`: `no-cache`, so browsers revalidate on each load and get a `304` via `ETag` when nothing changed.

A deploy needs no cache purge: `wrangler deploy` switches every Cloudflare location to the new asset set at once, and the hashed file names change whenever their content does. Workers Caching (`cache.enabled`) stays off on purpose: it would bill every asset request, which is otherwise free, and the assets are already served from the edge.

To serve it on your own hostname, add a custom domain in the Cloudflare dashboard (Worker › Settings › Domains & Routes). The repository doesn't name one, so deploys never change it.

## Contributing

See [AGENTS.md](AGENTS.md) for the rules every change follows. It links to the details in [docs](docs).

## License

[MIT](LICENSE). Beans Editor is an independent project and is not affiliated with Beanconqueror.
