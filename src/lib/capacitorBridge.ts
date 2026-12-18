// Native Capacitor bridge for PopPet (Camera, StatusBar, SplashScreen, BackButton,
// MediaStore Export, Share Sheet, and Dual-Store Billing: Google Play & Amazon IAP)

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { applyWatermark } from '../engine/watermark';

export interface PopPetExportResult {
  saved: boolean;
  uri?: string;
  fileName: string;
  folder?: string;
  location?: string;
}

interface PopPetExportPluginInterface {
  saveMedia(options: {
    fileName: string;
    base64Data?: string;
    textData?: string;
    mimeType: string;
  }): Promise<PopPetExportResult>;
}

export interface BillingInitResult {
  store: 'play' | 'amazon' | 'web';
  syncedFromStore: boolean;
  isPro?: boolean;
  price?: string;
}

export interface BillingProductInfo {
  sku: string;
  price: string;
  title: string;
  description: string;
  isPro: boolean;
}

export interface BillingPurchaseResult {
  isPro: boolean;
  pending?: boolean;
  status?: string;
  restored?: boolean;
  syncedFromStore?: boolean;
}

interface PopPetBillingPluginInterface {
  initialize(): Promise<BillingInitResult>;
  getProductInfo(): Promise<BillingProductInfo>;
  purchasePro(): Promise<BillingPurchaseResult>;
  restorePurchases(): Promise<BillingPurchaseResult>;
  addListener(
    eventName: 'productUpdated',
    listenerFunc: (event: { sku: string; price: string; title: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'entitlementUpdated',
    listenerFunc: (event: { isPro: boolean; syncedFromStore: boolean }) => void
  ): Promise<PluginListenerHandle>;
}

const PopPetExport = registerPlugin<PopPetExportPluginInterface>('PopPetExport');
const PopPetBilling = registerPlugin<PopPetBillingPluginInterface>('PopPetBilling');

export function isNativeCapacitor(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isStoreFreemiumActive(): boolean {
  if (isNativeCapacitor()) return true;
  try {
    return new URLSearchParams(window.location.search).get('storePreview') === '1';
  } catch {
    return false;
  }
}

const backHandlerStack: Array<() => boolean> = [];

/**
 * Registers a high-priority LIFO hardware back handler (e.g. for modals/legal viewer).
 */
export function pushBackHandler(handler: () => boolean): () => void {
  backHandlerStack.push(handler);
  return () => {
    const idx = backHandlerStack.lastIndexOf(handler);
    if (idx >= 0) backHandlerStack.splice(idx, 1);
  };
}

export function initPopPetNativeBridge(onBackHardware: () => boolean): () => void {
  if (!isNativeCapacitor()) {
    return () => {};
  }

  // Disable any Service Worker in native WebView to prevent stale asset caching
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => regs.forEach((r) => void r.unregister()))
      .catch(() => {});
  }

  void StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  void StatusBar.setBackgroundColor({ color: '#07090e' }).catch(() => {});

  const timer = window.setTimeout(() => {
    void SplashScreen.hide({ fadeOutDuration: 350 }).catch(() => {});
  }, 350);

  let removeListener: (() => void) | null = null;
  void CapApp.addListener('backButton', () => {
    for (let i = backHandlerStack.length - 1; i >= 0; i--) {
      if (backHandlerStack[i]?.()) return;
    }
    const handled = onBackHardware();
    if (!handled) {
      void CapApp.exitApp();
    }
  })
    .then((handle) => {
      removeListener = () => void handle.remove();
    })
    .catch(() => {});

  return () => {
    window.clearTimeout(timer);
    removeListener?.();
  };
}

/**
 * Anti-OOM native photo picker (max 1600px, EXIF orientation corrected)
 */
export async function pickPhotoNativeOrNull(
  source: 'CAMERA' | 'PHOTOS'
): Promise<string | null> {
  if (!isNativeCapacitor()) {
    return null;
  }
  try {
    const photo = await Camera.getPhoto({
      quality: 92,
      width: 1600,
      height: 1600,
      correctOrientation: true,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: source === 'CAMERA' ? CameraSource.Camera : CameraSource.Photos,
    });
    return photo.dataUrl ?? null;
  } catch {
    return null;
  }
}

function emitNativeExportToast(message: string) {
  try {
    window.dispatchEvent(new CustomEvent('poppet-export-toast', { detail: message }));
  } catch {
    // ignore
  }
}

function triggerWebBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.substring(comma + 1) : res);
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}

export async function exportFileNativeOrWeb(options: {
  fileName: string;
  base64Data?: string;
  textData?: string;
  mimeType: string;
  mode?: 'save' | 'share';
}): Promise<PopPetExportResult | null> {
  const { fileName, base64Data, textData, mimeType, mode = 'save' } = options;

  if (isNativeCapacitor()) {
    if (mode === 'share') {
      try {
        const cleanBase64 = base64Data
          ? base64Data.includes(',')
            ? base64Data.split(',')[1]
            : base64Data
          : undefined;

        const written = await Filesystem.writeFile({
          path: fileName,
          data: textData ?? cleanBase64 ?? '',
          directory: Directory.Cache,
          encoding: textData ? Encoding.UTF8 : undefined,
        });

        await Share.share({
          title: 'PopPet Studio',
          url: written.uri,
          dialogTitle: fileName,
        });
        return { saved: true, uri: written.uri, fileName };
      } catch (err) {
        console.warn('Native share failed, falling back to saveMedia:', err);
      }
    }

    const res = await PopPetExport.saveMedia({
      fileName,
      base64Data,
      textData,
      mimeType,
    });
    if (res?.location) {
      emitNativeExportToast(res.location);
    }
    return res;
  }

  // Web browser fallback
  let blob: Blob;
  if (textData !== undefined) {
    blob = new Blob([textData], { type: mimeType });
  } else if (base64Data) {
    const clean = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const bin = atob(clean);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    blob = new Blob([arr], { type: mimeType });
  } else {
    return null;
  }
  triggerWebBlobDownload(blob, fileName);
  return { saved: true, fileName };
}

export async function exportBlobNativeOrWeb(
  blob: Blob,
  fileName: string,
  mimeType?: string,
  mode: 'save' | 'share' = 'save'
): Promise<void> {
  const effectiveMime = mimeType || blob.type || 'application/octet-stream';
  if (!isNativeCapacitor()) {
    triggerWebBlobDownload(blob, fileName);
    return;
  }
  const base64Data = await blobToBase64(blob);
  await exportFileNativeOrWeb({
    fileName,
    base64Data,
    mimeType: effectiveMime,
    mode,
  });
}

let exportWatermarkEnabled = false;

export function setExportWatermarkEnabled(enabled: boolean): void {
  exportWatermarkEnabled = enabled;
}

function buildWatermarkedCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement('canvas');
  copy.width = source.width;
  copy.height = source.height;
  const ctx = copy.getContext('2d');
  if (!ctx) return source;
  ctx.drawImage(source, 0, 0);
  applyWatermark(ctx, copy.width, copy.height);
  return copy;
}

export function exportCanvasNativeOrWeb(
  canvas: HTMLCanvasElement,
  fileName: string,
  mode: 'save' | 'share' = 'save',
  options?: { watermark?: boolean }
): void {
  const useWatermark = options?.watermark ?? exportWatermarkEnabled;
  const target = useWatermark ? buildWatermarkedCanvas(canvas) : canvas;

  if (isNativeCapacitor()) {
    const dataUrl = target.toDataURL('image/png');
    void exportFileNativeOrWeb({
      fileName,
      base64Data: dataUrl,
      mimeType: 'image/png',
      mode,
    }).catch((err) => console.error('Native canvas export failed:', err));
    return;
  }

  target.toBlob((blob) => {
    if (!blob) return;
    triggerWebBlobDownload(blob, fileName);
  }, 'image/png');
}

// ---------------------------------------------------------------------------
// Unified Dual-Store Billing Service (Google Play Billing & Amazon Appstore)
// ---------------------------------------------------------------------------

export function hasPopPetBillingPlugin(): boolean {
  return isNativeCapacitor() && Capacitor.isPluginAvailable('PopPetBilling');
}

export function initPopPetBilling(callbacks: {
  onProductUpdated: (info: { price: string; title?: string }) => void;
  onEntitlementUpdated: (info: { isPro: boolean; syncedFromStore: boolean }) => void;
  onStoreDetected?: (store: 'play' | 'amazon' | 'web') => void;
}): () => void {
  if (!isNativeCapacitor()) {
    callbacks.onStoreDetected?.('web');
    return () => {};
  }

  const handles: PluginListenerHandle[] = [];

  void PopPetBilling.addListener('productUpdated', (ev) => {
    if (ev?.price) {
      callbacks.onProductUpdated({ price: ev.price, title: ev.title });
    }
  })
    .then((h) => handles.push(h))
    .catch(() => {});

  void PopPetBilling.addListener('entitlementUpdated', (ev) => {
    callbacks.onEntitlementUpdated({
      isPro: Boolean(ev?.isPro),
      syncedFromStore: Boolean(ev?.syncedFromStore),
    });
  })
    .then((h) => handles.push(h))
    .catch(() => {});

  void PopPetBilling.initialize()
    .then((res) => {
      callbacks.onStoreDetected?.(res?.store ?? 'play');
      if (res?.price) {
        callbacks.onProductUpdated({ price: res.price });
      }
      if (res?.syncedFromStore && typeof res.isPro === 'boolean') {
        callbacks.onEntitlementUpdated({
          isPro: res.isPro,
          syncedFromStore: true,
        });
      }
    })
    .catch(() => {});

  return () => {
    handles.forEach((h) => void h.remove());
  };
}

export async function purchasePopPetProNative(): Promise<BillingPurchaseResult> {
  if (!isNativeCapacitor()) {
    throw new Error('Native store billing is only available on Android.');
  }
  return PopPetBilling.purchasePro();
}

export async function restorePopPetPurchasesNative(): Promise<BillingPurchaseResult> {
  if (!isNativeCapacitor()) {
    return { isPro: false, restored: false, syncedFromStore: false };
  }
  return PopPetBilling.restorePurchases();
}
