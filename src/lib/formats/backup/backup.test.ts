import { randomBytes } from 'node:crypto';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readBackup, writeBackup, type BackupRecord } from './backup';

const record = (i: number, extra: Record<string, unknown> = {}): BackupRecord => ({
  name: `r${i}`,
  config: { uuid: `uuid-${i}`, unix_timestamp: 1_700_000_000 + i },
  ...extra,
});
const many = (n: number) => Array.from({ length: n }, (_, i) => record(i));

describe('writeBackup', () => {
  it('chunks like the app: first chunk in the main file, the rest in numbered files', () => {
    const files = unzipSync(writeBackup({ BREWS: many(1234), BEANS: many(3), VERSION: [{ x: 1 }] }));
    expect(Object.keys(files).sort()).toEqual([
      'Beanconqueror.json',
      'Beanconqueror_Brews_1.json',
      'Beanconqueror_Brews_2.json',
    ]);
    const main = JSON.parse(strFromU8(files['Beanconqueror.json']!));
    expect(main.BREWS).toHaveLength(500);
    expect(main.BEANS).toHaveLength(3);
    expect(JSON.parse(strFromU8(files['Beanconqueror_Brews_2.json']!))).toHaveLength(234);
  });

  it('keeps key order and unknown keys', () => {
    const data = {
      VERSION: [{ a: 1 }],
      FUTURE_THING: { deep: [1, 2] },
      BEANS: [record(1, { newField: 'x' })],
    };
    const main = strFromU8(unzipSync(writeBackup(data))['Beanconqueror.json']!);
    expect(main).toBe(JSON.stringify(data));
  });

  it('does not mutate its input', () => {
    const data = { BREWS: many(600) };
    writeBackup(data);
    expect(data.BREWS).toHaveLength(600);
  });
});

describe('readBackup', () => {
  it('round-trips a chunked backup', () => {
    const data = {
      BEANS: many(1001),
      BREWS: many(501),
      BARISTAMODE_BREWS: many(251),
      SETTINGS: [{ language: 'en' }],
    };
    expect(readBackup(writeBackup(data))).toEqual({ data, otherFiles: {}, missing: [] });
  });

  it('keeps files it does not know, apart from its own', () => {
    const main = strToU8(JSON.stringify({ BREWS: [record(0)] }));
    const future = strToU8('[1]');
    const { data, otherFiles } = readBackup(
      zipSync({
        'Beanconqueror.json': main,
        'Beanconqueror_Water_1.json': future,
        'photos/': new Uint8Array(),
        'photos/bag.jpg': future,
        'Beanconqueror_Brews_7.json': strToU8('[]'),
      }),
    );
    const written = unzipSync(writeBackup(data, otherFiles));
    expect(Object.keys(written).sort()).toEqual([
      'Beanconqueror.json',
      'Beanconqueror_Water_1.json',
      'photos/bag.jpg',
    ]);
    expect(written['photos/bag.jpg']).toEqual(future);
  });

  it('merges chunks in index order, and says which are missing', () => {
    const bytes = zipSync({
      'Beanconqueror.json': strToU8(JSON.stringify({ BREWS: [record(0)] })),
      'Beanconqueror_Brews_10.json': strToU8(JSON.stringify([record(10)])),
      'Beanconqueror_Brews_1.json': strToU8(JSON.stringify([record(1)])),
      'Beanconqueror_Brews_9.json': strToU8(JSON.stringify([record(9)])),
    });
    const { data, missing } = readBackup(bytes);
    expect(data.BREWS?.map((b) => b.config.uuid)).toEqual(['uuid-0', 'uuid-1', 'uuid-9', 'uuid-10']);
    expect(missing).toEqual(['Beanconqueror_Brews_2.json']);
  });

  it('refuses a zip that would unpack into more than fits in memory', () => {
    // Deflate packs about a thousand to one at most: enough bytes for the size claimed below to be possible.
    const bytes = zipSync({ 'Beanconqueror.json': new Uint8Array(randomBytes(700_000)) });
    // The unpacked size in the zip's directory, 24 bytes into the entry ("PK", 1, 2).
    const entry = bytes.findLastIndex(
      (byte, i) => byte === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 1 && bytes[i + 3] === 2,
    );
    new DataView(bytes.buffer, bytes.byteOffset).setUint32(entry + 24, 600 * 1024 * 1024, true);
    expect(() => readBackup(bytes)).toThrow(expect.objectContaining({ problem: 'too-large' }));
  });

  it.each([
    ['not a zip', strToU8('hello'), 'not-backup', 'zip'],
    ['no main file', zipSync({ 'x.json': strToU8('{}') }), 'not-backup', 'Beanconqueror.json'],
    ['broken JSON', zipSync({ 'Beanconqueror.json': strToU8('{') }), 'bad-file', 'Beanconqueror.json'],
    ['main is a list', zipSync({ 'Beanconqueror.json': strToU8('[]') }), 'bad-file', 'Beanconqueror.json'],
    [
      'record without uuid',
      zipSync({
        'Beanconqueror.json': strToU8(JSON.stringify({ BEANS: [{ config: { unix_timestamp: 1 } }] })),
      }),
      'bad-record',
      'BEANS.0.config.uuid',
    ],
    [
      'orphan chunk',
      zipSync({
        'Beanconqueror.json': strToU8('{}'),
        'Beanconqueror_Beans_1.json': strToU8('[]'),
      }),
      'missing-list',
      'BEANS',
    ],
  ])('rejects %s', (_, bytes, problem, where) => {
    expect(() => readBackup(bytes)).toThrow(expect.objectContaining({ name: 'BackupError', problem, where }));
  });
});
