import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import * as v from 'valibot';
import {
  COLLECTIONS,
  RecordSchema,
  type BackupData,
  type BackupRecord,
  type CollectionKey,
  type OtherFiles,
} from './schema';

/**
 * Beanconqueror's backup zip, mirroring the app's own writer and reader
 * (src/services/uiExportImportHelper.ts in graphefruit/Beanconqueror):
 * `Beanconqueror.json` holds every storage key; large collections are split
 * into chunks, the first chunk stays in the main file and the rest go to
 * `Beanconqueror_<Name>_<n>.json` starting at n = 1.
 */
export const MAIN_FILE = 'Beanconqueror.json';

export const CHUNKING = [
  { key: 'BREWS', fileName: 'Brews', size: 500 },
  { key: 'BEANS', fileName: 'Beans', size: 500 },
  { key: 'BARISTAMODE_BREWS', fileName: 'Baristamode', size: 250 },
] as const;

export { COLLECTIONS, type BackupData, type BackupRecord, type CollectionKey };

/**
 * What is wrong with a file. `not-backup`: it isn't a Beanconqueror backup at all. `too-large`: it's too big to open. The others are backups that are
 * damaged at `where`, a file in the zip or a field in one (`BEANS.0.config.uuid`).
 */
export type BackupProblem = 'not-backup' | 'too-large' | 'bad-file' | 'missing-list' | 'bad-record';

export class BackupError extends Error {
  override name = 'BackupError';
  constructor(
    readonly problem: BackupProblem,
    readonly where: string,
  ) {
    super(`${problem}: ${where}`);
  }
}

/**
 * The most a zip may hold once unpacked. Ten thousand brews are a few MB; without a limit, a few KB made to unpack
 * into gigabytes would use up the tab's memory.
 */
const MAX_UNZIPPED = 500 * 1024 * 1024;

const chunkFileName = (fileName: string, index: number) => `Beanconqueror_${fileName}_${index}.json`;

function parseJson(bytes: Uint8Array, file: string): unknown {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    throw new BackupError('bad-file', file);
  }
}

/** A file this app reads and writes itself. */
const isOwnFile = (name: string) =>
  name === MAIN_FILE ||
  CHUNKING.some(({ fileName }) => new RegExp(`^Beanconqueror_${fileName}_[1-9]\\d*\\.json$`).test(name));

/** Files in the zip that this app doesn't know, kept so they are in the next download too. */
function otherFiles(files: Record<string, Uint8Array>): OtherFiles {
  return Object.fromEntries(
    Object.entries(files).filter(([name]) => !isOwnFile(name) && !name.endsWith('/')),
  );
}

/** The numbers of a collection's chunk files in the zip, in order. */
function chunkNumbers(files: Record<string, Uint8Array>, fileName: string): number[] {
  const pattern = new RegExp(`^Beanconqueror_${fileName}_([1-9]\\d*)\\.json$`);
  return Object.keys(files)
    .flatMap((name) => pattern.exec(name)?.[1] ?? [])
    .map(Number)
    .sort((a, b) => a - b);
}

export interface ReadBackup {
  data: BackupData;
  otherFiles: OtherFiles;
  /** Files that should be in the zip, going by the numbers of the others, but aren't: their records are lost. */
  missing: string[];
}

export function readBackup(bytes: Uint8Array): ReadBackup {
  let files: Record<string, Uint8Array>;
  try {
    let total = 0;
    files = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        total += originalSize;
        if (total > MAX_UNZIPPED) throw new BackupError('too-large', name);
        return true;
      },
    });
  } catch (error) {
    if (error instanceof BackupError) throw error;
    throw new BackupError('not-backup', 'zip');
  }
  const main = files[MAIN_FILE];
  if (!main) throw new BackupError('not-backup', MAIN_FILE);

  const data = parseJson(main, MAIN_FILE);
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new BackupError('bad-file', MAIN_FILE);
  }
  const backup = data as BackupData;
  const missing: string[] = [];

  for (const { key, fileName } of CHUNKING) {
    let expected = 1;
    for (const i of chunkNumbers(files, fileName)) {
      // The app itself stops at a gap; what comes after it is still worth keeping.
      if (i > expected) missing.push(chunkFileName(fileName, expected));
      expected = i + 1;
      const name = chunkFileName(fileName, i);
      const chunk = files[name];
      if (!chunk) continue;
      const items = parseJson(chunk, name);
      if (!Array.isArray(items)) throw new BackupError('bad-file', name);
      const target = backup[key];
      if (!Array.isArray(target)) throw new BackupError('missing-list', key);
      target.push(...(items as BackupRecord[]));
    }
  }

  for (const key of COLLECTIONS) {
    const value = backup[key];
    if (value === undefined) continue;
    const result = v.safeParse(v.array(RecordSchema), value);
    if (!result.success) {
      const path = v.getDotPath(result.issues[0]);
      throw new BackupError('bad-record', path ? `${key}.${path}` : key);
    }
  }
  return { data: backup, otherFiles: otherFiles(files), missing };
}

/** Writes a zip the app's Settings › Import restores, chunked exactly like the app does. */
export function writeBackup(data: BackupData, otherFiles: OtherFiles = {}): Uint8Array {
  const main: Record<string, unknown> = { ...data };
  const files: Zippable = { ...otherFiles };
  const chunks: [string, unknown[]][] = [];

  for (const { key, fileName, size } of CHUNKING) {
    const list = data[key];
    if (!Array.isArray(list) || list.length === 0) continue;
    main[key] = list.slice(0, size);
    for (let start = size, i = 1; start < list.length; start += size, i++) {
      chunks.push([chunkFileName(fileName, i), list.slice(start, start + size)]);
    }
  }

  files[MAIN_FILE] = strToU8(JSON.stringify(main));
  for (const [name, items] of chunks) files[name] = strToU8(JSON.stringify(items));
  return zipSync(files, { level: 6 });
}
