<script lang="ts">
  import { X } from '@lucide/svelte';
  import { Dialog } from 'bits-ui';
  import type { Snippet } from 'svelte';
  import { m } from '$paraglide/messages';
  import { trackEdits } from '../../editor/open-forms.svelte';
  import ConfirmDiscard from './ConfirmDiscard.svelte';
  import {
    ghostButtonClass,
    iconButtonClass,
    overlayClass,
    primaryButtonClass,
    sheetBodyClass,
    sheetClass,
    sheetFooterClass,
    sheetHeaderClass,
  } from './styles';

  interface Props {
    title: string;
    testid: string;
    /** Id for the form inside, so footer buttons can submit it. */
    formId: string;
    onsubmit: () => void;
    onclose: () => void;
    /** The form has edits, so Escape or a tap outside asks before closing. */
    dirty?: boolean;
    /** Another dialog (delete) is open on top and handles Escape itself. */
    busy?: boolean;
    children: Snippet;
    footer: Snippet;
  }

  let {
    title,
    testid,
    formId,
    onsubmit,
    onclose,
    dirty = false,
    busy = false,
    children,
    footer,
  }: Props = $props();

  let confirmingDiscard = $state(false);
  trackEdits(() => dirty);

  function guardClose(event: Event) {
    if (!dirty || busy || confirmingDiscard) return;
    event.preventDefault();
    confirmingDiscard = true;
  }
</script>

<!-- A bottom sheet on phones, a centred dialog on larger screens; mounted only while open. -->
<Dialog.Root open onOpenChange={(open) => !open && onclose()}>
  <Dialog.Portal>
    <Dialog.Overlay class={overlayClass} />
    <Dialog.Content
      class={sheetClass}
      data-testid={testid}
      onEscapeKeydown={guardClose}
      onInteractOutside={guardClose}
    >
      <div class={sheetHeaderClass}>
        <Dialog.Title class="flex-1 text-lg font-semibold">{title}</Dialog.Title>
        <Dialog.Close class={iconButtonClass} aria-label={m.bean_cancel()}>
          <X class="size-5" aria-hidden="true" />
        </Dialog.Close>
      </div>
      <form
        id={formId}
        class="{sheetBodyClass} gap-6"
        novalidate
        onsubmit={(event) => {
          event.preventDefault();
          onsubmit();
        }}
      >
        {@render children()}
      </form>
      <footer class={sheetFooterClass}>
        {@render footer()}
        <Dialog.Close class={ghostButtonClass}>
          {m.bean_cancel()}
        </Dialog.Close>
        <button type="submit" form={formId} class={primaryButtonClass}>
          {m.bean_save()}
        </button>
      </footer>
      {#if confirmingDiscard}
        <ConfirmDiscard ondiscard={onclose} oncancel={() => (confirmingDiscard = false)} />
      {/if}
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
