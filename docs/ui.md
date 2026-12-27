# UI

Read this before changing a component, a style or user-visible text.

- **shadcn-svelte skill**: install it before touching the UI, with `npx skills add huntabyte/shadcn-svelte` (the one use of `npx`; dependencies go through Yarn).
- **Components**: build from shadcn-svelte components (Toggle Group, Badge and so on; Bits UI primitives underneath), copied into `src/lib/components/ui` when needed and put on the project's own tokens. Icons are Lucide, from `@lucide/svelte`.
- **Styling**: Tailwind CSS 4 with the design tokens in `src/app.css` (`bg`, `fg`, `surface`, `muted`, `border`, `accent`, `danger`). Use the tokens, not raw colours. Light and dark follow the system.
- **Svelte**: version 5 with runes (`$state`, `$derived`, `$props`). One page, no router.
- **Text**: Paraglide. Every user-visible string lives in `messages/en.json` and is used as `m.key()` from `$paraglide/messages`. `src/lib/paraglide` is generated; don't edit or commit it. The inlang plugin is loaded from `node_modules`, so builds work offline.
- **Accessibility**: every control is keyboard reachable with a visible focus ring and an accessible name, and meets WCAG AA contrast. A new screen joins `e2e/accessibility.spec.ts`.
