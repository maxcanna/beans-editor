<script lang="ts">
  import { Archive, ArchiveRestore, Trash2, X } from '@lucide/svelte';
  import { Dialog } from 'bits-ui';
  import { m } from '$paraglide/messages';
  import type { BackupRecord } from '../../formats/backup/schema';
  import { applyBeanForm, beanForm, validateBean } from '../../editor/beans';
  import { trackEdits } from '../../editor/open-forms.svelte';
  import BeanFields from './BeanFields.svelte';
  import ConfirmDelete from './ConfirmDelete.svelte';
  import ConfirmDiscard from './ConfirmDiscard.svelte';
  import { buttonClass as button } from './styles';

  interface Props {
    bean: BackupRecord;
    isNew: boolean;
    /** Brews that use this bean; a bean in use can't be deleted. */
    brews: number;
    maxRating: number;
    onsave: (bean: BackupRecord) => void;
    ondelete: () => void;
    onclose: () => void;
  }

  let { bean, isNew, brews, maxRating, onsave, ondelete, onclose }: Props = $props();

  // The dialog is mounted per bean, so the form starts from the bean it was opened with.
  // svelte-ignore state_referenced_locally
  let form = $state(beanForm(bean));
  let submitted = $state(false);
  let confirmingDelete = $state(false);
  let confirmingDiscard = $state(false);
  // svelte-ignore state_referenced_locally
  const initial = JSON.stringify(form);
  const dirty = $derived(JSON.stringify(form) !== initial);
  trackEdits(() => dirty);
  const errors = $derived(validateBean(form, maxRating));
  const shown = $derived(submitted ? errors : {});

  let formElement: HTMLFormElement;

  function trySave() {
    submitted = true;
    if (Object.keys(errors).length > 0) {
      // Let the error messages render, then move focus to the first one.
      queueMicrotask(() => formElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    onsave(applyBeanForm(bean, $state.snapshot(form)));
  }

  /** Escape or a tap outside would drop the edits: ask first. The Cancel buttons are the user's own choice. */
  function guardClose(event: Event) {
    if (!dirty || confirmingDelete || confirmingDiscard) return;
    event.preventDefault();
    confirmingDiscard = true;
  }

  /** Archiving saves the form too, so edits made before it aren't lost. */
  function toggleArchived() {
    form.finished = !form.finished;
    trySave();
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && onclose()}>
  <Dialog.Portal>
    <Dialog.Overlay class="fixed inset-0 z-40 bg-black/40" />
    <Dialog.Content
      class="fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-2xl border border-border bg-surface shadow-xl sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[88dvh] sm:w-[min(40rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl"
      data-testid="bean-dialog"
      onEscapeKeydown={guardClose}
      onInteractOutside={guardClose}
    >
      <div class="flex items-center gap-3 border-b border-border px-5 py-4">
        <Dialog.Title class="flex-1 text-lg font-semibold">
          {isNew ? m.bean_new_title() : m.bean_edit_title()}
        </Dialog.Title>
        <Dialog.Close
          class="rounded-full p-1.5 text-muted hover:bg-border/50 focus-visible:outline-2 focus-visible:outline-accent"
          aria-label={m.bean_cancel()}
        >
          <X class="size-5" aria-hidden="true" />
        </Dialog.Close>
      </div>

      <form
        bind:this={formElement}
        id="bean-form"
        class="flex-1 space-y-6 overflow-y-auto px-5 py-5"
        novalidate
        onsubmit={(event) => {
          event.preventDefault();
          trySave();
        }}
      >
        <BeanFields bind:form mode="backup" errors={shown} {maxRating} />
      </form>

      <footer class="flex items-center gap-1 border-t border-border px-3 py-3 sm:gap-2 sm:px-5 sm:py-4">
        {#if !isNew}
          <button
            type="button"
            class="{button} text-danger hover:bg-danger/10"
            onclick={() => (confirmingDelete = true)}
          >
            <Trash2 class="size-4" aria-hidden="true" />
            <span class="max-sm:sr-only">{m.bean_delete()}</span>
          </button>
          <button type="button" class="{button} hover:bg-border/40" onclick={toggleArchived}>
            {#if form.finished}
              <ArchiveRestore class="size-4" aria-hidden="true" />
              <span class="max-sm:sr-only">{m.bean_unarchive()}</span>
            {:else}
              <Archive class="size-4" aria-hidden="true" />
              <span class="max-sm:sr-only">{m.bean_archive()}</span>
            {/if}
          </button>
        {/if}
        <span class="flex-1"></span>
        <Dialog.Close class="{button} hover:bg-border/40">{m.bean_cancel()}</Dialog.Close>
        <button type="submit" form="bean-form" class="{button} bg-accent text-accent-fg hover:bg-accent/90">
          {m.bean_save()}
        </button>
      </footer>

      {#if confirmingDiscard}
        <ConfirmDiscard ondiscard={onclose} oncancel={() => (confirmingDiscard = false)} />
      {/if}

      {#if confirmingDelete}
        <ConfirmDelete
          blocked={brews > 0 ? m.bean_delete_blocked({ count: brews }) : undefined}
          confirm={m.bean_delete_confirm()}
          onarchive={form.finished ? undefined : toggleArchived}
          {ondelete}
          oncancel={() => (confirmingDelete = false)}
        />
      {/if}
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
