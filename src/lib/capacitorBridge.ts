// Native Capacitor bridge for PetPop (Camera, StatusBar, SplashScreen, Android Back Button)

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    SplashScreen?: { hide?: (opts?: { fadeOutDuration?: number }) => Promise<void> };
    StatusBar?: {
      setStyle?: (opts: { style: 'DARK' | 'LIGHT' }) => Promise<void>;
      setBackgroundColor?: (opts: { color: string }) => Promise<void>;
    };
    App?: {
      addListener?: (
        eventName: 'backButton',
        listenerFunc: () => void
      ) => Promise<{ remove: () => void }>;
      exitApp?: () => void;
    };
    Camera?: {
      getPhoto?: (opts: {
        quality?: number;
        allowEditing?: boolean;
        resultType: 'dataUrl';
        source: 'CAMERA' | 'PHOTOS' | 'PROMPT';
      }) => Promise<{ dataUrl?: string }>;
    };
  };
}

function getCapacitor(): CapacitorGlobal | null {
  const w = window as unknown as { Capacitor?: CapacitorGlobal };
  return w.Capacitor ?? null;
}

export function isNativeCapacitor(): boolean {
  const cap = getCapacitor();
  return Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
}

export function initPetPopNativeBridge(onBackHardware: () => boolean): () => void {
  const cap = getCapacitor();
  if (!cap || !isNativeCapacitor()) {
    return () => {};
  }

  try {
    void cap.Plugins?.StatusBar?.setStyle?.({ style: 'DARK' });
    void cap.Plugins?.StatusBar?.setBackgroundColor?.({ color: '#07090e' });
  } catch {
    // ignore
  }

  const timer = window.setTimeout(() => {
    try {
      void cap.Plugins?.SplashScreen?.hide?.({ fadeOutDuration: 350 });
    } catch {
      // ignore
    }
  }, 350);

  let removeListener: (() => void) | null = null;
  try {
    void cap.Plugins?.App?.addListener?.('backButton', () => {
      const handled = onBackHardware();
      if (!handled) {
        cap.Plugins?.App?.exitApp?.();
      }
    }).then((handle) => {
      removeListener = handle?.remove ?? null;
    });
  } catch {
    // ignore
  }

  return () => {
    window.clearTimeout(timer);
    removeListener?.();
  };
}

export async function pickPhotoNativeOrNull(
  source: 'CAMERA' | 'PHOTOS'
): Promise<string | null> {
  const cap = getCapacitor();
  if (!cap || !isNativeCapacitor() || !cap.Plugins?.Camera?.getPhoto) {
    return null;
  }
  try {
    const photo = await cap.Plugins.Camera.getPhoto({
      quality: 92,
      allowEditing: false,
      resultType: 'dataUrl',
      source,
    });
    return photo.dataUrl ?? null;
  } catch {
    return null;
  }
}
