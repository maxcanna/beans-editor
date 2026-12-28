<script lang="ts">
  import { Download, FileArchive, Link, Plus, X } from '@lucide/svelte';
  import { Tabs } from 'bits-ui';
  import { m } from '$paraglide/messages';
  import { writeBackup } from '../../formats/backup/backup';
  import type { BackupRecord } from '../../formats/backup/schema';
  import { newBean } from '../../editor/beans';
  import { beanStates, nameIndex } from '../../editor/brews';
  import { download, outputName } from '../../editor/output';
  import {
    addRecord,
    brewsUsing,
    countBrews,
    deleteRecord,
    findRecord,
    records,
    replaceRecord,
  } from '../../editor/records';
  import type { EditorSession } from '../../editor/session.svelte';
  import LazyAddFromLink from '../LazyAddFromLink.svelte';
  import BeanDialog from './BeanDialog.svelte';
  import BeanList from './BeanList.svelte';
  import BrewDialog from './BrewDialog.svelte';
  import BrewList from './BrewList.svelte';
  import GearDialog from './GearDialog.svelte';
  import GearList from './GearList.svelte';
  import { Badge } from '../ui/badge';
  import { iconButtonClass, iconOnPhoneClass, primaryButtonClass, secondaryButtonClass } from './styles';
  import { createFilters } from '../../editor/filters.svelte';

  interface Props {
    session: EditorSession;
    onclose: () => void;
  }

  let { session, onclose }: Props = $props();

  const data = $derived(session.data ?? {});
  const beans = $derived(records(data, 'BEANS'));
  /** A rating scale from SETTINGS (`bean_rating`, `brew_rating`), 5 when the backup doesn't say. */
  const ratingScale = (key: 'bean_rating' | 'brew_rating') => {
    const settings = data['SETTINGS'];
    const first = Array.isArray(settings) ? settings[0] : settings;
    const value = (first as Record<string, unknown> | undefined)?.[key];
    return typeof value === 'number' && value > 0 ? value : 5;
  };
  const maxRating = $derived(ratingScale('bean_rating'));
  const brewMaxRating = $derived(ratingScale('brew_rating'));

  type Editable = 'BEANS' | 'BREWS' | 'MILL' | 'PREPARATION';
  /** The record in the dialog: an existing one, or a new unsaved one. */
  // Raw, so the record stays a plain object that IndexedDB can store.
  let editing = $state.raw<{ key: Editable; record: BackupRecord; isNew: boolean } | null>(null);
  let tab = $state<Editable>('BEANS');
  const filters = createFilters();
  let addingFromLink = $state(false);

  // The tab strip scrolls sideways on a phone: fade its end while there is more to reach.
  let tabList = $state<HTMLElement | null>(null);
  let moreTabs = $state(false);
  const measureTabs = () => {
    if (tabList) moreTabs = tabList.scrollLeft + tabList.clientWidth < tabList.scrollWidth - 1;
  };
  $effect(() => {
    if (!tabList) return;
    measureTabs();
    const observer = new ResizeObserver(measureTabs);
    observer.observe(tabList);
    return () => observer.disconnect();
  });

  // Moving to a section with the keyboard or a tap brings its whole tab into view.
  $effect(() => {
    void tab;
    tabList?.querySelector('[data-state=active]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  const options = (key: 'BEANS' | 'MILL' | 'PREPARATION') =>
    records(data, key)
      .map((r) => ({ uuid: r.config.uuid, name: String((r as Record<string, unknown>)['name'] ?? '') }))
      .sort((a, b) => a.name.localeCompare(b.name));
  const beanOptions = $derived(options('BEANS'));
  const methodOptions = $derived(options('PREPARATION'));
  const millOptions = $derived(options('MILL'));
  const names = $derived(nameIndex(data));
  const beanState = $derived(beanStates(data));
  const beanBrews = $derived(countBrews(data, 'BEANS'));
  const millBrews = $derived(countBrews(data, 'MILL'));
  const methodBrews = $derived(countBrews(data, 'PREPARATION'));

  function openRecord(key: Editable, uuid: string) {
    const record = findRecord(data, key, uuid);
    if (record) editing = { key, record, isNew: false };
  }

  function saveRecord(record: BackupRecord) {
    if (!editing) return;
    const { key, isNew } = editing;
    session.update((d) => (isNew ? addRecord(d, key, record) : replaceRecord(d, key, record)));
    editing = null;
  }

  function deleteEditing() {
    if (!editing) return;
    const result = deleteRecord(data, editing.key, editing.record.config.uuid);
    if (result.ok) {
      session.update(() => result.data);
      editing = null;
    }
  }

  const TABS = [
    { key: 'BEANS', label: () => m.tab_beans() },
    { key: 'BREWS', label: () => m.tab_brews() },
    { key: 'MILL', label: () => m.tab_grinders() },
    { key: 'PREPARATION', label: () => m.tab_methods() },
  ] as const;

  const bytes = () => writeBackup(data, session.otherFiles);

  async function downloadBackup() {
    // A dismissed save picker must not clear the unsaved flag.
    if (await download(bytes(), outputName(session.fileName))) session.markSaved();
  }
</script>

<div class="flex flex-col gap-6" data-testid="backup-editor">
  <div class="flex items-center gap-3">
    <div class="flex shrink-0 items-center gap-2">
      <button
        type="button"
        class="{secondaryButtonClass} {iconOnPhoneClass}"
        onclick={() => (addingFromLink = true)}
      >
        <Link class="size-4" aria-hidden="true" />
        <span class="max-sm:sr-only">{m.beans_add_link()}</span>
      </button>
      <button
        type="button"
        class="{primaryButtonClass} {iconOnPhoneClass}"
        onclick={() => (editing = { key: 'BEANS', record: newBean(), isNew: true })}
      >
        <Plus class="size-4" aria-hidden="true" />
        <span class="max-sm:sr-only">{m.beans_add()}</span>
      </button>
    </div>
    <header class="flex min-w-0 flex-1 items-center justify-end gap-2 sm:gap-3">
      <FileArchive class="size-5 shrink-0 text-muted max-sm:hidden" aria-hidden="true" />
      <div class="min-w-0">
        <h2 class="truncate text-sm font-medium text-muted">{session.fileName}</h2>
        {#if session.storageFailed || session.dirty}
          <p class="text-xs" aria-live="polite" data-testid="save-state">
            {#if session.storageFailed}
              <span role="alert" class="font-medium text-danger">{m.editor_storage_failed()}</span>
            {:else}
              <span class="font-medium text-accent">{m.editor_unsaved()}</span>
            {/if}
          </p>
        {/if}
      </div>
      <div class="flex shrink-0 items-center gap-1 sm:gap-2">
        <button type="button" class="{secondaryButtonClass} {iconOnPhoneClass}" onclick={downloadBackup}>
          <Download class="size-4" aria-hidden="true" />
          <span class="max-sm:sr-only">{m.editor_download()}</span>
        </button>
        <button type="button" class={iconButtonClass} aria-label={m.editor_close()} onclick={onclose}>
          <X class="size-5" aria-hidden="true" />
        </button>
      </div>
    </header>
  </div>

  <Tabs.Root bind:value={tab} class="flex flex-col gap-6">
    <Tabs.List
      bind:ref={tabList}
      onscroll={measureTabs}
      aria-label={m.tabs_label()}
      class={[
        'flex gap-1 overflow-x-auto rounded-full border border-border bg-surface p-1 text-sm max-sm:gap-0',
        moreTabs && '[mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]',
      ]}
    >
      {#each TABS as t (t.key)}
        <Tabs.Trigger
          value={t.key}
          class="group/tab inline-flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-full px-4 font-medium text-muted hover:text-fg data-[state=active]:bg-accent data-[state=active]:text-accent-fg motion-safe:transition-colors max-sm:grow max-sm:gap-1.5 max-sm:px-2.5 touch:min-h-11"
        >
          {t.label()}
          <!-- On phones the count is plain text, which leaves room for all four sections. -->
          <Badge class="max-sm:bg-transparent! max-sm:px-0">{records(data, t.key).length}</Badge>
        </Tabs.Trigger>
      {/each}
    </Tabs.List>
    <Tabs.Content value="BEANS">
      <!-- Only the open tab is mounted, so hidden lists cost nothing. -->
      {#if tab === 'BEANS'}
        <BeanList
          {beans}
          filters={filters.beans}
          brewCount={(uuid) => beanBrews.get(uuid) ?? 0}
          onopen={(uuid) => openRecord('BEANS', uuid)}
        />
      {/if}
    </Tabs.Content>
    <Tabs.Content value="BREWS">
      <!-- Only the open tab is mounted, so hidden lists cost nothing. -->
      {#if tab === 'BREWS'}
        <BrewList
          brews={records(data, 'BREWS')}
          filter={filters.brews}
          {names}
          states={beanState}
          beans={beanOptions}
          methods={methodOptions}
          mills={millOptions}
          onopen={(uuid) => openRecord('BREWS', uuid)}
        />
      {/if}
    </Tabs.Content>
    <Tabs.Content value="MILL">
      <!-- Only the open tab is mounted, so hidden lists cost nothing. -->
      {#if tab === 'MILL'}
        <GearList
          kind="MILL"
          filter={filters.mills}
          items={records(data, 'MILL')}
          brewCount={(uuid) => millBrews.get(uuid) ?? 0}
          onopen={(uuid) => openRecord('MILL', uuid)}
        />
      {/if}
    </Tabs.Content>
    <Tabs.Content value="PREPARATION">
      <!-- Only the open tab is mounted, so hidden lists cost nothing. -->
      {#if tab === 'PREPARATION'}
        <GearList
          kind="PREPARATION"
          filter={filters.methods}
          items={records(data, 'PREPARATION')}
          brewCount={(uuid) => methodBrews.get(uuid) ?? 0}
          onopen={(uuid) => openRecord('PREPARATION', uuid)}
        />
      {/if}
    </Tabs.Content>
  </Tabs.Root>
</div>

{#if editing}
  {@const { key, record, isNew } = editing}
  {@const brews = brewsUsing(data, key, record.config.uuid)}
  {#key record.config.uuid}
    {#if key === 'BEANS'}
      <BeanDialog
        bean={record}
        {isNew}
        {brews}
        {maxRating}
        onsave={saveRecord}
        ondelete={deleteEditing}
        onclose={() => (editing = null)}
      />
    {:else if key === 'BREWS'}
      <BrewDialog
        brew={record}
        beans={beanOptions}
        methods={methodOptions}
        mills={millOptions}
        maxRating={brewMaxRating}
        onsave={saveRecord}
        ondelete={deleteEditing}
        onclose={() => (editing = null)}
      />
    {:else}
      <GearDialog
        kind={key}
        {record}
        {brews}
        onsave={saveRecord}
        ondelete={deleteEditing}
        onclose={() => (editing = null)}
      />
    {/if}
  {/key}
{/if}

{#if addingFromLink}
  <LazyAddFromLink
    {maxRating}
    onclose={() => (addingFromLink = false)}
    onadd={(bean) => {
      session.update((d) => addRecord(d, 'BEANS', bean));
      addingFromLink = false;
    }}
  />
{/if}
