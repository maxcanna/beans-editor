<script lang="ts">
  import { TriangleAlert } from '@lucide/svelte';
  import { AlertDialog } from 'bits-ui';
  import type { Snippet } from 'svelte';
  import { ghostButtonClass } from './editor/styles';

  interface Props {
    title: string;
    body: string;
    /** The way out that changes nothing. */
    cancel: string;
    oncancel: () => void;
    testid?: string;
    /** The button that goes ahead. */
    children?: Snippet;
  }

  let { title, body, cancel, oncancel, testid, children }: Props = $props();
</script>

<!-- Every question that interrupts looks the same. Above the record dialogs, so the form behind doesn't scroll. -->
<AlertDialog.Root open onOpenChange={(open) => !open && oncancel()}>
  <AlertDialog.Portal>
    <AlertDialog.Overlay class="fixed inset-0 z-[60] bg-black/40" />
    <AlertDialog.Content
      class="fixed top-1/2 left-1/2 z-[70] flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-5 rounded-2xl border border-border bg-surface p-5 shadow-xl"
      data-testid={testid}
    >
      <div class="flex gap-3">
        <TriangleAlert class="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
        <div class="flex min-w-0 flex-col gap-1">
          <AlertDialog.Title class="font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description class="text-sm text-muted">{body}</AlertDialog.Description>
        </div>
      </div>
      <div class="flex flex-wrap justify-end gap-2">
        <AlertDialog.Cancel class={ghostButtonClass}>{cancel}</AlertDialog.Cancel>
        {@render children?.()}
      </div>
    </AlertDialog.Content>
  </AlertDialog.Portal>
</AlertDialog.Root>
