# Architecture

Where things live, and the rules that go with them. What the app does is in the [spec](spec.md); components, styles and text are in [ui.md](ui.md).

- **Files**: `fflate` for zip. A file is judged by its contents (`readBackup` in `src/lib/formats/backup/backup.ts`), never by name or MIME type.
- **Service worker**: `src/sw.ts`, built by `vite-plugin-pwa` in `injectManifest` mode; the manifest is in `pwa.manifest.ts`. It precaches the whole build. Modules it uses must stay DOM-free: `src/lib/share`, `src/lib/files` and `src/lib/beanlink`.
- **Sharing**: the service worker handles the Android `share_target` POST (`/share-target`). It stores a shared file in IndexedDB (`src/lib/share/inbox.ts`) and redirects to `/?shared-file=1`. A shared link redirects to `/?shared-link=…`, which opens the add-from-link dialog on it (`src/lib/components/AddFromLink.svelte`, `src/lib/beanlink`).
- **Updates**: prompt-based (`src/lib/pwa/update.svelte.ts`). Never auto-reload while the user edits.
- **Code splitting**: anything heavy (zip parsing, editors) is loaded with dynamic `import()` and rendered with `{#await}` plus a skeleton. The service worker still precaches lazy chunks, so offline keeps working. `yarn size` (after `yarn build`) holds the initial JavaScript to 100 KB gzipped.
- **Storage**: unsaved work goes in IndexedDB via `idb-keyval`, versioned and validated with Valibot on load. Invalid stored data is never silently dropped.
- **Hosting**: Cloudflare static assets (`wrangler.jsonc`), deployed as the [README](../README.md#deploying) says; `yarn deploy` does it by hand. Security and cache headers are in `public/_headers`. Keep the CSP strict; add origins to `connect-src` only when a feature needs them.
