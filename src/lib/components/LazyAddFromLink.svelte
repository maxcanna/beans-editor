<script lang="ts">
  import { LoaderCircle, TriangleAlert } from '@lucide/svelte';
  import { AlertDialog } from 'bits-ui';
  import type { ComponentProps } from 'svelte';
  import { m } from '$paraglide/messages';
  import type AddFromLink from './AddFromLink.svelte';
  import { buttonClass } from './editor/styles';

  let props: ComponentProps<typeof AddFromLink> = $props();

  const load = () => import('./AddFromLink.svelte');
  let loading = $state.raw(load());
</script>

<!-- Its own chunk, so it can be slow or fail to load: say so instead of leaving the button without effect. -->
{#await loading}
  <div role="status" class="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
    <LoaderCircle class="size-8 animate-spin text-accent-fg" aria-hidden="true" />
    <span class="sr-only">{m.loading()}</span>
  </div>
{:then { default: Dialog }}
  <Dialog {...props} />
{:catch}
  <AlertDialog.Root open onOpenChange={(open) => !open && props.onclose()}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay class="fixed inset-0 z-40 bg-black/40" />
      <AlertDialog.Content
        class="fixed top-1/2 left-1/2 z-50 flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-5 rounded-2xl border border-border bg-surface p-5 shadow-xl"
      >
        <div class="flex gap-3">
          <TriangleAlert class="size-5 shrink-0 text-danger" aria-hidden="true" />
          <div class="flex flex-col gap-1">
            <AlertDialog.Title class="font-semibold">{m.link_title()}</AlertDialog.Title>
            <AlertDialog.Description class="text-sm">{m.error_load()}</AlertDialog.Description>
          </div>
        </div>
        <div class="flex flex-wrap justify-end gap-2">
          <AlertDialog.Cancel class="{buttonClass} hover:bg-border/40">{m.dismiss()}</AlertDialog.Cancel>
          <button
            type="button"
            class="{buttonClass} bg-accent text-accent-fg hover:bg-accent/90"
            onclick={() => (loading = load())}
          >
            {m.link_retry()}
          </button>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>
{/await}
