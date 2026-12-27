# Code style

- Svelte 5 with runes (`$state`, `$derived`, `$props`) and strict TypeScript. No SvelteKit; one page, no router.
- Prefer small pure functions with unit tests over logic inside components.
- Don't add runtime dependencies without a reason. Check their size and whether they work in a worker.
