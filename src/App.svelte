<script lang="ts">
  import { Coffee, FolderOpen, Link, Share2, TriangleAlert } from '@lucide/svelte';
  import { AlertDialog } from 'bits-ui';
  import { onMount } from 'svelte';
  import { m } from '$paraglide/messages';
  import DropZone from './lib/components/DropZone.svelte';
  import LazyAddFromLink from './lib/components/LazyAddFromLink.svelte';
  import UpdateBanner from './lib/components/UpdateBanner.svelte';
  import { hasOpenEdits } from './lib/editor/open-forms.svelte';
  import { EditorSession } from './lib/editor/session.svelte';
  import type { BackupProblem } from './lib/formats/backup/backup';
  import { canReceiveShares } from './lib/share/support';
  import { consumeShare, readLocalFile, type IncomingFile } from './lib/files/incoming';

  // Heavy code (zip parsing, the editor) is split into lazy chunks; the
  // service worker still precaches them, so this only speeds up startup.
  const loadBackup = () => import('./lib/formats/backup/backup');
  const loadEditor = () => import('./lib/components/editor/BackupEditor.svelte');
  const loadOutput = () => import('./lib/editor/output');

  let addingFromLink = $state(false);
  /** A product page shared from another app, on its way to Beanconqueror. */
  let sharedLink = $state<URL | null>(null);

  const session = new EditorSession();

  const BACKUP_PROBLEMS: Record<BackupProblem, (at: { where: string }) => string> = {
    'not-backup': () => m.not_a_backup(),
    'too-large': () => m.backup_error_too_large(),
    'bad-file': ({ where }) => m.backup_error_file({ where }),
    'missing-list': ({ where }) => m.backup_error_missing({ where }),
    'bad-record': ({ where }) => m.backup_error_record({ where }),
  };

  let openError = $state<string | null>(null);
  let notice = $state<'restored' | null>(null);
  /** Files the open backup should have but doesn't. */
  let missingFiles = $state.raw<string[]>([]);
  /** Something waiting for the user to confirm it may throw away unsaved work. */
  let pending = $state<{ title: string; body: string; confirm: string; run: () => void } | null>(null);

  /** A file picked or dropped. Reading it can fail: a folder, or a file that moved in the meantime. */
  async function openLocal(file: File) {
    let read: IncomingFile;
    try {
      read = await readLocalFile(file);
    } catch {
      openError = m.error_read();
      return;
    }
    await open(read);
  }

  async function open(file: IncomingFile) {
    openError = null;
    notice = null;
    let backup: Awaited<ReturnType<typeof loadBackup>> | undefined;
    try {
      backup = await loadBackup();
      const { data, otherFiles, missing } = backup.readBackup(file.bytes);
      const replace = () => {
        session.open(file.name, data, otherFiles);
        missingFiles = missing;
      };
      if (session.data && (session.dirty || hasOpenEdits()))
        pending = {
          title: m.replace_title(),
          body: m.replace_body({ file: file.name }),
          confirm: m.replace_confirm(),
          run: replace,
        };
      else replace();
    } catch (error) {
      if (!backup) openError = m.error_load();
      else if (error instanceof backup.BackupError) openError = BACKUP_PROBLEMS[error.problem](error);
      else {
        openError = m.backup_error_unknown();
        console.error('Could not open the backup', error);
      }
    }
  }

  /** Closing a backup with edits that were never downloaded asks first: it also clears the stored copy. */
  function closeBackup() {
    const close = () => {
      notice = null;
      missingFiles = [];
      void session.close();
    };
    if (session.dirty)
      pending = { title: m.close_title(), body: m.close_body(), confirm: m.close_confirm(), run: close };
    else close();
  }

  /** A file dropped anywhere on the page opens like one picked; without this the browser would navigate to it. */
  const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
  function onWindowDragOver(event: DragEvent) {
    if (hasFiles(event)) event.preventDefault();
  }
  async function onWindowDrop(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    const file = event.dataTransfer?.files[0];
    if (file) await openLocal(file);
  }

  async function downloadInvalidDraft() {
    const unreadable = session.unreadable;
    const { download } = await loadOutput();
    const json = new TextEncoder().encode(
      JSON.stringify(unreadable.length === 1 ? unreadable[0] : unreadable),
    );
    void download(json, 'beans-editor-unsaved-work.json', 'application/json');
  }

  onMount(() => {
    void (async () => {
      // Never throws: with storage blocked it comes back empty, so a shared file or link is still handled.
      const restored = await session.restore();
      if (restored.status === 'ok') notice = 'restored';
      const incoming = await consumeShare(window.location, window.history);
      if (incoming.type === 'file') await open(incoming.file);
      if (incoming.type === 'link') sharedLink = incoming.url;
      if (incoming.type === 'empty') openError = m.share_empty();
    })();

    // Write what isn't stored yet when the page is hidden or closed, and on the way back see whether another tab has.
    const flush = () => void session.flush();
    const onVisibilityChange = () =>
      void (document.visibilityState === 'hidden' ? session.flush() : session.checkStored());
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flush);
    };
  });

  const SOURCE_URL = 'https://github.com/maxcanna/beans-editor';

  const shares = canReceiveShares(navigator);
  /** What the home screen says, per device: sharing from another app only exists on Android phones and tablets. */
  const howto = [
    ...(shares
      ? [{ icon: Share2, title: m.howto_share_title(), body: m.howto_share_body(), touchOnly: true }]
      : []),
    { icon: FolderOpen, title: m.howto_open_title(), body: m.howto_open_body() },
    {
      icon: Link,
      title: m.howto_link_title(),
      body: shares ? m.howto_link_body() : m.howto_link_body_paste(),
      desktopBody: m.howto_link_body_desktop(),
    },
  ];

  const banner = 'flex flex-wrap items-center gap-3 rounded-2xl border p-4 text-sm';
  const bannerButton =
    'rounded-full border border-border bg-surface px-3 py-1.5 font-medium hover:bg-border/40 focus-visible:outline-2 focus-visible:outline-accent';
</script>

<div class={['mx-auto flex min-h-dvh flex-col px-4 py-8 sm:px-6', session.data ? 'max-w-6xl' : 'max-w-3xl']}>
  <header class="mb-10 flex items-center gap-3">
    <Coffee class="size-7 text-accent" aria-hidden="true" />
    <h1 class="text-xl font-semibold tracking-tight">{m.app_name()}</h1>
  </header>

  <main class="flex flex-1 flex-col gap-6">
    {#if session.unreadable.length > 0}
      <div role="alert" class="{banner} border-danger/40 bg-danger/5" data-testid="invalid-draft">
        <TriangleAlert class="size-5 shrink-0 text-danger" aria-hidden="true" />
        <p class="min-w-48 flex-1">{m.draft_invalid()}</p>
        <button type="button" class={bannerButton} onclick={downloadInvalidDraft}>
          {m.draft_invalid_download()}
        </button>
        <button type="button" class={bannerButton} onclick={() => session.discardUnreadable()}>
          {m.draft_invalid_discard()}
        </button>
      </div>
    {/if}

    {#if session.conflict}
      <div role="alert" class="{banner} border-danger/40 bg-danger/5" data-testid="draft-conflict">
        <TriangleAlert class="size-5 shrink-0 text-danger" aria-hidden="true" />
        <p class="min-w-48 flex-1">{m.draft_conflict()}</p>
        <button type="button" class={bannerButton} onclick={() => session.useStored()}>
          {m.draft_conflict_load()}
        </button>
        <button type="button" class={bannerButton} onclick={() => session.keepOpen()}>
          {m.draft_conflict_keep()}
        </button>
      </div>
    {/if}

    {#if notice === 'restored'}
      <div role="status" class="{banner} border-border bg-surface">
        <p class="flex-1">{m.draft_restored()}</p>
        <button type="button" class={bannerButton} onclick={() => (notice = null)}>{m.dismiss()}</button>
      </div>
    {/if}

    {#if missingFiles.length > 0}
      <div role="alert" class="{banner} border-danger/40 bg-danger/5" data-testid="missing-files">
        <TriangleAlert class="size-5 shrink-0 text-danger" aria-hidden="true" />
        <p class="min-w-48 flex-1">{m.backup_missing_files({ files: missingFiles.join(', ') })}</p>
        <button type="button" class={bannerButton} onclick={() => (missingFiles = [])}>{m.dismiss()}</button>
      </div>
    {/if}

    {#if openError}
      <p role="alert" class="rounded-2xl border border-danger/40 bg-danger/5 p-5 text-danger">
        {openError}
      </p>
    {/if}

    {#if session.data}
      {#await loadEditor()}
        <div
          class="h-40 animate-pulse rounded-2xl bg-border/40"
          aria-busy="true"
          aria-label={m.loading()}
        ></div>
      {:then { default: BackupEditor }}
        {#key session.openId}
          <BackupEditor {session} onclose={closeBackup} />
        {/key}
      {:catch}
        <p role="alert" class="rounded-2xl border border-danger/40 bg-danger/5 p-5 text-danger">
          {m.error_load()}
        </p>
      {/await}
    {:else}
      <p class="text-lg text-muted">{m.app_tagline()}</p>

      <DropZone onfile={openLocal} />

      <!-- Only on touch devices, where a URL comes from the share sheet or the clipboard. -->
      <button
        type="button"
        class="hidden items-center justify-center gap-2 self-center rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium hover:bg-border/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent touch:inline-flex"
        onclick={() => (addingFromLink = true)}
      >
        <Link class="size-4 text-accent" aria-hidden="true" />
        {m.beans_add_link()}
      </button>

      <section aria-labelledby="howto-title" class="flex flex-col gap-4" data-testid="howto">
        <h2 id="howto-title" class="font-semibold">{m.howto_title()}</h2>
        <ul
          class="grid gap-3 mouse:sm:grid-cols-2 {shares ? 'touch:sm:grid-cols-3' : 'touch:sm:grid-cols-2'}"
        >
          {#each howto as step (step.title)}
            <li
              class={[
                'flex-col gap-2 rounded-2xl border border-border bg-surface p-4 shadow-sm',
                step.touchOnly ? 'hidden touch:flex' : 'flex',
              ]}
            >
              <step.icon class="size-5 text-accent" aria-hidden="true" />
              <h3 class="text-sm font-semibold">{step.title}</h3>
              {#if step.desktopBody}
                <p class="text-sm text-muted touch:hidden">{step.desktopBody}</p>
                <p class="hidden text-sm text-muted touch:block">{step.body}</p>
              {:else}
                <p class="text-sm text-muted">{step.body}</p>
              {/if}
            </li>
          {/each}
        </ul>
        <p class="text-sm text-muted">{m.howto_finish()}</p>
      </section>
    {/if}

    <p class="mt-auto pt-5 text-center text-xs text-muted">
      {m.privacy_note()}
      <a
        href={SOURCE_URL}
        target="_blank"
        rel="noopener noreferrer"
        class="ml-1 underline hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
      >
        {m.source_link()}
      </a>
    </p>
  </main>
</div>

<svelte:window ondragover={onWindowDragOver} ondrop={onWindowDrop} />

<AlertDialog.Root open={pending !== null} onOpenChange={(open) => !open && (pending = null)}>
  <AlertDialog.Portal>
    <!-- Above the record dialogs: a file can be dropped while one is open. -->
    <AlertDialog.Overlay class="fixed inset-0 z-[60] bg-black/40" />
    <AlertDialog.Content
      class="fixed top-1/2 left-1/2 z-[70] flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-2xl border border-border bg-surface p-6 shadow-xl"
    >
      <AlertDialog.Title class="text-lg font-semibold">{pending?.title ?? ''}</AlertDialog.Title>
      <AlertDialog.Description class="text-sm text-muted">
        {pending?.body ?? ''}
      </AlertDialog.Description>
      <div class="flex justify-end gap-2">
        <AlertDialog.Cancel
          class="rounded-full px-4 py-2 text-sm font-medium hover:bg-border/40 focus-visible:outline-2 focus-visible:outline-accent"
        >
          {m.replace_cancel()}
        </AlertDialog.Cancel>
        <AlertDialog.Action
          class="rounded-full bg-danger px-4 py-2 text-sm font-medium text-accent-fg hover:bg-danger/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onclick={() => {
            pending?.run();
            pending = null;
          }}
        >
          {pending?.confirm ?? ''}
        </AlertDialog.Action>
      </div>
    </AlertDialog.Content>
  </AlertDialog.Portal>
</AlertDialog.Root>

{#if addingFromLink || sharedLink}
  <LazyAddFromLink
    url={sharedLink ?? undefined}
    onclose={() => {
      addingFromLink = false;
      sharedLink = null;
    }}
  />
{/if}

<UpdateBanner />
