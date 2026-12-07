// svelte-check 4 and typescript-eslint 8 load TypeScript 6's JS API, which TypeScript 7 no
// longer ships. Preload this (`node --import ./scripts/typescript6.mjs …`) to point every
// `typescript` import from a dependency at the `typescript6` alias, while the project's own
// type checking stays on TypeScript 7 (`tsc`, and svelte-check --tsgo via `@typescript/native`).
// Remove it once both tools support TypeScript 7: svelte-check's --experimental-ts7 mode needs a
// published build of @sveltejs/ts-content-mapper, and typescript-eslint tracks it in
// https://github.com/typescript-eslint/typescript-eslint/issues/10940.
import { registerHooks } from 'node:module';

const fromDependency = /\/node_modules\//;
const typescript = /^typescript(?=\/|$)/;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL && fromDependency.test(context.parentURL) && typescript.test(specifier)) {
      return nextResolve(specifier.replace(typescript, 'typescript6'), context);
    }
    return nextResolve(specifier, context);
  },
});
