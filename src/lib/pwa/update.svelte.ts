import { registerSW } from 'virtual:pwa-register';

/** Service worker lifecycle as reactive state; the banner asks before activating an update. */
export class PwaState {
  needRefresh = $state(false);
  offlineReady = $state(false);
  #update: ((reload?: boolean) => Promise<void>) | undefined;
  /** The user accepted the update in this tab. */
  #accepted = false;
  /** Another tab accepted it: the new version is active, and only a reload is missing here. */
  #active = false;

  start() {
    if (!('serviceWorker' in navigator)) return;
    this.#update = registerSW({
      immediate: true,
      onNeedRefresh: () => (this.needRefresh = true),
      onOfflineReady: () => (this.offlineReady = true),
      // Runs in every open tab once the new version takes over. Only the tab where it was accepted reloads by
      // itself: the others may hold edits, so their banner waits for the user.
      onNeedReload: () => {
        if (this.#accepted) return window.location.reload();
        this.#active = true;
        this.needRefresh = true;
      },
    });
  }

  async applyUpdate() {
    if (this.#active) return window.location.reload();
    this.#accepted = true;
    await this.#update?.(true);
  }

  dismiss() {
    this.needRefresh = false;
    this.offlineReady = false;
  }
}

export const pwa = new PwaState();
