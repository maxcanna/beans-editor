<script lang="ts">
  import { ToggleGroup } from 'bits-ui';
  import { segmentClass } from '../../editor/styles';

  let { class: className = '', ...rest }: ToggleGroup.ItemProps = $props();
</script>

<ToggleGroup.Item data-slot="toggle-group-item" class="{segmentClass} aspect-square {className}" {...rest} />
