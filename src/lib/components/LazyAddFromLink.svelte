<script lang="ts">
  import { LoaderCircle } from '@lucide/svelte';
  import type { ComponentProps } from 'svelte';
  import { m } from '$paraglide/messages';
  import type AddFromLink from './AddFromLink.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { primaryButtonClass } from './editor/styles';

  let props: ComponentProps<typeof AddFromLink> = $props();

  const load = () => import('./AddFromLink.svelte');
  let loading = $state.raw(load());
</script>

<!-- Its own chunk, so it can be slow or fail to load: say so instead of leaving the button without effect. -->
{#await loading}
  <div role="status" class="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
    <LoaderCircle class="size-8 animate-spin text-accent-fg motion-reduce:animate-none" aria-hidden="true" />
    <span class="sr-only">{m.loading()}</span>
  </div>
{:then { default: Dialog }}
  <Dialog {...props} />
{:catch}
  <ConfirmDialog title={m.link_title()} body={m.error_load()} cancel={m.dismiss()} oncancel={props.onclose}>
    <button type="button" class={primaryButtonClass} onclick={() => (loading = load())}>
      {m.link_retry()}
    </button>
  </ConfirmDialog>
{/await}
