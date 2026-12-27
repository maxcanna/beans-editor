import { describe, expect, it } from 'vitest';
import type { BackupData, BackupRecord } from '../formats/backup/backup';
import {
  applyBeanForm,
  beanForm,
  beanFormFromShared,
  emptyOrigin,
  filterBeans,
  sharedFromBeanForm,
  isoFromLocalDay,
  isoFromLocalNoon,
  localDay,
  newBean,
  dateWarnings,
  validateBean,
  type BeanForm,
  type BeanOrigin,
} from './beans';
import {
  clearDraft,
  DRAFT_VERSION,
  loadDraft,
  saveDraft,
  STAMP_KEY,
  type DraftStore,
  type Stamp,
} from './draft';
import { addRecord, brewsUsing, countBrews, deleteRecord, findRecord, replaceRecord } from './records';

const config = (uuid: string) => ({ uuid, unix_timestamp: 1_700_000_000 });
const bean = (uuid: string, extra: Record<string, unknown> = {}): BackupRecord => ({
  name: `Bean ${uuid}`,
  config: config(uuid),
  ...extra,
});

const backup = (): BackupData => ({
  BEANS: [bean('b1'), bean('b2')],
  MILL: [{ name: 'Grinder', config: config('m1') }],
  PREPARATION: [{ name: 'V60', config: config('p1') }],
  BREWS: [{ bean: 'b1', mill: 'm1', method_of_preparation: 'p1', config: config('r1') }],
  BARISTAMODE_BREWS: [{ bean: 'b1', config: config('r2') }],
  SETTINGS: [{ bean_rating: 5 }],
});

/** A draft store in memory, starting with the given keys. */
function memoryStore(initial: Record<string, unknown> = {}) {
  const values = new Map(Object.entries(initial));
  const store: DraftStore = {
    get: async (key) => structuredClone(values.get(key)),
    set: async (key, value) => void values.set(key, structuredClone(value)),
    del: async (key) => void values.delete(key),
    replaceDraft: async (allow, next) => {
      if (!allow(values.get(STAMP_KEY) as Stamp | undefined)) return false;
      if (next) {
        values.set('draft', structuredClone(next.draft));
        values.set(STAMP_KEY, next.stamp);
      } else {
        values.delete('draft');
        values.delete(STAMP_KEY);
      }
      return true;
    },
  };
  return { store, values };
}

describe('records', () => {
  it('counts the brews that use a record, barista brews included', () => {
    const data = backup();
    expect(brewsUsing(data, 'BEANS', 'b1')).toBe(2);
    expect(brewsUsing(data, 'MILL', 'm1')).toBe(1);
    expect(brewsUsing(data, 'PREPARATION', 'p1')).toBe(1);
    expect(brewsUsing(data, 'BEANS', 'b2')).toBe(0);
  });

  it('counts the brews of every record in one pass', () => {
    let reads = 0;
    const brew = (uuid: string, bean: string) => ({
      config: { uuid, unix_timestamp: 0 },
      get bean() {
        reads++;
        return bean;
      },
    });
    const data = { BREWS: Array.from({ length: 300 }, (_, i) => brew(`b${i}`, `bean${i % 100}`)) };
    const counts = countBrews(data, 'BEANS');
    for (let i = 0; i < 100; i++) expect(counts.get(`bean${i}`)).toBe(3);
    expect(reads).toBe(300);
  });

  it('blocks deleting a record that brews use, and deletes the others', () => {
    const data = backup();
    expect(deleteRecord(data, 'BEANS', 'b1')).toEqual({ ok: false, brews: 2 });
    const result = deleteRecord(data, 'BEANS', 'b2');
    expect(result.ok && result.data.BEANS?.map((b) => b.config.uuid)).toEqual(['b1']);
    expect(data.BEANS).toHaveLength(2);
  });

  it('adds and replaces without touching the input', () => {
    const data = backup();
    const added = addRecord(data, 'BEANS', bean('b3'));
    expect(added.BEANS).toHaveLength(3);
    const replaced = replaceRecord(added, 'BEANS', bean('b3', { name: 'Renamed' }));
    expect(findRecord(replaced, 'BEANS', 'b3')?.['name']).toBe('Renamed');
    expect(data.BEANS).toHaveLength(2);
    expect(replaced.SETTINGS).toBe(data.SETTINGS);
  });
});

describe('beans', () => {
  it('converts between stored timestamps and local days', () => {
    const iso = isoFromLocalDay('2025-04-30');
    expect(localDay(iso)).toBe('2025-04-30');
    expect(localDay('')).toBe('');
    expect(localDay('not a date')).toBe('');
    expect(isoFromLocalDay('')).toBe('');
  });

  it('keeps years before 100 instead of reading them as 19xx', () => {
    for (const day of ['0050-06-01', '0099-12-31', '1999-01-01']) {
      expect(localDay(isoFromLocalDay(day))).toBe(day);
      expect(localDay(isoFromLocalNoon(day))).toBe(day);
    }
  });

  it('puts a link’s dates at local noon, so another timezone keeps the same day', () => {
    const iso = isoFromLocalNoon('2025-04-30');
    expect(localDay(iso)).toBe('2025-04-30');
    expect(new Date(iso).getHours()).toBe(12);
    expect(isoFromLocalNoon('')).toBe('');
    const form = beanForm(newBean());
    form.name = 'Dated';
    form.roastingDate = '2025-04-30';
    expect(sharedFromBeanForm(form).roastingDate).toBe(iso);
  });

  it('carries the origin prices into a link and back', () => {
    const form = beanForm(newBean());
    form.name = 'Priced';
    form.bean_information = [{ ...emptyOrigin(), country: 'Kenya', purchasing_price: 12, fob_price: 7 }];
    const shared = sharedFromBeanForm(form);
    expect(shared.bean_information).toEqual([{ country: 'Kenya', purchasing_price: 12, fob_price: 7 }]);
    expect(beanFormFromShared(shared).bean_information[0]).toMatchObject({
      purchasing_price: 12,
      fob_price: 7,
    });
  });

  it('edits the roast level and carries it into a link and back', () => {
    const stored = bean('b1', { roast_range: 2 });
    const form = beanForm(stored);
    expect(form.roast_range).toBe(2);
    form.roast_range = 3.5;
    expect(applyBeanForm(stored, form)).toEqual({ ...stored, roast_range: 3.5 });
    expect(beanFormFromShared(sharedFromBeanForm(form)).roast_range).toBe(3.5);
    form.roast_range = null;
    expect(applyBeanForm(stored, form)).toEqual({ ...stored, roast_range: 0 });
    expect(sharedFromBeanForm(form).roast_range).toBeUndefined();
    // A backup from before the field existed doesn't gain it.
    const old = bean('b2');
    expect(applyBeanForm(old, beanForm(old))).toEqual(old);
  });

  it('writes an unchanged bean back exactly as it was', () => {
    const stored = bean('b1', {
      roastingDate: '2025-04-29T22:00:00.000Z',
      roast: 'CITY_ROAST',
      weight: 250,
      bean_information: [{ country: 'Kenya', percentage: 100, extra: 'kept' }],
      unknownFutureField: { a: 1 },
    });
    const out = applyBeanForm(stored, beanForm(stored));
    expect(JSON.stringify(out)).toBe(JSON.stringify(stored));
  });

  it('writes only changed fields and keeps extra keys on origins', () => {
    const stored = bean('b1', {
      weight: 250,
      bean_information: [{ country: 'Kenya', percentage: 100, extra: 'kept' }],
      unknownFutureField: true,
    });
    const form = beanForm(stored);
    form.roaster = 'Sample Roasters';
    form.weight = null;
    form.roastingDate = '2025-05-01';
    form.bean_information[0]!.region = 'Nyeri';
    form.bean_information.push({ ...emptyOrigin(), country: 'Peru', percentage: null });
    const out = applyBeanForm(stored, form) as Record<string, unknown>;
    expect(out).toMatchObject({
      roaster: 'Sample Roasters',
      weight: 0,
      roastingDate: isoFromLocalDay('2025-05-01'),
      unknownFutureField: true,
      bean_information: [
        { country: 'Kenya', region: 'Nyeri', percentage: 100, extra: 'kept' },
        { country: 'Peru', percentage: 0, purchasing_price: 0, fob_price: 0 },
      ],
    });
  });

  it('keeps extra keys with their own origin when another is removed', () => {
    const stored = bean('b', {
      bean_information: [
        { country: 'Kenya', extra: 'kenya' },
        { country: 'Peru', extra: 'peru' },
      ],
    });
    const form = beanForm(stored);
    form.bean_information = [form.bean_information[1]!, { ...emptyOrigin(), country: 'Brazil' }];
    const origins = applyBeanForm(stored, form)['bean_information'] as Record<string, unknown>[];
    expect(origins.map((o) => [o['country'], o['extra']])).toEqual([
      ['Peru', 'peru'],
      ['Brazil', undefined],
    ]);
    expect(origins[0]).not.toHaveProperty('stored');
  });

  it('creates beans like the app does', () => {
    const created = newBean(1_700_000_000_500);
    expect(created.config.unix_timestamp).toBe(1_700_000_000);
    expect(created.config.uuid).toMatch(/^[0-9a-f-]{36}$/);
    expect(beanForm(created)).toMatchObject({ name: '', beanMix: 'SINGLE_ORIGIN', weight: 0 });
  });

  it('turns a bean read from a product page into a new backup bean', () => {
    const form = beanFormFromShared({
      name: 'Colombia Motta',
      roaster: 'Guido',
      weight: 250,
      cost: 18.5,
      bean_roasting_type: 'FILTER',
      bean_information: [{ country: 'Colombia', processing: 'Washed' }],
    });
    const bean = applyBeanForm(newBean(1_700_000_000_500), form);
    expect(bean.config.unix_timestamp).toBe(1_700_000_000);
    expect(bean).toMatchObject({
      name: 'Colombia Motta',
      roaster: 'Guido',
      weight: 250,
      cost: 18.5,
      bean_roasting_type: 'FILTER',
      beanMix: 'SINGLE_ORIGIN',
      note: '',
      attachments: [],
    });
    expect(bean['bean_information']).toEqual([
      {
        ...emptyOrigin(),
        country: 'Colombia',
        processing: 'Washed',
        percentage: 0,
        purchasing_price: 0,
        fob_price: 0,
      },
    ]);
  });

  it('keeps dates and freezing details on a bean added to a backup', () => {
    const dates = {
      buyDate: '2026-09-20T00:00:00.000Z',
      roastingDate: '2026-09-15T00:00:00.000Z',
      bestDate: '2027-03-15T00:00:00.000Z',
      frozenDate: '2026-09-25T00:00:00.000Z',
      frozenStorageType: 'COFFEE_BAG',
      frozenNote: 'Top shelf',
    } as const;
    const add = (shared: Parameters<typeof beanFormFromShared>[0]) =>
      applyBeanForm(newBean(), beanFormFromShared(shared));
    const bean = add({ name: 'Frozen', ...dates });
    expect(bean).toMatchObject({
      ...dates,
      buyDate: isoFromLocalDay(localDay(dates.buyDate)),
      roastingDate: isoFromLocalDay(localDay(dates.roastingDate)),
      bestDate: isoFromLocalDay(localDay(dates.bestDate)),
      frozenDate: isoFromLocalDay(localDay(dates.frozenDate)),
      unfrozenDate: '',
    });
    expect(bean['frozenId']).toMatch(/^[0-9a-j]{6}$/);
    expect(add({ name: 'Fresh' })['frozenId']).toBe('');
  });

  it('edits the buy date, best before date and freezing details', () => {
    const stored = bean('b1', { buyDate: '2025-03-01T00:00:00.000Z', bestDate: '' });
    const form = beanForm(stored);
    expect(form.buyDate).toBe(localDay('2025-03-01T00:00:00.000Z'));
    form.buyDate = '2025-04-02';
    form.bestDate = '2026-01-31';
    form.frozenDate = '2025-05-01';
    form.frozenNote = 'Back shelf';
    const out = applyBeanForm(stored, form) as Record<string, unknown>;
    expect(out).toMatchObject({
      buyDate: isoFromLocalDay('2025-04-02'),
      bestDate: isoFromLocalDay('2026-01-31'),
      frozenDate: isoFromLocalDay('2025-05-01'),
      frozenNote: 'Back shelf',
    });
    expect(out['frozenId']).toMatch(/^[0-9a-j]{6}$/);
    form.buyDate = '';
    expect(applyBeanForm(stored, form)['buyDate' as never]).toBe('');
  });

  it('sends only what a link to Beanconqueror can carry', () => {
    const form = beanFormFromShared({
      name: ' Motta ',
      weight: 250,
      bean_information: [{ country: 'Colombia' }],
    });
    form.buyDate = '2026-09-20';
    form.bestDate = '2027-03-15';
    form.frozenDate = '2026-09-25';
    form.rating = 4;
    form.bean_information.push(emptyOrigin());
    expect(sharedFromBeanForm(form)).toEqual({
      name: 'Motta',
      beanMix: 'SINGLE_ORIGIN',
      weight: 250,
      bean_information: [{ country: 'Colombia' }],
    });
  });

  it('validates the form', () => {
    const form = beanForm(newBean());
    expect(validateBean(form)).toEqual({ name: 'required' });
    form.name = 'Ok';
    form.rating = 7;
    form.weight = -1;
    form.bean_information = [
      { ...emptyOrigin(), percentage: 60 },
      { ...emptyOrigin(), percentage: 60 },
    ];
    expect(validateBean(form)).toEqual({
      rating: 'range',
      weight: 'negative',
      bean_information: 'percentage',
    });
    expect(validateBean(form, 10).rating).toBeUndefined();
    for (const [level, error] of [
      [-1, 'range'],
      [5.5, 'range'],
      [5, undefined],
    ] as const) {
      expect(validateBean({ ...form, roast_range: level }).roast_range).toBe(error);
    }
  });

  it('warns about dates that contradict each other', () => {
    const warnings = (dates: Partial<BeanForm>) => dateWarnings({ ...beanForm(newBean()), ...dates });
    const [day1, day2, day3] = ['2026-09-01', '2026-09-02', '2026-09-03'] as const;
    expect(warnings({ roastingDate: day2, bestDate: day1, frozenDate: day1 })).toEqual({
      bestDate: 'before_roast',
      frozenDate: 'before_roast',
    });
    expect(warnings({ frozenDate: day2, unfrozenDate: day1 })).toEqual({ unfrozenDate: 'before_freeze' });
    expect(warnings({ unfrozenDate: day1 })).toEqual({ unfrozenDate: 'not_frozen' });
    expect(warnings({ roastingDate: day1, frozenDate: day2, unfrozenDate: day3, bestDate: day3 })).toEqual(
      {},
    );
    // The same day is fine, and so are a pre-order and dates with nothing to compare with.
    expect(warnings({ roastingDate: day1, frozenDate: day1, unfrozenDate: day1, bestDate: day1 })).toEqual(
      {},
    );
    expect(warnings({ roastingDate: day2, buyDate: day1 })).toEqual({});
    expect(warnings({ bestDate: day1, frozenDate: day1 })).toEqual({});
    expect(warnings({})).toEqual({});
  });

  it('checks the numbers of each origin, and amounts a link could not carry', () => {
    const errors = (origins: Partial<BeanOrigin>[], extra: Partial<BeanForm> = {}) =>
      validateBean({
        ...beanForm(bean('b')),
        ...extra,
        bean_information: origins.map((o) => ({ ...emptyOrigin(), ...o })),
      });
    // The sum is fine, but neither percentage is.
    expect(errors([{ percentage: 150 }, { percentage: -50 }])).toEqual({
      bean_information: 'origin_percentage',
    });
    expect(errors([{ fob_price: -3 }])).toEqual({ bean_information: 'origin_price' });
    expect(errors([{ purchasing_price: 5e9 }])).toEqual({ bean_information: 'origin_price' });
    expect(errors([{ percentage: 40, fob_price: 3 }, { percentage: 60 }])).toEqual({});
    expect(errors([], { cost: 1e17, weight: 1e17 })).toEqual({ cost: 'range', weight: 'range' });
  });
});

describe('draft', () => {
  it('saves, loads and clears the open backup', async () => {
    const { store } = memoryStore();
    expect(await loadDraft(store)).toEqual({ status: 'none' });
    const draft = {
      fileName: 'b.zip',
      savedAt: 1,
      dirty: true,
      data: backup(),
      otherFiles: { 'photo.jpg': new Uint8Array([1, 2]) },
    };
    await saveDraft(store, draft);
    expect(await loadDraft(store)).toEqual({ status: 'ok', draft: { version: DRAFT_VERSION, ...draft } });
    await clearDraft(store);
    expect(await loadDraft(store)).toEqual({ status: 'none' });
  });

  it('loads a draft stored before other files were kept', async () => {
    const { store, values } = memoryStore();
    const old = { version: DRAFT_VERSION, fileName: 'b.zip', savedAt: 1, dirty: true, data: backup() };
    values.set('draft', old);
    expect(await loadDraft(store)).toEqual({ status: 'ok', draft: { ...old, otherFiles: {} } });
  });

  it('hands back invalid drafts instead of dropping them', async () => {
    const { store, values } = memoryStore();
    const broken = {
      version: DRAFT_VERSION,
      fileName: 'b.zip',
      savedAt: 1,
      dirty: true,
      data: { BEANS: [{}] },
    };
    values.set('draft', broken);
    expect(await loadDraft(store)).toEqual({ status: 'invalid', raw: broken });
    values.set('draft', { version: 99 });
    expect((await loadDraft(store)).status).toBe('invalid');
  });
});

describe('filterBeans', () => {
  const beans = [
    bean('old', { roaster: 'North', config: { uuid: 'old', unix_timestamp: 1 } }),
    bean('new', {
      roaster: 'South',
      config: { uuid: 'new', unix_timestamp: 2 },
      bean_information: [{ country: 'Kenya' }],
    }),
    bean('gone', { finished: true, config: { uuid: 'gone', unix_timestamp: 3 } }),
  ];
  const ids = (list: BackupRecord[]) => list.map((b) => b.config.uuid);

  it('hides beans in the freezer unless asked', () => {
    const frozen = [
      bean('ice', { frozenDate: '2025-05-01T10:00:00.000Z', config: { uuid: 'ice', unix_timestamp: 3 } }),
      bean('thawed', {
        frozenDate: '2025-05-01T10:00:00.000Z',
        unfrozenDate: '2025-05-20T10:00:00.000Z',
        config: { uuid: 'thawed', unix_timestamp: 2 },
      }),
      bean('room', { config: { uuid: 'room', unix_timestamp: 1 } }),
    ];
    expect(ids(filterBeans(frozen, { query: '', showArchived: false }))).toEqual(['thawed', 'room']);
    expect(ids(filterBeans(frozen, { query: '', showArchived: false, showFrozen: true }))).toEqual([
      'ice',
      'thawed',
      'room',
    ]);
  });

  it('hides archived beans unless asked and sorts newest first', () => {
    expect(ids(filterBeans(beans, { query: '', showArchived: false }))).toEqual(['new', 'old']);
    expect(ids(filterBeans(beans, { query: '', showArchived: true }))).toEqual(['gone', 'new', 'old']);
  });

  it('limits beans to a buy date range, inclusive, leaving out beans without one', () => {
    const dated = [
      bean('mar', { buyDate: isoFromLocalDay('2025-03-10'), config: { uuid: 'mar', unix_timestamp: 1 } }),
      bean('apr', { buyDate: isoFromLocalDay('2025-04-10'), config: { uuid: 'apr', unix_timestamp: 2 } }),
      bean('none', { config: { uuid: 'none', unix_timestamp: 3 } }),
    ];
    const between = (from: string, to: string) =>
      ids(filterBeans(dated, { query: '', showArchived: false, from, to }));
    expect(between('', '')).toEqual(['none', 'apr', 'mar']);
    expect(between('2025-03-10', '2025-04-10')).toEqual(['apr', 'mar']);
    expect(between('2025-03-11', '')).toEqual(['apr']);
    expect(between('', '2025-03-31')).toEqual(['mar']);
    expect(between('2025-05-01', '')).toEqual([]);
  });

  it('limits beans to a roast date range the same way', () => {
    const dated = [
      bean('mar', { roastingDate: isoFromLocalDay('2025-03-10'), buyDate: isoFromLocalDay('2025-01-05') }),
      bean('apr', { roastingDate: isoFromLocalDay('2025-04-10'), buyDate: isoFromLocalDay('2025-01-06') }),
      bean('none'),
    ].map((b, i) => ({ ...b, config: { uuid: b.config.uuid, unix_timestamp: i } }));
    const roasted = (roastFrom: string, roastTo: string, from = '', to = '') =>
      ids(filterBeans(dated, { query: '', showArchived: false, roastFrom, roastTo, from, to }));
    expect(roasted('2025-03-10', '2025-03-10')).toEqual(['mar']);
    expect(roasted('2025-03-11', '')).toEqual(['apr']);
    expect(roasted('', '2025-05-01')).toEqual(['apr', 'mar']);
    // Both ranges have to hold.
    expect(roasted('2025-03-01', '2025-04-30', '2025-01-06', '')).toEqual(['apr']);
  });

  it('matches every word across name, roaster and origins', () => {
    expect(ids(filterBeans(beans, { query: 'south kenya', showArchived: false }))).toEqual(['new']);
    expect(ids(filterBeans(beans, { query: 'north kenya', showArchived: false }))).toEqual([]);
  });
});

describe('EditorSession', () => {
  it('stores every change right away and reports storage failures', async () => {
    const { EditorSession } = await import('./session.svelte');
    const written: unknown[] = [];
    let fail = false;
    const store: DraftStore = {
      get: async () => undefined,
      set: async () => undefined,
      del: async () => undefined,
      replaceDraft: async (_allow, next) => {
        if (fail) throw new Error('quota');
        written.push(structuredClone(next?.draft));
        return true;
      },
    };
    const session = new EditorSession(store);
    session.open('b.zip', backup());
    session.update((d) => replaceRecord(d, 'BEANS', bean('b2', { finished: true })));
    await session.flush();
    // Both changes were made before the first write ran, and the flush had nothing left to store.
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({ dirty: true, data: { BEANS: [{}, { finished: true }] } });
    expect(session.storageFailed).toBe(false);

    fail = true;
    session.update((d) => replaceRecord(d, 'BEANS', bean('b2', { finished: false })));
    await session.flush();
    expect(session.storageFailed).toBe(true);
  });

  it('shows unreadable work until it is gone from storage', async () => {
    const { EditorSession } = await import('./session.svelte');
    const { store, values } = memoryStore();
    values.set('draft', { version: 99 });
    let removed = () => {};
    const session = new EditorSession({
      ...store,
      del: (key) => (key === 'unreadable' ? new Promise((resolve) => (removed = resolve)) : store.del(key)),
    });
    await session.restore();
    const discarding = session.discardUnreadable();
    await new Promise((resolve) => setTimeout(resolve));
    expect(session.unreadable).toHaveLength(1);
    removed();
    await discarding;
    expect(session.unreadable).toHaveLength(0);
  });

  it('starts without a draft when storage can not be read, and says so', async () => {
    const { EditorSession } = await import('./session.svelte');
    const broken: DraftStore = {
      get: async () => {
        throw new DOMException('denied', 'SecurityError');
      },
      set: async () => undefined,
      del: async () => undefined,
      replaceDraft: async () => true,
    };
    const session = new EditorSession(broken);
    expect(await session.restore()).toEqual({ status: 'none' });
    expect(session.storageFailed).toBe(true);
    expect(session.data).toBeNull();
  });

  it('sets work that fails the check aside, apart from the backup opened next', async () => {
    const { EditorSession } = await import('./session.svelte');
    const broken = { version: 1, data: { BEANS: 'broken' } };
    const { store, values } = memoryStore({ draft: broken });
    const session = new EditorSession(store);
    expect((await session.restore()).status).toBe('invalid');
    session.open('b.zip', backup());
    await session.flush();
    expect(session.unreadable).toEqual([broken]);

    // Still there on the next visit, next to the backup that's open.
    const next = new EditorSession(store);
    expect((await next.restore()).status).toBe('ok');
    expect(next.unreadable).toEqual([broken]);
    await next.discardUnreadable();
    expect(next.unreadable).toEqual([]);
    expect(next.data).not.toBeNull();
    expect([...values.keys()]).toEqual(['draft', STAMP_KEY]);
  });

  describe('with another tab on the same draft', () => {
    /** Two sessions on one store: `stale` restored the draft before `editing` changed it. */
    async function twoTabs() {
      const { EditorSession } = await import('./session.svelte');
      const { store, values } = memoryStore();
      const stale = new EditorSession(store);
      stale.open('b.zip', backup());
      await stale.flush();
      const editing = new EditorSession(store);
      await editing.restore();
      editing.update((d) => deleteRecordOrFail(d, 'b2'));
      await editing.flush();
      const storedBeans = () => (values.get('draft') as { data: BackupData } | undefined)?.data.BEANS?.length;
      expect(storedBeans()).toBe(1);
      return { stale, editing, storedBeans };
    }
    const deleteRecordOrFail = (data: BackupData, uuid: string) => {
      const result = deleteRecord(data, 'BEANS', uuid);
      if (!result.ok) throw new Error('in use');
      return result.data;
    };

    it('does not write a tab that changed nothing over the other one', async () => {
      const { stale, storedBeans } = await twoTabs();
      await stale.flush();
      expect(storedBeans()).toBe(1);
      expect(stale.conflict).toBe(false);
    });

    it('raises a conflict instead of overwriting, and keeps whichever version is chosen', async () => {
      const { stale, editing, storedBeans } = await twoTabs();
      stale.update((d) => addRecord(d, 'BEANS', bean('b3')));
      await stale.flush();
      expect(stale.conflict).toBe(true);
      expect(storedBeans()).toBe(1);

      await stale.keepOpen();
      expect(stale.conflict).toBe(false);
      expect(storedBeans()).toBe(3);

      await editing.checkStored();
      expect(editing.conflict).toBe(true);
      await editing.useStored();
      expect(editing.conflict).toBe(false);
      expect(editing.data?.BEANS).toHaveLength(3);
      expect(editing.dirty).toBe(true);
    });

    it('leaves the other tab’s draft alone when closing', async () => {
      const { stale, editing, storedBeans } = await twoTabs();
      await stale.close();
      expect(storedBeans()).toBe(1);
      await editing.close();
      expect(storedBeans()).toBeUndefined();
    });

    it('does not open a file over work the other tab never downloaded', async () => {
      const { stale, editing, storedBeans } = await twoTabs();
      stale.open('c.zip', { BEANS: [] });
      await stale.flush();
      expect(stale.conflict).toBe(true);
      expect(storedBeans()).toBe(1);

      editing.markSaved();
      await editing.flush();
      stale.open('c.zip', { BEANS: [] });
      await stale.flush();
      expect(stale.conflict).toBe(false);
      expect(storedBeans()).toBe(0);
    });

    it('stores a backup that is still open again after the other tab cleared the draft', async () => {
      const { stale, editing, storedBeans } = await twoTabs();
      await editing.close();
      expect(storedBeans()).toBeUndefined();
      await stale.checkStored();
      expect(stale.conflict).toBe(false);
      expect(storedBeans()).toBe(2);
    });
  });
});
