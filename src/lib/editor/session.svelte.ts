import type { BackupData, OtherFiles } from '../formats/backup/schema';
import {
  clearDraft,
  clearUnreadable,
  idbDraftStore,
  loadDraft,
  loadStamp,
  loadUnreadable,
  saveDraft,
  setAsideDraft,
  type Draft,
  type DraftStore,
  type LoadedDraft,
  type Stamp,
} from './draft';

/**
 * Asks the browser not to clear this site's storage when space runs low, now that it holds work that is nowhere
 * else. It may say no, or ask the user (Firefox); the draft is stored either way.
 */
function keepStorage() {
  navigator.storage?.persist?.().catch(() => false);
}

/**
 * The backup being edited. Every change replaces `data` with a new object
 * (see records.ts) and is written to IndexedDB straight away: changes are
 * whole-record saves, not keystrokes, and a delayed write could be lost when
 * the page closes right after an edit.
 *
 * Other tabs share the stored draft. A session only replaces the draft it
 * last read or wrote; when it finds another tab's, it leaves that alone and
 * raises `conflict` for the user to choose.
 */
export class EditorSession {
  data = $state.raw<BackupData | null>(null);
  fileName = $state('');
  /** Files in the backup that the editor doesn't know; they go into the download as they came. */
  otherFiles = $state.raw<OtherFiles>({});
  /** Changes with every backup opened, so the editor starts over instead of keeping the last one's dialogs and filters. */
  openId = $state(0);
  /** Edited since the file was opened or last saved. */
  dirty = $state(false);
  /** The last write to IndexedDB failed (storage full or blocked), so a reload would lose work. */
  storageFailed = $state(false);
  /** Another tab stored a different version of the draft, so this tab's isn't being stored. */
  conflict = $state(false);
  /** Stored work that failed the check, kept apart from the open backup until the user discards it. */
  unreadable = $state.raw<unknown[]>([]);

  #store: DraftStore;
  /** Writes run one after another so an older snapshot never lands last. */
  #writing: Promise<void> = Promise.resolve();
  /** The stored draft this session last read or wrote. */
  #stamp: string | undefined;
  /** There is something here that storage doesn't have yet. */
  #unstored = false;

  constructor(store: DraftStore = idbDraftStore()) {
    this.#store = store;
  }

  /**
   * Brings back the draft from the last visit, if any. Storage that can't be read (blocked, private mode) is
   * reported through `storageFailed` and counts as no draft, so the rest of start-up carries on.
   */
  async restore(): Promise<LoadedDraft> {
    let loaded: LoadedDraft;
    try {
      loaded = await this.#load();
      this.unreadable =
        loaded.status === 'invalid'
          ? await setAsideDraft(this.#store, loaded.raw)
          : await loadUnreadable(this.#store);
    } catch (error) {
      this.storageFailed = true;
      console.error('Could not read the stored draft', error);
      return { status: 'none' };
    }
    if (loaded.status === 'ok') this.#show(loaded.draft);
    return loaded;
  }

  open(fileName: string, data: BackupData, otherFiles: OtherFiles = {}) {
    this.#show({ fileName, data, otherFiles, dirty: false });
    this.#unstored = true;
    // Work in another tab that was never downloaded is worth more than a file that can be opened again.
    void this.#save((stored) => !stored.dirty);
  }

  update(change: (data: BackupData) => BackupData) {
    if (!this.data) return;
    if (!this.dirty) keepStorage();
    this.data = change(this.data);
    this.dirty = true;
    this.#unstored = true;
    void this.flush();
  }

  /** Call once the backup is known to be written to disk. */
  markSaved() {
    this.dirty = false;
    this.#unstored = true;
    void this.flush();
  }

  async discardUnreadable() {
    // Gone from storage first: a page reloaded in between would bring back what looked discarded.
    await this.#queue(() => clearUnreadable(this.#store));
    this.unreadable = [];
  }

  async close() {
    this.data = null;
    this.otherFiles = {};
    this.fileName = '';
    this.dirty = false;
    this.conflict = false;
    this.#unstored = false;
    await this.#queue(async () => {
      await clearDraft(this.#store, (stored) => this.#isOurs(stored));
      this.#stamp = undefined;
    });
  }

  /** Writes what isn't stored yet to IndexedDB, after any write already running. */
  flush(): Promise<void> {
    return this.#save(() => false);
  }

  /** Looks for a draft another tab has stored since; call when the page comes back into view. */
  async checkStored() {
    await this.#queue(async () => {
      if (!this.data) return;
      const stored = await loadStamp(this.#store);
      this.conflict = !this.#isOurs(stored);
      // Another tab closed its backup and cleared the draft: this one is still open, so it's stored again.
      if (!stored) this.#unstored = true;
    });
    await this.flush();
  }

  /** Settles a conflict with the other tab's version; what is open here goes. */
  async useStored() {
    await this.#queue(async () => {
      const loaded = await this.#load();
      if (loaded.status === 'ok') return this.#show(loaded.draft);
      this.conflict = false;
      this.#unstored = true;
    });
    await this.flush();
  }

  /** Settles a conflict with the version open here; the other tab's goes. */
  async keepOpen() {
    this.#unstored = true;
    await this.#save(() => true);
  }

  async #load(): Promise<LoadedDraft> {
    // The stamp first: a write between the two reads then shows up as a conflict instead of going unnoticed.
    const stamp = await loadStamp(this.#store);
    const loaded = await loadDraft(this.#store);
    this.#stamp = stamp?.id;
    return loaded;
  }

  #show({ fileName, data, otherFiles, dirty }: Omit<Draft, 'version' | 'savedAt'>) {
    this.data = data;
    this.otherFiles = otherFiles;
    this.fileName = fileName;
    this.dirty = dirty;
    this.openId += 1;
    this.conflict = false;
    this.#unstored = false;
  }

  /** No stamp means nothing is stored, or a version of the app without stamps stored it. */
  #isOurs(stored: Stamp | undefined): boolean {
    return stored === undefined || stored.id === this.#stamp;
  }

  /** `mayReplace` decides about a draft another tab stored. */
  #save(mayReplace: (stored: Stamp) => boolean): Promise<void> {
    return this.#queue(async () => {
      const { data, otherFiles, dirty, fileName } = this;
      if (!data || !this.#unstored) return;
      const stamp = await saveDraft(
        this.#store,
        { fileName, savedAt: Date.now(), dirty, data, otherFiles },
        (stored) => this.#isOurs(stored) || (stored !== undefined && mayReplace(stored)),
      );
      this.conflict = stamp === undefined;
      if (stamp === undefined) return;
      this.#stamp = stamp;
      if (this.data === data && this.dirty === dirty) this.#unstored = false;
    });
  }

  #queue(write: () => Promise<void>): Promise<void> {
    const run = async () => {
      try {
        await write();
        this.storageFailed = false;
      } catch (error) {
        this.storageFailed = true;
        console.error('Could not store the draft', error);
      }
    };
    this.#writing = this.#writing.then(run);
    return this.#writing;
  }
}
