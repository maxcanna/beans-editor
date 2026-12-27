import { createStore, del, get, promisifyRequest, set } from 'idb-keyval';
import * as v from 'valibot';
import { COLLECTIONS, RecordSchema, type BackupData, type OtherFiles } from '../formats/backup/schema';

/**
 * The open backup, kept in IndexedDB so a reload or a closed tab doesn't lose
 * work. Stored drafts carry a version and are checked on load; a draft that
 * fails the check is handed back raw so the user can download it, never
 * dropped silently.
 */
export const DRAFT_VERSION = 1;

const DraftSchema = v.object({
  version: v.literal(DRAFT_VERSION),
  fileName: v.string(),
  savedAt: v.number(),
  /** Edited since the file was opened or last downloaded. */
  dirty: v.boolean(),
  data: v.looseObject(Object.fromEntries(COLLECTIONS.map((key) => [key, v.optional(v.array(RecordSchema))]))),
  /** Missing in drafts stored before it was kept. */
  otherFiles: v.optional(v.record(v.string(), v.instance(Uint8Array)), {}),
});

export interface Draft {
  version: typeof DRAFT_VERSION;
  fileName: string;
  savedAt: number;
  dirty: boolean;
  data: BackupData;
  otherFiles: OtherFiles;
}

export type LoadedDraft =
  { status: 'none' } | { status: 'ok'; draft: Draft } | { status: 'invalid'; raw: unknown };

/** The subset of idb-keyval the draft needs; tests pass an in-memory map. */
export interface DraftStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  /**
   * Writes the draft with its stamp, or deletes both, in one transaction, and only if `allow` agrees with the stamp
   * found there. Resolves to whether it did.
   */
  replaceDraft(allow: (stored: Stamp | undefined) => boolean, next: StampedDraft | null): Promise<boolean>;
}

/**
 * Says which write a stored draft came from. Every tab, and the installed app, share one draft; the stamp is how a
 * tab knows that another one has written since. Its own key, so checking it doesn't read the whole backup.
 */
export interface Stamp {
  id: string;
  dirty: boolean;
}

export interface StampedDraft {
  draft: Draft;
  stamp: Stamp;
}

const KEY = 'draft';
export const STAMP_KEY = 'draft-stamp';

export function idbDraftStore(): DraftStore {
  const store = createStore('beans-editor', 'drafts');
  return {
    get: (key) => get(key, store),
    set: (key, value) => set(key, value, store),
    del: (key) => del(key, store),
    replaceDraft: (allow, next) =>
      store('readwrite', async (objects) => {
        const stored = await promisifyRequest<Stamp | undefined>(objects.get(STAMP_KEY));
        const allowed = allow(stored);
        if (allowed && next) {
          objects.put(next.draft, KEY);
          objects.put(next.stamp, STAMP_KEY);
        } else if (allowed) {
          objects.delete(KEY);
          objects.delete(STAMP_KEY);
        }
        await promisifyRequest(objects.transaction);
        return allowed;
      }),
  };
}

/** Converts older drafts forward. There's only one version so far. */
function migrate(raw: unknown): unknown {
  return raw;
}

export async function loadDraft(store: DraftStore): Promise<LoadedDraft> {
  const raw = await store.get(KEY);
  if (raw === undefined) return { status: 'none' };
  const result = v.safeParse(DraftSchema, migrate(raw));
  return result.success ? { status: 'ok', draft: result.output as Draft } : { status: 'invalid', raw };
}

/**
 * Work that failed the check is moved to its own key, so the next backup opened doesn't overwrite it: it stays
 * until the user discards it. A list, in case it happens again before then.
 */
const UNREADABLE_KEY = 'unreadable';

export async function loadUnreadable(store: DraftStore): Promise<unknown[]> {
  const kept = await store.get(UNREADABLE_KEY);
  return Array.isArray(kept) ? kept : [];
}

/** Sets the stored draft aside as unreadable and returns everything set aside so far. */
export async function setAsideDraft(store: DraftStore, raw: unknown): Promise<unknown[]> {
  const all = [...(await loadUnreadable(store)), raw];
  await store.set(UNREADABLE_KEY, all);
  await store.del(KEY);
  return all;
}

export async function clearUnreadable(store: DraftStore): Promise<void> {
  await store.del(UNREADABLE_KEY);
}

export async function loadStamp(store: DraftStore): Promise<Stamp | undefined> {
  return (await store.get(STAMP_KEY)) as Stamp | undefined;
}

/** Stores the draft if `allow` agrees with the stamp of the one it replaces. Resolves to its new stamp, or undefined. */
export async function saveDraft(
  store: DraftStore,
  draft: Omit<Draft, 'version'>,
  allow: (stored: Stamp | undefined) => boolean = () => true,
): Promise<string | undefined> {
  const id = crypto.randomUUID();
  const next = { draft: { version: DRAFT_VERSION, ...draft }, stamp: { id, dirty: draft.dirty } } as const;
  return (await store.replaceDraft(allow, next)) ? id : undefined;
}

export async function clearDraft(
  store: DraftStore,
  allow: (stored: Stamp | undefined) => boolean = () => true,
): Promise<void> {
  await store.replaceDraft(allow, null);
}
