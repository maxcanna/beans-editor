import type { BackupRecord } from '../formats/backup/schema';
import type { SharedBean } from '../beanlink/bean-link';
import { ORIGIN_TEXT } from '../beanlink/origin';
import type { Blend, FreezingStorage, RoastingType, Roast } from '../formats/backup/enums';
import { ROASTING_TYPES } from '../formats/backup/enums';
import { newConfig } from './records';
import { sortRecords, type Sort } from './sort';

/**
 * The bean fields the editor shows, under Beanconqueror's own names
 * (src/classes/bean/bean.ts). Everything else on the record is kept as is.
 */
export interface BeanOrigin {
  country: string;
  region: string;
  farm: string;
  farmer: string;
  elevation: string;
  variety: string;
  processing: string;
  harvest_time: string;
  certification: string;
  percentage: number | null;
  purchasing_price: number | null;
  fob_price: number | null;
  /** Which of the bean's stored origins this one is, so its extra keys stay with it; unset on a new one. */
  stored?: number;
}

export interface BeanForm {
  name: string;
  roaster: string;
  /** Dates are local days, `YYYY-MM-DD`, or empty. */
  buyDate: string;
  roastingDate: string;
  bestDate: string;
  frozenDate: string;
  unfrozenDate: string;
  frozenStorageType: FreezingStorage;
  frozenNote: string;
  bean_roasting_type: RoastingType;
  roast: Roast;
  roast_custom: string;
  /** The app's second "Degree of Roast", a scale from 0 (not set) to MAX_ROAST_RANGE in half steps. */
  roast_range: number | null;
  beanMix: Blend;
  weight: number | null;
  cost: number | null;
  aromatics: string;
  cupping_points: string;
  decaffeinated: boolean;
  url: string;
  ean_article_number: string;
  note: string;
  rating: number | null;
  finished: boolean;
  bean_information: BeanOrigin[];
}

/** The form fields that hold a local day but are stored as an ISO timestamp. */
const DATE_KEYS = ['buyDate', 'roastingDate', 'bestDate', 'frozenDate', 'unfrozenDate'] as const;

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** The app stores dates as ISO timestamps; the form shows the local calendar day. */
export function localDay(iso: unknown): string {
  if (typeof iso !== 'string' || iso === '') return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A local `YYYY-MM-DD` day at the given hour. `setFullYear`, not `new Date(y, …)`, which reads years 0 to 99 as 19xx. */
function localDate(day: string, hour: number): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return undefined;
  const date = new Date(0);
  date.setFullYear(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  date.setHours(hour, 0, 0, 0);
  return date;
}

/** Local midnight of a `YYYY-MM-DD` day as an ISO timestamp, like the app's date pickers. */
export function isoFromLocalDay(day: string): string {
  return localDate(day, 0)?.toISOString() ?? '';
}

/**
 * Local noon of a `YYYY-MM-DD` day as an ISO timestamp. A link's dates are read on the phone, which
 * may be in another timezone than this browser; noon keeps the same calendar day up to 11 hours apart.
 */
export function isoFromLocalNoon(day: string): string {
  return localDate(day, 12)?.toISOString() ?? '';
}

export const emptyOrigin = (): BeanOrigin => ({
  country: '',
  region: '',
  farm: '',
  farmer: '',
  elevation: '',
  variety: '',
  processing: '',
  harvest_time: '',
  certification: '',
  percentage: null,
  purchasing_price: null,
  fob_price: null,
});

export function beanForm(bean: BackupRecord): BeanForm {
  const b = bean as Record<string, unknown>;
  const origins = Array.isArray(b['bean_information'])
    ? (b['bean_information'] as Record<string, unknown>[])
    : [];
  return {
    name: text(b['name']),
    roaster: text(b['roaster']),
    buyDate: localDay(b['buyDate']),
    roastingDate: localDay(b['roastingDate']),
    bestDate: localDay(b['bestDate']),
    frozenDate: localDay(b['frozenDate']),
    unfrozenDate: localDay(b['unfrozenDate']),
    frozenStorageType: (text(b['frozenStorageType']) || 'UNKNOWN') as FreezingStorage,
    frozenNote: text(b['frozenNote']),
    bean_roasting_type: (text(b['bean_roasting_type']) || 'UNKNOWN') as RoastingType,
    roast: (text(b['roast']) || 'UNKNOWN') as Roast,
    roast_custom: text(b['roast_custom']),
    roast_range: num(b['roast_range']),
    beanMix: (text(b['beanMix']) || 'UNKNOWN') as Blend,
    weight: num(b['weight']),
    cost: num(b['cost']),
    aromatics: text(b['aromatics']),
    cupping_points: text(b['cupping_points']),
    decaffeinated: b['decaffeinated'] === true,
    url: text(b['url']),
    ean_article_number: text(b['ean_article_number']),
    note: text(b['note']),
    rating: num(b['rating']),
    finished: b['finished'] === true,
    bean_information: origins.map((o, stored) => ({
      stored,
      ...Object.fromEntries(ORIGIN_TEXT.map((k) => [k, text(o[k])])),
      percentage: num(o['percentage']),
      purchasing_price: num(o['purchasing_price']),
      fob_price: num(o['fob_price']),
    })) as BeanOrigin[],
  };
}

/**
 * Writes form values onto a bean record, touching only the fields that
 * changed. Everything else, including extra keys on each origin, stays as
 * stored, so an unchanged bean is written back exactly as it was read.
 */
export function applyBeanForm(bean: BackupRecord, form: BeanForm): BackupRecord {
  const before = beanForm(bean);
  const out: Record<string, unknown> = { ...bean };
  for (const key of Object.keys(form) as (keyof BeanForm)[]) {
    if (key === 'bean_information' || form[key] === before[key]) continue;
    const value = form[key];
    if ((DATE_KEYS as readonly string[]).includes(key)) out[key] = isoFromLocalDay(value as string);
    else out[key] = value ?? 0; // The app stores 0 for empty numbers.
  }
  // The app gives every frozen bean a short id (uiBeanHelper.generateFrozenId).
  if (form.frozenDate && form.frozenDate !== before.frozenDate && !text(out['frozenId'])) {
    out['frozenId'] = Math.random().toString(20).slice(2, 8);
  }
  if (JSON.stringify(form.bean_information) !== JSON.stringify(before.bean_information)) {
    const b = bean as Record<string, unknown>;
    const old = Array.isArray(b['bean_information'])
      ? (b['bean_information'] as Record<string, unknown>[])
      : [];
    out['bean_information'] = form.bean_information.map(({ stored, ...origin }) => ({
      ...(stored === undefined ? {} : old[stored]),
      ...origin,
      // The app stores 0 for empty numbers (IBeanInformation).
      percentage: origin.percentage ?? 0,
      purchasing_price: origin.purchasing_price ?? 0,
      fob_price: origin.fob_price ?? 0,
    }));
  }
  return out as BackupRecord;
}

/** A bean as `new Bean()` creates it (src/classes/bean/bean.ts), with fresh ids. */
export function newBean(now = Date.now()): BackupRecord {
  return {
    name: '',
    buyDate: '',
    roastingDate: '',
    note: '',
    roaster: '',
    config: newConfig(now),
    roast: 'UNKNOWN',
    roast_range: 0,
    roast_custom: '',
    beanMix: 'SINGLE_ORIGIN',
    aromatics: '',
    weight: 0,
    finished: false,
    cost: 0,
    attachments: [],
    decaffeinated: false,
    cupping_points: '',
    bean_roasting_type: 'UNKNOWN',
    bean_information: [],
    url: '',
    ean_article_number: '',
    bean_roast_information: {},
    rating: 0,
    qr_code: '',
    internal_share_code: '',
    favourite: false,
    shared: false,
    cupping: {
      body: 0,
      brightness: 0,
      clean_cup: 0,
      complexity: 0,
      cuppers_correction: 0,
      dry_fragrance: 0,
      finish: 0,
      flavor: 0,
      sweetness: 0,
      uniformity: 0,
      wet_aroma: 0,
      notes: '',
    },
    cupped_flavor: { predefined_flavors: {}, custom_flavors: [] },
    frozenDate: '',
    unfrozenDate: '',
    frozenId: '',
    frozenGroupId: '',
    frozenStorageType: 'UNKNOWN',
    frozenNote: '',
    bestDate: '',
    openDate: '',
    co2e_kg: 0,
  };
}

export type BeanErrors = Partial<
  Record<
    keyof BeanForm,
    'required' | 'negative' | 'range' | 'percentage' | 'origin_percentage' | 'origin_price'
  >
>;

/** The end of the app's roast level slider (bean-general-information.component.html). */
export const MAX_ROAST_RANGE = 5;

/** Far above any real amount, and small enough for the whole-number fields of a link (uint32). */
const MAX_AMOUNT = 1_000_000_000;

export const isPercentage = (value: number | null) => value === null || (value >= 0 && value <= 100);
export const isAmount = (value: number | null) => value === null || (value >= 0 && value <= MAX_AMOUNT);

/** Problems that stop a bean form from saving. `maxRating` is the backup's SETTINGS.bean_rating (default 5). */
export function validateBean(form: BeanForm, maxRating = 5): BeanErrors {
  const errors: BeanErrors = {};
  if (form.name.trim() === '') errors.name = 'required';
  for (const key of ['weight', 'cost'] as const) {
    const value = form[key];
    if (!isAmount(value)) errors[key] = (value ?? 0) < 0 ? 'negative' : 'range';
  }
  if (form.rating !== null && (form.rating < 0 || form.rating > maxRating)) errors.rating = 'range';
  if (form.roast_range !== null && (form.roast_range < 0 || form.roast_range > MAX_ROAST_RANGE)) {
    errors.roast_range = 'range';
  }
  const total = form.bean_information.reduce((sum, o) => sum + (o.percentage ?? 0), 0);
  if (form.bean_information.some((o) => !isPercentage(o.percentage))) {
    errors.bean_information = 'origin_percentage';
  } else if (total > 100) errors.bean_information = 'percentage';
  else if (form.bean_information.some((o) => !isAmount(o.purchasing_price) || !isAmount(o.fob_price))) {
    errors.bean_information = 'origin_price';
  }
  return errors;
}

export type BeanWarnings = Partial<
  Record<'bestDate' | 'frozenDate' | 'unfrozenDate', 'before_roast' | 'before_freeze' | 'not_frozen'>
>;

/**
 * Dates that contradict each other. They don't stop a bean from saving, since a backup may already
 * hold them. Buying before the roast date is fine: that's a pre-order.
 */
export function dateWarnings(form: BeanForm): BeanWarnings {
  const { roastingDate, bestDate, frozenDate, unfrozenDate } = form;
  const warnings: BeanWarnings = {};
  if (bestDate && bestDate < roastingDate) warnings.bestDate = 'before_roast';
  if (frozenDate && frozenDate < roastingDate) warnings.frozenDate = 'before_roast';
  if (unfrozenDate && !frozenDate) warnings.unfrozenDate = 'not_frozen';
  else if (unfrozenDate && unfrozenDate < frozenDate) warnings.unfrozenDate = 'before_freeze';
  return warnings;
}

export interface BeanFilter {
  query: string;
  showArchived: boolean;
  /** Include beans that are in the freezer right now (frozen and not yet unfrozen); they're hidden otherwise. */
  showFrozen?: boolean;
  /** Buy date range as local days, inclusive; beans without a buy date never match a limit. */
  from?: string;
  to?: string;
  /** The same for the roast date. */
  roastFrom?: string;
  roastTo?: string;
}

/** Whether a local day (empty when unset) falls outside an inclusive range; a missing day is outside any limit. */
function outsideRange(day: string, from?: string, to?: string): boolean {
  if (!from && !to) return false;
  return !day || (!!from && day < from) || (!!to && day > to);
}

/** Whether a bean is in the freezer: it has a frozen date and no unfrozen date after it. */
export function isFrozen(bean: BackupRecord): boolean {
  const b = bean as Record<string, unknown>;
  return localDay(b['frozenDate']) !== '' && localDay(b['unfrozenDate']) === '';
}

/** Beans matching a search over name, roaster, origins and notes, newest first like the app. */
export function filterBeans(beans: readonly BackupRecord[], filter: BeanFilter): BackupRecord[] {
  const words = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
  return beans
    .filter((bean) => {
      const b = bean as Record<string, unknown>;
      if (!filter.showArchived && b['finished'] === true) return false;
      if (!filter.showFrozen && isFrozen(bean)) return false;
      if (outsideRange(localDay(b['buyDate']), filter.from, filter.to)) return false;
      if (outsideRange(localDay(b['roastingDate']), filter.roastFrom, filter.roastTo)) return false;
      if (words.length === 0) return true;
      const origins = Array.isArray(b['bean_information'])
        ? (b['bean_information'] as Record<string, unknown>[])
        : [];
      const haystack = [b['name'], b['roaster'], b['aromatics'], b['note'], ...origins.flatMap(Object.values)]
        .filter((x) => typeof x === 'string')
        .join(' ')
        .toLowerCase();
      return words.every((w) => haystack.includes(w));
    })
    .sort((a, b) => b.config.unix_timestamp - a.config.unix_timestamp);
}

/** The review form for what a product page gave: the same fields as the bean dialog, nothing set that the page didn't say. */
export function beanFormFromShared(shared: SharedBean): BeanForm {
  const base = beanForm(newBean());
  return {
    ...base,
    name: shared.name,
    roaster: shared.roaster ?? '',
    buyDate: localDay(shared.buyDate),
    roastingDate: localDay(shared.roastingDate),
    bestDate: localDay(shared.bestDate),
    frozenDate: localDay(shared.frozenDate),
    unfrozenDate: localDay(shared.unfrozenDate),
    frozenStorageType: shared.frozenStorageType ?? 'UNKNOWN',
    frozenNote: shared.frozenNote ?? '',
    bean_roasting_type: shared.bean_roasting_type ?? 'UNKNOWN',
    roast: shared.roast ?? 'UNKNOWN',
    roast_custom: shared.roast_custom ?? '',
    roast_range: shared.roast_range ?? null,
    beanMix: shared.beanMix ?? base.beanMix,
    weight: shared.weight ?? null,
    cost: shared.cost ?? null,
    aromatics: shared.aromatics ?? '',
    cupping_points: shared.cupping_points ?? '',
    decaffeinated: shared.decaffeinated ?? false,
    url: shared.url ?? '',
    ean_article_number: shared.ean_article_number ?? '',
    note: shared.note ?? '',
    bean_information: (shared.bean_information ?? []).map((o) => ({
      ...Object.fromEntries(ORIGIN_TEXT.map((k) => [k, o[k] ?? ''])),
      percentage: o.percentage ?? null,
      purchasing_price: o.purchasing_price ?? null,
      fob_price: o.fob_price ?? null,
    })) as BeanOrigin[],
  };
}

/**
 * What a link to Beanconqueror's Add Bean screen can carry from the form. The
 * buy date, best before date, freezing details and rating aren't in BeanProto,
 * so the app would drop them (see SharedBean).
 */
export function sharedFromBeanForm(form: BeanForm): SharedBean {
  const str = (value: string) => value.trim() || undefined;
  const origins = form.bean_information
    .map((o) => ({
      ...Object.fromEntries(ORIGIN_TEXT.map((k) => [k, o[k].trim()]).filter(([, v]) => v)),
      ...(o.percentage ? { percentage: o.percentage } : {}),
      ...(o.purchasing_price ? { purchasing_price: o.purchasing_price } : {}),
      ...(o.fob_price ? { fob_price: o.fob_price } : {}),
    }))
    .filter((o) => Object.keys(o).length > 0);
  return {
    name: form.name.trim(),
    roaster: str(form.roaster),
    roastingDate: isoFromLocalNoon(form.roastingDate) || undefined,
    bean_roasting_type: form.bean_roasting_type === 'UNKNOWN' ? undefined : form.bean_roasting_type,
    roast: form.roast === 'UNKNOWN' ? undefined : form.roast,
    roast_custom: form.roast === 'CUSTOM_ROAST' ? str(form.roast_custom) : undefined,
    roast_range: form.roast_range || undefined,
    beanMix: form.beanMix === 'UNKNOWN' ? undefined : form.beanMix,
    weight: form.weight || undefined,
    cost: form.cost || undefined,
    aromatics: str(form.aromatics),
    cupping_points: str(form.cupping_points),
    decaffeinated: form.decaffeinated || undefined,
    url: str(form.url),
    ean_article_number: str(form.ean_article_number),
    note: str(form.note),
    bean_information: origins.length > 0 ? origins : undefined,
  };
}

export type BeanSortKey =
  'name' | 'roaster' | 'roastingDate' | 'buyDate' | 'bean_roasting_type' | 'weight' | 'rating';

const ROASTING_TYPE_ORDER = Object.keys(ROASTING_TYPES);

function beanSortValue(bean: BackupRecord, key: BeanSortKey): string | number | null {
  const value = (bean as Record<string, unknown>)[key];
  switch (key) {
    case 'name':
    case 'roaster':
      return typeof value === 'string' && value.trim() ? value : null;
    case 'roastingDate':
    case 'buyDate': {
      const time = typeof value === 'string' ? Date.parse(value) : NaN;
      return Number.isNaN(time) ? null : time;
    }
    case 'bean_roasting_type': {
      // In the order the app lists them (filter, espresso, omni), not alphabetically; unknown sorts last.
      const index = typeof value === 'string' ? ROASTING_TYPE_ORDER.indexOf(value) : -1;
      return index >= 0 && value !== 'UNKNOWN' ? index : null;
    }
    case 'weight':
    case 'rating':
      return typeof value === 'number' && value > 0 ? value : null;
  }
}

/** Beans ordered by a table column; without a sort they stay as they are. */
export function sortBeans(beans: readonly BackupRecord[], sort: Sort<BeanSortKey> | null): BackupRecord[] {
  return sortRecords(beans, sort, beanSortValue);
}
