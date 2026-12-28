<script lang="ts">
  import { LayoutGrid, Table } from '@lucide/svelte';
  import { m } from '$paraglide/messages';
  import { segmentClass, segmentsClass } from './styles';
  import type { View } from './view.svelte';

  interface Props {
    view: View;
    onchange: (view: View) => void;
  }

  let { view, onchange }: Props = $props();
</script>

<div role="group" aria-label={m.view_label()} class={segmentsClass}>
  <button
    type="button"
    class="{segmentClass} px-3"
    aria-pressed={view === 'cards'}
    onclick={() => onchange('cards')}
  >
    <LayoutGrid class="size-4" aria-hidden="true" />
    {m.view_cards()}
  </button>
  <button
    type="button"
    class="{segmentClass} px-3"
    aria-pressed={view === 'grid'}
    onclick={() => onchange('grid')}
  >
    <Table class="size-4" aria-hidden="true" />
    {m.view_grid()}
  </button>
</div>
