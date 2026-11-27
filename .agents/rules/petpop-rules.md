# Reglas del proyecto PetPop (App Móvil)

Este repositorio (`lazarogomezdaniel-eng/PetPop`) es la **aplicación móvil multimodelo** construida sobre **React 19 + Vite + TypeScript + Tailwind CSS v4 + Capacitor**, separada de la web `PolyPet-Studio` (no mezclar ambos repositorios).

## 1. Principios de Ingeniería
- **100 % algorítmico en cliente (CERO IA generativa):** todas las transformaciones corren en el dispositivo del usuario (Web Worker / HTML5 Canvas 2D), sin subir fotografías a servidores externos.
- **Separación estricta:** `PolyPet-Studio` es únicamente la web editorial de mascotas; `PetPop` es la app móvil multimodelo estilo **LolyLine**.

## 2. Estética y UX Estudio Oscuro (Estilo LolyLine)
- Paleta fija de estudio oscuro (`100dvh`, `overflow: hidden`, `touch-action: none` en el lienzo):
  - Fondo app: `#0b0d13` · Lienzo stage: `#07080c` · Panel/Dock: `#141822` · Tarjetas: `#1b2030` · Bordes: `#2b334b` · Acento: `#5fa4f9` · Oro: `#f59f33` · Verde acción: `#1fd88a`.
- Barra superior compacta (Home/Landing · selector de modelos · Subir foto · Comparador A/B · Ver original · ES/EN/FR) que debe caber en **390 px** sin cortes ni scroll horizontal.
- Dock inferior colapsable en móvil / barra lateral derecha de `385 px` en escritorio (`#studioDock`).
- Multilingüe obligatorio en **ES / EN / FR** para todo texto visible.

## 3. Modelos / Motores de Efecto Integrados
Cada foto subida (Cámara / Galería / Drag & Drop / Retratos Demo) se puede transformar al instante entre todos los modelos de la barra superior:
1. **`Poly` (`src/engine/lowpoly.worker.ts` + `src/engine/palettes.ts`):** Low Poly en Web Worker con pinceles Ojos/Detalle (con RNG desacoplado: la barra de zona ojos solo afecta a la zona pintada), Simplificar, Unificar zona en CIE Lab y 6 paletas CIE LCh con veladura translúcida (`paletteOpacity`) y luminancia estrictamente monótona.
2. **`Puntos` (`src/utils/silhouetteDotMosaic.ts` + `src/components/DotMosaicCanvas.tsx`):** Mosaico de puntos circulares con detección de silueta (`preserve`, `emphasis`, `cutout`), sombreado LED/cuenta y soporte de máscara externa opcional.
3. **`Ondas` (`src/utils/scanlineRefractionEffect.ts` + `src/components/ScanlineCanvas.tsx`):** Líneas moduladas tipo Rutt-Etra / analog scanlines con ondas topográficas, relieve 3D por luminancia, reflejos iridiscentes por normales Sobel, arrastre líquido horizontal y animación opcional.
4. **`PBN` (`src/engine/paintByNumbers.ts`):** Pintar por Números (12/16/20 tonos + incentros exactos + PDF A4 de 3 páginas).
5. **`Marcos` (`src/components/FrameWallPreview.tsx`):** Multimarco con compensación de hueco + PDF con marcas de corte.

## 4. Capa Nativa Capacitor y Despliegue
- Configuración en `capacitor.config.json` (`appId: "com.petpop.studio"`, `webDir: "dist"`) y puente nativo en `src/lib/capacitorBridge.ts` (Cámara, Galería, StatusBar oscura, SplashScreen y botón físico Atrás en Android).
- `vite.config.ts` usa `base: './'` para funcionar tanto en Capacitor como en GitHub Pages (`https://lazarogomezdaniel-eng.github.io/PetPop/`).
- Al añadir nuevos motores en `src/utils/*.ts`, crear su componente `<canvas>` en `src/components/`, registrarlo en el selector superior de `src/App.tsx`, añadir sus controles y exportación PNG/Stories, verificar con `npm run lint` + `npm run build` + prueba visual en escritorio y móvil (390 px), y desplegar `main` y `gh-pages`.
