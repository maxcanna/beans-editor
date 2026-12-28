# UI

Read this before changing a component, a style or user-visible text.

- **shadcn-svelte skill**: install it before touching the UI, with `yarn dlx skills add huntabyte/shadcn-svelte`.
- **Components**: build from shadcn-svelte components (Toggle Group, Badge and so on; Bits UI primitives underneath), copied into `src/lib/components/ui` when needed and put on the project's own tokens. Icons are Lucide, from `@lucide/svelte`.
- **Styling**: Tailwind CSS 4 with the design tokens in `src/app.css` (`bg`, `fg`, `surface`, `muted`, `border`, `accent`, `danger`). Use the tokens, not raw colours. Light and dark follow the system.
- **Shared looks**: buttons, fields, record cards, segments and dialogs take their classes from `src/lib/components/editor/styles.ts`, and every question that interrupts is a `ConfirmDialog`. Don't write a new class list for one of these.
  - **Shape**: what you press is a pill, what you fill in has 8 px corners (`rounded-lg`) except search, which is a pill, a group inside a dialog has 12 px (`rounded-xl`), and cards, tables, banners and dialogs have 16 px (`rounded-2xl`).
  - **Size**: buttons and fields are 40 px tall, and 44 px on touch devices.
  - **Borders**: fields use the light `border` colour on the `bg` tint. A darker outline was tried and turned down for its look.
  - **Shadow**: record cards have one because they open something. Text that can't be pressed stays flat.
- **Type**: Inter only, in weights 400, 500 and 600. Numbers in tables are tabular.
- **Text**: Paraglide. Every user-visible string lives in `messages/en.json` and is used as `m.key()` from `$paraglide/messages`. `src/lib/paraglide` is generated; don't edit or commit it. The inlang plugin is loaded from `node_modules`, so builds work offline.
- **Accessibility**: every control is keyboard reachable with a visible focus ring (one rule in `src/app.css`; don't restyle it per control) and an accessible name, and meets WCAG AA contrast. A new screen joins `e2e/accessibility.spec.ts`.
