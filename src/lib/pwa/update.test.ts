import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Options {
  onNeedRefresh?: () => void;
  onNeedReload?: () => void;
}
const registered = vi.hoisted(() => ({ options: {} as Options, update: vi.fn(async () => undefined) }));
vi.mock('virtual:pwa-register', () => ({
  registerSW: (options: Options) => {
    registered.options = options;
    return registered.update;
  },
}));

describe('PwaState', () => {
  const reload = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('navigator', { serviceWorker: {} });
    vi.stubGlobal('window', { location: { reload } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  async function started() {
    const { PwaState } = await import('./update.svelte');
    const pwa = new PwaState();
    pwa.start();
    registered.options.onNeedRefresh?.();
    expect(pwa.needRefresh).toBe(true);
    return pwa;
  }

  it('reloads the tab where the update was accepted', async () => {
    const pwa = await started();
    await pwa.applyUpdate();
    expect(registered.update).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
    registered.options.onNeedReload!();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('leaves the other tabs alone until the user updates there too', async () => {
    const pwa = await started();
    pwa.dismiss();
    registered.options.onNeedReload!();
    expect(reload).not.toHaveBeenCalled();
    expect(pwa.needRefresh).toBe(true);
    await pwa.applyUpdate();
    expect(reload).toHaveBeenCalledOnce();
  });
});
