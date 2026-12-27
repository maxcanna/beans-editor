import protobuf from 'protobufjs';
import { describe, expect, it } from 'vitest';
import {
  beanLink,
  encodeBean,
  findSharedUrl,
  looksComplete,
  nameFromUrl,
  type SharedBean,
} from './bean-link';

// The fields of Beanconqueror's BeanProto that links carry, with the app's field numbers.
const root = protobuf.Root.fromJSON({
  nested: {
    BeanInformation: {
      fields: {
        country: { type: 'string', id: 1 },
        region: { type: 'string', id: 2 },
        farm: { type: 'string', id: 3 },
        farmer: { type: 'string', id: 4 },
        elevation: { type: 'string', id: 5 },
        harvest_time: { type: 'string', id: 6 },
        variety: { type: 'string', id: 7 },
        processing: { type: 'string', id: 8 },
        certification: { type: 'string', id: 9 },
        percentage: { type: 'uint32', id: 10 },
        purchasing_price: { type: 'uint32', id: 11 },
        fob_price: { type: 'uint32', id: 12 },
      },
    },
    BeanProto: {
      fields: {
        name: { type: 'string', id: 1 },
        buyDate: { type: 'string', id: 2 },
        roastingDate: { type: 'string', id: 3 },
        note: { type: 'string', id: 4 },
        roaster: { type: 'string', id: 5 },
        roast: { type: 'uint64', id: 7 },
        roast_range: { type: 'double', id: 8 },
        beanMix: { type: 'uint64', id: 9 },
        roast_custom: { type: 'string', id: 10 },
        aromatics: { type: 'string', id: 11 },
        weight: { type: 'uint64', id: 12 },
        cost: { type: 'uint64', id: 14 },
        cupping_points: { type: 'string', id: 16 },
        decaffeinated: { type: 'bool', id: 17 },
        url: { type: 'string', id: 18 },
        ean_article_number: { type: 'string', id: 19 },
        bean_information: { rule: 'repeated', type: 'BeanInformation', id: 21 },
        bean_roasting_type: { type: 'uint64', id: 22 },
        external_images: { rule: 'repeated', type: 'string', id: 29 },
      },
    },
  },
});
const BeanProto = root.lookupType('BeanProto');
const decode = (bytes: Uint8Array) => BeanProto.toObject(BeanProto.decode(bytes), { longs: Number });

/** What the app does with a link: collect the chunks, undo Android's "+" → " ", base64-decode. */
function readLink(link: string) {
  const params = new URL(link).searchParams;
  let payload = '';
  for (let i = 0; params.has(`shareUserBean${i}`); i++) payload += params.get(`shareUserBean${i}`);
  const bytes = Uint8Array.from(atob(payload.replace(/ /g, '+')), (c) => c.charCodeAt(0));
  return decode(bytes);
}

const bean: SharedBean = {
  name: 'Guji Natural – café',
  roaster: 'Example Roasters',
  buyDate: '2026-09-03T00:00:00.000Z',
  roastingDate: '2026-09-01T00:00:00.000Z',
  note: 'Juicy',
  roast: 'CITY_PLUS_ROAST',
  beanMix: 'SINGLE_ORIGIN',
  bean_roasting_type: 'FILTER',
  aromatics: 'Blueberry, jasmine',
  weight: 250,
  cost: 18.5,
  cupping_points: '87.5',
  decaffeinated: true,
  url: 'https://example.com/guji',
  ean_article_number: '1234567890123',
  bean_information: [
    {
      country: 'Ethiopia',
      region: 'Guji',
      elevation: '2100',
      variety: '74110',
      percentage: 100,
      purchasing_price: 12.5,
      fob_price: 8,
    },
  ],
};

describe('bean links', () => {
  it('encodes every field with the app’s field numbers and enum values', () => {
    expect(decode(encodeBean(bean))).toEqual({
      ...bean,
      // BeanProto's cost is a uint64, so the price is rounded.
      cost: 19,
      bean_information: [{ ...bean.bean_information![0], purchasing_price: 13 }],
      roast: 7,
      beanMix: 1,
      bean_roasting_type: 1,
    });
  });

  it('leaves out the best before date and freezing details, which BeanProto has no fields for', () => {
    const frozen: SharedBean = {
      ...bean,
      bestDate: '2027-03-01T00:00:00.000Z',
      frozenDate: '2026-09-25T00:00:00.000Z',
      unfrozenDate: '2026-10-10T00:00:00.000Z',
      frozenStorageType: 'COFFEE_BAG',
      frozenNote: 'Top shelf',
    };
    expect(encodeBean(frozen)).toEqual(encodeBean(bean));
  });

  it('sends half roast levels as a double and whole ones as a uint, which older app versions read too', () => {
    const plain = encodeBean({ name: 'x' });
    const field = (roast_range: number) => [...encodeBean({ name: 'x', roast_range }).slice(plain.length)];
    expect(decode(encodeBean({ name: 'x', roast_range: 3.5 }))).toEqual({ name: 'x', roast_range: 3.5 });
    expect(field(3.5)[0]).toBe(8 * 8 + 1);
    expect(field(4)).toEqual([8 * 8, 4]);
    expect(field(0)).toEqual([]);
  });

  it('leaves out fields that are not set', () => {
    expect(decode(encodeBean({ name: 'Plain' }))).toEqual({ name: 'Plain' });
  });

  it('builds an ADD_USER_BEAN link the app can read back, in 400-character chunks', () => {
    const long = { ...bean, note: 'x'.repeat(1000) };
    const link = beanLink(long);
    expect(link.startsWith('beanconqueror://ADD_USER_BEAN?shareUserBean0=')).toBe(true);
    const params = new URL(link).searchParams;
    expect(params.get('shareUserBean0')).toHaveLength(400);
    expect(params.has('shareUserBean3')).toBe(true);
    expect(readLink(link)).toMatchObject({ name: long.name, note: long.note, roast: 7 });
  });

  it('names a bean after the product URL', () => {
    expect(nameFromUrl(new URL('https://shop.example/products/ethiopia-guji_natural?variant=1'))).toBe(
      'Ethiopia Guji Natural',
    );
    expect(nameFromUrl(new URL('https://shop.example/caf%C3%A9-honduras.html'))).toBe('Café Honduras');
    expect(nameFromUrl(new URL('https://www.shop.example/'))).toBe('shop.example');
  });

  it('finds the URL in shared text', () => {
    expect(findSharedUrl(null, 'Look at this https://shop.example/guji great', '')?.href).toBe(
      'https://shop.example/guji',
    );
    expect(findSharedUrl('no link here', undefined)).toBeUndefined();
  });

  it('is not slowed down by a long run of punctuation', () => {
    const start = performance.now();
    expect(findSharedUrl(`https://shop.example/guji${')'.repeat(100_000)}`)?.href).toBe(
      'https://shop.example/guji',
    );
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it.each([
    ['Look (https://shop.example/guji)', 'https://shop.example/guji'],
    ['Try https://shop.example/guji.', 'https://shop.example/guji'],
    ['“https://shop.example/guji”, really?', 'https://shop.example/guji'],
    ['[https://shop.example/guji]!', 'https://shop.example/guji'],
    ['https://shop.example/guji_(natural)', 'https://shop.example/guji_(natural)'],
    ['https://shop.example/guji.html?v=1', 'https://shop.example/guji.html?v=1'],
  ])('leaves out the punctuation around a link: %s', (text, href) => {
    expect(findSharedUrl(text)?.href).toBe(href);
  });
});

describe('looksComplete', () => {
  it('rejects a link that is still being typed', () => {
    for (const typed of [
      'https://e',
      'https://exam',
      'https://example',
      'https://example.com',
      'https://example.c',
    ]) {
      expect(looksComplete(new URL(typed))).toBe(false);
    }
  });

  it('accepts a host with a path', () => {
    expect(looksComplete(new URL('https://roaster.example/products/guji'))).toBe(true);
    expect(looksComplete(new URL('https://www.roaster.co.uk/coffee/x'))).toBe(true);
  });
});
