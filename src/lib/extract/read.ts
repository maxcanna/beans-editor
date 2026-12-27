/**
 * Reads a product page through Jina Reader (r.jina.ai), which is the CORS bridge: keyless,
 * and it answers the browser's preflight. Shopify product pages also get the shop's own
 * product JSON, which is more reliable than the page text for name, roaster, price and size.
 */
import { extractBean, type ShopifyProduct } from './parse';
import type { SharedBean } from '../beanlink/bean-link';

export const JINA = 'https://r.jina.ai/';

/** `dead`: the page is gone. `blocked`: the shop refuses to show it to the reader. */
export type ReadErrorKind = 'dead' | 'blocked' | 'rate-limited' | 'unreachable';

export class ReadError extends Error {
  constructor(readonly kind: ReadErrorKind) {
    super(kind);
    this.name = 'ReadError';
  }
}

/** Jina answers 200 even when the shop's page fails, with this warning and the shop's status in the body. */
const PAGE_ERROR = /Warning: Target URL returned error ([45]\d\d)/;

function pageErrorKind(status: string): ReadErrorKind {
  if (status === '404' || status === '410') return 'dead';
  if (status === '429') return 'rate-limited';
  return status.startsWith('4') ? 'blocked' : 'unreachable';
}

/** `/products/<handle>` with an optional locale or collection prefix: Shopify's product JSON is at `<path>.json`. */
export function shopifyJsonUrl(url: URL): string | undefined {
  if (!/\/products\/[^/]+\/?$/.test(url.pathname)) return undefined;
  return `${url.origin}${url.pathname.replace(/\/$/, '')}.json`;
}

/** Pulls `{"product": …}` out of Jina's text, which may wrap it in a Title/URL header. */
export function parseShopifyJson(text: string): ShopifyProduct | undefined {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return undefined;
  try {
    const data = JSON.parse(text.slice(start, end + 1)) as { product?: ShopifyProduct };
    return data.product && typeof data.product === 'object' ? data.product : undefined;
  } catch {
    return undefined;
  }
}

/** Jina renders the page before it answers, which can take a while; past this it isn't going to. */
const TIMEOUT_MS = 30_000;
/** How long a page that was read waits for the shop's JSON, which only improves on it. */
const JSON_GRACE_MS = 4000;

async function get(
  target: string,
  headers: Record<string, string>,
  fetchFn: typeof fetch,
  signal?: AbortSignal,
): Promise<string> {
  signal?.throwIfAborted();
  // By hand: Safari only has `AbortSignal.any` since 17.4.
  const request = new AbortController();
  const abort = () => request.abort();
  const timer = setTimeout(abort, TIMEOUT_MS);
  signal?.addEventListener('abort', abort);
  try {
    const response = await fetchFn(JINA + target, { headers, signal: request.signal });
    if (response.status === 429) throw new ReadError('rate-limited');
    if (!response.ok) throw new ReadError('unreachable');
    return await response.text();
  } catch (error) {
    if (signal?.aborted || error instanceof ReadError) throw error;
    // Jina's 429 may come without CORS headers, so the browser reports it as a network error.
    throw new ReadError('unreachable');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** Reads the page at `url` and extracts a bean. Throws `ReadError`, or an `AbortError` when `signal` fires. */
export async function readBean(
  url: URL,
  fetchFn: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<SharedBean> {
  const jsonUrl = shopifyJsonUrl(url);
  const shopify = jsonUrl
    ? get(jsonUrl, { 'X-Respond-With': 'text' }, fetchFn, signal).then(parseShopifyJson, () => undefined)
    : Promise.resolve(undefined);
  let markdown: string;
  try {
    markdown = await get(url.href, { 'X-Retain-Images': 'none' }, fetchFn, signal);
    const failed = PAGE_ERROR.exec(markdown)?.[1];
    if (failed) throw new ReadError(pageErrorKind(failed));
  } catch (error) {
    // The product JSON alone is enough to fill the bean.
    const product = await shopify;
    if (product) return extractBean(url, { shopify: product });
    throw error;
  }
  const grace = new Promise<undefined>((resolve) => {
    setTimeout(() => resolve(undefined), JSON_GRACE_MS);
  });
  const product = await Promise.race([shopify, grace]);
  return extractBean(url, { markdown, shopify: product });
}
