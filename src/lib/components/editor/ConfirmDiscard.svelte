<script lang="ts">
  import { m } from '$paraglide/messages';
  import ConfirmDialog from '../ConfirmDialog.svelte';
  import { dangerButtonClass } from './styles';

  interface Props {
    /** What happens to the edits, when it isn't closing the form. */
    body?: string;
    ondiscard: () => void;
    oncancel: () => void;
  }

  let { body = m.discard_body(), ondiscard, oncancel }: Props = $props();
</script>

<!-- Asked when Escape or a tap outside would close a form that has edits; the Cancel buttons close it as asked. -->
<ConfirmDialog
  title={m.discard_title()}
  {body}
  cancel={m.replace_cancel()}
  {oncancel}
  testid="confirm-discard"
>
  <button type="button" class={dangerButtonClass} onclick={ondiscard}>{m.discard_confirm()}</button>
</ConfirmDialog>
