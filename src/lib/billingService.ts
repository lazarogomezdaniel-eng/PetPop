import type { Locale } from '../engine/types';
import {
  hasPopPetBillingPlugin,
  initPopPetBilling,
  isNativeCapacitor,
  purchasePopPetProNative,
  restorePopPetPurchasesNative,
} from './capacitorBridge';

/**
 * Single non-consumable entitlement sold through Google Play Billing (play flavor)
 * or Amazon Appstore IAP (amazon flavor). Ported from LolyLine's BillingService.
 *
 * NEVER route digital unlocks through Stripe inside the Android app.
 */
export const PRO_SKU = 'poppet_pro';
const PRO_STORAGE_KEY = 'poppet_pro_entitlement_v1';

export type PurchaseOutcome = 'unlocked' | 'pending' | 'cancelled' | 'error' | 'unavailable';
export type RestoreOutcome = 'restored' | 'none' | 'error' | 'unavailable';

export interface BillingSnapshot {
  isPro: boolean;
  store: 'play' | 'amazon' | 'web';
  nativePrice: string | null;
}

type Listener = (snapshot: BillingSnapshot) => void;

class BillingServiceImpl {
  private isProUnlocked = false;
  private nativePrice: string | null = null;
  private storeName: 'play' | 'amazon' | 'web' = 'web';
  private listeners = new Set<Listener>();
  private cleanupBridge: (() => void) | null = null;
  private initialized = false;

  private loadCachedPro(): boolean {
    try {
      return window.localStorage.getItem(PRO_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private setProState(unlocked: boolean): void {
    const next = Boolean(unlocked);
    this.isProUnlocked = next;
    try {
      window.localStorage.setItem(PRO_STORAGE_KEY, next ? 'true' : 'false');
    } catch {
      // private mode / quota
    }
    this.notify();
  }

  private notify(): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      try {
        fn(snap);
      } catch {
        // ignore listener errors
      }
    }
  }

  getSnapshot(): BillingSnapshot {
    return {
      isPro: this.isProUnlocked,
      store: this.storeName,
      nativePrice: this.nativePrice,
    };
  }

  /**
   * Loads the offline cache instantly, then syncs with the native store.
   * GOLDEN RULE: values with `syncedFromStore !== true` never overwrite the cache,
   * so an offline Pro user stays Pro, while a refunded online user is revoked.
   */
  init(): void {
    this.isProUnlocked = this.loadCachedPro();
    this.notify();

    if (this.initialized || !hasPopPetBillingPlugin()) return;
    this.initialized = true;

    this.cleanupBridge = initPopPetBilling({
      onStoreDetected: (store) => {
        this.storeName = store;
        this.notify();
      },
      onProductUpdated: ({ price }) => {
        if (price) {
          this.nativePrice = price;
          this.notify();
        }
      },
      onEntitlementUpdated: ({ isPro, syncedFromStore }) => {
        if (syncedFromStore !== true) return;
        this.setProState(isPro);
      },
    });
  }

  dispose(): void {
    this.cleanupBridge?.();
    this.cleanupBridge = null;
    this.initialized = false;
  }

  isPro(): boolean {
    return this.isProUnlocked;
  }

  getStoreName(): 'play' | 'amazon' | 'web' {
    return this.storeName;
  }

  getLocalizedPrice(locale: Locale): string {
    if (this.nativePrice) return this.nativePrice;
    return locale === 'en' ? '$2.99' : '2,99 €';
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  async purchasePro(): Promise<PurchaseOutcome> {
    if (hasPopPetBillingPlugin()) {
      try {
        const res = await purchasePopPetProNative();
        if (res?.isPro) {
          this.setProState(true);
          return 'unlocked';
        }
        if (res?.pending || res?.status === 'pending') return 'pending';
        return 'error';
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err ?? '');
        return /cancel/i.test(msg) ? 'cancelled' : 'error';
      }
    }

    if (isNativeCapacitor()) return 'unavailable';

    // Web `?storePreview=1` QA mode only: simulate an unlock (no real payment).
    this.setProState(true);
    return 'unlocked';
  }

  async restorePurchases(): Promise<RestoreOutcome> {
    if (hasPopPetBillingPlugin()) {
      try {
        const res = await restorePopPetPurchasesNative();
        if (res?.syncedFromStore === true && typeof res.isPro === 'boolean') {
          this.setProState(res.isPro);
        }
        return res?.isPro ? 'restored' : 'none';
      } catch {
        return 'error';
      }
    }

    if (isNativeCapacitor()) return 'unavailable';

    return this.isProUnlocked ? 'restored' : 'none';
  }
}

export const BillingService = new BillingServiceImpl();
