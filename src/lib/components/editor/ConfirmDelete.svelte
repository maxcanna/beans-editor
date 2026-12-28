<script lang="ts">
  import { Archive, Trash2 } from '@lucide/svelte';
  import { m } from '$paraglide/messages';
  import ConfirmDialog from '../ConfirmDialog.svelte';
  import { dangerButtonClass, primaryButtonClass } from './styles';

  interface Props {
    /** Set when brews use the record, which blocks deleting it. */
    blocked?: string;
    confirm: string;
    /** Offered instead of deleting when blocked; omitted for records that can't be archived. */
    onarchive?: () => void;
    ondelete: () => void;
    oncancel: () => void;
  }

  let { blocked, confirm, onarchive, ondelete, oncancel }: Props = $props();
</script>

<ConfirmDialog
  title={blocked ? m.delete_blocked_title() : m.delete_title()}
  body={blocked ?? confirm}
  cancel={m.bean_cancel()}
  {oncancel}
  testid="confirm-delete"
>
  {#if !blocked}
    <button type="button" class={dangerButtonClass} onclick={ondelete}>
      <Trash2 class="size-4" aria-hidden="true" />
      {m.bean_delete()}
    </button>
  {:else if onarchive}
    <button type="button" class={primaryButtonClass} onclick={onarchive}>
      <Archive class="size-4" aria-hidden="true" />
      {m.bean_archive()}
    </button>
  {/if}
</ConfirmDialog>
