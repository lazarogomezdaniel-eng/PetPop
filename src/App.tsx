import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush,
  Camera,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Columns2,
  Columns3,
  Crown,
  Download,
  Droplets,
  Eraser,
  Eye,
  FileText,
  Frame,
  Home,
  Image as ImageIcon,
  Layers,
  Lock,
  Pause,
  Play,
  Sliders,
  Sparkles,
  Upload,
  Waves,
} from 'lucide-react';
import {
  DotMosaicCanvas,
  downloadDotMosaicPng,
  downloadDotMosaicStoryPng,
} from './components/DotMosaicCanvas';
import { FrameWallPreview } from './components/FrameWallPreview';
import { PbnPaletteBar } from './components/PbnPaletteBar';
import {
  downloadScanlinePng,
  downloadScanlineStoryPng,
  ScanlineCanvas,
} from './components/ScanlineCanvas';
import {
  downloadGlassWarpPng,
  downloadGlassWarpStoryPng,
  GlassWarpCanvas,
} from './components/GlassWarpCanvas';
import {
  downloadFlutedGlassPng,
  downloadFlutedGlassStoryPng,
  FlutedGlassCanvas,
} from './components/FlutedGlassCanvas';
import {
  downloadImpastoOilPng,
  downloadImpastoOilStoryPng,
  ImpastoOilCanvas,
} from './components/ImpastoOilCanvas';
import {
  downloadSilhouetteEchoPng,
  downloadSilhouetteEchoStoryPng,
  SilhouetteEchoCanvas,
} from './components/SilhouetteEchoCanvas';
import {
  downloadInkSplatterPng,
  downloadInkSplatterStoryPng,
  InkSplatterCanvas,
} from './components/InkSplatterCanvas';
import {
  buildTearMaskCanvas,
  DisplaceTearCanvas,
  downloadDisplaceTearPng,
  downloadDisplaceTearStoryPng,
} from './components/DisplaceTearCanvas';
import {
  downloadMotionWindPng,
  downloadMotionWindStoryPng,
  MotionWindCanvas,
} from './components/MotionWindCanvas';
import {
  downloadRgbMatrixPng,
  downloadRgbMatrixStoryPng,
  RgbMatrixCanvas,
} from './components/RgbMatrixCanvas';
import { StudioBrushPanel } from './components/StudioBrushPanel';
import { StudioCanvas } from './components/StudioCanvas';
import { SAMPLE_PORTRAITS, type SamplePortrait } from './data/samples';
import { computeAutoEraseMask } from './engine/backgroundRemoval';
import {
  downloadArtworkMultiFramePdf,
  downloadMasterPng300Dpi,
  downloadMasterSvg,
  downloadPaintByNumbersPdf,
  downloadPreviewPng,
  downloadStoryPng,
} from './engine/exporters';
import { quantizePaintByNumbers } from './engine/paintByNumbers';
import { rgbToLab } from './engine/palettes';
import { hasActiveEraseMask, renderTrianglesToCanvas } from './engine/renderer';
import {
  FRAME_GRID_PRESETS,
  type AspectRatioOption,
  type BrushPolarity,
  type BrushTool,
  type FrameFinish,
  type FrameGridId,
  type LabColor,
  type Locale,
  type PaletteColorEntry,
  type PaletteId,
  type StudioMode,
  type StudioParams,
  type TriangleData,
  type EraseBgFill,
  type WorkerRequest,
  type WorkerResponse,
} from './engine/types';
import { ProModal, type LegalDoc } from './components/ProModal';
import { detectInitialLocale, MESSAGES } from './i18n/messages';
import { PRO_MESSAGES } from './i18n/proMessages';
import { BillingService } from './lib/billingService';
import {
  isNativeCapacitor,
  isStoreFreemiumActive,
  initPopPetNativeBridge,
  pickPhotoNativeOrNull,
  setExportWatermarkEnabled,
} from './lib/capacitorBridge';
import {
  isEngineUnlocked,
  isExportKeyUnlocked,
  isPaletteUnlocked,
} from './lib/checkout';
import {
  renderScanlineRefractionEffect,
  type ScanlineColorPaletteId,
  type ScanlineRefractionOptions,
} from './utils/scanlineRefractionEffect';
import {
  renderSilhouetteDotMosaic,
  type SilhouetteDotMosaicOptions,
  type SilhouetteMode,
} from './utils/silhouetteDotMosaic';
import {
  renderGlassWarpEffect,
  type FluidDropPoint,
  type GlassTextureId,
  type GlassWarpOptions,
} from './utils/glassWarpEffect';
import {
  FLUTED_GLASS_CONFIG,
  renderFlutedGlassEffect,
  type FlutedGlassConfig,
  type FlutedGradeId,
  type FlutedProfileId,
} from './utils/flutedGlassEffect';
import {
  IMPASTO_OIL_CONFIG,
  renderImpastoOilPreview,
  type ImpastoOilConfig,
  type ImpastoPaletteId,
} from './utils/impastoOilEffect';
import {
  renderSilhouetteEchoEffect,
  type SilhouetteEchoOptions,
} from './utils/silhouetteEchoEffect';
import {
  INK_SPLATTER_CONFIG,
  renderInkSplatterEffect,
  type InkMediumId,
  type InkSplatterConfig,
  type InkSplatterStyleId,
} from './utils/inkSplatterEffect';
import {
  collageFocalOrigin as DEFAULT_TEAR_FOCAL,
  createDisplaceTearEngine,
  DEFAULT_COLLAGE_PARAMS,
  type CollageGradeId,
  type DisplaceCollageParams,
} from './utils/displaceTearEngine';
import {
  createMotionWindEngine,
  DEFAULT_MOTION_PARAMS,
  sharpLeadingAnchor as DEFAULT_WIND_FOCAL,
  type MotionGradeId,
  type MotionShredParams,
} from './utils/motionWindEngine';
import {
  createRgbMatrixEngine,
  DEFAULT_MATRIX_PARAMS,
  matrixOpticalAnchor as DEFAULT_MATRIX_FOCAL,
  type MatrixGlyphSetId,
  type MatrixPaletteId,
  type RgbMatrixParams,
} from './utils/rgbMatrixEngine';

const BRUSH_GRID_SIZE = 128;
const POLY_ERASE_MASK_SIZE = 256;
const MAX_WORK_SIDE = 960;

type EngineMode = 'poly' | 'dots' | 'scanline' | 'echo' | 'fluid' | 'fluted' | 'oil' | 'ink' | 'tear' | 'wind' | 'matrix';
type DockTab = 'adjust' | 'brush' | 'frames' | 'export';

const ENGINE_HAS_BRUSH: Record<EngineMode, boolean> = {
  poly: true,
  dots: false,
  scanline: false,
  echo: false,
  fluid: true,
  fluted: true,
  oil: true,
  ink: false,
  tear: true,
  wind: true,
  matrix: true,
};

const DEFAULT_PARAMS: StudioParams = {
  density: 950,
  detailIntensity: 62,
  edgeSensitivity: 68,
  aspectRatio: 'original',
  palette: 'natural',
  paletteOpacity: 84,
  facetRelief: 38,
  colorVibrance: 58,
  tonalContrast: 52,
  showMesh: false,
  pbnColors: 16,
  seed: 42,
  eraseBgOpacity: 100,
  eraseBgFill: 'transparent',
};

const DEFAULT_DOT_OPTIONS: Required<Omit<SilhouetteDotMosaicOptions, 'externalMask'>> & {
  externalMask: HTMLImageElement | null;
} = {
  cols: 42,
  minRadius: 0.45,
  maxRadius: 0.49,
  saturation: 1.25,
  contrast: 1.12,
  shading: 0.18,
  silhouetteThreshold: 0.19,
  backgroundDim: 0.22,
  edgeSharpness: 0.45,
  silhouetteMode: 'preserve',
  bgColor: '#000000',
  dotBokehAmount: 0,
  dotBokehGlow: 0.72,
  bokehAmount: 0,
  bokehSize: 1.35,
  externalMask: null,
};

const DEFAULT_SCANLINE_OPTIONS: Required<ScanlineRefractionOptions> = {
  lineCount: 126,
  waveAmplitude: 13,
  reliefHeight: 22,
  waveFrequency: 5.5,
  chromaticShift: 7,
  reflectionIntensity: 1.0,
  smearAmount: 0.48,
  lineGlow: 1.25,
  colorMix: 0.14,
  bgColor: '#0B0316',
  colorPalette: 'iridescent',
  hueShift: 0,
  colorSaturation: 1,
  colorContrast: 1,
};

const SCANLINE_PALETTE_ORDER: ScanlineColorPaletteId[] = [
  'iridescent',
  'true-photo',
  'cyber-neon',
  'solar-gold',
  'arctic-aurora',
  'silver-mono',
];

const SCANLINE_PALETTE_SWATCHES: Record<ScanlineColorPaletteId, string[]> = {
  iridescent: ['#38105C', '#7C3AED', '#2EE5C8', '#FF5C76'],
  'true-photo': ['#3B2F2F', '#8B5E3C', '#D4A373', '#F5EDE0'],
  'cyber-neon': ['#0C103E', '#F72585', '#00F5D4', '#E8FFFE'],
  'solar-gold': ['#280A12', '#D9481E', '#F59F33', '#FFF3C4'],
  'arctic-aurora': ['#061A28', '#0FA97C', '#64F2E6', '#9462FF'],
  'silver-mono': ['#12141A', '#4E5566', '#A8B0C2', '#F8FAFC'],
};

const SCANLINE_BG_PRESETS: { color: string; labels: Record<Locale, string> }[] = [
  { color: '#0B0316', labels: { es: 'Violeta', en: 'Violet', fr: 'Violet' } },
  { color: '#000000', labels: { es: 'Negro', en: 'Black', fr: 'Noir' } },
  { color: '#07111E', labels: { es: 'Abisal', en: 'Abyss', fr: 'Abysse' } },
  { color: '#1A0728', labels: { es: 'Púrpura', en: 'Purple', fr: 'Pourpre' } },
];

const SCANLINE_LABELS: Record<
  Locale,
  {
    engineLabel: string;
    tabLabel: string;
    sectionTitle: string;
    lineCount: string;
    waveAmplitude: string;
    reliefHeight: string;
    waveFrequency: string;
    chromaticShift: string;
    reflectionIntensity: string;
    smearAmount: string;
    lineGlow: string;
    colorMix: string;
    bgColor: string;
    subTabWaves: string;
    subTabColor: string;
    paletteLabel: string;
    palettes: Record<ScanlineColorPaletteId, string>;
    hueShift: string;
    colorSaturation: string;
    colorContrast: string;
    colorReset: string;
    animateOn: string;
    animateOff: string;
    exportHd: string;
    exportUltra: string;
    reset: string;
  }
> = {
  es: {
    engineLabel: 'Ondas',
    tabLabel: 'Ondas',
    sectionTitle: 'Ondas · Refracción 3D',
    lineCount: 'Líneas horizontales',
    waveAmplitude: 'Amplitud de onda',
    reliefHeight: 'Relieve vertical 3D',
    waveFrequency: 'Frecuencia de onda',
    chromaticShift: 'Eco cromático',
    reflectionIntensity: 'Reflejos Sobel',
    smearAmount: 'Arrastre líquido',
    lineGlow: 'Brillo de líneas',
    colorMix: 'Mezcla color foto',
    bgColor: 'Fondo base',
    subTabWaves: 'Ondas 3D',
    subTabColor: 'Tratamiento Color',
    paletteLabel: 'Paleta espectral',
    palettes: {
      iridescent: 'Iridiscente (Original)',
      'true-photo': 'Foto Natural',
      'cyber-neon': 'Ciber Neón',
      'solar-gold': 'Oro Solar',
      'arctic-aurora': 'Aurora Polar',
      'silver-mono': 'Plata Editorial',
    },
    hueShift: 'Rotación de matiz',
    colorSaturation: 'Saturación espectral',
    colorContrast: 'Contraste lumínico',
    colorReset: 'Color original',
    animateOn: 'Pausar onda',
    animateOff: 'Animar onda',
    exportHd: 'Descargar PNG HD 2x (Ondas)',
    exportUltra: 'Descargar PNG Ultra 3x',
    reset: 'Restablecer',
  },
  en: {
    engineLabel: 'Waves',
    tabLabel: 'Waves',
    sectionTitle: 'Waves · 3D Refraction',
    lineCount: 'Horizontal lines',
    waveAmplitude: 'Wave amplitude',
    reliefHeight: '3D vertical relief',
    waveFrequency: 'Wave frequency',
    chromaticShift: 'Chromatic shift',
    reflectionIntensity: 'Sobel reflections',
    smearAmount: 'Liquid smear',
    lineGlow: 'Line glow',
    colorMix: 'Original color mix',
    bgColor: 'Base background',
    subTabWaves: '3D Waves',
    subTabColor: 'Color Treatment',
    paletteLabel: 'Spectral palette',
    palettes: {
      iridescent: 'Iridescent (Original)',
      'true-photo': 'Natural Photo',
      'cyber-neon': 'Cyber Neon',
      'solar-gold': 'Solar Gold',
      'arctic-aurora': 'Arctic Aurora',
      'silver-mono': 'Silver Mono',
    },
    hueShift: 'Hue rotation',
    colorSaturation: 'Spectral saturation',
    colorContrast: 'Luma contrast',
    colorReset: 'Original color',
    animateOn: 'Pause wave',
    animateOff: 'Animate wave',
    exportHd: 'Download HD 2x PNG (Waves)',
    exportUltra: 'Download Ultra 3x PNG',
    reset: 'Reset',
  },
  fr: {
    engineLabel: 'Ondes',
    tabLabel: 'Ondes',
    sectionTitle: 'Ondes · Réfraction 3D',
    lineCount: 'Lignes horizontales',
    waveAmplitude: 'Amplitude d’onde',
    reliefHeight: 'Relief 3D vertical',
    waveFrequency: 'Fréquence d’onde',
    chromaticShift: 'Écho chromatique',
    reflectionIntensity: 'Reflets Sobel',
    smearAmount: 'Traînée liquide',
    lineGlow: 'Éclat des lignes',
    colorMix: 'Mix couleur photo',
    bgColor: 'Fond de base',
    subTabWaves: 'Ondes 3D',
    subTabColor: 'Traitement Couleur',
    paletteLabel: 'Palette spectrale',
    palettes: {
      iridescent: 'Iridescent (Original)',
      'true-photo': 'Photo Naturelle',
      'cyber-neon': 'Cyber Néon',
      'solar-gold': 'Or Solaire',
      'arctic-aurora': 'Aurore Polaire',
      'silver-mono': 'Argent Éditorial',
    },
    hueShift: 'Rotation de teinte',
    colorSaturation: 'Saturation spectrale',
    colorContrast: 'Contraste lumineux',
    colorReset: 'Couleur originale',
    animateOn: 'Pause onde',
    animateOff: 'Animer onde',
    exportHd: 'Télécharger PNG HD 2x (Ondes)',
    exportUltra: 'Télécharger PNG Ultra 3x',
    reset: 'Réinitialiser',
  },
};

const DEFAULT_ECHO_OPTIONS: Required<Omit<SilhouetteEchoOptions, 'externalMask'>> & {
  externalMask: HTMLImageElement | null;
} = {
  layerCount: 18,
  stepDistance: 13,
  echoAngle: 176,
  scaleSpread: -0.13,
  silhouetteThreshold: 0.18,
  shadowDepth: 0.65,
  photoShading: 0.55,
  rimGlow: 0.72,
  grainAmount: 0.09,
  frontPhotoMix: 0.78,
  bgTop: '#DE4B24',
  bgBottom: '#EE7634',
  externalMask: null,
};

const ECHO_BG_PRESETS: { top: string; bottom: string; labels: Record<Locale, string> }[] = [
  { top: '#DE4B24', bottom: '#EE7634', labels: { es: 'Terracota', en: 'Terracotta', fr: 'Terre cuite' } },
  { top: '#C92A42', bottom: '#F07B3F', labels: { es: 'Ocaso', en: 'Sunset', fr: 'Crépuscule' } },
  { top: '#0F2027', bottom: '#2C5364', labels: { es: 'Abisal', en: 'Abyss', fr: 'Abysse' } },
  { top: '#0b0d13', bottom: '#1f3b60', labels: { es: 'Noche', en: 'Night', fr: 'Nuit' } },
];

const ECHO_LABELS: Record<
  Locale,
  {
    engineLabel: string;
    tabLabel: string;
    sectionTitle: string;
    layerCount: string;
    stepDistance: string;
    echoAngle: string;
    scaleSpread: string;
    silhouetteThreshold: string;
    shadowDepth: string;
    photoShading: string;
    rimGlow: string;
    grainAmount: string;
    frontPhotoMix: string;
    bgColor: string;
    maskLabel: string;
    maskUpload: string;
    maskClear: string;
    exportHd: string;
    exportUltra: string;
    reset: string;
  }
> = {
  es: {
    engineLabel: 'Siluetas',
    tabLabel: 'Siluetas',
    sectionTitle: 'Siluetas · Cascada Eco',
    layerCount: 'Capas de eco',
    stepDistance: 'Separación',
    echoAngle: 'Ángulo de eco',
    scaleSpread: 'Expansión de escala',
    silhouetteThreshold: 'Umbral de silueta',
    shadowDepth: 'Profundidad sombra',
    photoShading: 'Relieve lumínico',
    rimGlow: 'Halo de contorno',
    grainAmount: 'Grano analógico',
    frontPhotoMix: 'Silueta original',
    bgColor: 'Fondo degradado',
    maskLabel: 'Máscara externa (opcional)',
    maskUpload: 'Subir máscara',
    maskClear: 'Quitar',
    exportHd: 'Descargar PNG HD 2x (Siluetas)',
    exportUltra: 'Descargar PNG Ultra 3x',
    reset: 'Restablecer',
  },
  en: {
    engineLabel: 'Silhouettes',
    tabLabel: 'Silhouettes',
    sectionTitle: 'Silhouettes · Echo Cascade',
    layerCount: 'Echo layers',
    stepDistance: 'Step distance',
    echoAngle: 'Echo angle',
    scaleSpread: 'Scale spread',
    silhouetteThreshold: 'Silhouette threshold',
    shadowDepth: 'Shadow depth',
    photoShading: 'Photo shading',
    rimGlow: 'Rim glow',
    grainAmount: 'Analog grain',
    frontPhotoMix: 'Original subject',
    bgColor: 'Gradient background',
    maskLabel: 'External mask (optional)',
    maskUpload: 'Upload mask',
    maskClear: 'Clear',
    exportHd: 'Download HD 2x PNG (Silhouettes)',
    exportUltra: 'Download Ultra 3x PNG',
    reset: 'Reset',
  },
  fr: {
    engineLabel: 'Silhouettes',
    tabLabel: 'Silhouettes',
    sectionTitle: 'Silhouettes · Cascade Écho',
    layerCount: 'Couches d’écho',
    stepDistance: 'Espacement',
    echoAngle: 'Angle d’écho',
    scaleSpread: 'Expansion d’échelle',
    silhouetteThreshold: 'Seuil silhouette',
    shadowDepth: 'Profondeur ombre',
    photoShading: 'Modelé lumineux',
    rimGlow: 'Halo de contour',
    grainAmount: 'Grain analogique',
    frontPhotoMix: 'Sujet original',
    bgColor: 'Fond dégradé',
    maskLabel: 'Masque externe (optionnel)',
    maskUpload: 'Charger masque',
    maskClear: 'Retirer',
    exportHd: 'Télécharger PNG HD 2x (Silhouettes)',
    exportUltra: 'Télécharger PNG Ultra 3x',
    reset: 'Réinitialiser',
  },
};

const DEFAULT_FLUID_DROPS: FluidDropPoint[] = [
  { x: 0.5, y: 0.42, phaseOffset: 0 },
];

const DEFAULT_FLUID_OPTIONS: Required<GlassWarpOptions> = {
  texture: 'water-ripples',
  distortion: 19,
  smoothness: 13,
  scale: 76,
  invert: false,
  waveFlow: 0.55,
  preservation: 0.72,
  waterSheen: 0.3,
  dispersion: 0.06,
  transparency: 0,
  dropOrigins: DEFAULT_FLUID_DROPS,
};

const FLUID_LABELS: Record<
  Locale,
  {
    engineLabel: string;
    tabLabel: string;
    sectionTitle: string;
    textureLabel: string;
    textures: Record<'water-ripples' | 'pond-drops', { name: string; desc: string }>;
    distortion: string;
    smoothness: string;
    scale: string;
    waveFlow: string;
    preservation: string;
    waterSheen: string;
    dispersion: string;
    transparency: string;
    brushTitle: string;
    brushHint: string;
    brushAdd: string;
    brushErase: string;
    brushSize: string;
    brushTransparency: string;
    showMask: string;
    clearMask: string;
    invert: string;
    dropsLabel: string;
    dropsHint: string;
    addDrop: string;
    clearDrops: string;
    animateOn: string;
    animateOff: string;
    exportHd: string;
    exportUltra: string;
    reset: string;
  }
> = {
  es: {
    engineLabel: 'Fluido',
    tabLabel: 'Fluido',
    sectionTitle: 'Fluido · Refracción Cristal',
    textureLabel: 'Patrón de fluido',
    textures: {
      'water-ripples': { name: 'Ondas agua', desc: 'Flujo orgánico y arcos' },
      'pond-drops': { name: 'Gotas estanque', desc: 'Anillos concéntricos' },
    },
    distortion: 'Distorsión',
    smoothness: 'Suavizado',
    scale: 'Escala de ondas',
    waveFlow: 'Flujo orgánico',
    preservation: 'Nitidez interior',
    waterSheen: 'Brillo de agua',
    dispersion: 'Dispersión RGB',
    transparency: 'Transparencia global',
    brushTitle: 'Pincel Transparencia',
    brushHint: 'Pinta sobre ojos o rostro para transparentar el fluido y revelar la foto nítida',
    brushAdd: '+ Pintar',
    brushErase: '− Borrar',
    brushSize: 'Tamaño pincel',
    brushTransparency: 'Transparencia pincel',
    showMask: 'Ver zona',
    clearMask: 'Limpiar',
    invert: 'Invertir refracción',
    dropsLabel: 'Puntos de gota',
    dropsHint: 'Toca el lienzo para añadir gotas (máx. 5)',
    addDrop: '+ Gota',
    clearDrops: '1 centro',
    animateOn: 'Pausar agua',
    animateOff: 'Animar agua',
    exportHd: 'Descargar PNG HD 2x (Fluido)',
    exportUltra: 'Descargar PNG Ultra 3x',
    reset: 'Restablecer',
  },
  en: {
    engineLabel: 'Fluid',
    tabLabel: 'Fluid',
    sectionTitle: 'Fluid · Glass Refraction',
    textureLabel: 'Fluid pattern',
    textures: {
      'water-ripples': { name: 'Water ripples', desc: 'Organic arcs & flow' },
      'pond-drops': { name: 'Pond drops', desc: 'Concentric rings' },
    },
    distortion: 'Distortion',
    smoothness: 'Smoothness',
    scale: 'Wave scale',
    waveFlow: 'Organic flow',
    preservation: 'Inner sharpness',
    waterSheen: 'Water sheen',
    dispersion: 'RGB dispersion',
    transparency: 'Global transparency',
    brushTitle: 'Transparency Brush',
    brushHint: 'Paint over eyes or face to make the fluid transparent and reveal crisp details',
    brushAdd: '+ Paint',
    brushErase: '− Erase',
    brushSize: 'Brush size',
    brushTransparency: 'Brush transparency',
    showMask: 'Show zone',
    clearMask: 'Clear',
    invert: 'Invert refraction',
    dropsLabel: 'Drop points',
    dropsHint: 'Tap canvas to place drops (max 5)',
    addDrop: '+ Drop',
    clearDrops: '1 center',
    animateOn: 'Pause water',
    animateOff: 'Animate water',
    exportHd: 'Download HD 2x PNG (Fluid)',
    exportUltra: 'Download Ultra 3x PNG',
    reset: 'Reset',
  },
  fr: {
    engineLabel: 'Fluide',
    tabLabel: 'Fluide',
    sectionTitle: 'Fluide · Réfraction Verre',
    textureLabel: 'Motif de fluide',
    textures: {
      'water-ripples': { name: 'Ondes d’eau', desc: 'Flux organique et arcs' },
      'pond-drops': { name: 'Gouttes bassin', desc: 'Anneaux concentriques' },
    },
    distortion: 'Distorsion',
    smoothness: 'Lissage',
    scale: 'Échelle des ondes',
    waveFlow: 'Flux organique',
    preservation: 'Netteté intérieure',
    waterSheen: 'Éclat de l’eau',
    dispersion: 'Dispersion RVB',
    transparency: 'Transparence globale',
    brushTitle: 'Pinceau Transparence',
    brushHint: 'Peignez sur les yeux ou le visage pour rendre le fluide transparent et net',
    brushAdd: '+ Peindre',
    brushErase: '− Effacer',
    brushSize: 'Taille pinceau',
    brushTransparency: 'Transparence pinceau',
    showMask: 'Voir zone',
    clearMask: 'Effacer',
    invert: 'Inverser réfraction',
    dropsLabel: 'Points de goutte',
    dropsHint: 'Touchez le canevas pour ajouter des gouttes (max 5)',
    addDrop: '+ Goutte',
    clearDrops: '1 centre',
    animateOn: 'Pause eau',
    animateOff: 'Animer l’eau',
    exportHd: 'Télécharger PNG HD 2x (Fluide)',
    exportUltra: 'Télécharger PNG Ultra 3x',
    reset: 'Réinitialiser',
  },
};

const FLUTED_LABELS: Record<
  Locale,
  {
    engineLabel: string;
    tabLabel: string;
    sectionTitle: string;
    presetsLabel: string;
    presetEditorial: string;
    presetLens: string;
    presetNoir: string;
    profileLabel: string;
    profiles: Record<FlutedProfileId, string>;
    gradeLabel: string;
    grades: Record<FlutedGradeId, string>;
    ribCount: string;
    streakLength: string;
    gradientOpacity: string;
    refractionShift: string;
    ribAngle: string;
    ribShading: string;
    focusClear: string;
    focusHint: string;
    brushTitle: string;
    brushHint: string;
    brushAdd: string;
    brushErase: string;
    brushSize: string;
    brushTransparency: string;
    showMask: string;
    clearMask: string;
    chromaticShift: string;
    filmGrain: string;
    exportHd: string;
    exportUltra: string;
    reset: string;
  }
> = {
  es: {
    engineLabel: 'Vidrio',
    tabLabel: 'Vidrio',
    sectionTitle: 'Vidrio · Cristal Estriado',
    presetsLabel: 'Estilos rápidos',
    presetEditorial: 'Editorial',
    presetLens: 'Lente 3D',
    presetNoir: 'Noir',
    profileLabel: 'Perfil óptico',
    profiles: {
      cylinder: 'Cilindro',
      reeded: 'Estriado',
      sawtooth: 'Prisma',
    },
    gradeLabel: 'Coloración',
    grades: {
      'editorial-cyan': 'Cian Editorial',
      original: 'Original',
      'silver-noir': 'Plata Noir',
    },
    ribCount: 'Estrías de vidrio',
    streakLength: 'Estirado vertical',
    gradientOpacity: 'Opacidad vidrio',
    refractionShift: 'Refracción',
    ribAngle: 'Ángulo',
    ribShading: 'Relieve especular',
    focusClear: 'Claridad focal',
    focusHint: 'Arrastra en el lienzo para mover el foco radial',
    brushTitle: 'Pincel Transparencia',
    brushHint: 'Pinta sobre ojos o rostro para transparentar el vidrio y revelar la foto nítida',
    brushAdd: '+ Pintar',
    brushErase: '− Borrar',
    brushSize: 'Tamaño pincel',
    brushTransparency: 'Transparencia pincel',
    showMask: 'Ver zona',
    clearMask: 'Limpiar',
    chromaticShift: 'Aberración RGB',
    filmGrain: 'Grano analógico',
    exportHd: 'Descargar PNG HD 2x (Vidrio)',
    exportUltra: 'Descargar PNG Ultra 3x',
    reset: 'Restablecer',
  },
  en: {
    engineLabel: 'Fluted',
    tabLabel: 'Fluted',
    sectionTitle: 'Fluted · Editorial Glass',
    presetsLabel: 'Quick presets',
    presetEditorial: 'Editorial',
    presetLens: '3D Lens',
    presetNoir: 'Noir',
    profileLabel: 'Rib profile',
    profiles: {
      cylinder: 'Cylinder',
      reeded: 'Reeded',
      sawtooth: 'Prism',
    },
    gradeLabel: 'Color grade',
    grades: {
      'editorial-cyan': 'Editorial Cyan',
      original: 'Original',
      'silver-noir': 'Silver Noir',
    },
    ribCount: 'Glass ribs',
    streakLength: 'Vertical streak',
    gradientOpacity: 'Glass opacity',
    refractionShift: 'Refraction',
    ribAngle: 'Angle',
    ribShading: 'Specular shading',
    focusClear: 'Focus clarity',
    focusHint: 'Drag on canvas to move radial focus',
    brushTitle: 'Transparency Brush',
    brushHint: 'Paint over eyes or face to make the glass transparent and reveal crisp details',
    brushAdd: '+ Paint',
    brushErase: '− Erase',
    brushSize: 'Brush size',
    brushTransparency: 'Brush transparency',
    showMask: 'Show zone',
    clearMask: 'Clear',
    chromaticShift: 'Chromatic RGB',
    filmGrain: 'Film grain',
    exportHd: 'Download HD 2x PNG (Fluted)',
    exportUltra: 'Download Ultra 3x PNG',
    reset: 'Reset',
  },
  fr: {
    engineLabel: 'Verre',
    tabLabel: 'Verre',
    sectionTitle: 'Verre · Verre Cannelé',
    presetsLabel: 'Styles rapides',
    presetEditorial: 'Éditorial',
    presetLens: 'Lentille 3D',
    presetNoir: 'Noir',
    profileLabel: 'Profil optique',
    profiles: {
      cylinder: 'Cylindre',
      reeded: 'Cannelé',
      sawtooth: 'Prisme',
    },
    gradeLabel: 'Étalonnage',
    grades: {
      'editorial-cyan': 'Cyan Éditorial',
      original: 'Original',
      'silver-noir': 'Argent Noir',
    },
    ribCount: 'Cannelures',
    streakLength: 'Étirement vertical',
    gradientOpacity: 'Opacité verre',
    refractionShift: 'Réfraction',
    ribAngle: 'Angle',
    ribShading: 'Relief spéculaire',
    focusClear: 'Clarté focale',
    focusHint: 'Glissez sur le canevas pour déplacer le foyer radial',
    brushTitle: 'Pinceau Transparence',
    brushHint: 'Peignez sur les yeux ou le visage pour rendre le verre transparent et net',
    brushAdd: '+ Peindre',
    brushErase: '− Effacer',
    brushSize: 'Taille pinceau',
    brushTransparency: 'Transparence pinceau',
    showMask: 'Voir zone',
    clearMask: 'Effacer',
    chromaticShift: 'Aberration RVB',
    filmGrain: 'Grain argentique',
    exportHd: 'Télécharger PNG HD 2x (Verre)',
    exportUltra: 'Télécharger PNG Ultra 3x',
    reset: 'Réinitialiser',
  },
};

const OIL_PALETTE_SWATCHES: Record<ImpastoPaletteId, string[]> = {
  'true-oil': ['#8B5E3C', '#C49A6C', '#E6D2B5', '#2F2626'],
  'fauvist-vivid': ['#1E46B8', '#C81E2E', '#18B8D8', '#F7E84A'],
  'warm-expressionist': ['#A83A20', '#E89230', '#F0B248', '#FCE07E'],
  'nocturne-cobalt': ['#121C3E', '#1A3E8A', '#4488C6', '#F2DE84'],
};

const OIL_LABELS: Record<
  Locale,
  {
    engineLabel: string;
    tabLabel: string;
    sectionTitle: string;
    paletteLabel: string;
    palettes: Record<ImpastoPaletteId, string>;
    strokeScale: string;
    impastoRelief: string;
    fauvistMix: string;
    detailPrecision: string;
    contourInk: string;
    backgroundMood: string;
    canvasWeave: string;
    newBrushwork: string;
    brushTitle: string;
    brushHint: string;
    brushAdd: string;
    brushErase: string;
    brushSize: string;
    brushTransparency: string;
    showMask: string;
    clearMask: string;
    exportHd: string;
    exportUltra: string;
    reset: string;
  }
> = {
  es: {
    engineLabel: 'Óleo',
    tabLabel: 'Óleo',
    sectionTitle: 'Óleo · Impasto Espátula',
    paletteLabel: 'Paleta de óleo',
    palettes: {
      'true-oil': 'Óleo Natural',
      'fauvist-vivid': 'Fauvista Vivo',
      'warm-expressionist': 'Expresionista Cálido',
      'nocturne-cobalt': 'Nocturno Cobalto',
    },
    strokeScale: 'Tamaño de pincelada',
    impastoRelief: 'Relieve impasto 3D',
    fauvistMix: 'Mezcla cromática',
    detailPrecision: 'Detalle en rostro',
    contourInk: 'Tinta de contornos',
    backgroundMood: 'Atmósfera fondo',
    canvasWeave: 'Trama de lienzo',
    newBrushwork: 'Nueva pincelada',
    brushTitle: 'Pincel Ojos / Detalle',
    brushHint: 'Pinta sobre ojos y hocico para definirlos con pincel fino',
    brushAdd: '+ Pintar',
    brushErase: '− Borrar',
    brushSize: 'Tamaño pincel',
    brushTransparency: 'Transparencia pincel',
    showMask: 'Ver zona',
    clearMask: 'Limpiar',
    exportHd: 'Descargar PNG HD 2x (Óleo)',
    exportUltra: 'Descargar PNG Ultra 3x',
    reset: 'Restablecer',
  },
  en: {
    engineLabel: 'Oil',
    tabLabel: 'Oil',
    sectionTitle: 'Oil · Palette-Knife Impasto',
    paletteLabel: 'Oil palette',
    palettes: {
      'true-oil': 'True Oil',
      'fauvist-vivid': 'Fauvist Vivid',
      'warm-expressionist': 'Warm Expressionist',
      'nocturne-cobalt': 'Nocturne Cobalt',
    },
    strokeScale: 'Brushstroke scale',
    impastoRelief: '3D impasto relief',
    fauvistMix: 'Palette mix',
    detailPrecision: 'Facial detail',
    contourInk: 'Contour ink',
    backgroundMood: 'Background mood',
    canvasWeave: 'Canvas weave',
    newBrushwork: 'New strokes',
    brushTitle: 'Eyes / Detail Brush',
    brushHint: 'Paint over eyes & nose for crisp fine brushwork',
    brushAdd: '+ Paint',
    brushErase: '− Erase',
    brushSize: 'Brush size',
    brushTransparency: 'Brush transparency',
    showMask: 'Show zone',
    clearMask: 'Clear',
    exportHd: 'Download HD 2x PNG (Oil)',
    exportUltra: 'Download Ultra 3x PNG',
    reset: 'Reset',
  },
  fr: {
    engineLabel: 'Huile',
    tabLabel: 'Huile',
    sectionTitle: 'Huile · Empâtement Couteau',
    paletteLabel: 'Palette huile',
    palettes: {
      'true-oil': 'Huile Naturelle',
      'fauvist-vivid': 'Fauve Vif',
      'warm-expressionist': 'Expressionniste Chaud',
      'nocturne-cobalt': 'Nocturne Cobalt',
    },
    strokeScale: 'Taille des touches',
    impastoRelief: 'Relief empâtement 3D',
    fauvistMix: 'Mix chromatique',
    detailPrecision: 'Détail du sujet',
    contourInk: 'Encre de contour',
    backgroundMood: 'Ambiance de fond',
    canvasWeave: 'Trame de toile',
    newBrushwork: 'Nouvelles touches',
    brushTitle: 'Pinceau Yeux / Détail',
    brushHint: 'Peignez sur les yeux et le museau pour un détail fin',
    brushAdd: '+ Peindre',
    brushErase: '− Effacer',
    brushSize: 'Taille pinceau',
    brushTransparency: 'Transparence pinceau',
    showMask: 'Voir zone',
    clearMask: 'Effacer',
    exportHd: 'Télécharger PNG HD 2x (Huile)',
    exportUltra: 'Télécharger PNG Ultra 3x',
    reset: 'Réinitialiser',
  },
};

const DOT_BG_PRESETS: { color: string; labels: Record<Locale, string> }[] = [
  { color: '#000000', labels: { es: 'Negro', en: 'Black', fr: 'Noir' } },
  { color: '#0b0d13', labels: { es: 'Noche', en: 'Night', fr: 'Nuit' } },
  { color: '#1b2030', labels: { es: 'Grafito', en: 'Graphite', fr: 'Graphite' } },
  { color: '#ffffff', labels: { es: 'Blanco', en: 'White', fr: 'Blanc' } },
];

const WIND_LABELS: Record<
  Locale,
  {
    engineLabel: string;
    sectionTitle: string;
    newWind: string;
    reset: string;
    gradeLabel: string;
    grades: Record<MotionGradeId, string>;
    angle: string;
    trailLength: string;
    bandCount: string;
    jaggedness: string;
    motionBlur: string;
    dissolveDepth: string;
    echoSteps: string;
    originHint: string;
    brushAdd: string;
    brushErase: string;
    brushSize: string;
    brushTransparency: string;
    showMask: string;
    clearMask: string;
    brushHint: string;
    exportHd: string;
    exportUltra: string;
  }
> = {
  es: {
    engineLabel: 'Viento',
    sectionTitle: 'Viento · Arrastre Cinético',
    newWind: 'Nueva ráfaga',
    reset: 'Restablecer',
    gradeLabel: 'Acabado cromático',
    grades: {
      'editorial-cool': 'Editorial',
      original: 'Original',
      'silver-noir': 'Noir B&N',
    },
    angle: 'Dirección del viento',
    trailLength: 'Longitud de estela',
    bandCount: 'Bandas de viento',
    jaggedness: 'Irregularidad',
    motionBlur: 'Desenfoque cinético',
    dissolveDepth: 'Profundidad disolución',
    echoSteps: 'Ecos pictóricos',
    originHint: 'Toca o arrastra el lienzo para fijar el borde nítido',
    brushAdd: '+ Proteger foto',
    brushErase: '− Borrar zona',
    brushSize: 'Tamaño pincel',
    brushTransparency: 'Fuerza de protección',
    showMask: 'Ver máscara',
    clearMask: 'Limpiar máscara',
    brushHint: 'Pinta sobre ojos o perfil para mantenerlos nítidos frente al viento.',
    exportHd: 'Descargar PNG HD 2x (Viento)',
    exportUltra: 'Descargar PNG Ultra 3x',
  },
  en: {
    engineLabel: 'Wind',
    sectionTitle: 'Wind · Kinetic Shred',
    newWind: 'New gust',
    reset: 'Reset',
    gradeLabel: 'Color grade',
    grades: {
      'editorial-cool': 'Editorial',
      original: 'Original',
      'silver-noir': 'Noir B&W',
    },
    angle: 'Wind angle',
    trailLength: 'Trail length',
    bandCount: 'Wind bands',
    jaggedness: 'Gust jaggedness',
    motionBlur: 'Shutter blur',
    dissolveDepth: 'Dissolve depth',
    echoSteps: 'Echo steps',
    originHint: 'Tap or drag on the canvas to anchor the sharp leading edge',
    brushAdd: '+ Protect photo',
    brushErase: '− Erase mask',
    brushSize: 'Brush size',
    brushTransparency: 'Protection strength',
    showMask: 'Show mask',
    clearMask: 'Clear mask',
    brushHint: 'Paint over eyes or front profile to keep them razor sharp.',
    exportHd: 'Download HD 2x PNG (Wind)',
    exportUltra: 'Download Ultra 3x PNG',
  },
  fr: {
    engineLabel: 'Vent',
    sectionTitle: 'Vent · Traînée Cinétique',
    newWind: 'Nouvelle rafale',
    reset: 'Réinitialiser',
    gradeLabel: 'Rendu couleur',
    grades: {
      'editorial-cool': 'Éditorial',
      original: 'Original',
      'silver-noir': 'Noir N&B',
    },
    angle: 'Angle du vent',
    trailLength: 'Longueur de traînée',
    bandCount: 'Bandes de vent',
    jaggedness: 'Irrégularité',
    motionBlur: 'Flou cinétique',
    dissolveDepth: 'Profondeur dissolution',
    echoSteps: 'Échos picturaux',
    originHint: 'Touchez ou glissez pour fixer le bord net',
    brushAdd: '+ Protéger photo',
    brushErase: '− Effacer zone',
    brushSize: 'Taille pinceau',
    brushTransparency: 'Force de protection',
    showMask: 'Voir masque',
    clearMask: 'Effacer masque',
    brushHint: 'Peignez sur les yeux ou le profil pour les garder nets.',
    exportHd: 'Télécharger PNG HD 2x (Vent)',
    exportUltra: 'Télécharger PNG Ultra 3x',
  },
};

const MATRIX_LABELS: Record<
  Locale,
  {
    engineLabel: string;
    sectionTitle: string;
    newSeed: string;
    reset: string;
    paletteLabel: string;
    palettes: Record<MatrixPaletteId, string>;
    glyphSetLabel: string;
    glyphSets: Record<MatrixGlyphSetId, string>;
    cellDensity: string;
    chromaSpread: string;
    glyphContrast: string;
    shadowCutoff: string;
    ditherBreakup: string;
    phosphorGlow: string;
    gridLines: string;
    vignetteHud: string;
    originHint: string;
    brushAdd: string;
    brushErase: string;
    brushSize: string;
    brushTransparency: string;
    showMask: string;
    clearMask: string;
    brushHint: string;
    exportHd: string;
    exportUltra: string;
  }
> = {
  es: {
    engineLabel: 'Matriz',
    sectionTitle: 'Matriz · Subpíxel RGB',
    newSeed: 'Nueva trama',
    reset: 'Restablecer',
    paletteLabel: 'Paleta CRT / LED',
    palettes: {
      'rgb-split': 'RGB Split',
      'photo-rgb': 'Foto RGB',
      'thermal-crt': 'Térmica',
      'acid-mono': 'Ácido Mono',
    },
    glyphSetLabel: 'Micro-glifos',
    glyphSets: {
      'micro-tech': 'Micro Tech',
      'ascii-dense': 'Glifo Denso',
      'dots-only': 'Puntos LED',
    },
    cellDensity: 'Densidad de celdas',
    chromaSpread: 'Dispersión RGB',
    glyphContrast: 'Contraste de glifos',
    shadowCutoff: 'Corte de negro',
    ditherBreakup: 'Trama dither',
    phosphorGlow: 'Brillo fósforo',
    gridLines: 'Rejilla CRT',
    vignetteHud: 'Viñeta & HUD',
    originHint: 'Toca o arrastra el lienzo para mover el centro óptico RGB',
    brushAdd: '+ Proteger foto',
    brushErase: '− Borrar zona',
    brushSize: 'Tamaño pincel',
    brushTransparency: 'Fuerza de protección',
    showMask: 'Ver máscara',
    clearMask: 'Limpiar máscara',
    brushHint: 'Pinta sobre ojos o detalles para revelar la fotografía original.',
    exportHd: 'Descargar PNG HD 2x (Matriz)',
    exportUltra: 'Descargar PNG Ultra 3x',
  },
  en: {
    engineLabel: 'Matrix',
    sectionTitle: 'Matrix · RGB Subpixel',
    newSeed: 'New matrix',
    reset: 'Reset',
    paletteLabel: 'CRT / LED palette',
    palettes: {
      'rgb-split': 'RGB Split',
      'photo-rgb': 'Photo RGB',
      'thermal-crt': 'Thermal',
      'acid-mono': 'Acid Mono',
    },
    glyphSetLabel: 'Micro-glyphs',
    glyphSets: {
      'micro-tech': 'Micro Tech',
      'ascii-dense': 'Dense Glyph',
      'dots-only': 'Pixel Dots',
    },
    cellDensity: 'Cell density',
    chromaSpread: 'Chroma spread',
    glyphContrast: 'Glyph contrast',
    shadowCutoff: 'Shadow void',
    ditherBreakup: 'Dither breakup',
    phosphorGlow: 'Phosphor glow',
    gridLines: 'CRT grid lines',
    vignetteHud: 'Vignette & HUD',
    originHint: 'Tap or drag on the canvas to move the RGB optical center',
    brushAdd: '+ Protect photo',
    brushErase: '− Erase mask',
    brushSize: 'Brush size',
    brushTransparency: 'Protection strength',
    showMask: 'Show mask',
    clearMask: 'Clear mask',
    brushHint: 'Paint over eyes or details to reveal the original photo.',
    exportHd: 'Download HD 2x PNG (Matrix)',
    exportUltra: 'Download Ultra 3x PNG',
  },
  fr: {
    engineLabel: 'Matrice',
    sectionTitle: 'Matrice · Sous-pixel RGB',
    newSeed: 'Nouvelle trame',
    reset: 'Réinitialiser',
    paletteLabel: 'Palette CRT / LED',
    palettes: {
      'rgb-split': 'RGB Split',
      'photo-rgb': 'Photo RGB',
      'thermal-crt': 'Thermique',
      'acid-mono': 'Acide Mono',
    },
    glyphSetLabel: 'Micro-glyphes',
    glyphSets: {
      'micro-tech': 'Micro Tech',
      'ascii-dense': 'Glyphe Dense',
      'dots-only': 'Points LED',
    },
    cellDensity: 'Densité cellules',
    chromaSpread: 'Dispersion RGB',
    glyphContrast: 'Contraste glyphes',
    shadowCutoff: 'Seuil noir',
    ditherBreakup: 'Tramage dither',
    phosphorGlow: 'Lueur phosphore',
    gridLines: 'Grille CRT',
    vignetteHud: 'Vignette & HUD',
    originHint: 'Touchez ou glissez pour déplacer le centre optique RGB',
    brushAdd: '+ Protéger photo',
    brushErase: '− Effacer zone',
    brushSize: 'Taille pinceau',
    brushTransparency: 'Force de protection',
    showMask: 'Voir masque',
    clearMask: 'Effacer masque',
    brushHint: 'Peignez sur les yeux ou détails pour révéler la photo.',
    exportHd: 'Télécharger PNG HD 2x (Matrice)',
    exportUltra: 'Télécharger PNG Ultra 3x',
  },
};

const TEAR_LABELS: Record<
  Locale,
  {
    engineLabel: string;
    sectionTitle: string;
    newTear: string;
    reset: string;
    gradeLabel: string;
    grades: Record<CollageGradeId, string>;
    displaceAmount: string;
    tearScale: string;
    echoFragments: string;
    edgeStretch: string;
    smearCream: string;
    whitePeel: string;
    inkEdges: string;
    originHint: string;
    brushAdd: string;
    brushErase: string;
    brushSize: string;
    brushTransparency: string;
    showMask: string;
    clearMask: string;
    brushHint: string;
    exportHd: string;
    exportUltra: string;
  }
> = {
  es: {
    engineLabel: 'Rasgado',
    sectionTitle: 'Rasgado · Collage Acrílico',
    newTear: 'Nuevo rasgado',
    reset: 'Restablecer',
    gradeLabel: 'Acabado de placa',
    grades: {
      'silver-bw': 'Plata B&N',
      'warm-plate': 'Barita Cálida',
      'original-color': 'Color',
    },
    displaceAmount: 'Desplazamiento',
    tearScale: 'Escala de rasgado',
    echoFragments: 'Fragmentos eco',
    edgeStretch: 'Estirado superior',
    smearCream: 'Crema porcelana',
    whitePeel: 'Gesso blanco',
    inkEdges: 'Bordes de tinta',
    originHint: 'Toca o arrastra el lienzo para mover el punto focal',
    brushAdd: '+ Proteger foto',
    brushErase: '− Borrar zona',
    brushSize: 'Tamaño pincel',
    brushTransparency: 'Fuerza de protección',
    showMask: 'Ver máscara',
    clearMask: 'Limpiar máscara',
    brushHint: 'Pinta sobre ojos o detalles para mantener la foto intacta bajo el rasgado.',
    exportHd: 'Descargar PNG HD 2x (Rasgado)',
    exportUltra: 'Descargar PNG Ultra 3x',
  },
  en: {
    engineLabel: 'Tear',
    sectionTitle: 'Tear · Acrylic Collage',
    newTear: 'New tear',
    reset: 'Reset',
    gradeLabel: 'Plate grade',
    grades: {
      'silver-bw': 'Silver B&W',
      'warm-plate': 'Warm Plate',
      'original-color': 'Color',
    },
    displaceAmount: 'Displace amount',
    tearScale: 'Tear scale',
    echoFragments: 'Echo fragments',
    edgeStretch: 'Top edge stretch',
    smearCream: 'Porcelain smear',
    whitePeel: 'White gesso peel',
    inkEdges: 'Ink fracture edges',
    originHint: 'Tap or drag on the canvas to move the focal point',
    brushAdd: '+ Protect photo',
    brushErase: '− Erase mask',
    brushSize: 'Brush size',
    brushTransparency: 'Protection strength',
    showMask: 'Show mask',
    clearMask: 'Clear mask',
    brushHint: 'Paint over eyes or key details to keep the original photo intact.',
    exportHd: 'Download HD 2x PNG (Tear)',
    exportUltra: 'Download Ultra 3x PNG',
  },
  fr: {
    engineLabel: 'Déchirure',
    sectionTitle: 'Déchirure · Collage Acrylique',
    newTear: 'Nouveau déchirement',
    reset: 'Réinitialiser',
    gradeLabel: 'Finition plaque',
    grades: {
      'silver-bw': 'Argent N&B',
      'warm-plate': 'Baryté Chaud',
      'original-color': 'Couleur',
    },
    displaceAmount: 'Déplacement',
    tearScale: 'Échelle déchirure',
    echoFragments: 'Fragments écho',
    edgeStretch: 'Étirage supérieur',
    smearCream: 'Crème porcelaine',
    whitePeel: 'Gesso blanc',
    inkEdges: 'Bords d’encre',
    originHint: 'Touchez ou glissez sur la toile pour déplacer le point focal',
    brushAdd: '+ Protéger photo',
    brushErase: '− Effacer zone',
    brushSize: 'Taille pinceau',
    brushTransparency: 'Force de protection',
    showMask: 'Voir masque',
    clearMask: 'Effacer masque',
    brushHint: 'Peignez sur les yeux ou détails pour garder la photo intacte.',
    exportHd: 'Télécharger PNG HD 2x (Déchirure)',
    exportUltra: 'Télécharger PNG Ultra 3x',
  },
};

const INK_LABELS: Record<
  Locale,
  {
    engineLabel: string;
    sectionTitle: string;
    newSplatter: string;
    reset: string;
    mediumLabel: string;
    mediums: Record<InkMediumId, string>;
    styleLabel: string;
    styles: Record<InkSplatterStyleId, string>;
    inkBleed: string;
    inkContrast: string;
    strokeEnergy: string;
    paperGrain: string;
    splatterDensity: string;
    splatterSize: string;
    splatterSpread: string;
    splatterAngle: string;
    splatterOpacity: string;
    impastoFlecks: string;
    usePhotoColor: string;
    primaryColor: string;
    secondaryColor: string;
    colorMix: string;
    originHint: string;
    exportHd: string;
    exportUltra: string;
  }
> = {
  es: {
    engineLabel: 'Tinta',
    sectionTitle: 'Tinta · Sumi-e',
    newSplatter: 'Nueva',
    reset: 'Restablecer',
    mediumLabel: 'Medio de tinta',
    mediums: {
      'sumi-ink': 'Sumi-e',
      'crimson-ink': 'Carmesí',
      'color-wash': 'Lavado Color',
    },
    styleLabel: 'Estilo de salpicadura',
    styles: {
      whip: 'Latigazo',
      burst: 'Estallido',
      drips: 'Goteo',
    },
    inkBleed: 'Sangrado de tinta',
    inkContrast: 'Contraste de tinta',
    strokeEnergy: 'Trazo caligráfico',
    paperGrain: 'Grano de papel',
    splatterDensity: 'Densidad de gotas',
    splatterSize: 'Tamaño de gotas',
    splatterSpread: 'Dispersión',
    splatterAngle: 'Ángulo de trazo',
    splatterOpacity: 'Opacidad',
    impastoFlecks: 'Destellos impasto',
    usePhotoColor: 'Tomar color de la foto',
    primaryColor: 'Tinta principal',
    secondaryColor: 'Tinta acento',
    colorMix: 'Mezcla acento',
    originHint: 'Toca o arrastra el lienzo para mover el origen de salpicadura',
    exportHd: 'Descargar PNG HD 2x (Tinta)',
    exportUltra: 'Descargar PNG Ultra 3x',
  },
  en: {
    engineLabel: 'Ink',
    sectionTitle: 'Ink · Wash & Splatter',
    newSplatter: 'New splatter',
    reset: 'Reset',
    mediumLabel: 'Ink medium',
    mediums: {
      'sumi-ink': 'Sumi-e',
      'crimson-ink': 'Crimson',
      'color-wash': 'Color Wash',
    },
    styleLabel: 'Splatter style',
    styles: {
      whip: 'Brush Whip',
      burst: 'Radial Burst',
      drips: 'Gravity Drips',
    },
    inkBleed: 'Ink bleed',
    inkContrast: 'Ink contrast',
    strokeEnergy: 'Calligraphic stroke',
    paperGrain: 'Paper grain',
    splatterDensity: 'Splatter density',
    splatterSize: 'Droplet size',
    splatterSpread: 'Splatter spread',
    splatterAngle: 'Stroke angle',
    splatterOpacity: 'Opacity',
    impastoFlecks: 'Impasto flecks',
    usePhotoColor: 'Sample photo colors',
    primaryColor: 'Primary ink',
    secondaryColor: 'Accent ink',
    colorMix: 'Accent mix',
    originHint: 'Tap or drag on the canvas to move the splatter origin',
    exportHd: 'Download HD 2x PNG (Ink)',
    exportUltra: 'Download Ultra 3x PNG',
  },
  fr: {
    engineLabel: 'Encre',
    sectionTitle: 'Encre · Lavis & Éclaboussure',
    newSplatter: 'Nouveau jet',
    reset: 'Réinitialiser',
    mediumLabel: 'Médium d’encre',
    mediums: {
      'sumi-ink': 'Sumi-e',
      'crimson-ink': 'Carmin',
      'color-wash': 'Lavis Couleur',
    },
    styleLabel: 'Style d’éclaboussure',
    styles: {
      whip: 'Coup de brosse',
      burst: 'Éclat radial',
      drips: 'Coulures',
    },
    inkBleed: 'Diffusion d’encre',
    inkContrast: 'Contraste d’encre',
    strokeEnergy: 'Trait calligraphique',
    paperGrain: 'Grain du papier',
    splatterDensity: 'Densité des gouttes',
    splatterSize: 'Taille des gouttes',
    splatterSpread: 'Dispersion',
    splatterAngle: 'Angle du geste',
    splatterOpacity: 'Opacité',
    impastoFlecks: 'Éclats impasto',
    usePhotoColor: 'Couleurs de la photo',
    primaryColor: 'Encre principale',
    secondaryColor: 'Encre accent',
    colorMix: 'Mélange accent',
    originHint: 'Touchez ou glissez sur la toile pour déplacer l’origine',
    exportHd: 'Télécharger PNG HD 2x (Encre)',
    exportUltra: 'Télécharger PNG Ultra 3x',
  },
};

const DOT_LABELS: Record<
  Locale,
  {
    engineLabel: string;
    tabLabel: string;
    sectionTitle: string;
    modeLabel: string;
    modes: Record<SilhouetteMode, { name: string; desc: string }>;
    cols: string;
    minRadius: string;
    maxRadius: string;
    saturation: string;
    contrast: string;
    shading: string;
    threshold: string;
    bgDim: string;
    sharpness: string;
    dotBokehTitle: string;
    dotBokehToggleOn: string;
    dotBokehToggleOff: string;
    dotBokehAmount: string;
    dotBokehGlow: string;
    bokehTitle: string;
    bokehToggleOn: string;
    bokehToggleOff: string;
    bokehAmount: string;
    bokehSize: string;
    bgColor: string;
    maskLabel: string;
    maskUpload: string;
    maskClear: string;
    exportHd: string;
    exportUltra: string;
    reset: string;
  }
> = {
  es: {
    engineLabel: 'Puntos',
    tabLabel: 'Puntos',
    sectionTitle: 'Puntos · Mosaico Silueta',
    modeLabel: 'Modo de silueta',
    modes: {
      preserve: { name: 'Completa', desc: 'Imagen completa nítida' },
      emphasis: { name: 'Énfasis', desc: 'Resalta la silueta' },
      cutout: { name: 'Recorte', desc: 'Solo silueta' },
    },
    cols: 'Columnas de puntos',
    minRadius: 'Radio sombras',
    maxRadius: 'Radio luces',
    saturation: 'Saturación',
    contrast: 'Contraste',
    shading: 'Sombreado LED / cuenta',
    threshold: 'Umbral de silueta',
    bgDim: 'Atenuación fondo',
    sharpness: 'Nitidez de contornos',
    dotBokehTitle: 'Bokeh en los puntos (luces difuminadas)',
    dotBokehToggleOn: 'Puntos Bokeh ON',
    dotBokehToggleOff: 'Activar en puntos',
    dotBokehAmount: 'Difusión del punto',
    dotBokehGlow: 'Brillo de luces',
    bokehTitle: 'Halos Bokeh extra (ambiente)',
    bokehToggleOn: 'Halos ON',
    bokehToggleOff: 'Activar Halos',
    bokehAmount: 'Brillos y matices Halos',
    bokehSize: 'Diámetro halos',
    bgColor: 'Fondo entre puntos',
    maskLabel: 'Máscara externa opcional',
    maskUpload: 'Cargar máscara',
    maskClear: 'Quitar',
    exportHd: 'Descargar PNG HD 2x (Puntos)',
    exportUltra: 'Descargar PNG Ultra 3x',
    reset: 'Restablecer',
  },
  en: {
    engineLabel: 'Dots',
    tabLabel: 'Dots',
    sectionTitle: 'Dots · Silhouette Mosaic',
    modeLabel: 'Silhouette mode',
    modes: {
      preserve: { name: 'Preserve', desc: 'Crisp full image' },
      emphasis: { name: 'Emphasis', desc: 'Highlight subject' },
      cutout: { name: 'Cutout', desc: 'Subject cutout only' },
    },
    cols: 'Dot columns',
    minRadius: 'Shadow radius',
    maxRadius: 'Highlight radius',
    saturation: 'Saturation',
    contrast: 'Contrast',
    shading: 'LED / bead shading',
    threshold: 'Silhouette threshold',
    bgDim: 'Background dim',
    sharpness: 'Edge sharpness',
    dotBokehTitle: 'Dot Bokeh (diffused glowing dots)',
    dotBokehToggleOn: 'Dot Bokeh ON',
    dotBokehToggleOff: 'Enable on dots',
    dotBokehAmount: 'Dot diffusion',
    dotBokehGlow: 'Light brilliance',
    bokehTitle: 'Extra Bokeh Halos (ambient)',
    bokehToggleOn: 'Halos ON',
    bokehToggleOff: 'Enable Halos',
    bokehAmount: 'Ambient halo glints',
    bokehSize: 'Halo size',
    bgColor: 'Background color',
    maskLabel: 'Optional external mask',
    maskUpload: 'Load mask',
    maskClear: 'Remove',
    exportHd: 'Download HD 2x PNG (Dots)',
    exportUltra: 'Download Ultra 3x PNG',
    reset: 'Reset',
  },
  fr: {
    engineLabel: 'Points',
    tabLabel: 'Points',
    sectionTitle: 'Points · Mosaïque Silhouette',
    modeLabel: 'Mode silhouette',
    modes: {
      preserve: { name: 'Complet', desc: 'Image complète nette' },
      emphasis: { name: 'Accent', desc: 'Mettre en valeur' },
      cutout: { name: 'Découpe', desc: 'Silhouette seule' },
    },
    cols: 'Colonnes de points',
    minRadius: 'Rayon ombres',
    maxRadius: 'Rayon lumières',
    saturation: 'Saturation',
    contrast: 'Contraste',
    shading: 'Ombrage LED / perle',
    threshold: 'Seuil silhouette',
    bgDim: 'Atténuation fond',
    sharpness: 'Netteté des contours',
    dotBokehTitle: 'Bokeh des points (lumières diffuses)',
    dotBokehToggleOn: 'Points Bokeh ON',
    dotBokehToggleOff: 'Activer sur points',
    dotBokehAmount: 'Diffusion du point',
    dotBokehGlow: 'Éclat des lumières',
    bokehTitle: 'Halos Bokeh extra (ambiance)',
    bokehToggleOn: 'Halos ON',
    bokehToggleOff: 'Activer Halos',
    bokehAmount: 'Éclats halos ambiance',
    bokehSize: 'Diamètre halos',
    bgColor: 'Couleur de fond',
    maskLabel: 'Masque externe optionnel',
    maskUpload: 'Charger masque',
    maskClear: 'Retirer',
    exportHd: 'Télécharger PNG HD 2x (Points)',
    exportUltra: 'Télécharger PNG Ultra 3x',
    reset: 'Réinitialiser',
  },
};

const ASPECT_OPTIONS: AspectRatioOption[] = ['original', '1:1', '4:5', '3:4', 'a4'];
const PALETTE_ORDER: PaletteId[] = [
  'natural',
  'facet',
  'wpap',
  'popart',
  'editorial',
  'pastel',
  'sunset',
  'graphite',
];
const PALETTE_SWATCHES: Record<PaletteId, string[]> = {
  natural: ['#3B2F2F', '#8B5E3C', '#D4A373', '#F2E8DC'],
  facet: ['#1E1B5E', '#00C2E0', '#FF3D77', '#FFB830'],
  wpap: ['#231B82', '#F72585', '#00D2B8', '#FFD60A'],
  popart: ['#1842D6', '#E5258C', '#FF6B00', '#FFE01B'],
  editorial: ['#22333B', '#B84A27', '#E09F5A', '#F5EDE0'],
  pastel: ['#5E6B8C', '#F28F9B', '#84C9B8', '#F8DDA4'],
  sunset: ['#241446', '#B51763', '#FF6B35', '#FFD166'],
  graphite: ['#121318', '#4A4E5A', '#9EA4B3', '#F4F5F8'],
};
const ERASE_BG_FILLS: EraseBgFill[] = ['transparent', 'night', 'black', 'white', 'paper'];

function createInitialBrushMap(
  focalEyes?: { x: number; y: number; r: number }[]
): Float32Array {
  const map = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
  if (!focalEyes || focalEyes.length === 0) return map;

  for (const spot of focalEyes) {
    const cx = spot.x * BRUSH_GRID_SIZE;
    const cy = spot.y * BRUSH_GRID_SIZE;
    const rad = spot.r * BRUSH_GRID_SIZE;
    const r2 = rad * rad;

    const minX = Math.max(0, Math.floor(cx - rad));
    const maxX = Math.min(BRUSH_GRID_SIZE - 1, Math.ceil(cx + rad));
    const minY = Math.max(0, Math.floor(cy - rad));
    const maxY = Math.min(BRUSH_GRID_SIZE - 1, Math.ceil(cy + rad));

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 <= r2) {
          const falloff = 1 - Math.sqrt(d2) / rad;
          const idx = y * BRUSH_GRID_SIZE + x;
          map[idx] = Math.min(1, map[idx] + falloff * 0.65);
        }
      }
    }
  }
  return map;
}

function buildCroppedWorkingCanvas(
  img: HTMLImageElement,
  aspect: AspectRatioOption
): { canvas: HTMLCanvasElement; width: number; height: number; pixels: Uint8ClampedArray } {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const srcRatio = srcW / srcH;

  const ratioMap: Record<AspectRatioOption, number> = {
    original: srcRatio,
    '1:1': 1,
    '4:5': 4 / 5,
    '3:4': 3 / 4,
    a4: 210 / 297,
  };
  const targetRatio = ratioMap[aspect];

  let cropW = srcW;
  let cropH = srcH;
  if (srcRatio > targetRatio) {
    cropW = Math.round(srcH * targetRatio);
  } else {
    cropH = Math.round(srcW / targetRatio);
  }
  const cropX = Math.round((srcW - cropW) * 0.5);
  const cropY = Math.round((srcH - cropH) * 0.42);

  let outW: number;
  let outH: number;
  if (cropW >= cropH) {
    outW = MAX_WORK_SIDE;
    outH = Math.round(MAX_WORK_SIDE / targetRatio);
  } else {
    outH = MAX_WORK_SIDE;
    outW = Math.round(MAX_WORK_SIDE * targetRatio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { canvas, width: outW, height: outH, pixels: new Uint8ClampedArray(outW * outH * 4) };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
  const imageData = ctx.getImageData(0, 0, outW, outH);
  return { canvas, width: outW, height: outH, pixels: imageData.data };
}

export default function App() {
  const [locale, setLocale] = useState<Locale>(() => detectInitialLocale());
  const t = MESSAGES[locale];
  const s = t.studio;
  const dotText = DOT_LABELS[locale];
  const scanText = SCANLINE_LABELS[locale];
  const echoText = ECHO_LABELS[locale];
  const flutedText = FLUTED_LABELS[locale];
  const oilText = OIL_LABELS[locale];
  const fluidText = FLUID_LABELS[locale];
  const inkText = INK_LABELS[locale];
  const tearText = TEAR_LABELS[locale];
  const windText = WIND_LABELS[locale];
  const matrixText = MATRIX_LABELS[locale];
  const uiText =
    locale === 'en'
      ? {
          homeTitle: 'Home / Change photo',
          cameraCta: 'Camera',
          galleryLabel: 'Gallery',
          photoShort: 'Photo',
          switchLangTitle: 'Switch language (ES / EN / FR)',
          maskPrefix: 'Mask',
          adjustTab: 'Adjust',
          brushTab: 'Brush',
          brushActiveBadge: 'Active',
          brushAdd: '+ Paint',
          brushErase: '− Erase',
          brushSize: 'Brush size',
          showZone: 'Show zone',
          exportTab: 'Export',
          exportHeading: 'Export & Share',
          dockExpandAria: 'Expand or collapse panel',
          framesLabel: 'Frames',
          reset: 'Reset',
          units: { cols: 'cols', lines: 'lines', layers: 'layers', dist: 'Dist.', ribs: 'ribs' },
          subTabs: {
            polyGeo: 'Geometry',
            polyColor: 'Color & 3D',
            dotsMosaic: 'Mosaic',
            dotsBokeh: 'Bokeh',
            dotsColor: 'Color & BG',
            echoLayers: 'Echo Layers',
            echoLight: 'Light & BG',
            fluidFlow: 'Waves & Drops',
            fluidOptics: 'Optics & Light',
            flutedRibs: 'Flutes',
            flutedFinish: 'Finish & Light',
            oilStrokes: 'Brushwork',
            oilPalette: 'Palette & Mood',
            inkWash: 'Wash',
            inkSplatter: 'Splatter',
            inkColor: 'Ink & Color',
            tearDisplace: 'Displace & Tear',
            tearFinish: 'Plate & Paint',
            windMotion: 'Wind & Gust',
            windOptics: 'Blur & Grade',
            matrixGrid: 'RGB & Glyphs',
            matrixCrt: 'CRT & Glow',
          },
        }
      : locale === 'fr'
        ? {
            homeTitle: 'Accueil / Changer photo',
            cameraCta: 'Caméra',
            galleryLabel: 'Galerie',
            photoShort: 'Photo',
            switchLangTitle: 'Changer de langue (ES / EN / FR)',
            maskPrefix: 'Masque',
            adjustTab: 'Réglages',
            brushTab: 'Pinceau',
            brushActiveBadge: 'Actif',
            brushAdd: '+ Peindre',
            brushErase: '− Effacer',
            brushSize: 'Taille pinceau',
            showZone: 'Voir zone',
            exportTab: 'Exporter',
            exportHeading: 'Exporter et Partager',
            dockExpandAria: 'Déplier ou replier le panneau',
            framesLabel: 'Cadres',
            reset: 'Réinitialiser',
            units: { cols: 'col.', lines: 'lignes', layers: 'couches', dist: 'Dist.', ribs: 'cannelures' },
            subTabs: {
              polyGeo: 'Géométrie',
              polyColor: 'Couleur & 3D',
              dotsMosaic: 'Mosaïque',
              dotsBokeh: 'Bokeh',
              dotsColor: 'Couleur & Fond',
              echoLayers: 'Couches Écho',
              echoLight: 'Lumière & Fond',
              fluidFlow: 'Ondes & Gouttes',
              fluidOptics: 'Optique & Lumière',
              flutedRibs: 'Cannelures',
              flutedFinish: 'Finition & Lumière',
              oilStrokes: 'Touches',
              oilPalette: 'Palette & Ambiance',
              inkWash: 'Lavis',
              inkSplatter: 'Éclaboussure',
              inkColor: 'Encre & Couleur',
              tearDisplace: 'Déchirure',
              tearFinish: 'Plaque & Peinture',
              windMotion: 'Vent & Rafale',
              windOptics: 'Flou & Rendu',
              matrixGrid: 'RGB & Glyphes',
              matrixCrt: 'CRT & Lueur',
            },
          }
        : {
            homeTitle: 'Inicio / Cambiar foto',
            cameraCta: 'Cámara',
            galleryLabel: 'Galería',
            photoShort: 'Foto',
            switchLangTitle: 'Cambiar idioma (ES / EN / FR)',
            maskPrefix: 'Máscara',
            adjustTab: 'Ajustes',
            brushTab: 'Pincel',
            brushActiveBadge: 'Activo',
            brushAdd: '+ Pintar',
            brushErase: '− Borrar',
            brushSize: 'Tamaño pincel',
            showZone: 'Ver zona',
            exportTab: 'Exportar',
            exportHeading: 'Exportar y Compartir',
            dockExpandAria: 'Expandir o contraer panel',
            framesLabel: 'Marcos',
            reset: 'Restablecer',
            units: { cols: 'col.', lines: 'líneas', layers: 'capas', dist: 'Dist.', ribs: 'estrías' },
            subTabs: {
              polyGeo: 'Geometría',
              polyColor: 'Color y 3D',
              dotsMosaic: 'Mosaico',
              dotsBokeh: 'Bokeh',
              dotsColor: 'Color y Fondo',
              echoLayers: 'Capas Eco',
              echoLight: 'Luz y Fondo',
              fluidFlow: 'Ondas y Gotas',
              fluidOptics: 'Óptica y Luz',
              flutedRibs: 'Estrías',
              flutedFinish: 'Acabado y Luz',
              oilStrokes: 'Pincelada',
              oilPalette: 'Paleta y Luz',
              inkWash: 'Lavado',
              inkSplatter: 'Salpicadura',
              inkColor: 'Tinta y Color',
              tearDisplace: 'Rasgado',
              tearFinish: 'Placa y Pintura',
              windMotion: 'Viento y Ráfaga',
              windOptics: 'Desenfoque y Color',
              matrixGrid: 'RGB y Glifos',
              matrixCrt: 'CRT y Brillo',
            },
          };

  // LolyLine-style Welcome Landing & Collapsible Dock state
  const [showLanding, setShowLanding] = useState<boolean>(false);
  const [dockExpanded, setDockExpanded] = useState<boolean>(false);
  const [dockTab, setDockTab] = useState<DockTab>('adjust');
  const [exportBusyKey, setExportBusyKey] = useState<string | null>(null);
  const [exportToast, setExportToast] = useState<string | null>(null);
  const storeMode = useMemo(() => isStoreFreemiumActive(), []);
  const [billingStore, setBillingStore] = useState<'play' | 'amazon' | 'web'>(() =>
    BillingService.getStoreName()
  );
  const [billingIsPro, setBillingIsPro] = useState<boolean>(() => BillingService.isPro());
  const [billingPrice, setBillingPrice] = useState<string>('');
  const [billingBusy, setBillingBusy] = useState<boolean>(false);
  const [billingNotice, setBillingNotice] = useState<string | null>(null);
  const [proModalOpen, setProModalOpen] = useState<boolean>(false);
  const [proModalDoc, setProModalDoc] = useState<LegalDoc>(null);
  const [proModalBusy, setProModalBusy] = useState<'buy' | 'restore' | null>(null);

  // Core studio state (4 engines: Poly (Low-Poly / PBN) · Puntos · Ondas · Eco + universal Marcos)
  const [engineMode, setEngineMode] = useState<EngineMode>('poly');
  const [polyStyle, setPolyStyle] = useState<'color' | 'pbn'>('color');
  const [frameView, setFrameView] = useState<boolean>(false);
  const mode: StudioMode = polyStyle === 'pbn' ? 'pbn' : 'color';
  const [params, setParams] = useState<StudioParams>(DEFAULT_PARAMS);
  const [dotOptions, setDotOptions] = useState<typeof DEFAULT_DOT_OPTIONS>(DEFAULT_DOT_OPTIONS);
  const [scanlineOptions, setScanlineOptions] =
    useState<Required<ScanlineRefractionOptions>>(DEFAULT_SCANLINE_OPTIONS);
  const [scanlineAnimate, setScanlineAnimate] = useState<boolean>(false);
  const [polySubTab, setPolySubTab] = useState<'geometry' | 'color'>('geometry');
  const [dotsSubTab, setDotsSubTab] = useState<'mosaic' | 'bokeh' | 'color'>('mosaic');
  const [scanlineSubTab, setScanlineSubTab] = useState<'waves' | 'color'>('waves');
  const [echoSubTab, setEchoSubTab] = useState<'layers' | 'light'>('layers');
  const [fluidSubTab, setFluidSubTab] = useState<'flow' | 'optics'>('flow');
  const [flutedSubTab, setFlutedSubTab] = useState<'ribs' | 'finish'>('ribs');
  const [oilSubTab, setOilSubTab] = useState<'strokes' | 'palette'>('strokes');
  const [inkSubTab, setInkSubTab] = useState<'wash' | 'splatter' | 'color'>('wash');
  const [inkConfig, setInkConfig] = useState<InkSplatterConfig>(INK_SPLATTER_CONFIG);
  const [tearSubTab, setTearSubTab] = useState<'tear' | 'finish'>('tear');
  const [tearParams, setTearParams] = useState<DisplaceCollageParams>(DEFAULT_COLLAGE_PARAMS);
  const [tearFocalOrigin, setTearFocalOrigin] = useState<{ x: number; y: number }>(DEFAULT_TEAR_FOCAL);
  const tearMaskRef = useRef<Float32Array>(new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE));
  const [tearMaskVersion, setTearMaskVersion] = useState<number>(0);
  const [tearUndoStack, setTearUndoStack] = useState<Float32Array[]>([]);
  const [tearBrushPolarity, setTearBrushPolarity] = useState<BrushPolarity>('add');
  const [tearBrushSize, setTearBrushSize] = useState<number>(0.08);
  const [tearBrushTransparency, setTearBrushTransparency] = useState<number>(0.95);
  const [tearShowMask, setTearShowMask] = useState<boolean>(false);
  const [windSubTab, setWindSubTab] = useState<'motion' | 'optics'>('motion');
  const [windParams, setWindParams] = useState<MotionShredParams>(DEFAULT_MOTION_PARAMS);
  const [windFocalOrigin, setWindFocalOrigin] = useState<{ x: number; y: number }>(DEFAULT_WIND_FOCAL);
  const windMaskRef = useRef<Float32Array>(new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE));
  const [windMaskVersion, setWindMaskVersion] = useState<number>(0);
  const [windUndoStack, setWindUndoStack] = useState<Float32Array[]>([]);
  const [windBrushPolarity, setWindBrushPolarity] = useState<BrushPolarity>('add');
  const [windBrushSize, setWindBrushSize] = useState<number>(0.08);
  const [windBrushTransparency, setWindBrushTransparency] = useState<number>(0.95);
  const [windShowMask, setWindShowMask] = useState<boolean>(false);
  const [matrixSubTab, setMatrixSubTab] = useState<'grid' | 'crt'>('grid');
  const [matrixParams, setMatrixParams] = useState<RgbMatrixParams>(DEFAULT_MATRIX_PARAMS);
  const [matrixFocalOrigin, setMatrixFocalOrigin] = useState<{ x: number; y: number }>(DEFAULT_MATRIX_FOCAL);
  const matrixMaskRef = useRef<Float32Array>(new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE));
  const [matrixMaskVersion, setMatrixMaskVersion] = useState<number>(0);
  const [matrixUndoStack, setMatrixUndoStack] = useState<Float32Array[]>([]);
  const [matrixBrushPolarity, setMatrixBrushPolarity] = useState<BrushPolarity>('add');
  const [matrixBrushSize, setMatrixBrushSize] = useState<number>(0.08);
  const [matrixBrushTransparency, setMatrixBrushTransparency] = useState<number>(0.95);
  const [matrixShowMask, setMatrixShowMask] = useState<boolean>(false);
  const dockScrollRef = useRef<HTMLDivElement | null>(null);
  const [echoOptions, setEchoOptions] = useState<typeof DEFAULT_ECHO_OPTIONS>(DEFAULT_ECHO_OPTIONS);
  const [fluidOptions, setFluidOptions] =
    useState<Required<GlassWarpOptions>>(DEFAULT_FLUID_OPTIONS);
  const [fluidAnimate, setFluidAnimate] = useState<boolean>(false);
  const fluidMaskRef = useRef<Float32Array>(new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE));
  const [fluidMaskVersion, setFluidMaskVersion] = useState<number>(0);
  const [fluidUndoStack, setFluidUndoStack] = useState<Float32Array[]>([]);
  const [fluidBrushPolarity, setFluidBrushPolarity] = useState<BrushPolarity>('add');
  const [fluidBrushSize, setFluidBrushSize] = useState<number>(0.08);
  const [fluidBrushTransparency, setFluidBrushTransparency] = useState<number>(0.95);
  const [fluidShowMask, setFluidShowMask] = useState<boolean>(false);
  const [flutedConfig, setFlutedConfig] = useState<FlutedGlassConfig>(FLUTED_GLASS_CONFIG);
  const flutedMaskRef = useRef<Float32Array>(new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE));
  const [flutedMaskVersion, setFlutedMaskVersion] = useState<number>(0);
  const [flutedUndoStack, setFlutedUndoStack] = useState<Float32Array[]>([]);
  const [flutedBrushPolarity, setFlutedBrushPolarity] = useState<BrushPolarity>('add');
  const [flutedBrushSize, setFlutedBrushSize] = useState<number>(0.08);
  const [flutedBrushTransparency, setFlutedBrushTransparency] = useState<number>(0.95);
  const [flutedShowMask, setFlutedShowMask] = useState<boolean>(false);
  const [oilConfig, setOilConfig] = useState<ImpastoOilConfig>(IMPASTO_OIL_CONFIG);
  const oilDetailMaskRef = useRef<Float32Array>(new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE));
  const [oilMaskVersion, setOilMaskVersion] = useState<number>(0);
  const [oilUndoStack, setOilUndoStack] = useState<Float32Array[]>([]);
  const [oilBrushPolarity, setOilBrushPolarity] = useState<BrushPolarity>('add');
  const [oilBrushSize, setOilBrushSize] = useState<number>(0.065);
  const [oilBrushTransparency, setOilBrushTransparency] = useState<number>(0.85);
  const [oilShowMask, setOilShowMask] = useState<boolean>(false);
  const [externalMaskLabel, setExternalMaskLabel] = useState<string | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<string>('aussie');
  const [imageLabel, setImageLabel] = useState<string>(t.samples.aussie.name);

  // Loaded HTMLImageElement & cropped working canvas
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [sourceCanvas, setSourceCanvas] = useState<HTMLCanvasElement | null>(null);
  const [workWidth, setWorkWidth] = useState<number>(768);
  const [workHeight, setWorkHeight] = useState<number>(960);
  const pixelsRef = useRef<Uint8ClampedArray | null>(null);
  const gridLabRef = useRef<LabColor[] | null>(null);

  // Brush state
  const [brushTool, setBrushTool] = useState<BrushTool>('detail');
  const [brushPolarity, setBrushPolarity] = useState<BrushPolarity>('add');
  const [brushSize, setBrushSize] = useState<number>(0.065);
  const [showBrushMask, setShowBrushMask] = useState<boolean>(false);
  const brushMapRef = useRef<Float32Array>(createInitialBrushMap(SAMPLE_PORTRAITS[0].focalEyes));
  const polyEraseMaskRef = useRef<Float32Array>(
    new Float32Array(POLY_ERASE_MASK_SIZE * POLY_ERASE_MASK_SIZE)
  );
  const [brushMap, setBrushMap] = useState<Float32Array>(() => brushMapRef.current);
  const [polyEraseVersion, setPolyEraseVersion] = useState<number>(0);
  const [brushVersion, setBrushVersion] = useState<number>(0);
  const [undoStack, setUndoStack] = useState<
    { brush: Float32Array; eraseMask: Float32Array }[]
  >([]);

  // Canvas inspection controls
  const [showOriginal, setShowOriginal] = useState<boolean>(false);
  const [splitCompare, setSplitCompare] = useState<boolean>(false);
  const [splitPos, setSplitPos] = useState<number>(0.5);

  // Paint by Numbers & Multi-Frame UI state
  const [pbnShowColorRef, setPbnShowColorRef] = useState<boolean>(false);
  const [highlightPbnIndex, setHighlightPbnIndex] = useState<number | null>(null);
  const [frameGridId, setFrameGridId] = useState<FrameGridId>('3x1');
  const [gutterPercent, setGutterPercent] = useState<number>(3.0);
  const [frameFinish, setFrameFinish] = useState<FrameFinish>('oak');

  // Worker computed geometry
  const [triangles, setTriangles] = useState<TriangleData[]>([]);
  const [pbnPalette, setPbnPalette] = useState<PaletteColorEntry[]>([]);
  const [isComputing, setIsComputing] = useState<boolean>(false);

  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef<number>(0);
  const debounceTimerRef = useRef<number | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const maskInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (dockScrollRef.current) {
      dockScrollRef.current.scrollTop = 0;
    }
  }, [
    engineMode,
    dockTab,
    polySubTab,
    dotsSubTab,
    scanlineSubTab,
    echoSubTab,
    fluidSubTab,
    flutedSubTab,
    oilSubTab,
  ]);

  const openProModal = useCallback(() => {
    setProModalDoc(null);
    setBillingNotice(null);
    setProModalOpen(true);
  }, []);

  const openLegalModal = useCallback((doc: 'privacy' | 'terms') => {
    setProModalDoc(doc);
    setProModalOpen(true);
  }, []);

  const handleSelectEngineMode = useCallback(
    (nextEngine: EngineMode) => {
      if (!isEngineUnlocked(nextEngine, storeMode, billingIsPro)) {
        openProModal();
        return;
      }
      setEngineMode(nextEngine);
      if (!frameView) {
        setDockTab('adjust');
      }
    },
    [frameView, storeMode, billingIsPro, openProModal]
  );

  const handleDotOptionsChange = useCallback(
    (patch: Partial<typeof DEFAULT_DOT_OPTIONS>) => {
      setDotOptions((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleScanlineOptionsChange = useCallback(
    (patch: Partial<Required<ScanlineRefractionOptions>>) => {
      setScanlineOptions((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleEchoOptionsChange = useCallback(
    (patch: Partial<typeof DEFAULT_ECHO_OPTIONS>) => {
      setEchoOptions((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleFluidOptionsChange = useCallback(
    (patch: Partial<Required<GlassWarpOptions>>) => {
      setFluidOptions((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleFlutedConfigChange = useCallback((patch: Partial<FlutedGlassConfig>) => {
    setFlutedConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleOilConfigChange = useCallback((patch: Partial<ImpastoOilConfig>) => {
    setOilConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleInkConfigChange = useCallback((patch: Partial<InkSplatterConfig>) => {
    setInkConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleTearParamsChange = useCallback((patch: Partial<DisplaceCollageParams>) => {
    setTearParams((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleWindParamsChange = useCallback((patch: Partial<MotionShredParams>) => {
    setWindParams((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleMatrixParamsChange = useCallback((patch: Partial<RgbMatrixParams>) => {
    setMatrixParams((prev) => ({ ...prev, ...patch }));
  }, []);

  const pendingTearUndoRef = useRef<Float32Array | null>(null);
  const pendingWindUndoRef = useRef<Float32Array | null>(null);
  const pendingMatrixUndoRef = useRef<Float32Array | null>(null);
  const pendingOilUndoRef = useRef<Float32Array | null>(null);
  const pendingFlutedUndoRef = useRef<Float32Array | null>(null);
  const pendingFluidUndoRef = useRef<Float32Array | null>(null);
  const pendingPolyUndoRef = useRef<{
    brush: Float32Array;
    eraseMask: Float32Array;
  } | null>(null);

  const handleTearBrushStrokeStart = useCallback(() => {
    pendingTearUndoRef.current = new Float32Array(tearMaskRef.current);
  }, []);

  const handleTearBrushStrokeEnd = useCallback(() => {
    const snapshot = pendingTearUndoRef.current;
    pendingTearUndoRef.current = null;
    if (snapshot) {
      setTearUndoStack((prev) => [...prev.slice(-14), snapshot]);
    }
    setTearMaskVersion((v) => v + 1);
  }, []);

  const handleUndoTearMask = useCallback(() => {
    if (tearUndoStack.length === 0) return;
    const prevMask = tearUndoStack[tearUndoStack.length - 1];
    tearMaskRef.current = new Float32Array(prevMask);
    setTearUndoStack((prev) => prev.slice(0, -1));
    setTearMaskVersion((v) => v + 1);
  }, [tearUndoStack]);

  const handleClearTearMask = useCallback(() => {
    const snapshot = new Float32Array(tearMaskRef.current);
    setTearUndoStack((prev) => [...prev.slice(-14), snapshot]);
    tearMaskRef.current = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
    setTearMaskVersion((v) => v + 1);
  }, []);

  const handleWindBrushStrokeStart = useCallback(() => {
    pendingWindUndoRef.current = new Float32Array(windMaskRef.current);
  }, []);

  const handleWindBrushStrokeEnd = useCallback(() => {
    const snapshot = pendingWindUndoRef.current;
    pendingWindUndoRef.current = null;
    if (snapshot) {
      setWindUndoStack((prev) => [...prev.slice(-14), snapshot]);
    }
    setWindMaskVersion((v) => v + 1);
  }, []);

  const handleUndoWindMask = useCallback(() => {
    if (windUndoStack.length === 0) return;
    const prevMask = windUndoStack[windUndoStack.length - 1];
    windMaskRef.current = new Float32Array(prevMask);
    setWindUndoStack((prev) => prev.slice(0, -1));
    setWindMaskVersion((v) => v + 1);
  }, [windUndoStack]);

  const handleClearWindMask = useCallback(() => {
    const snapshot = new Float32Array(windMaskRef.current);
    setWindUndoStack((prev) => [...prev.slice(-14), snapshot]);
    windMaskRef.current = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
    setWindMaskVersion((v) => v + 1);
  }, []);

  const handleMatrixBrushStrokeStart = useCallback(() => {
    pendingMatrixUndoRef.current = new Float32Array(matrixMaskRef.current);
  }, []);

  const handleMatrixBrushStrokeEnd = useCallback(() => {
    const snapshot = pendingMatrixUndoRef.current;
    pendingMatrixUndoRef.current = null;
    if (snapshot) {
      setMatrixUndoStack((prev) => [...prev.slice(-14), snapshot]);
    }
    setMatrixMaskVersion((v) => v + 1);
  }, []);

  const handleUndoMatrixMask = useCallback(() => {
    if (matrixUndoStack.length === 0) return;
    const prevMask = matrixUndoStack[matrixUndoStack.length - 1];
    matrixMaskRef.current = new Float32Array(prevMask);
    setMatrixUndoStack((prev) => prev.slice(0, -1));
    setMatrixMaskVersion((v) => v + 1);
  }, [matrixUndoStack]);

  const handleClearMatrixMask = useCallback(() => {
    const snapshot = new Float32Array(matrixMaskRef.current);
    setMatrixUndoStack((prev) => [...prev.slice(-14), snapshot]);
    matrixMaskRef.current = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
    setMatrixMaskVersion((v) => v + 1);
  }, []);

  const handleOilBrushStrokeStart = useCallback(() => {
    pendingOilUndoRef.current = new Float32Array(oilDetailMaskRef.current);
  }, []);

  const handleOilBrushStrokeEnd = useCallback(() => {
    const snapshot = pendingOilUndoRef.current;
    pendingOilUndoRef.current = null;
    if (snapshot) {
      setOilUndoStack((prev) => [...prev.slice(-14), snapshot]);
    }
    setOilMaskVersion((v) => v + 1);
  }, []);

  const handleUndoOilMask = useCallback(() => {
    if (oilUndoStack.length === 0) return;
    const prevMask = oilUndoStack[oilUndoStack.length - 1];
    oilDetailMaskRef.current = new Float32Array(prevMask);
    setOilUndoStack((prev) => prev.slice(0, -1));
    setOilMaskVersion((v) => v + 1);
  }, [oilUndoStack]);

  const handleClearOilMask = useCallback(() => {
    const snapshot = new Float32Array(oilDetailMaskRef.current);
    setOilUndoStack((prev) => [...prev.slice(-14), snapshot]);
    oilDetailMaskRef.current = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
    setOilMaskVersion((v) => v + 1);
  }, []);

  const handleFlutedBrushStrokeStart = useCallback(() => {
    pendingFlutedUndoRef.current = new Float32Array(flutedMaskRef.current);
  }, []);

  const handleFlutedBrushStrokeEnd = useCallback(() => {
    const snapshot = pendingFlutedUndoRef.current;
    pendingFlutedUndoRef.current = null;
    if (snapshot) {
      setFlutedUndoStack((prev) => [...prev.slice(-14), snapshot]);
    }
    setFlutedMaskVersion((v) => v + 1);
  }, []);

  const handleUndoFlutedMask = useCallback(() => {
    if (flutedUndoStack.length === 0) return;
    const prevMask = flutedUndoStack[flutedUndoStack.length - 1];
    flutedMaskRef.current = new Float32Array(prevMask);
    setFlutedUndoStack((prev) => prev.slice(0, -1));
    setFlutedMaskVersion((v) => v + 1);
  }, [flutedUndoStack]);

  const handleClearFlutedMask = useCallback(() => {
    const snapshot = new Float32Array(flutedMaskRef.current);
    setFlutedUndoStack((prev) => [...prev.slice(-14), snapshot]);
    flutedMaskRef.current = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
    setFlutedMaskVersion((v) => v + 1);
    setFlutedConfig((prev) => (prev.focusClear > 0 ? { ...prev, focusClear: 0 } : prev));
  }, []);

  const handleFluidBrushStrokeStart = useCallback(() => {
    pendingFluidUndoRef.current = new Float32Array(fluidMaskRef.current);
  }, []);

  const handleFluidBrushStrokeEnd = useCallback(() => {
    const snapshot = pendingFluidUndoRef.current;
    pendingFluidUndoRef.current = null;
    if (snapshot) {
      setFluidUndoStack((prev) => [...prev.slice(-14), snapshot]);
    }
    setFluidMaskVersion((v) => v + 1);
  }, []);

  const handleUndoFluidMask = useCallback(() => {
    if (fluidUndoStack.length === 0) return;
    const prevMask = fluidUndoStack[fluidUndoStack.length - 1];
    fluidMaskRef.current = new Float32Array(prevMask);
    setFluidUndoStack((prev) => prev.slice(0, -1));
    setFluidMaskVersion((v) => v + 1);
  }, [fluidUndoStack]);

  const handleClearFluidMask = useCallback(() => {
    const snapshot = new Float32Array(fluidMaskRef.current);
    setFluidUndoStack((prev) => [...prev.slice(-14), snapshot]);
    fluidMaskRef.current = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
    setFluidMaskVersion((v) => v + 1);
  }, []);

  const handleAddFluidDrop = useCallback((point: FluidDropPoint) => {
    setFluidOptions((prev) => {
      const existing = prev.dropOrigins ?? DEFAULT_FLUID_DROPS;
      const phaseOffset = Number(((existing.length * 1.18) % (Math.PI * 2)).toFixed(2));
      const nextPoint: FluidDropPoint = { x: point.x, y: point.y, phaseOffset };
      const nextDrops =
        existing.length < 5 ? [...existing, nextPoint] : [...existing.slice(1), nextPoint];
      return { ...prev, dropOrigins: nextDrops };
    });
  }, []);

  const handleMaskUpload = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        setDotOptions((prev) => ({ ...prev, externalMask: img }));
        setEchoOptions((prev) => ({ ...prev, externalMask: img }));
        setExternalMaskLabel(file.name);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }, []);

  // Keyboard shortcut 'X' to toggle Add (+) / Subtract (−) mask polarity
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'x' || e.key === 'X') {
        setBrushPolarity((prev) => (prev === 'add' ? 'subtract' : 'add'));
        setOilBrushPolarity((prev) => (prev === 'add' ? 'subtract' : 'add'));
        setFlutedBrushPolarity((prev) => (prev === 'add' ? 'subtract' : 'add'));
        setFluidBrushPolarity((prev) => (prev === 'add' ? 'subtract' : 'add'));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Native MediaStore export confirmation toast
  useEffect(() => {
    let hideTimer: number | null = null;
    const onExportToast = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (!detail) return;
      setExportToast(detail);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setExportToast(null), 3200);
    };
    window.addEventListener('poppet-export-toast', onExportToast);
    return () => {
      window.removeEventListener('poppet-export-toast', onExportToast);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
    };
  }, []);

  // Sync watermark export flag whenever store freemium / Pro status changes
  useEffect(() => {
    setExportWatermarkEnabled(storeMode && !billingIsPro);
  }, [storeMode, billingIsPro]);

  // Initialize Dual-Store IAP Billing (Google Play Billing / Amazon Appstore SDK)
  useEffect(() => {
    BillingService.init();
    const snap = BillingService.getSnapshot();
    setBillingStore(snap.store);
    setBillingIsPro(snap.isPro);
    if (snap.nativePrice) setBillingPrice(snap.nativePrice);

    return BillingService.subscribe((next) => {
      setBillingStore(next.store);
      setBillingIsPro(next.isPro);
      if (next.nativePrice) setBillingPrice(next.nativePrice);
    });
  }, []);

  const handlePurchaseProNative = useCallback(async () => {
    const p = PRO_MESSAGES[locale];
    setBillingBusy(true);
    setProModalBusy('buy');
    setBillingNotice(null);
    try {
      const outcome = await BillingService.purchasePro();
      if (outcome === 'unlocked') {
        setBillingIsPro(true);
        setBillingNotice(p.unlockedToast);
        window.setTimeout(() => setProModalOpen(false), 600);
      } else if (outcome === 'pending') {
        setBillingNotice(p.pendingToast);
      } else if (outcome === 'unavailable') {
        setBillingNotice(p.billingUnavailable);
      } else if (outcome === 'error') {
        setBillingNotice(p.purchaseError);
      }
      // outcome === 'cancelled': user intentionally closed the store dialog; no error banner.
    } finally {
      setBillingBusy(false);
      setProModalBusy(null);
    }
  }, [locale]);

  const handleRestoreProNative = useCallback(async () => {
    const p = PRO_MESSAGES[locale];
    setBillingBusy(true);
    setProModalBusy('restore');
    setBillingNotice(null);
    try {
      const outcome = await BillingService.restorePurchases();
      setBillingIsPro(BillingService.isPro());
      if (outcome === 'restored') {
        setBillingNotice(p.restoredToast);
      } else if (outcome === 'none') {
        setBillingNotice(p.restoreNone);
      } else if (outcome === 'unavailable') {
        setBillingNotice(p.billingUnavailable);
      } else {
        setBillingNotice(p.restoreError);
      }
    } finally {
      setBillingBusy(false);
      setProModalBusy(null);
    }
  }, [locale]);

  // Initialize Capacitor native bridge (StatusBar, SplashScreen, Android hardware back button)
  useEffect(() => {
    return initPopPetNativeBridge(() => {
      if (proModalOpen) {
        setProModalOpen(false);
        return true;
      }
      if (showLanding) {
        setShowLanding(false);
        return true;
      }
      if (dockExpanded) {
        setDockExpanded(false);
        return true;
      }
      if (splitCompare || showOriginal) {
        setSplitCompare(false);
        setShowOriginal(false);
        return true;
      }
      if (frameView || dockTab !== 'adjust') {
        setFrameView(false);
        setDockTab('adjust');
        return true;
      }
      return false;
    });
  }, [proModalOpen, showLanding, dockExpanded, splitCompare, showOriginal, frameView, dockTab]);

  const activeGridPreset = useMemo(
    () => FRAME_GRID_PRESETS.find((g) => g.id === frameGridId) ?? FRAME_GRID_PRESETS[2],
    [frameGridId]
  );

  const renderMasterArtwork = useCallback(
    (masterCanvas: HTMLCanvasElement) => {
      if (engineMode === 'dots') {
        if (loadedImage) renderSilhouetteDotMosaic(loadedImage, masterCanvas, dotOptions);
        return;
      }
      if (engineMode === 'scanline') {
        if (loadedImage) renderScanlineRefractionEffect(loadedImage, masterCanvas, scanlineOptions, 0);
        return;
      }
      if (engineMode === 'echo') {
        if (loadedImage) renderSilhouetteEchoEffect(loadedImage, masterCanvas, echoOptions);
        return;
      }
      if (engineMode === 'fluid') {
        if (loadedImage) {
          renderGlassWarpEffect(
            loadedImage,
            masterCanvas,
            fluidOptions,
            0,
            fluidMaskRef.current,
            BRUSH_GRID_SIZE,
            fluidBrushTransparency
          );
        }
        return;
      }
      if (engineMode === 'fluted') {
        if (loadedImage) {
          renderFlutedGlassEffect(
            masterCanvas,
            loadedImage,
            flutedConfig,
            null,
            flutedMaskRef.current,
            BRUSH_GRID_SIZE,
            flutedBrushTransparency
          );
        }
        return;
      }
      if (engineMode === 'oil') {
        if (loadedImage) {
          renderImpastoOilPreview(
            masterCanvas,
            loadedImage,
            oilConfig,
            oilDetailMaskRef.current,
            BRUSH_GRID_SIZE,
            oilBrushTransparency
          );
        }
        return;
      }
      if (engineMode === 'ink') {
        if (loadedImage) {
          renderInkSplatterEffect(masterCanvas, loadedImage, inkConfig);
        }
        return;
      }
      if (engineMode === 'tear') {
        if (loadedImage) {
          const { canvas: maskCanvas, hasMask } = buildTearMaskCanvas(
            tearMaskRef.current,
            BRUSH_GRID_SIZE,
            tearBrushTransparency
          );
          const engine = createDisplaceTearEngine();
          engine.render(masterCanvas, loadedImage, tearParams, tearFocalOrigin, {
            transparencyMaskCanvas: maskCanvas,
            hasTransparencyMask: hasMask,
          });
        }
        return;
      }
      if (engineMode === 'wind') {
        if (loadedImage) {
          const { canvas: maskCanvas, hasMask } = buildTearMaskCanvas(
            windMaskRef.current,
            BRUSH_GRID_SIZE,
            windBrushTransparency
          );
          const engine = createMotionWindEngine();
          engine.render(masterCanvas, loadedImage, windParams, windFocalOrigin, {
            transparencyMaskCanvas: maskCanvas,
            hasTransparencyMask: hasMask,
          });
        }
        return;
      }
      if (engineMode === 'matrix') {
        if (loadedImage) {
          const { canvas: maskCanvas, hasMask } = buildTearMaskCanvas(
            matrixMaskRef.current,
            BRUSH_GRID_SIZE,
            matrixBrushTransparency
          );
          const engine = createRgbMatrixEngine();
          engine.render(masterCanvas, loadedImage, matrixParams, matrixFocalOrigin, {
            transparencyMaskCanvas: maskCanvas,
            hasTransparencyMask: hasMask,
          });
        }
        return;
      }
      const ctx = masterCanvas.getContext('2d');
      if (!ctx || triangles.length === 0) return;
      renderTrianglesToCanvas(ctx, masterCanvas.width, masterCanvas.height, {
        triangles,
        width: workWidth,
        height: workHeight,
        mode: polyStyle === 'pbn' ? 'pbn' : 'color',
        showMesh: params.showMesh,
        pbnShowColorRef,
        eraseMask: polyEraseMaskRef.current,
        eraseMaskSize: POLY_ERASE_MASK_SIZE,
        eraseOpacity: (params.eraseBgOpacity ?? 100) / 100,
        eraseBgFill: params.eraseBgFill === 'transparent' ? 'white' : params.eraseBgFill,
      });
    },
    [
      engineMode,
      loadedImage,
      dotOptions,
      scanlineOptions,
      echoOptions,
      fluidOptions,
      fluidMaskVersion,
      fluidBrushTransparency,
      flutedConfig,
      flutedMaskVersion,
      flutedBrushTransparency,
      oilConfig,
      oilMaskVersion,
      oilBrushTransparency,
      inkConfig,
      tearParams,
      tearFocalOrigin,
      tearMaskVersion,
      tearBrushTransparency,
      windParams,
      windFocalOrigin,
      windMaskVersion,
      windBrushTransparency,
      matrixParams,
      matrixFocalOrigin,
      matrixMaskVersion,
      matrixBrushTransparency,
      triangles,
      workWidth,
      workHeight,
      polyStyle,
      params.showMesh,
      params.eraseBgOpacity,
      params.eraseBgFill,
      polyEraseVersion,
      pbnShowColorRef,
    ]
  );

  const hasEraseBgMask = useMemo(() => {
    const m = polyEraseMaskRef.current;
    for (let i = 0; i < m.length; i++) {
      if (m[i] > 0.01) return true;
    }
    return false;
  }, [polyEraseVersion]);

  const hasGeoBrushStrokes = useMemo(() => {
    for (let i = 0; i < brushMap.length; i++) {
      if (Math.abs(brushMap[i]) > 0.04) return true;
    }
    return false;
  }, [brushMap, brushVersion]);

  const hasOilMask = useMemo(() => {
    const m = oilDetailMaskRef.current;
    for (let i = 0; i < m.length; i++) if (m[i] > 0.02) return true;
    return false;
  }, [oilMaskVersion]);

  const hasFlutedMask = useMemo(() => {
    if (flutedConfig.focusClear > 0.005) return true;
    const m = flutedMaskRef.current;
    for (let i = 0; i < m.length; i++) if (m[i] > 0.02) return true;
    return false;
  }, [flutedMaskVersion, flutedConfig.focusClear]);

  const hasFluidMask = useMemo(() => {
    const m = fluidMaskRef.current;
    for (let i = 0; i < m.length; i++) if (m[i] > 0.02) return true;
    return false;
  }, [fluidMaskVersion]);

  // Initialize off-main-thread Web Worker once
  useEffect(() => {
    const worker = new Worker(new URL('./engine/lowpoly.worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const data = event.data;
      if (data.requestId !== requestIdRef.current) return;
      setTriangles(data.triangles);
      setPbnPalette(data.pbnPalette);
      setIsComputing(false);
    };

    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const loadSamplePortrait = useCallback((sample: SamplePortrait, label: string) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setActiveSampleId(sample.id);
      setImageLabel(label);
      setLoadedImage(img);
      const initialMap = createInitialBrushMap(sample.focalEyes);
      const emptyOilMap = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
      brushMapRef.current = initialMap;
      oilDetailMaskRef.current = emptyOilMap;
      flutedMaskRef.current = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
      fluidMaskRef.current = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
      polyEraseMaskRef.current = new Float32Array(POLY_ERASE_MASK_SIZE * POLY_ERASE_MASK_SIZE);
      setBrushMap(initialMap);
      setOilMaskVersion((v) => v + 1);
      setFlutedMaskVersion((v) => v + 1);
      setFluidMaskVersion((v) => v + 1);
      setPolyEraseVersion((v) => v + 1);
      setUndoStack([]);
      setOilUndoStack([]);
      setFlutedUndoStack([]);
      setFluidUndoStack([]);
      setBrushVersion((v) => v + 1);
      setHighlightPbnIndex(null);
      setShowLanding(false);
    };
    img.src = sample.src;
  }, []);

  useEffect(() => {
    loadSamplePortrait(SAMPLE_PORTRAITS[0], MESSAGES[detectInitialLocale()].samples.aussie.name);
  }, [loadSamplePortrait]);

  const loadDataUrlImage = useCallback((dataUrl: string, label: string) => {
    const img = new Image();
    img.onload = () => {
      setActiveSampleId('custom');
      setImageLabel(label);
      setLoadedImage(img);
      const blankMap = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
      const blankOilMap = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
      brushMapRef.current = blankMap;
      oilDetailMaskRef.current = blankOilMap;
      flutedMaskRef.current = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
      fluidMaskRef.current = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
      polyEraseMaskRef.current = new Float32Array(POLY_ERASE_MASK_SIZE * POLY_ERASE_MASK_SIZE);
      setBrushMap(blankMap);
      setOilMaskVersion((v) => v + 1);
      setFlutedMaskVersion((v) => v + 1);
      setFluidMaskVersion((v) => v + 1);
      setPolyEraseVersion((v) => v + 1);
      setParams((prev) => ({ ...prev, aspectRatio: 'original' }));
      setUndoStack([]);
      setOilUndoStack([]);
      setFlutedUndoStack([]);
      setFluidUndoStack([]);
      setBrushVersion((v) => v + 1);
      setHighlightPbnIndex(null);
      setSplitCompare(false);
      setShowLanding(false);
    };
    img.src = dataUrl;
  }, []);

  const handleFileUpload = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        loadDataUrlImage(dataUrl, file.name.replace(/\.[^/.]+$/, ''));
      };
      reader.readAsDataURL(file);
    },
    [loadDataUrlImage]
  );

  const handlePickCamera = useCallback(async () => {
    const nativeDataUrl = await pickPhotoNativeOrNull('CAMERA');
    if (nativeDataUrl) {
      loadDataUrlImage(nativeDataUrl, uiText.cameraCta);
      return;
    }
    cameraInputRef.current?.click();
  }, [loadDataUrlImage, uiText.cameraCta]);

  const handlePickGallery = useCallback(async () => {
    const nativeDataUrl = await pickPhotoNativeOrNull('PHOTOS');
    if (nativeDataUrl) {
      loadDataUrlImage(nativeDataUrl, uiText.galleryLabel);
      return;
    }
    galleryInputRef.current?.click();
  }, [loadDataUrlImage, uiText.galleryLabel]);

  useEffect(() => {
    if (!loadedImage) return;
    const { canvas, width, height, pixels } = buildCroppedWorkingCanvas(
      loadedImage,
      params.aspectRatio
    );
    setSourceCanvas(canvas);
    setWorkWidth(width);
    setWorkHeight(height);
    pixelsRef.current = pixels;

    const cells = new Array<LabColor>(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
    for (let gy = 0; gy < BRUSH_GRID_SIZE; gy++) {
      const py = Math.min(height - 1, Math.floor(((gy + 0.5) / BRUSH_GRID_SIZE) * height));
      for (let gx = 0; gx < BRUSH_GRID_SIZE; gx++) {
        const px = Math.min(width - 1, Math.floor(((gx + 0.5) / BRUSH_GRID_SIZE) * width));
        const idx = (py * width + px) * 4;
        cells[gy * BRUSH_GRID_SIZE + gx] = rgbToLab(
          pixels[idx],
          pixels[idx + 1],
          pixels[idx + 2]
        );
      }
    }
    gridLabRef.current = cells;
  }, [loadedImage, params.aspectRatio]);

  const pbnEraseSyncKey = mode === 'pbn' ? `${polyEraseVersion}:${params.eraseBgOpacity}` : 'color';

  useEffect(() => {
    const worker = workerRef.current;
    const pixels = pixelsRef.current;
    if (!worker || !pixels || !sourceCanvas) return;

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    setIsComputing(true);
    debounceTimerRef.current = window.setTimeout(() => {
      const nextId = requestIdRef.current + 1;
      requestIdRef.current = nextId;

      const req: WorkerRequest = {
        requestId: nextId,
        pixels,
        width: workWidth,
        height: workHeight,
        brushMap: brushMapRef.current,
        brushWidth: BRUSH_GRID_SIZE,
        brushHeight: BRUSH_GRID_SIZE,
        eraseMask: polyEraseMaskRef.current,
        eraseMaskSize: POLY_ERASE_MASK_SIZE,
        eraseOpacity: params.eraseBgOpacity ?? 100,
        params,
        computePbn: mode === 'pbn',
      };
      worker.postMessage(req);
    }, 35);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
    // Intentionally omit params.eraseBgOpacity & params.eraseBgFill in 'color' mode so
    // erasing/restoring background & switching backdrop fills run at 60fps with 0 worker runs!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    sourceCanvas,
    workWidth,
    workHeight,
    params.density,
    params.detailIntensity,
    params.edgeSensitivity,
    params.aspectRatio,
    params.palette,
    params.paletteOpacity,
    params.facetRelief,
    params.colorVibrance,
    params.tonalContrast,
    params.pbnColors,
    params.seed,
    mode,
    brushVersion,
    pbnEraseSyncKey,
  ]);

  const handleBrushStrokeStart = useCallback(() => {
    pendingPolyUndoRef.current = {
      brush: new Float32Array(brushMapRef.current),
      eraseMask: new Float32Array(polyEraseMaskRef.current),
    };
  }, []);

  const handleBrushPaint = useCallback(
    (normX: number, normY: number, effectivePolarity: BrushPolarity) => {
      if (brushTool === 'eraseBg' || brushTool === 'none') return;

      const cx = normX * BRUSH_GRID_SIZE;
      const cy = normY * BRUSH_GRID_SIZE;
      const rad = Math.max(2, brushSize * BRUSH_GRID_SIZE);
      const r2 = rad * rad;

      const minX = Math.max(0, Math.floor(cx - rad));
      const maxX = Math.min(BRUSH_GRID_SIZE - 1, Math.ceil(cx + rad));
      const minY = Math.max(0, Math.floor(cy - rad));
      const maxY = Math.min(BRUSH_GRID_SIZE - 1, Math.ceil(cy + rad));

      const bMap = brushMapRef.current;
      let modified = false;

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const dx = x - cx;
          const dy = y - cy;
          const d2 = dx * dx + dy * dy;
          if (d2 <= r2) {
            const distRatio = Math.sqrt(d2) / rad;
            const idx = y * BRUSH_GRID_SIZE + x;
            const falloff = 1 - distRatio;

            if (brushTool === 'detail') {
              if (effectivePolarity === 'add') {
                const nextVal = Math.min(1, Math.max(bMap[idx], 0) + falloff * 0.48);
                if (nextVal !== bMap[idx]) {
                  bMap[idx] = nextVal;
                  modified = true;
                }
              } else {
                const nextVal = Math.max(0, bMap[idx] - falloff * 0.62);
                if (nextVal !== bMap[idx]) {
                  bMap[idx] = nextVal;
                  modified = true;
                }
              }
            } else if (brushTool === 'simplify') {
              if (effectivePolarity === 'add') {
                const nextVal = Math.max(-1, Math.min(bMap[idx], 0) - falloff * 0.48);
                if (nextVal !== bMap[idx]) {
                  bMap[idx] = nextVal;
                  modified = true;
                }
              } else {
                const nextVal = Math.min(0, bMap[idx] + falloff * 0.62);
                if (nextVal !== bMap[idx]) {
                  bMap[idx] = nextVal;
                  modified = true;
                }
              }
            }
          }
        }
      }

      if (modified) {
        setBrushMap(new Float32Array(bMap));
        setBrushVersion((v) => v + 1);
      }
    },
    [brushTool, brushSize]
  );

  const handleBrushStrokeEnd = useCallback(() => {
    const snapshot = pendingPolyUndoRef.current;
    pendingPolyUndoRef.current = null;
    if (snapshot) {
      setUndoStack((prev) => [...prev.slice(-14), snapshot]);
    }
    if (brushTool === 'eraseBg') {
      setPolyEraseVersion((v) => v + 1);
    }
  }, [brushTool]);

  const handleAutoEraseBg = useCallback(() => {
    const pixels = pixelsRef.current;
    if (!pixels || workWidth <= 0 || workHeight <= 0) return;

    const snapshot = {
      brush: new Float32Array(brushMapRef.current),
      eraseMask: new Float32Array(polyEraseMaskRef.current),
    };
    setUndoStack((prev) => [...prev.slice(-14), snapshot]);

    const autoMask = computeAutoEraseMask(
      pixels,
      workWidth,
      workHeight,
      brushMapRef.current,
      BRUSH_GRID_SIZE,
      POLY_ERASE_MASK_SIZE
    );
    polyEraseMaskRef.current = autoMask;
    setPolyEraseVersion((v) => v + 1);
    if ((params.eraseBgOpacity ?? 100) === 0) {
      setParams((prev) => ({ ...prev, eraseBgOpacity: 100 }));
    }
  }, [workWidth, workHeight, params.eraseBgOpacity]);

  const handleUndoBrush = useCallback(() => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];

    let geoChanged = false;
    const curBrush = brushMapRef.current;
    for (let i = 0; i < curBrush.length; i++) {
      if (curBrush[i] !== last.brush[i]) {
        geoChanged = true;
        break;
      }
    }

    brushMapRef.current = new Float32Array(last.brush);
    polyEraseMaskRef.current = new Float32Array(last.eraseMask);
    setBrushMap(new Float32Array(last.brush));
    setUndoStack((prev) => prev.slice(0, -1));
    setPolyEraseVersion((v) => v + 1);
    if (geoChanged) {
      setBrushVersion((v) => v + 1);
    }
  }, [undoStack]);

  const handleClearBrush = useCallback(() => {
    const snapshot = {
      brush: new Float32Array(brushMapRef.current),
      eraseMask: new Float32Array(polyEraseMaskRef.current),
    };
    setUndoStack((prev) => [...prev.slice(-14), snapshot]);

    if (brushTool === 'eraseBg') {
      // Strictly non-destructive: clear ONLY the background erase mask, preserving 100% of pet triangles!
      polyEraseMaskRef.current = new Float32Array(POLY_ERASE_MASK_SIZE * POLY_ERASE_MASK_SIZE);
      setPolyEraseVersion((v) => v + 1);
    } else {
      const emptyBrush = new Float32Array(BRUSH_GRID_SIZE * BRUSH_GRID_SIZE);
      brushMapRef.current = emptyBrush;
      setBrushMap(emptyBrush);
      setBrushVersion((v) => v + 1);
    }
  }, [brushTool]);

  const handleParamsChange = useCallback((patch: Partial<StudioParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  }, []);

  const runExport = async (key: string, fn: () => void | Promise<void>) => {
    if (storeMode && !isExportKeyUnlocked(key, storeMode, billingIsPro)) {
      openProModal();
      return;
    }
    setExportBusyKey(key);
    try {
      await Promise.resolve(fn());
    } finally {
      window.setTimeout(() => setExportBusyKey(null), 350);
    }
  };

  const getPolyEraseExportOpts = useCallback(
    () => ({
      eraseMask: polyEraseMaskRef.current,
      eraseMaskSize: POLY_ERASE_MASK_SIZE,
      eraseOpacity: (params.eraseBgOpacity ?? 100) / 100,
      eraseBgFill: params.eraseBgFill,
    }),
    [params.eraseBgOpacity, params.eraseBgFill]
  );

  const handleExportPbnPdf = useCallback(async () => {
    const eMask = polyEraseMaskRef.current;
    const eOp = (params.eraseBgOpacity ?? 100) / 100;
    const eraseActive = hasActiveEraseMask(eMask, eOp);

    let trisToExport = triangles;
    let paletteToExport = pbnPalette;
    if ((paletteToExport.length === 0 || eraseActive) && triangles.length > 0) {
      const cloned = triangles.map((tri) => {
        const cx = (tri.x0 + tri.x1 + tri.x2) / 3;
        const cy = (tri.y0 + tri.y1 + tri.y2) / 3;
        const gx = Math.min(
          POLY_ERASE_MASK_SIZE - 1,
          Math.max(0, Math.floor((cx / Math.max(1, workWidth)) * POLY_ERASE_MASK_SIZE))
        );
        const gy = Math.min(
          POLY_ERASE_MASK_SIZE - 1,
          Math.max(0, Math.floor((cy / Math.max(1, workHeight)) * POLY_ERASE_MASK_SIZE))
        );
        const isErasedBg = eraseActive
          ? eMask[gy * POLY_ERASE_MASK_SIZE + gx] * eOp >= 0.5
          : false;
        return { ...tri, isErasedBg };
      });
      const computed = quantizePaintByNumbers(cloned, params.pbnColors, params.seed);
      trisToExport = computed.triangles;
      paletteToExport = computed.palette;
    }
    downloadPaintByNumbersPdf(trisToExport, workWidth, workHeight, paletteToExport, locale);
  }, [
    triangles,
    pbnPalette,
    params.pbnColors,
    params.seed,
    params.eraseBgOpacity,
    workWidth,
    workHeight,
    locale,
  ]);

  return (
    <div
      className={`h-[100dvh] w-full flex flex-col lg:flex-row bg-[#0b0d13] text-[#f0f2f8] overflow-hidden select-none ${
        dockExpanded
          ? 'studio-dock-expanded'
          : dockTab === 'brush'
            ? 'studio-dock-brush'
            : 'studio-dock-normal'
      }`}
    >
      {/* Hidden file inputs for Gallery and Camera */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileUpload(file);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileUpload(file);
          e.target.value = '';
        }}
      />
      <input
        ref={maskInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleMaskUpload(file);
          e.target.value = '';
        }}
      />

      {/* LOLYLINE-STYLE WELCOME LANDING OVERLAY */}
      {showLanding && (
        <div className="fixed inset-0 z-50 bg-[#07080c]/95 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md rounded-2xl bg-[#141822] border border-[#2b334b] shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#5fa4f9]/15 border border-[#5fa4f9]/40 flex items-center justify-center text-[#5fa4f9] font-bold">
                  P
                </div>
                <div>
                  <h1 className="text-lg font-bold tracking-tight text-white">PopPet Studio</h1>
                  <p className="text-[11px] text-[#9aa2b8]">
                    Poly · {dotText.engineLabel} · {scanText.engineLabel} · {echoText.engineLabel} · {fluidText.engineLabel} · {flutedText.engineLabel} · {oilText.engineLabel} · {inkText.engineLabel} · {tearText.engineLabel} · {windText.engineLabel} · {matrixText.engineLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowLanding(false)}
                className="px-3 py-1.5 rounded-lg bg-[#1b2030] border border-[#2b334b] text-xs font-semibold text-[#f0f2f8] hover:border-[#5fa4f9] cursor-pointer"
              >
                {t.modal.close}
              </button>
            </div>

            <p className="text-xs text-[#9aa2b8] leading-relaxed">{t.hero.subtitle}</p>

            {/* Camera & Gallery Primary CTAs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handlePickCamera()}
                className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold shadow-md hover:bg-[#286b47] transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4 text-[#1fd88a]" />
                <span>{uiText.cameraCta}</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePickGallery()}
                className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#1f3b60] border border-[#5fa4f9] text-white text-xs font-bold shadow-md hover:bg-[#264a78] transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4 text-[#5fa4f9]" />
                <span>{t.nav.uploadCta}</span>
              </button>
            </div>

            {/* Demo Portraits */}
            <div className="space-y-2 pt-2 border-t border-[#2b334b]">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9aa2b8]">
                {t.hero.trySampleLabel}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {SAMPLE_PORTRAITS.map((sample) => {
                  const meta = t.samples[sample.id];
                  const active = activeSampleId === sample.id;
                  return (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => loadSamplePortrait(sample, meta.name)}
                      className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-[#1f3b60]/50 border-[#5fa4f9]'
                          : 'bg-[#1b2030] border-[#2b334b] hover:border-[#5fa4f9]/50'
                      }`}
                    >
                      <img
                        src={sample.src}
                        alt={meta.name}
                        className="w-full h-16 rounded-lg object-cover mb-1.5"
                      />
                      <div className="text-[11px] font-semibold text-white truncate">{meta.name}</div>
                      <div className="text-[10px] text-[#9aa2b8] truncate">{meta.tag}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MAIN STUDIO AREA (TOP BAR + INTERACTIVE CANVAS STAGE) */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#07080c]">
        {/* Pro Studio Header: 2 clean rows on Phone & Tablet Portrait, 1 sleek row on Tablet Landscape & Desktop */}
        <header className="safe-top bg-[#141822] border-b border-[#2b334b] shrink-0 z-20">
          <div className="h-11 lg:h-12 px-2.5 sm:px-4 flex items-center justify-between gap-2">
            {/* Left: Home + Brand + Metric Pill */}
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setShowLanding(true)}
                title={uiText.homeTitle}
                className="p-1.5 rounded-lg bg-[#1b2030] border border-[#2b334b] hover:border-[#5fa4f9] text-[#f0f2f8] cursor-pointer shrink-0"
              >
                <Home className="w-4 h-4 text-[#5fa4f9]" />
              </button>
              <span className="font-bold text-sm tracking-tight text-white shrink-0">
                PopPet
              </span>
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-[#0e111a] border border-[#2b334b] font-mono-num text-[11px] text-[#5fa4f9] whitespace-nowrap shrink-0">
                {engineMode === 'dots'
                  ? `${dotOptions.cols}× · ${dotText.modes[dotOptions.silhouetteMode].name}`
                  : engineMode === 'scanline'
                    ? `${scanlineOptions.lineCount} ${uiText.units.lines} · ${scanlineOptions.reliefHeight}px`
                    : engineMode === 'echo'
                      ? `${echoOptions.layerCount}× · ${echoOptions.echoAngle}°`
                      : engineMode === 'fluid'
                        ? `${fluidOptions.distortion} · ${fluidOptions.dropOrigins.length}/5`
                        : engineMode === 'fluted'
                          ? `${flutedConfig.ribCount}× · ${flutedConfig.ribAngle}°`
                          : engineMode === 'oil'
                            ? `${oilConfig.strokeScale.toFixed(2)}× · #${oilConfig.seed}`
                            : engineMode === 'ink'
                              ? `${inkText.mediums[inkConfig.medium]} · #${inkConfig.seed}`
                              : engineMode === 'tear'
                                ? `${tearText.grades[tearParams.grade]} · ${tearParams.displaceAmount}px`
                                : engineMode === 'wind'
                                  ? `${windText.grades[windParams.grade]} · ${windParams.trailLength}px`
                                  : engineMode === 'matrix'
                                    ? `${matrixText.palettes[matrixParams.palette]} · ${matrixParams.cellDensity}×`
                                    : `${triangles.length.toLocaleString()} Δ${polyStyle === 'pbn' ? ' · PBN' : ''}`}
              </span>
            </div>

            {/* Center: 11 Studio Engines inline on wide Desktop (xl+) */}
            <div className="hidden xl:flex items-center gap-0.5 bg-[#0b0d13] p-1 rounded-lg border border-[#2b334b] min-w-0 overflow-x-auto no-scrollbar">
              {(['poly', 'dots', 'scanline', 'echo', 'fluid', 'fluted', 'oil', 'ink', 'tear', 'wind', 'matrix'] as EngineMode[]).map((mKey) => {
                const label =
                  mKey === 'poly'
                    ? 'Poly'
                    : mKey === 'dots'
                      ? dotText.engineLabel
                      : mKey === 'scanline'
                        ? scanText.engineLabel
                        : mKey === 'echo'
                          ? echoText.engineLabel
                          : mKey === 'fluid'
                            ? fluidText.engineLabel
                            : mKey === 'fluted'
                              ? flutedText.engineLabel
                              : mKey === 'oil'
                                ? oilText.engineLabel
                                : mKey === 'ink'
                                  ? inkText.engineLabel
                                  : mKey === 'tear'
                                    ? tearText.engineLabel
                                    : mKey === 'wind'
                                      ? windText.engineLabel
                                      : matrixText.engineLabel;
                const active = engineMode === mKey;
                const unlocked = isEngineUnlocked(mKey, storeMode, billingIsPro);
                return (
                  <button
                    key={mKey}
                    type="button"
                    onClick={() => handleSelectEngineMode(mKey)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1 ${
                      active
                        ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]/70 shadow-sm'
                        : 'text-[#9aa2b8] hover:text-white border border-transparent'
                    }`}
                  >
                    <span>{label}</span>
                    {!unlocked && <Lock className="w-2.5 h-2.5 text-[#f59f33] shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Right Quick Actions (Photo, Compare, Original, Pro, Locale) */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void handlePickGallery()}
                title={s.changePhoto}
                className="px-2.5 py-1.5 rounded-lg bg-[#1f3b60] border border-[#5fa4f9] text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">{uiText.photoShort}</span>
                <span className="hidden sm:inline">{s.changePhoto}</span>
              </button>

              {!frameView && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSplitCompare((v) => !v);
                      setShowOriginal(false);
                    }}
                    title={s.splitCompare}
                    aria-label={s.splitCompare}
                    className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
                      splitCompare
                        ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                        : 'bg-[#1b2030] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => setShowOriginal(true)}
                    onPointerUp={() => setShowOriginal(false)}
                    onPointerLeave={() => setShowOriginal(false)}
                    onClick={() => setShowOriginal((v) => !v)}
                    title={s.holdOriginal}
                    aria-label={s.holdOriginal}
                    className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
                      showOriginal
                        ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                        : 'bg-[#1b2030] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {storeMode && (
                <button
                  type="button"
                  onClick={openProModal}
                  className={`px-2 py-1.5 rounded-lg border text-[10.5px] font-bold flex items-center gap-1 cursor-pointer ${
                    billingIsPro
                      ? 'bg-[#1e5236] border-[#1fd88a] text-[#1fd88a]'
                      : 'bg-[#5a3c14] border-[#f59f33] text-[#f59f33]'
                  }`}
                >
                  <Crown className="w-3 h-3 shrink-0" />
                  <span>{billingIsPro ? PRO_MESSAGES[locale].badgePro : PRO_MESSAGES[locale].badgeFree}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  setLocale((prev) => (prev === 'es' ? 'en' : prev === 'en' ? 'fr' : 'es'))
                }
                title={uiText.switchLangTitle}
                className="px-2 py-1.5 rounded-lg bg-[#1b2030] border border-[#2b334b] hover:border-[#5fa4f9] text-[10.5px] font-bold uppercase text-[#f0f2f8] cursor-pointer"
              >
                {locale}
              </button>
            </div>
          </div>

          {/* Row 2 on Phone & Tablet (< xl): Full-width centered touch engine rail */}
          <div className="xl:hidden px-2 py-1.5 bg-[#0b0d13] border-t border-[#2b334b]/80 flex items-center md:justify-center gap-1 overflow-x-auto no-scrollbar">
            {(['poly', 'dots', 'scanline', 'echo', 'fluid', 'fluted', 'oil', 'ink', 'tear', 'wind', 'matrix'] as EngineMode[]).map((mKey) => {
              const label =
                mKey === 'poly'
                  ? 'Poly'
                  : mKey === 'dots'
                    ? dotText.engineLabel
                    : mKey === 'scanline'
                      ? scanText.engineLabel
                      : mKey === 'echo'
                        ? echoText.engineLabel
                        : mKey === 'fluid'
                          ? fluidText.engineLabel
                          : mKey === 'fluted'
                            ? flutedText.engineLabel
                            : mKey === 'oil'
                              ? oilText.engineLabel
                              : mKey === 'ink'
                                ? inkText.engineLabel
                                : mKey === 'tear'
                                  ? tearText.engineLabel
                                  : mKey === 'wind'
                                    ? windText.engineLabel
                                    : matrixText.engineLabel;
              const active = engineMode === mKey;
              const unlocked = isEngineUnlocked(mKey, storeMode, billingIsPro);
              return (
                <button
                  key={mKey}
                  type="button"
                  onClick={(e) => {
                    handleSelectEngineMode(mKey);
                    e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                  }}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-[11.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1 ${
                    active
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9] shadow-sm'
                      : 'bg-[#141822] text-[#9aa2b8] hover:text-white border border-[#2b334b]/70'
                  }`}
                >
                  <span>{label}</span>
                  {!unlocked && <Lock className="w-2.5 h-2.5 text-[#f59f33] shrink-0" />}
                </button>
              );
            })}
          </div>
        </header>

        {/* Interactive Canvas Stage */}
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-2 py-1.5 sm:p-3 overflow-hidden relative">
          {ENGINE_HAS_BRUSH[engineMode] && !frameView && !showOriginal && !splitCompare && (
            <button
              type="button"
              onClick={() => setDockTab((prev) => (prev === 'brush' ? 'adjust' : 'brush'))}
              className={`absolute top-2.5 right-2.5 z-10 px-2.5 py-1.5 rounded-full border text-[10.5px] font-semibold flex items-center gap-1.5 shadow-lg backdrop-blur-md transition-colors cursor-pointer ${
                dockTab === 'brush'
                  ? 'bg-[#1e5236]/95 border-[#1fd88a] text-white'
                  : 'bg-[#141822]/90 border-[#2b334b] text-[#f0f2f8] hover:border-[#5fa4f9]'
              }`}
            >
              <Brush className={`w-3 h-3 ${dockTab === 'brush' ? 'text-[#1fd88a]' : 'text-[#5fa4f9]'}`} />
              <span>
                {dockTab === 'brush'
                  ? `${uiText.brushTab} · ${uiText.brushActiveBadge}`
                  : uiText.brushTab}
              </span>
            </button>
          )}
          <div className="w-full max-w-[680px] flex flex-col items-center justify-center my-auto">
            {frameView ? (
              <FrameWallPreview
                renderMaster={renderMasterArtwork}
                workWidth={workWidth}
                workHeight={workHeight}
                grid={activeGridPreset}
                gutterPercent={gutterPercent}
                frameFinish={frameFinish}
              />
            ) : engineMode === 'dots' ? (
              <DotMosaicCanvas
                sourceImage={loadedImage}
                workWidth={workWidth}
                workHeight={workHeight}
                options={dotOptions}
                showOriginal={showOriginal}
                splitCompare={splitCompare}
                splitPos={splitPos}
                onSplitPosChange={setSplitPos}
                onFileDrop={handleFileUpload}
                dropHintText={s.dropHint}
              />
            ) : engineMode === 'scanline' ? (
              <ScanlineCanvas
                sourceImage={loadedImage}
                workWidth={workWidth}
                workHeight={workHeight}
                options={scanlineOptions}
                animate={scanlineAnimate}
                showOriginal={showOriginal}
                splitCompare={splitCompare}
                splitPos={splitPos}
                onSplitPosChange={setSplitPos}
                onFileDrop={handleFileUpload}
                dropHintText={s.dropHint}
              />
            ) : engineMode === 'echo' ? (
              <SilhouetteEchoCanvas
                sourceImage={loadedImage}
                workWidth={workWidth}
                workHeight={workHeight}
                options={echoOptions}
                showOriginal={showOriginal}
                splitCompare={splitCompare}
                splitPos={splitPos}
                onSplitPosChange={setSplitPos}
                onFileDrop={handleFileUpload}
                dropHintText={s.dropHint}
              />
            ) : engineMode === 'fluid' ? (
              <GlassWarpCanvas
                sourceImage={loadedImage}
                workWidth={workWidth}
                workHeight={workHeight}
                options={fluidOptions}
                animate={fluidAnimate}
                transparencyMaskRef={fluidMaskRef}
                maskSize={BRUSH_GRID_SIZE}
                maskVersion={fluidMaskVersion}
                brushActive={dockTab === 'brush' && !frameView}
                brushPolarity={fluidBrushPolarity}
                brushRadiusNorm={fluidBrushSize}
                brushTransparency={fluidBrushTransparency}
                showMask={fluidShowMask}
                onBrushStrokeStart={handleFluidBrushStrokeStart}
                onBrushStrokeEnd={handleFluidBrushStrokeEnd}
                showOriginal={showOriginal}
                splitCompare={splitCompare}
                splitPos={splitPos}
                onSplitPosChange={setSplitPos}
                onAddDropOrigin={handleAddFluidDrop}
                onFileDrop={handleFileUpload}
                dropHintText={s.dropHint}
              />
            ) : engineMode === 'fluted' ? (
              <FlutedGlassCanvas
                sourceImage={loadedImage}
                workWidth={workWidth}
                workHeight={workHeight}
                config={flutedConfig}
                transparencyMaskRef={flutedMaskRef}
                maskSize={BRUSH_GRID_SIZE}
                maskVersion={flutedMaskVersion}
                brushActive={dockTab === 'brush' && !frameView}
                brushPolarity={flutedBrushPolarity}
                brushRadiusNorm={flutedBrushSize}
                brushTransparency={flutedBrushTransparency}
                showMask={flutedShowMask}
                onBrushStrokeStart={handleFlutedBrushStrokeStart}
                onBrushStrokeEnd={handleFlutedBrushStrokeEnd}
                onFocalOriginChange={(focalOrigin) => handleFlutedConfigChange({ focalOrigin })}
                showOriginal={showOriginal}
                splitCompare={splitCompare}
                splitPos={splitPos}
                onSplitPosChange={setSplitPos}
                onFileDrop={handleFileUpload}
                dropHintText={s.dropHint}
              />
            ) : engineMode === 'oil' ? (
              <ImpastoOilCanvas
                sourceImage={loadedImage}
                workWidth={workWidth}
                workHeight={workHeight}
                config={oilConfig}
                detailMaskRef={oilDetailMaskRef}
                maskSize={BRUSH_GRID_SIZE}
                maskVersion={oilMaskVersion}
                brushActive={dockTab === 'brush' && !frameView}
                brushPolarity={oilBrushPolarity}
                brushRadiusNorm={oilBrushSize}
                brushTransparency={oilBrushTransparency}
                showMask={oilShowMask}
                onBrushStrokeStart={handleOilBrushStrokeStart}
                onBrushStrokeEnd={handleOilBrushStrokeEnd}
                showOriginal={showOriginal}
                splitCompare={splitCompare}
                splitPos={splitPos}
                onSplitPosChange={setSplitPos}
                onFileDrop={handleFileUpload}
                dropHintText={s.dropHint}
              />
            ) : engineMode === 'ink' ? (
              <InkSplatterCanvas
                sourceImage={loadedImage}
                workWidth={workWidth}
                workHeight={workHeight}
                config={inkConfig}
                onFocalOriginChange={(focalOrigin) => handleInkConfigChange({ focalOrigin })}
                showOriginal={showOriginal}
                splitCompare={splitCompare}
                splitPos={splitPos}
                onSplitPosChange={setSplitPos}
                onFileDrop={handleFileUpload}
                dropHintText={s.dropHint}
              />
            ) : engineMode === 'tear' ? (
              <DisplaceTearCanvas
                sourceImage={loadedImage}
                workWidth={workWidth}
                workHeight={workHeight}
                params={tearParams}
                focalOrigin={tearFocalOrigin}
                onFocalOriginChange={setTearFocalOrigin}
                transparencyMaskRef={tearMaskRef}
                maskSize={BRUSH_GRID_SIZE}
                maskVersion={tearMaskVersion}
                brushActive={dockTab === 'brush' && !frameView}
                brushPolarity={tearBrushPolarity}
                brushRadiusNorm={tearBrushSize}
                brushTransparency={tearBrushTransparency}
                showMask={tearShowMask}
                onBrushStrokeStart={handleTearBrushStrokeStart}
                onBrushStrokeEnd={handleTearBrushStrokeEnd}
                showOriginal={showOriginal}
                splitCompare={splitCompare}
                splitPos={splitPos}
                onSplitPosChange={setSplitPos}
                onFileDrop={handleFileUpload}
                dropHintText={s.dropHint}
              />
            ) : engineMode === 'wind' ? (
              <MotionWindCanvas
                sourceImage={loadedImage}
                workWidth={workWidth}
                workHeight={workHeight}
                params={windParams}
                focalOrigin={windFocalOrigin}
                onFocalOriginChange={setWindFocalOrigin}
                transparencyMaskRef={windMaskRef}
                maskSize={BRUSH_GRID_SIZE}
                maskVersion={windMaskVersion}
                brushActive={dockTab === 'brush' && !frameView}
                brushPolarity={windBrushPolarity}
                brushRadiusNorm={windBrushSize}
                brushTransparency={windBrushTransparency}
                showMask={windShowMask}
                onBrushStrokeStart={handleWindBrushStrokeStart}
                onBrushStrokeEnd={handleWindBrushStrokeEnd}
                showOriginal={showOriginal}
                splitCompare={splitCompare}
                splitPos={splitPos}
                onSplitPosChange={setSplitPos}
                onFileDrop={handleFileUpload}
                dropHintText={s.dropHint}
              />
            ) : engineMode === 'matrix' ? (
              <RgbMatrixCanvas
                sourceImage={loadedImage}
                workWidth={workWidth}
                workHeight={workHeight}
                params={matrixParams}
                focalOrigin={matrixFocalOrigin}
                onFocalOriginChange={setMatrixFocalOrigin}
                transparencyMaskRef={matrixMaskRef}
                maskSize={BRUSH_GRID_SIZE}
                maskVersion={matrixMaskVersion}
                brushActive={dockTab === 'brush' && !frameView}
                brushPolarity={matrixBrushPolarity}
                brushRadiusNorm={matrixBrushSize}
                brushTransparency={matrixBrushTransparency}
                showMask={matrixShowMask}
                onBrushStrokeStart={handleMatrixBrushStrokeStart}
                onBrushStrokeEnd={handleMatrixBrushStrokeEnd}
                showOriginal={showOriginal}
                splitCompare={splitCompare}
                splitPos={splitPos}
                onSplitPosChange={setSplitPos}
                onFileDrop={handleFileUpload}
                dropHintText={s.dropHint}
              />
            ) : (
              <StudioCanvas
                triangles={triangles}
                workWidth={workWidth}
                workHeight={workHeight}
                sourceCanvas={sourceCanvas}
                brushMap={brushMap}
                brushWidth={BRUSH_GRID_SIZE}
                brushHeight={BRUSH_GRID_SIZE}
                eraseMaskRef={polyEraseMaskRef}
                eraseMaskSize={POLY_ERASE_MASK_SIZE}
                eraseMaskVersion={polyEraseVersion}
                eraseOpacity={(params.eraseBgOpacity ?? 100) / 100}
                eraseBgFill={params.eraseBgFill}
                brushTool={dockTab === 'brush' && !frameView ? brushTool : 'none'}
                brushPolarity={brushPolarity}
                brushRadiusNorm={brushSize}
                showBrushMask={showBrushMask}
                mode={mode}
                showMesh={params.showMesh}
                pbnShowColorRef={pbnShowColorRef}
                highlightPbnIndex={highlightPbnIndex}
                showOriginal={showOriginal}
                splitCompare={splitCompare}
                splitPos={splitPos}
                onSplitPosChange={setSplitPos}
                onBrushStrokeStart={handleBrushStrokeStart}
                onBrushPaint={handleBrushPaint}
                onBrushStrokeEnd={handleBrushStrokeEnd}
                onFileDrop={handleFileUpload}
                dropHintText={s.dropHint}
              />
            )}

            {storeMode && !billingIsPro && !showOriginal && (
              <button
                type="button"
                onClick={openProModal}
                className="poppet-stage-watermark absolute bottom-10 right-3 z-10 px-2.5 py-1 rounded-full bg-[#0b0d13]/80 border border-white/25 text-[10.5px] font-bold text-white/90 shadow-lg backdrop-blur-sm flex items-center gap-1.5 cursor-pointer hover:border-[#f59f33]"
              >
                <span>PopPet · Free</span>
                <Lock className="w-2.5 h-2.5 text-[#f59f33]" />
              </button>
            )}

            {exportToast && (
              <div className="mt-2 px-3 py-1.5 rounded-lg bg-[#1e5236] border border-[#1fd88a] text-[11px] font-semibold text-white shadow-lg">
                {locale === 'en' ? 'Saved to' : locale === 'fr' ? 'Enregistré dans' : 'Guardado en'}{' '}
                <span className="font-mono-num text-[#1fd88a]">{exportToast}</span>
              </div>
            )}

            {/* Status line */}
            <div className="w-full mt-1.5 flex items-center justify-between text-[10.5px] sm:text-[11px] text-[#9aa2b8] px-1 truncate">
              <span>
                {engineMode === 'dots'
                  ? `${imageLabel} · ${dotOptions.cols} ${uiText.units.cols} · ${dotText.modes[dotOptions.silhouetteMode].name}`
                  : engineMode === 'scanline'
                    ? `${imageLabel} · ${scanlineOptions.lineCount} ${uiText.units.lines} · ${scanlineOptions.reliefHeight}px`
                    : engineMode === 'echo'
                      ? `${imageLabel} · ${echoOptions.layerCount} ${uiText.units.layers} · ${echoOptions.echoAngle}°`
                      : engineMode === 'fluid'
                        ? `${imageLabel} · ${uiText.units.dist} ${fluidOptions.distortion} · ${fluidOptions.dropOrigins.length}/5 ${fluidText.dropsLabel.toLowerCase()}`
                        : engineMode === 'fluted'
                          ? `${imageLabel} · ${flutedConfig.ribCount} ${uiText.units.ribs} · ${flutedText.grades[flutedConfig.grade]}`
                          : engineMode === 'oil'
                            ? `${imageLabel} · ${oilText.palettes[oilConfig.palette]} · ${oilConfig.strokeScale.toFixed(2)}×`
                            : engineMode === 'ink'
                              ? `${imageLabel} · ${inkText.mediums[inkConfig.medium]} · ${Math.round(inkConfig.splatterDensity * 100)}%`
                              : engineMode === 'tear'
                                ? `${imageLabel} · ${tearText.grades[tearParams.grade]} · ${tearParams.displaceAmount}px`
                                : engineMode === 'wind'
                                  ? `${imageLabel} · ${windText.grades[windParams.grade]} · ${windParams.trailLength}px`
                                  : engineMode === 'matrix'
                                    ? `${imageLabel} · ${matrixText.palettes[matrixParams.palette]} · ${matrixParams.cellDensity}×`
                                    : `${imageLabel} · ${triangles.length.toLocaleString()} ${s.trianglesUnit}${
                          polyStyle === 'pbn' ? ` · PBN (${params.pbnColors})` : ''
                        }`}
              </span>
              {engineMode === 'poly' && isComputing && (
                <span className="text-[#5fa4f9]">{s.recalculating}…</span>
              )}
            </div>

            {engineMode === 'poly' && polyStyle === 'pbn' && !frameView && pbnPalette.length > 0 && (
              <div className="w-full mt-2">
                <PbnPaletteBar
                  palette={pbnPalette}
                  highlightIndex={highlightPbnIndex}
                  onSelectHighlight={setHighlightPbnIndex}
                  t={s}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* UNIFIED PRO STUDIO DOCK (BOTTOM ON PHONE/TABLET PORTRAIT, SIDEBAR ON TABLET LANDSCAPE/DESKTOP) */}
      <aside
        id="studioDock"
        className={`safe-bottom w-full lg:w-[360px] xl:w-[395px] bg-[#141822] border-t lg:border-t-0 lg:border-l border-[#2b334b] flex flex-col shrink-0 z-30 transition-all duration-200 ${
          dockExpanded
            ? 'max-h-[58dvh]'
            : dockTab === 'brush'
              ? 'max-h-[36dvh] md:max-h-[33dvh]'
              : 'max-h-[39dvh] md:max-h-[36dvh]'
        } lg:max-h-none lg:h-full`}
      >
        {/* Universal Dock Tab Bar: Adjust · [Brush] · Frames · Export */}
        <div className="bg-[#0b0d13] border-b border-[#2b334b] shrink-0">
          <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 md:max-w-2xl md:mx-auto lg:max-w-none w-full">
            <div className="flex items-center gap-1 flex-1 min-w-0">
              {(
                ENGINE_HAS_BRUSH[engineMode]
                  ? [
                      { id: 'adjust' as DockTab, label: uiText.adjustTab, icon: <Sliders className="w-3.5 h-3.5 shrink-0" /> },
                      { id: 'brush' as DockTab, label: uiText.brushTab, icon: <Brush className="w-3.5 h-3.5 shrink-0" /> },
                      { id: 'frames' as DockTab, label: s.tabFrames, icon: <Frame className="w-3.5 h-3.5 shrink-0" /> },
                      { id: 'export' as DockTab, label: uiText.exportTab, icon: <Download className="w-3.5 h-3.5 shrink-0" /> },
                    ]
                  : [
                      { id: 'adjust' as DockTab, label: uiText.adjustTab, icon: <Sliders className="w-3.5 h-3.5 shrink-0" /> },
                      { id: 'frames' as DockTab, label: s.tabFrames, icon: <Frame className="w-3.5 h-3.5 shrink-0" /> },
                      { id: 'export' as DockTab, label: uiText.exportTab, icon: <Download className="w-3.5 h-3.5 shrink-0" /> },
                    ]
              ).map((tab) => {
                const active = dockTab === tab.id;
                const isBrushHighlight = tab.id === 'brush' && active;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setDockTab(tab.id);
                      if (tab.id === 'frames') {
                        setFrameView(true);
                      } else if (tab.id !== 'export') {
                        setFrameView(false);
                      }
                    }}
                    className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-2 lg:py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      isBrushHighlight
                        ? 'bg-[#1e5236] text-white border border-[#1fd88a]'
                        : active
                          ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                          : 'text-[#9aa2b8] hover:text-white bg-[#141822] border border-transparent'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setDockExpanded((v) => !v)}
              className="lg:hidden p-2 rounded-lg bg-[#1b2030] border border-[#2b334b] text-[#9aa2b8] hover:text-white cursor-pointer shrink-0"
              aria-label={uiText.dockExpandAria}
            >
              {dockExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Scrollable Dock Content (centered max-w-2xl in tablet portrait for clean ergonomics) */}
        <div ref={dockScrollRef} className="flex-1 overflow-y-auto p-2.5 sm:p-3">
          <div className="md:max-w-2xl md:mx-auto lg:max-w-none space-y-2.5">
          {dockTab === 'adjust' && engineMode === 'wind' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9]">
                  {windText.sectionTitle}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleWindParamsChange({ seed: ((windParams.seed + 13) % 99) + 1 })
                    }
                    className="px-2 py-1 rounded-md bg-[#1f3b60] border border-[#5fa4f9]/70 text-[10px] font-semibold text-white hover:bg-[#264a78] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {windText.newWind}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWindParams(DEFAULT_MOTION_PARAMS);
                      setWindFocalOrigin(DEFAULT_WIND_FOCAL);
                      setWindBrushTransparency(0.95);
                      handleClearWindMask();
                    }}
                    className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                  >
                    {windText.reset}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 bg-[#0b0d13] p-1 rounded-lg border border-[#2b334b]">
                <button
                  type="button"
                  onClick={() => setWindSubTab('motion')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    windSubTab === 'motion'
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.windMotion}
                </button>
                <button
                  type="button"
                  onClick={() => setWindSubTab('optics')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    windSubTab === 'optics'
                      ? 'bg-[#5a3c14] text-white border border-[#f59f33]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.windOptics}
                </button>
              </div>

              {windSubTab === 'motion' ? (
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-white font-semibold">{windText.trailLength}</span>
                      <span className="font-mono-num text-[#5fa4f9]">{windParams.trailLength}px</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={260}
                      step={2}
                      value={windParams.trailLength}
                      onChange={(e) =>
                        handleWindParamsChange({ trailLength: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{windText.angle}</span>
                      <span className="font-mono-num text-white">{windParams.angle}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={1}
                      value={windParams.angle}
                      onChange={(e) =>
                        handleWindParamsChange({ angle: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{windText.bandCount}</span>
                      <span className="font-mono-num text-white">{windParams.bandCount}</span>
                    </div>
                    <input
                      type="range"
                      min={12}
                      max={85}
                      step={1}
                      value={windParams.bandCount}
                      onChange={(e) =>
                        handleWindParamsChange({ bandCount: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{windText.jaggedness}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(windParams.jaggedness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={windParams.jaggedness}
                      onChange={(e) =>
                        handleWindParamsChange({ jaggedness: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>

                  <div className="text-[10.5px] text-[#9aa2b8] flex items-center justify-between px-2 py-1.5 rounded-lg bg-[#141822] border border-[#2b334b]/80">
                    <span>{windText.originHint}</span>
                    <span className="font-mono-num text-[#5fa4f9] shrink-0 ml-2">
                      {Math.round(windFocalOrigin.x * 100)}%, {Math.round(windFocalOrigin.y * 100)}%
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9aa2b8] block">{windText.gradeLabel}</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['editorial-cool', 'original', 'silver-noir'] as MotionGradeId[]).map((gr) => {
                        const active = windParams.grade === gr;
                        return (
                          <button
                            key={gr}
                            type="button"
                            onClick={() => handleWindParamsChange({ grade: gr })}
                            className={`px-2 py-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#5a3c14] border-[#f59f33] text-white'
                                : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                            }`}
                          >
                            {windText.grades[gr]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{windText.motionBlur}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(windParams.motionBlur * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={windParams.motionBlur}
                      onChange={(e) =>
                        handleWindParamsChange({ motionBlur: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{windText.dissolveDepth}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(windParams.dissolveDepth * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={windParams.dissolveDepth}
                      onChange={(e) =>
                        handleWindParamsChange({ dissolveDepth: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{windText.echoSteps}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(windParams.echoSteps * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={windParams.echoSteps}
                      onChange={(e) =>
                        handleWindParamsChange({ echoSteps: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {dockTab === 'adjust' && engineMode === 'matrix' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9]">
                  {matrixText.sectionTitle}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleMatrixParamsChange({ seed: ((matrixParams.seed + 13) % 99) + 1 })
                    }
                    className="px-2 py-1 rounded-md bg-[#1f3b60] border border-[#5fa4f9]/70 text-[10px] font-semibold text-white hover:bg-[#264a78] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {matrixText.newSeed}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMatrixParams(DEFAULT_MATRIX_PARAMS);
                      setMatrixFocalOrigin(DEFAULT_MATRIX_FOCAL);
                      setMatrixBrushTransparency(0.95);
                      handleClearMatrixMask();
                    }}
                    className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                  >
                    {matrixText.reset}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 bg-[#0b0d13] p-1 rounded-lg border border-[#2b334b]">
                <button
                  type="button"
                  onClick={() => setMatrixSubTab('grid')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    matrixSubTab === 'grid'
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.matrixGrid}
                </button>
                <button
                  type="button"
                  onClick={() => setMatrixSubTab('crt')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    matrixSubTab === 'crt'
                      ? 'bg-[#5a3c14] text-white border border-[#f59f33]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.matrixCrt}
                </button>
              </div>

              {matrixSubTab === 'grid' ? (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9aa2b8] block">{matrixText.paletteLabel}</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['rgb-split', 'photo-rgb', 'thermal-crt', 'acid-mono'] as MatrixPaletteId[]).map((pal) => {
                        const active = matrixParams.palette === pal;
                        return (
                          <button
                            key={pal}
                            type="button"
                            onClick={() => handleMatrixParamsChange({ palette: pal })}
                            className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                                : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                            }`}
                          >
                            {matrixText.palettes[pal]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9aa2b8] block">{matrixText.glyphSetLabel}</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['micro-tech', 'ascii-dense', 'dots-only'] as MatrixGlyphSetId[]).map((gs) => {
                        const active = matrixParams.glyphSet === gs;
                        return (
                          <button
                            key={gs}
                            type="button"
                            onClick={() => handleMatrixParamsChange({ glyphSet: gs })}
                            className={`px-2 py-1.5 rounded-lg border text-[10.5px] font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                                : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                            }`}
                          >
                            {matrixText.glyphSets[gs]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-white font-semibold">{matrixText.cellDensity}</span>
                      <span className="font-mono-num text-[#5fa4f9]">{matrixParams.cellDensity}</span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={118}
                      step={2}
                      value={matrixParams.cellDensity}
                      onChange={(e) =>
                        handleMatrixParamsChange({ cellDensity: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{matrixText.chromaSpread}</span>
                      <span className="font-mono-num text-white">{matrixParams.chromaSpread}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={matrixParams.chromaSpread}
                      onChange={(e) =>
                        handleMatrixParamsChange({ chromaSpread: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>

                  <div className="text-[10.5px] text-[#9aa2b8] flex items-center justify-between px-2 py-1.5 rounded-lg bg-[#141822] border border-[#2b334b]/80">
                    <span>{matrixText.originHint}</span>
                    <span className="font-mono-num text-[#5fa4f9] shrink-0 ml-2">
                      {Math.round(matrixFocalOrigin.x * 100)}%, {Math.round(matrixFocalOrigin.y * 100)}%
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{matrixText.glyphContrast}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(matrixParams.glyphContrast * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={matrixParams.glyphContrast}
                      onChange={(e) =>
                        handleMatrixParamsChange({ glyphContrast: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{matrixText.shadowCutoff}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(matrixParams.shadowCutoff * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={matrixParams.shadowCutoff}
                      onChange={(e) =>
                        handleMatrixParamsChange({ shadowCutoff: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{matrixText.ditherBreakup}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(matrixParams.ditherBreakup * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={matrixParams.ditherBreakup}
                      onChange={(e) =>
                        handleMatrixParamsChange({ ditherBreakup: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{matrixText.phosphorGlow}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(matrixParams.phosphorGlow * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={matrixParams.phosphorGlow}
                      onChange={(e) =>
                        handleMatrixParamsChange({ phosphorGlow: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{matrixText.gridLines}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(matrixParams.gridLines * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={matrixParams.gridLines}
                      onChange={(e) =>
                        handleMatrixParamsChange({ gridLines: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{matrixText.vignetteHud}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(matrixParams.vignetteHud * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={matrixParams.vignetteHud}
                      onChange={(e) =>
                        handleMatrixParamsChange({ vignetteHud: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {dockTab === 'adjust' && engineMode === 'tear' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9]">
                  {tearText.sectionTitle}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleTearParamsChange({ seed: ((tearParams.seed + 13) % 99) + 1 })
                    }
                    className="px-2 py-1 rounded-md bg-[#1f3b60] border border-[#5fa4f9]/70 text-[10px] font-semibold text-white hover:bg-[#264a78] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {tearText.newTear}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTearParams(DEFAULT_COLLAGE_PARAMS);
                      setTearFocalOrigin(DEFAULT_TEAR_FOCAL);
                      setTearBrushTransparency(0.95);
                      handleClearTearMask();
                    }}
                    className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                  >
                    {tearText.reset}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 bg-[#0b0d13] p-1 rounded-lg border border-[#2b334b]">
                <button
                  type="button"
                  onClick={() => setTearSubTab('tear')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    tearSubTab === 'tear'
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.tearDisplace}
                </button>
                <button
                  type="button"
                  onClick={() => setTearSubTab('finish')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    tearSubTab === 'finish'
                      ? 'bg-[#5a3c14] text-white border border-[#f59f33]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.tearFinish}
                </button>
              </div>

              {tearSubTab === 'tear' ? (
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-white font-semibold">{tearText.displaceAmount}</span>
                      <span className="font-mono-num text-[#5fa4f9]">{tearParams.displaceAmount}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={tearParams.displaceAmount}
                      onChange={(e) =>
                        handleTearParamsChange({ displaceAmount: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{tearText.tearScale}</span>
                      <span className="font-mono-num text-white">{tearParams.tearScale.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={tearParams.tearScale}
                      onChange={(e) =>
                        handleTearParamsChange({ tearScale: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{tearText.echoFragments}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(tearParams.echoFragments * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={tearParams.echoFragments}
                      onChange={(e) =>
                        handleTearParamsChange({ echoFragments: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{tearText.edgeStretch}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(tearParams.edgeStretch * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={tearParams.edgeStretch}
                      onChange={(e) =>
                        handleTearParamsChange({ edgeStretch: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>

                  <div className="text-[10.5px] text-[#9aa2b8] flex items-center justify-between px-2 py-1.5 rounded-lg bg-[#141822] border border-[#2b334b]/80">
                    <span>{tearText.originHint}</span>
                    <span className="font-mono-num text-[#5fa4f9] shrink-0 ml-2">
                      {Math.round(tearFocalOrigin.x * 100)}%, {Math.round(tearFocalOrigin.y * 100)}%
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9aa2b8] block">{tearText.gradeLabel}</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['silver-bw', 'warm-plate', 'original-color'] as CollageGradeId[]).map((gr) => {
                        const active = tearParams.grade === gr;
                        return (
                          <button
                            key={gr}
                            type="button"
                            onClick={() => handleTearParamsChange({ grade: gr })}
                            className={`px-2 py-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#5a3c14] border-[#f59f33] text-white'
                                : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                            }`}
                          >
                            {tearText.grades[gr]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{tearText.smearCream}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(tearParams.smearCream * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={tearParams.smearCream}
                      onChange={(e) =>
                        handleTearParamsChange({ smearCream: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{tearText.whitePeel}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(tearParams.whitePeel * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={tearParams.whitePeel}
                      onChange={(e) =>
                        handleTearParamsChange({ whitePeel: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{tearText.inkEdges}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(tearParams.inkEdges * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={tearParams.inkEdges}
                      onChange={(e) =>
                        handleTearParamsChange({ inkEdges: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {dockTab === 'adjust' && engineMode === 'ink' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9] truncate">
                  {inkText.sectionTitle}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      handleInkConfigChange({ seed: ((inkConfig.seed + 17) % 997) + 1 })
                    }
                    className="px-2 py-1 rounded-md bg-[#1f3b60] border border-[#5fa4f9]/70 text-[10px] font-semibold text-white hover:bg-[#264a78] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {inkText.newSplatter}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInkConfig(INK_SPLATTER_CONFIG)}
                    className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                  >
                    {inkText.reset}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1 bg-[#0b0d13] p-1 rounded-lg border border-[#2b334b]">
                <button
                  type="button"
                  onClick={() => setInkSubTab('wash')}
                  className={`py-1.5 px-2 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer truncate ${
                    inkSubTab === 'wash'
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.inkWash}
                </button>
                <button
                  type="button"
                  onClick={() => setInkSubTab('splatter')}
                  className={`py-1.5 px-2 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer truncate ${
                    inkSubTab === 'splatter'
                      ? 'bg-[#5a3c14] text-white border border-[#f59f33]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.inkSplatter}
                </button>
                <button
                  type="button"
                  onClick={() => setInkSubTab('color')}
                  className={`py-1.5 px-2 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer truncate ${
                    inkSubTab === 'color'
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.inkColor}
                </button>
              </div>

              {inkSubTab === 'wash' ? (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9aa2b8] block">{inkText.mediumLabel}</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['sumi-ink', 'crimson-ink', 'color-wash'] as InkMediumId[]).map((med) => {
                        const active = inkConfig.medium === med;
                        return (
                          <button
                            key={med}
                            type="button"
                            onClick={() => handleInkConfigChange({ medium: med })}
                            className={`px-2 py-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                                : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                            }`}
                          >
                            {inkText.mediums[med]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{inkText.inkBleed}</span>
                      <span className="font-mono-num text-white">{inkConfig.inkBleed.toFixed(1)}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      step={0.1}
                      value={inkConfig.inkBleed}
                      onChange={(e) => handleInkConfigChange({ inkBleed: Number(e.target.value) })}
                      className="loly-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{inkText.inkContrast}</span>
                      <span className="font-mono-num text-white">{inkConfig.inkContrast.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={2.2}
                      step={0.02}
                      value={inkConfig.inkContrast}
                      onChange={(e) => handleInkConfigChange({ inkContrast: Number(e.target.value) })}
                      className="loly-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{inkText.strokeEnergy}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(inkConfig.strokeEnergy * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={inkConfig.strokeEnergy}
                      onChange={(e) => handleInkConfigChange({ strokeEnergy: Number(e.target.value) })}
                      className="loly-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{inkText.paperGrain}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(inkConfig.paperGrain * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={inkConfig.paperGrain}
                      onChange={(e) => handleInkConfigChange({ paperGrain: Number(e.target.value) })}
                      className="loly-slider"
                    />
                  </div>
                </div>
              ) : inkSubTab === 'splatter' ? (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9aa2b8] block">{inkText.styleLabel}</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['whip', 'burst', 'drips'] as InkSplatterStyleId[]).map((st) => {
                        const active = inkConfig.splatterStyle === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleInkConfigChange({ splatterStyle: st })}
                            className={`px-2 py-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#5a3c14] border-[#f59f33] text-white'
                                : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                            }`}
                          >
                            {inkText.styles[st]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-white font-semibold">{inkText.splatterDensity}</span>
                      <span className="font-mono-num text-[#5fa4f9]">
                        {Math.round(inkConfig.splatterDensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.02}
                      value={inkConfig.splatterDensity}
                      onChange={(e) =>
                        handleInkConfigChange({ splatterDensity: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{inkText.splatterSize}</span>
                      <span className="font-mono-num text-white">{inkConfig.splatterSize.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={2.2}
                      step={0.05}
                      value={inkConfig.splatterSize}
                      onChange={(e) =>
                        handleInkConfigChange({ splatterSize: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{inkText.splatterSpread}</span>
                      <span className="font-mono-num text-white">{inkConfig.splatterSpread.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.3}
                      max={1.8}
                      step={0.05}
                      value={inkConfig.splatterSpread}
                      onChange={(e) =>
                        handleInkConfigChange({ splatterSpread: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{inkText.splatterAngle}</span>
                      <span className="font-mono-num text-white">{inkConfig.splatterAngle}°</span>
                    </div>
                    <input
                      type="range"
                      min={-90}
                      max={90}
                      step={1}
                      value={inkConfig.splatterAngle}
                      onChange={(e) =>
                        handleInkConfigChange({ splatterAngle: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{inkText.splatterOpacity}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(inkConfig.splatterOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={inkConfig.splatterOpacity}
                      onChange={(e) =>
                        handleInkConfigChange({ splatterOpacity: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{inkText.impastoFlecks}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(inkConfig.impastoFlecks * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={inkConfig.impastoFlecks}
                      onChange={(e) =>
                        handleInkConfigChange({ impastoFlecks: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#141822] border border-[#2b334b] text-[11px] text-[#f0f2f8] cursor-pointer">
                    <span>{inkText.usePhotoColor}</span>
                    <input
                      type="checkbox"
                      checked={inkConfig.splatterUsePhotoColor}
                      onChange={(e) =>
                        handleInkConfigChange({ splatterUsePhotoColor: e.target.checked })
                      }
                      className="accent-[#5fa4f9] cursor-pointer"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#141822] border border-[#2b334b] text-[10.5px] text-[#9aa2b8] cursor-pointer">
                      <span className="truncate">{inkText.primaryColor}</span>
                      <input
                        type="color"
                        value={inkConfig.splatterPrimaryColor}
                        onChange={(e) =>
                          handleInkConfigChange({ splatterPrimaryColor: e.target.value })
                        }
                        className="w-5 h-5 rounded bg-transparent border-0 cursor-pointer shrink-0"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#141822] border border-[#2b334b] text-[10.5px] text-[#9aa2b8] cursor-pointer">
                      <span className="truncate">{inkText.secondaryColor}</span>
                      <input
                        type="color"
                        value={inkConfig.splatterSecondaryColor}
                        onChange={(e) =>
                          handleInkConfigChange({ splatterSecondaryColor: e.target.value })
                        }
                        className="w-5 h-5 rounded bg-transparent border-0 cursor-pointer shrink-0"
                      />
                    </label>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-[#9aa2b8]">{inkText.colorMix}</span>
                      <span className="font-mono-num text-white">
                        {Math.round(inkConfig.splatterColorMix * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={inkConfig.splatterColorMix}
                      onChange={(e) =>
                        handleInkConfigChange({ splatterColorMix: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  <div className="text-[10.5px] text-[#9aa2b8] flex items-center justify-between px-2 py-1.5 rounded-lg bg-[#141822] border border-[#2b334b]/80">
                    <span>{inkText.originHint}</span>
                    <span className="font-mono-num text-[#5fa4f9] shrink-0 ml-2">
                      {Math.round(inkConfig.focalOrigin.x * 100)}%, {Math.round(inkConfig.focalOrigin.y * 100)}%
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {dockTab === 'adjust' && engineMode === 'oil' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9]">
                  {oilText.sectionTitle}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleOilConfigChange({ seed: ((oilConfig.seed + 17) % 997) + 1 })
                    }
                    className="px-2 py-1 rounded-md bg-[#1f3b60] border border-[#5fa4f9]/70 text-[10px] font-semibold text-white hover:bg-[#264a78] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {oilText.newBrushwork}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOilConfig(IMPASTO_OIL_CONFIG);
                      setOilBrushTransparency(0.85);
                      handleClearOilMask();
                    }}
                    className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                  >
                    {oilText.reset}
                  </button>
                </div>
              </div>

              {/* Sub-Tabs: Pincelada | Paleta y Luz */}
              <div className="grid grid-cols-2 gap-1 bg-[#0b0d13] p-1 rounded-lg border border-[#2b334b]">
                <button
                  type="button"
                  onClick={() => setOilSubTab('strokes')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    oilSubTab === 'strokes'
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.oilStrokes}
                </button>
                <button
                  type="button"
                  onClick={() => setOilSubTab('palette')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    oilSubTab === 'palette'
                      ? 'bg-[#5a3c14] text-white border border-[#f59f33]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.oilPalette}
                </button>
              </div>

              {oilSubTab === 'palette' ? (
                <div className="space-y-3">
                  {/* 4 Oil Palettes */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9aa2b8] block">{oilText.paletteLabel}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      'true-oil',
                      'fauvist-vivid',
                      'warm-expressionist',
                      'nocturne-cobalt',
                    ] as ImpastoPaletteId[]
                  ).map((palId) => {
                    const active = oilConfig.palette === palId;
                    const swatches = OIL_PALETTE_SWATCHES[palId];
                    return (
                      <button
                        key={palId}
                        type="button"
                        onClick={() => handleOilConfigChange({ palette: palId })}
                        className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-[#1f3b60] border-[#5fa4f9] text-white shadow-sm'
                            : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                        }`}
                      >
                        <div className="flex items-center gap-1 mb-1">
                          {swatches.map((hex, i) => (
                            <span
                              key={i}
                              className="w-3 h-3 rounded-full border border-white/20"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <div className="text-[10.5px] font-semibold truncate">
                          {oilText.palettes[palId]}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#2b334b]">
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span className="text-[#9aa2b8]">{oilText.fauvistMix}</span>
                        <span className="font-mono-num text-white">
                          {Math.round(oilConfig.fauvistMix * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={oilConfig.fauvistMix}
                        disabled={oilConfig.palette === 'true-oil'}
                        onChange={(e) =>
                          handleOilConfigChange({ fauvistMix: Number(e.target.value) })
                        }
                        className="loly-slider disabled:opacity-40"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span className="text-[#9aa2b8]">{oilText.backgroundMood}</span>
                        <span className="font-mono-num text-white">
                          {Math.round(oilConfig.backgroundMood * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={oilConfig.backgroundMood}
                        onChange={(e) =>
                          handleOilConfigChange({ backgroundMood: Number(e.target.value) })
                        }
                        className="loly-slider"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
              {/* Stroke Scale + Aspect Ratio */}
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-white font-semibold">{oilText.strokeScale}</span>
                  <span className="font-mono-num font-semibold text-[#5fa4f9]">
                    {oilConfig.strokeScale.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.65}
                  max={2.1}
                  step={0.05}
                  value={oilConfig.strokeScale}
                  onChange={(e) =>
                    handleOilConfigChange({ strokeScale: Number(e.target.value) })
                  }
                  className="loly-slider"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {ASPECT_OPTIONS.map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => handleParamsChange({ aspectRatio: ar })}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                      params.aspectRatio === ar
                        ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                        : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8]'
                    }`}
                  >
                    {t.aspectRatios[ar]}
                  </button>
                ))}
              </div>

              {/* Impasto Relief & Canvas Weave */}
              <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#2b334b]">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{oilText.impastoRelief}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(oilConfig.impastoRelief * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={oilConfig.impastoRelief}
                    onChange={(e) =>
                      handleOilConfigChange({ impastoRelief: Number(e.target.value) })
                    }
                    className="loly-slider loly-slider-gold"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{oilText.canvasWeave}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(oilConfig.canvasWeave * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={oilConfig.canvasWeave}
                    onChange={(e) =>
                      handleOilConfigChange({ canvasWeave: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              {/* Detail Precision & Contour Ink */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{oilText.detailPrecision}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(oilConfig.detailPrecision * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.02}
                    value={oilConfig.detailPrecision}
                    onChange={(e) =>
                      handleOilConfigChange({ detailPrecision: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{oilText.contourInk}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(oilConfig.contourInk * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={oilConfig.contourInk}
                    onChange={(e) =>
                      handleOilConfigChange({ contourInk: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>
                </div>
              )}
            </div>
          )}

          {dockTab === 'adjust' && engineMode === 'fluted' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9]">
                  {flutedText.sectionTitle}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFlutedConfig(FLUTED_GLASS_CONFIG);
                    setFlutedBrushTransparency(0.95);
                    handleClearFlutedMask();
                  }}
                  className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                >
                  {flutedText.reset}
                </button>
              </div>

              {/* Sub-Tabs: Estrías | Acabado y Luz */}
              <div className="grid grid-cols-2 gap-1 bg-[#0b0d13] p-1 rounded-lg border border-[#2b334b]">
                <button
                  type="button"
                  onClick={() => setFlutedSubTab('ribs')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    flutedSubTab === 'ribs'
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.flutedRibs}
                </button>
                <button
                  type="button"
                  onClick={() => setFlutedSubTab('finish')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    flutedSubTab === 'finish'
                      ? 'bg-[#5a3c14] text-white border border-[#f59f33]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.flutedFinish}
                </button>
              </div>

              {flutedSubTab === 'ribs' ? (
                <div className="space-y-2.5">
              {/* Quick Editorial Presets */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9aa2b8] block">{flutedText.presetsLabel}</span>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setFlutedConfig((prev) => ({
                        ...FLUTED_GLASS_CONFIG,
                        focalOrigin: prev.focalOrigin,
                      }))
                    }
                    className={`py-1.5 px-2 rounded-lg border text-[10.5px] font-semibold transition-all cursor-pointer ${
                      flutedConfig.grade === 'editorial-cyan' && flutedConfig.profile === 'cylinder'
                        ? 'bg-[#1f3b60] border-[#5fa4f9] text-white shadow-sm'
                        : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white hover:border-[#5fa4f9]/60'
                    }`}
                  >
                    {flutedText.presetEditorial}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFlutedConfig((prev) => ({
                        ...prev,
                        profile: 'reeded',
                        grade: 'original',
                        ribCount: 14,
                        streakLength: 0,
                        gradientOpacity: 1,
                        refractionShift: 68,
                        ribShading: 0.45,
                        focusClear: 0,
                        filmGrain: 0.06,
                        chromaticShift: 0.22,
                      }))
                    }
                    className={`py-1.5 px-2 rounded-lg border text-[10.5px] font-semibold transition-all cursor-pointer ${
                      flutedConfig.grade === 'original' && flutedConfig.profile === 'reeded'
                        ? 'bg-[#1f3b60] border-[#5fa4f9] text-white shadow-sm'
                        : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white hover:border-[#5fa4f9]/60'
                    }`}
                  >
                    {flutedText.presetLens}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFlutedConfig((prev) => ({
                        ...prev,
                        profile: 'cylinder',
                        grade: 'silver-noir',
                        ribCount: 24,
                        streakLength: 0,
                        gradientOpacity: 0.97,
                        refractionShift: 42,
                        ribShading: 0.58,
                        focusClear: 0,
                        filmGrain: 0.4,
                        chromaticShift: 0.14,
                      }))
                    }
                    className={`py-1.5 px-2 rounded-lg border text-[10.5px] font-semibold transition-all cursor-pointer ${
                      flutedConfig.grade === 'silver-noir' && flutedConfig.profile === 'cylinder'
                        ? 'bg-[#1f3b60] border-[#5fa4f9] text-white shadow-sm'
                        : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white hover:border-[#5fa4f9]/60'
                    }`}
                  >
                    {flutedText.presetNoir}
                  </button>
                </div>
              </div>

              {/* Optical Profile Selector */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9aa2b8] block">{flutedText.profileLabel}</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['cylinder', 'reeded', 'sawtooth'] as FlutedProfileId[]).map((prof) => {
                    const active = flutedConfig.profile === prof;
                    return (
                      <button
                        key={prof}
                        type="button"
                        onClick={() => handleFlutedConfigChange({ profile: prof })}
                        className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${
                          active
                            ? 'bg-[#1f3b60] border-[#5fa4f9] text-white shadow-sm'
                            : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                        }`}
                      >
                        {flutedText.profiles[prof]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rib Count + Aspect Ratio */}
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-white font-semibold">{flutedText.ribCount}</span>
                  <span className="font-mono-num font-semibold text-[#5fa4f9]">
                    {flutedConfig.ribCount}
                  </span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={48}
                  step={1}
                  value={flutedConfig.ribCount}
                  onChange={(e) =>
                    handleFlutedConfigChange({ ribCount: Number(e.target.value) })
                  }
                  className="loly-slider"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#2b334b]">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{flutedText.refractionShift}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(flutedConfig.refractionShift)}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={90}
                    step={1}
                    value={flutedConfig.refractionShift}
                    onChange={(e) =>
                      handleFlutedConfigChange({ refractionShift: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{flutedText.ribAngle}</span>
                    <span className="font-mono-num text-white">{flutedConfig.ribAngle}°</span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    step={1}
                    value={flutedConfig.ribAngle}
                    onChange={(e) =>
                      handleFlutedConfigChange({ ribAngle: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {ASPECT_OPTIONS.map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => handleParamsChange({ aspectRatio: ar })}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                      params.aspectRatio === ar
                        ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                        : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8]'
                    }`}
                  >
                    {t.aspectRatios[ar]}
                  </button>
                ))}
              </div>
                </div>
              ) : (
                <div className="space-y-2.5">
              {/* Color Grade Selector */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9aa2b8] block">{flutedText.gradeLabel}</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['editorial-cyan', 'original', 'silver-noir'] as FlutedGradeId[]).map((gr) => {
                    const active = flutedConfig.grade === gr;
                    return (
                      <button
                        key={gr}
                        type="button"
                        onClick={() => handleFlutedConfigChange({ grade: gr })}
                        className={`py-1.5 px-1 rounded-lg border text-[10px] font-semibold truncate transition-all cursor-pointer ${
                          active
                            ? 'bg-[#1f3b60] border-[#5fa4f9] text-white shadow-sm'
                            : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                        }`}
                      >
                        {flutedText.grades[gr]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Streak Length & Glass Opacity */}
              <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#2b334b]">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{flutedText.streakLength}</span>
                    <span className="font-mono-num text-white">{flutedConfig.streakLength}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={220}
                    step={1}
                    value={flutedConfig.streakLength}
                    onChange={(e) =>
                      handleFlutedConfigChange({ streakLength: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{flutedText.gradientOpacity}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(flutedConfig.gradientOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={flutedConfig.gradientOpacity}
                    onChange={(e) =>
                      handleFlutedConfigChange({ gradientOpacity: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              {/* Rib Shading & Focus Clear */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{flutedText.ribShading}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(flutedConfig.ribShading * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={flutedConfig.ribShading}
                    onChange={(e) =>
                      handleFlutedConfigChange({ ribShading: Number(e.target.value) })
                    }
                    className="loly-slider loly-slider-gold"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{flutedText.focusClear}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(flutedConfig.focusClear * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={flutedConfig.focusClear}
                    onChange={(e) =>
                      handleFlutedConfigChange({ focusClear: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              {/* Chromatic Shift & Film Grain */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{flutedText.chromaticShift}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(flutedConfig.chromaticShift * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={flutedConfig.chromaticShift}
                    onChange={(e) =>
                      handleFlutedConfigChange({ chromaticShift: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{flutedText.filmGrain}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(flutedConfig.filmGrain * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.85}
                    step={0.02}
                    value={flutedConfig.filmGrain}
                    onChange={(e) =>
                      handleFlutedConfigChange({ filmGrain: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              {flutedConfig.focusClear > 0.005 && (
                <div className="pt-1.5 border-t border-[#2b334b] text-[10px] text-[#9aa2b8] flex items-center justify-between gap-2">
                  <span>{flutedText.focusHint}</span>
                  <span className="font-mono-num text-[#5fa4f9] shrink-0">
                    {Math.round(flutedConfig.focalOrigin.x * 100)}%,{' '}
                    {Math.round(flutedConfig.focalOrigin.y * 100)}%
                  </span>
                </div>
              )}
                </div>
              )}
            </div>
          )}

          {dockTab === 'adjust' && engineMode === 'fluid' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9]">
                  {fluidText.sectionTitle}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFluidAnimate((v) => !v)}
                    className={`px-2 py-1 rounded-md border text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                      fluidAnimate
                        ? 'bg-[#1e5236] border-[#1fd88a] text-white'
                        : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                    }`}
                  >
                    {fluidAnimate ? (
                      <Pause className="w-3 h-3 text-[#1fd88a]" />
                    ) : (
                      <Play className="w-3 h-3 text-[#5fa4f9]" />
                    )}
                    <span>{fluidAnimate ? fluidText.animateOn : fluidText.animateOff}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFluidOptions(DEFAULT_FLUID_OPTIONS);
                      setFluidAnimate(false);
                      setFluidBrushTransparency(0.95);
                      handleClearFluidMask();
                    }}
                    className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                  >
                    {fluidText.reset}
                  </button>
                </div>
              </div>

              {/* Sub-Tabs: Ondas y Gotas | Óptica y Luz */}
              <div className="grid grid-cols-2 gap-1 bg-[#0b0d13] p-1 rounded-lg border border-[#2b334b]">
                <button
                  type="button"
                  onClick={() => setFluidSubTab('flow')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    fluidSubTab === 'flow'
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.fluidFlow}
                </button>
                <button
                  type="button"
                  onClick={() => setFluidSubTab('optics')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    fluidSubTab === 'optics'
                      ? 'bg-[#5a3c14] text-white border border-[#f59f33]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.fluidOptics}
                </button>
              </div>

              {fluidSubTab === 'flow' ? (
                <div className="space-y-2.5">
              {/* Fluid Pattern Selector */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-[#9aa2b8] block">{fluidText.textureLabel}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['water-ripples', 'pond-drops'] as const).map((texId) => {
                    const active = fluidOptions.texture === texId;
                    return (
                      <button
                        key={texId}
                        type="button"
                        onClick={() =>
                          handleFluidOptionsChange({ texture: texId as GlassTextureId })
                        }
                        className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-[#1f3b60] border-[#5fa4f9] text-white shadow-sm'
                            : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                        }`}
                      >
                        <div className="text-[11px] font-bold">
                          {fluidText.textures[texId].name}
                        </div>
                        <div className="text-[9.5px] opacity-80 leading-tight mt-0.5">
                          {fluidText.textures[texId].desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Distortion & Aspect Ratio */}
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-white font-semibold">{fluidText.distortion}</span>
                  <span className="font-mono-num font-semibold text-[#5fa4f9]">
                    {fluidOptions.distortion}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  step={1}
                  value={fluidOptions.distortion}
                  onChange={(e) =>
                    handleFluidOptionsChange({ distortion: Number(e.target.value) })
                  }
                  className="loly-slider"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {ASPECT_OPTIONS.map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => handleParamsChange({ aspectRatio: ar })}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                      params.aspectRatio === ar
                        ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                        : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8]'
                    }`}
                  >
                    {t.aspectRatios[ar]}
                  </button>
                ))}
              </div>

              {/* Smoothness & Scale */}
              <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#2b334b]">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{fluidText.smoothness}</span>
                    <span className="font-mono-num text-white">{fluidOptions.smoothness}</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={20}
                    step={1}
                    value={fluidOptions.smoothness}
                    onChange={(e) =>
                      handleFluidOptionsChange({ smoothness: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{fluidText.scale}</span>
                    <span className="font-mono-num text-white">{fluidOptions.scale}%</span>
                  </div>
                  <input
                    type="range"
                    min={25}
                    max={200}
                    step={1}
                    value={fluidOptions.scale}
                    onChange={(e) => handleFluidOptionsChange({ scale: Number(e.target.value) })}
                    className="loly-slider"
                  />
                </div>
              </div>

              {/* Multi-Drop Points */}
              <div className="pt-1.5 border-t border-[#2b334b] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10.5px] font-semibold text-white">
                    {fluidText.dropsLabel}{' '}
                    <span className="font-mono-num text-[#5fa4f9]">
                      {fluidOptions.dropOrigins.length}/5
                    </span>
                  </div>
                  <div className="text-[9.5px] text-[#9aa2b8] truncate">
                    {fluidText.dropsHint}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const presets: FluidDropPoint[] = [
                        { x: 0.28, y: 0.32 },
                        { x: 0.72, y: 0.36 },
                        { x: 0.34, y: 0.68 },
                        { x: 0.68, y: 0.64 },
                        { x: 0.5, y: 0.42 },
                      ];
                      const nextPreset =
                        presets[(fluidOptions.dropOrigins.length - 1) % presets.length];
                      handleAddFluidDrop(nextPreset);
                    }}
                    className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] hover:border-[#5fa4f9] text-[10px] font-semibold text-white cursor-pointer"
                  >
                    {fluidText.addDrop}
                  </button>
                  {fluidOptions.dropOrigins.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        handleFluidOptionsChange({ dropOrigins: DEFAULT_FLUID_DROPS })
                      }
                      className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                    >
                      {fluidText.clearDrops}
                    </button>
                  )}
                </div>
              </div>
                </div>
              ) : (
                <div className="space-y-2.5">
              {/* Wave Flow & Inner Preservation */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{fluidText.waveFlow}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(fluidOptions.waveFlow * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={fluidOptions.waveFlow}
                    onChange={(e) =>
                      handleFluidOptionsChange({ waveFlow: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{fluidText.preservation}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(fluidOptions.preservation * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={fluidOptions.preservation}
                    onChange={(e) =>
                      handleFluidOptionsChange({ preservation: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              {/* Water Sheen & Chromatic Dispersion */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{fluidText.waterSheen}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(fluidOptions.waterSheen * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={fluidOptions.waterSheen}
                    onChange={(e) =>
                      handleFluidOptionsChange({ waterSheen: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{fluidText.dispersion}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(fluidOptions.dispersion * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={fluidOptions.dispersion}
                    onChange={(e) =>
                      handleFluidOptionsChange({ dispersion: Number(e.target.value) })
                    }
                    className="loly-slider loly-slider-gold"
                  />
                </div>
              </div>

              {/* Global Effect Transparency & Invert */}
              <div className="pt-1 border-t border-[#2b334b]">
                <div className="flex justify-between text-[10.5px] mb-1">
                  <span className="text-[#9aa2b8]">{fluidText.transparency}</span>
                  <span className="font-mono-num text-[#1fd88a] font-semibold">
                    {Math.round((fluidOptions.transparency ?? 0) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={fluidOptions.transparency ?? 0}
                  onChange={(e) =>
                    handleFluidOptionsChange({ transparency: Number(e.target.value) })
                  }
                  className="loly-slider loly-slider-green"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#2b334b]">
                <span className="text-[10.5px] text-[#9aa2b8]">{fluidText.invert}</span>
                <button
                  type="button"
                  onClick={() => handleFluidOptionsChange({ invert: !fluidOptions.invert })}
                  className={`px-2.5 py-1 rounded-md border text-[10px] font-semibold cursor-pointer ${
                    fluidOptions.invert
                      ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                      : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8]'
                  }`}
                >
                  {fluidOptions.invert ? 'ON' : 'OFF'}
                </button>
              </div>
                </div>
              )}
            </div>
          )}

          {dockTab === 'adjust' && engineMode === 'echo' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9]">
                  {echoText.sectionTitle}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setEchoOptions((prev) => ({
                      ...DEFAULT_ECHO_OPTIONS,
                      externalMask: prev.externalMask,
                    }))
                  }
                  className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                >
                  {echoText.reset}
                </button>
              </div>

              {/* Sub-Tabs: Capas Eco | Luz y Fondo */}
              <div className="grid grid-cols-2 gap-1 bg-[#0b0d13] p-1 rounded-lg border border-[#2b334b]">
                <button
                  type="button"
                  onClick={() => setEchoSubTab('layers')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    echoSubTab === 'layers'
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.echoLayers}
                </button>
                <button
                  type="button"
                  onClick={() => setEchoSubTab('light')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    echoSubTab === 'light'
                      ? 'bg-[#5a3c14] text-white border border-[#f59f33]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.echoLight}
                </button>
              </div>

              {echoSubTab === 'layers' ? (
                <div className="space-y-2.5">
              {/* Layer Count + Aspect Ratio */}
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-white font-semibold">{echoText.layerCount}</span>
                  <span className="font-mono-num font-semibold text-[#5fa4f9]">
                    {echoOptions.layerCount}
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={24}
                  step={1}
                  value={echoOptions.layerCount}
                  onChange={(e) =>
                    handleEchoOptionsChange({ layerCount: Number(e.target.value) })
                  }
                  className="loly-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-white font-semibold">{echoText.frontPhotoMix}</span>
                  <span className="font-mono-num font-semibold text-[#1fd88a]">
                    {Math.round(echoOptions.frontPhotoMix * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={echoOptions.frontPhotoMix}
                  onChange={(e) =>
                    handleEchoOptionsChange({ frontPhotoMix: Number(e.target.value) })
                  }
                  className="loly-slider loly-slider-green"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {ASPECT_OPTIONS.map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => handleParamsChange({ aspectRatio: ar })}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                      params.aspectRatio === ar
                        ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                        : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8]'
                    }`}
                  >
                    {t.aspectRatios[ar]}
                  </button>
                ))}
              </div>

              {/* Step Distance & Echo Angle */}
              <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#2b334b]">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{echoText.stepDistance}</span>
                    <span className="font-mono-num text-white">{echoOptions.stepDistance}px</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={45}
                    step={1}
                    value={echoOptions.stepDistance}
                    onChange={(e) =>
                      handleEchoOptionsChange({ stepDistance: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{echoText.echoAngle}</span>
                    <span className="font-mono-num text-white">{echoOptions.echoAngle}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={1}
                    value={echoOptions.echoAngle}
                    onChange={(e) =>
                      handleEchoOptionsChange({ echoAngle: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              {/* Scale Spread & Silhouette Threshold */}
              <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#2b334b]">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{echoText.scaleSpread}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(echoOptions.scaleSpread * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-0.35}
                    max={0.35}
                    step={0.01}
                    value={echoOptions.scaleSpread}
                    onChange={(e) =>
                      handleEchoOptionsChange({ scaleSpread: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{echoText.silhouetteThreshold}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(echoOptions.silhouetteThreshold * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.08}
                    max={0.55}
                    step={0.01}
                    value={echoOptions.silhouetteThreshold}
                    onChange={(e) =>
                      handleEchoOptionsChange({ silhouetteThreshold: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

                </div>
              ) : (
                <div className="space-y-2.5">
              {/* Shadow Depth & Photo Shading */}
              <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#2b334b]">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{echoText.shadowDepth}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(echoOptions.shadowDepth * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={echoOptions.shadowDepth}
                    onChange={(e) =>
                      handleEchoOptionsChange({ shadowDepth: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{echoText.photoShading}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(echoOptions.photoShading * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={echoOptions.photoShading}
                    onChange={(e) =>
                      handleEchoOptionsChange({ photoShading: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              {/* Rim Glow & Grain Amount */}
              <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#2b334b]">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{echoText.rimGlow}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(echoOptions.rimGlow * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={echoOptions.rimGlow}
                    onChange={(e) =>
                      handleEchoOptionsChange({ rimGlow: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{echoText.grainAmount}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(echoOptions.grainAmount * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.25}
                    step={0.01}
                    value={echoOptions.grainAmount}
                    onChange={(e) =>
                      handleEchoOptionsChange({ grainAmount: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              {/* Background Gradient & Optional Mask */}
              <div className="pt-2 border-t border-[#2b334b] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] text-[#9aa2b8]">{echoText.bgColor}</span>
                  <div className="flex items-center gap-1.5">
                    {ECHO_BG_PRESETS.map((bg) => (
                      <button
                        key={bg.top}
                        type="button"
                        onClick={() =>
                          handleEchoOptionsChange({ bgTop: bg.top, bgBottom: bg.bottom })
                        }
                        title={bg.labels[locale]}
                        className={`w-5 h-5 rounded-full border cursor-pointer ${
                          echoOptions.bgTop === bg.top && echoOptions.bgBottom === bg.bottom
                            ? 'ring-2 ring-[#5fa4f9] border-white'
                            : 'border-[#2b334b]'
                        }`}
                        style={{
                          background: `linear-gradient(135deg, ${bg.top}, ${bg.bottom})`,
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] text-[#9aa2b8] truncate">
                    {externalMaskLabel ? `${uiText.maskPrefix}: ${externalMaskLabel}` : echoText.maskLabel}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => maskInputRef.current?.click()}
                      className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] hover:border-[#5fa4f9] text-[10px] font-semibold text-white cursor-pointer"
                    >
                      {echoText.maskUpload}
                    </button>
                    {echoOptions.externalMask && (
                      <button
                        type="button"
                        onClick={() => {
                          handleDotOptionsChange({ externalMask: null });
                          handleEchoOptionsChange({ externalMask: null });
                          setExternalMaskLabel(null);
                        }}
                        className="px-2 py-1 rounded-md bg-[#4a2328] border border-[#e05252] text-[10px] font-semibold text-white cursor-pointer"
                      >
                        {echoText.maskClear}
                      </button>
                    )}
                  </div>
                </div>
              </div>
                </div>
              )}
            </div>
          )}

          {dockTab === 'adjust' && engineMode === 'scanline' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9]">
                  {scanText.sectionTitle}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setScanlineAnimate((v) => !v)}
                    className={`px-2 py-1 rounded-md border text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                      scanlineAnimate
                        ? 'bg-[#1e5236] border-[#1fd88a] text-white'
                        : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                    }`}
                  >
                    {scanlineAnimate ? (
                      <Pause className="w-3 h-3 text-[#1fd88a]" />
                    ) : (
                      <Play className="w-3 h-3 text-[#5fa4f9]" />
                    )}
                    <span>{scanlineAnimate ? scanText.animateOn : scanText.animateOff}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScanlineOptions(DEFAULT_SCANLINE_OPTIONS);
                      setScanlineAnimate(false);
                    }}
                    className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                  >
                    {scanText.reset}
                  </button>
                </div>
              </div>

              {/* Non-destructive Screen Switch: Ondas 3D | Tratamiento Color */}
              <div className="grid grid-cols-2 gap-1 bg-[#0b0d13] p-1 rounded-lg border border-[#2b334b]">
                <button
                  type="button"
                  onClick={() => setScanlineSubTab('waves')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    scanlineSubTab === 'waves'
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {scanText.subTabWaves}
                </button>
                <button
                  type="button"
                  onClick={() => setScanlineSubTab('color')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    scanlineSubTab === 'color'
                      ? 'bg-[#5a3c14] text-white border border-[#f59f33]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {scanText.subTabColor}
                </button>
              </div>

              {scanlineSubTab === 'color' ? (
                <div className="space-y-3">
                  {/* 6 Spectral Color Treatment Palettes */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#9aa2b8]">{scanText.paletteLabel}</span>
                      {(scanlineOptions.colorPalette !== 'iridescent' ||
                        scanlineOptions.hueShift !== 0 ||
                        scanlineOptions.colorSaturation !== 1 ||
                        scanlineOptions.colorContrast !== 1) && (
                        <button
                          type="button"
                          onClick={() =>
                            handleScanlineOptionsChange({
                              colorPalette: 'iridescent',
                              hueShift: 0,
                              colorSaturation: 1,
                              colorContrast: 1,
                            })
                          }
                          className="px-2 py-0.5 rounded bg-[#141822] border border-[#2b334b] text-[9.5px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                        >
                          {scanText.colorReset}
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {SCANLINE_PALETTE_ORDER.map((palId) => {
                        const active = scanlineOptions.colorPalette === palId;
                        const swatches = SCANLINE_PALETTE_SWATCHES[palId];
                        return (
                          <button
                            key={palId}
                            type="button"
                            onClick={() => handleScanlineOptionsChange({ colorPalette: palId })}
                            className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                              active
                                ? 'bg-[#1f3b60] border-[#5fa4f9] text-white shadow-sm'
                                : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                            }`}
                          >
                            <div className="flex items-center gap-1 mb-1">
                              {swatches.map((hex, idx) => (
                                <span
                                  key={idx}
                                  className="w-3 h-3 rounded-full border border-white/20"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </div>
                            <div className="text-[10.5px] font-semibold truncate">
                              {scanText.palettes[palId]}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Original Photo Color Mix */}
                  <div className="pt-1 border-t border-[#2b334b]">
                    <div className="flex justify-between text-[10.5px] mb-1">
                      <span className="text-white font-semibold">{scanText.colorMix}</span>
                      <span className="font-mono-num text-[#1fd88a] font-semibold">
                        {Math.round(scanlineOptions.colorMix * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={scanlineOptions.colorMix}
                      onChange={(e) =>
                        handleScanlineOptionsChange({ colorMix: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-green"
                    />
                  </div>

                  {/* Spectral Hue Rotation */}
                  <div>
                    <div className="flex justify-between text-[10.5px] mb-1">
                      <span className="text-[#9aa2b8]">{scanText.hueShift}</span>
                      <span className="font-mono-num text-[#f59f33] font-semibold">
                        {scanlineOptions.hueShift > 0
                          ? `+${scanlineOptions.hueShift}°`
                          : `${scanlineOptions.hueShift}°`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={2}
                      value={scanlineOptions.hueShift}
                      onChange={(e) =>
                        handleScanlineOptionsChange({ hueShift: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-gold"
                    />
                  </div>

                  {/* Spectral Saturation & Luma Contrast */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span className="text-[#9aa2b8]">{scanText.colorSaturation}</span>
                        <span className="font-mono-num text-white">
                          {Math.round(scanlineOptions.colorSaturation * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={2}
                        step={0.05}
                        value={scanlineOptions.colorSaturation}
                        onChange={(e) =>
                          handleScanlineOptionsChange({ colorSaturation: Number(e.target.value) })
                        }
                        className="loly-slider"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span className="text-[#9aa2b8]">{scanText.colorContrast}</span>
                        <span className="font-mono-num text-white">
                          {Math.round(scanlineOptions.colorContrast * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={1.6}
                        step={0.02}
                        value={scanlineOptions.colorContrast}
                        onChange={(e) =>
                          handleScanlineOptionsChange({ colorContrast: Number(e.target.value) })
                        }
                        className="loly-slider"
                      />
                    </div>
                  </div>

                  {/* Base Background */}
                  <div className="pt-1.5 border-t border-[#2b334b] flex items-center justify-between gap-2">
                    <span className="text-[10.5px] text-[#9aa2b8]">{scanText.bgColor}</span>
                    <div className="flex items-center gap-1.5">
                      {SCANLINE_BG_PRESETS.map((bg) => (
                        <button
                          key={bg.color}
                          type="button"
                          onClick={() => handleScanlineOptionsChange({ bgColor: bg.color })}
                          title={bg.labels[locale]}
                          className={`w-5 h-5 rounded-full border cursor-pointer ${
                            scanlineOptions.bgColor === bg.color
                              ? 'ring-2 ring-[#5fa4f9] border-white'
                              : 'border-[#2b334b]'
                          }`}
                          style={{ backgroundColor: bg.color }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <>
              {/* Line Count + Aspect Ratio */}
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-white font-semibold">{scanText.lineCount}</span>
                  <span className="font-mono-num font-semibold text-[#5fa4f9]">
                    {scanlineOptions.lineCount}
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={180}
                  step={2}
                  value={scanlineOptions.lineCount}
                  onChange={(e) =>
                    handleScanlineOptionsChange({ lineCount: Number(e.target.value) })
                  }
                  className="loly-slider"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {ASPECT_OPTIONS.map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => handleParamsChange({ aspectRatio: ar })}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                      params.aspectRatio === ar
                        ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                        : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8]'
                    }`}
                  >
                    {t.aspectRatios[ar]}
                  </button>
                ))}
              </div>

              {/* Wave Amplitude & 3D Relief */}
              <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#2b334b]">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{scanText.waveAmplitude}</span>
                    <span className="font-mono-num text-white">
                      {scanlineOptions.waveAmplitude}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={28}
                    step={1}
                    value={scanlineOptions.waveAmplitude}
                    onChange={(e) =>
                      handleScanlineOptionsChange({ waveAmplitude: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{scanText.reliefHeight}</span>
                    <span className="font-mono-num text-white">
                      {scanlineOptions.reliefHeight}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    step={1}
                    value={scanlineOptions.reliefHeight}
                    onChange={(e) =>
                      handleScanlineOptionsChange({ reliefHeight: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              {/* Wave Frequency & Chromatic Shift */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{scanText.waveFrequency}</span>
                    <span className="font-mono-num text-white">
                      {scanlineOptions.waveFrequency.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={12}
                    step={0.5}
                    value={scanlineOptions.waveFrequency}
                    onChange={(e) =>
                      handleScanlineOptionsChange({ waveFrequency: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{scanText.chromaticShift}</span>
                    <span className="font-mono-num text-white">
                      {scanlineOptions.chromaticShift}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={16}
                    step={1}
                    value={scanlineOptions.chromaticShift}
                    onChange={(e) =>
                      handleScanlineOptionsChange({ chromaticShift: Number(e.target.value) })
                    }
                    className="loly-slider loly-slider-gold"
                  />
                </div>
              </div>

              {/* Reflection Intensity & Liquid Smear */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{scanText.reflectionIntensity}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(scanlineOptions.reflectionIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={scanlineOptions.reflectionIntensity}
                    onChange={(e) =>
                      handleScanlineOptionsChange({ reflectionIntensity: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{scanText.smearAmount}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(scanlineOptions.smearAmount * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={scanlineOptions.smearAmount}
                    onChange={(e) =>
                      handleScanlineOptionsChange({ smearAmount: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              {/* Line Glow & Color Mix */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{scanText.lineGlow}</span>
                    <span className="font-mono-num text-white">
                      {scanlineOptions.lineGlow.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2}
                    step={0.05}
                    value={scanlineOptions.lineGlow}
                    onChange={(e) =>
                      handleScanlineOptionsChange({ lineGlow: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-[#9aa2b8]">{scanText.colorMix}</span>
                    <span className="font-mono-num text-white">
                      {Math.round(scanlineOptions.colorMix * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={scanlineOptions.colorMix}
                    onChange={(e) =>
                      handleScanlineOptionsChange({ colorMix: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              {/* Base Background */}
              <div className="pt-1 border-t border-[#2b334b] flex items-center justify-between gap-2">
                <span className="text-[10.5px] text-[#9aa2b8]">{scanText.bgColor}</span>
                <div className="flex items-center gap-1">
                  {SCANLINE_BG_PRESETS.map((bg) => (
                    <button
                      key={bg.color}
                      type="button"
                      onClick={() => handleScanlineOptionsChange({ bgColor: bg.color })}
                      title={bg.labels[locale]}
                      className={`w-5 h-5 rounded-full border cursor-pointer ${
                        scanlineOptions.bgColor === bg.color
                          ? 'ring-2 ring-[#5fa4f9] border-white'
                          : 'border-[#2b334b]'
                      }`}
                      style={{ backgroundColor: bg.color }}
                    />
                  ))}
                </div>
              </div>
                </>
              )}
            </div>
          )}
          {dockTab === 'adjust' && engineMode === 'dots' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9]">
                  {dotText.sectionTitle}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setDotOptions((prev) => ({
                      ...DEFAULT_DOT_OPTIONS,
                      externalMask: prev.externalMask,
                    }))
                  }
                  className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                >
                  {dotText.reset}
                </button>
              </div>

              {/* 3 Crisp Touch Sub-Tabs: Mosaico | Bokeh | Color y Fondo */}
              <div className="grid grid-cols-3 gap-1 bg-[#0b0d13] p-1 rounded-lg border border-[#2b334b]">
                <button
                  type="button"
                  onClick={() => setDotsSubTab('mosaic')}
                  className={`py-1.5 px-2 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer truncate ${
                    dotsSubTab === 'mosaic'
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.dotsMosaic}
                </button>
                <button
                  type="button"
                  onClick={() => setDotsSubTab('bokeh')}
                  className={`py-1.5 px-2 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1 truncate ${
                    dotsSubTab === 'bokeh'
                      ? 'bg-[#1e5236] text-white border border-[#1fd88a]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {(dotOptions.dotBokehAmount > 0.01 || dotOptions.bokehAmount > 0.01) && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#1fd88a] shrink-0" />
                  )}
                  <span className="truncate">{uiText.subTabs.dotsBokeh}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDotsSubTab('color')}
                  className={`py-1.5 px-2 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer truncate ${
                    dotsSubTab === 'color'
                      ? 'bg-[#5a3c14] text-white border border-[#f59f33]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.dotsColor}
                </button>
              </div>

              {dotsSubTab === 'mosaic' ? (
                <div className="space-y-2.5">
                  {/* 3 Silhouette Modes (preserve | emphasis | cutout) */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-[#9aa2b8] block">{dotText.modeLabel}</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['preserve', 'emphasis', 'cutout'] as SilhouetteMode[]).map((sm) => {
                        const active = dotOptions.silhouetteMode === sm;
                        return (
                          <button
                            key={sm}
                            type="button"
                            onClick={() => handleDotOptionsChange({ silhouetteMode: sm })}
                            className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                              active
                                ? 'bg-[#1f3b60] border-[#5fa4f9] text-white shadow-sm'
                                : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                            }`}
                          >
                            <div className="text-[11px] font-bold">{dotText.modes[sm].name}</div>
                            <div className="text-[9.5px] opacity-80 leading-tight mt-0.5">
                              {dotText.modes[sm].desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Columns */}
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-white font-semibold">{dotText.cols}</span>
                      <span className="font-mono-num font-semibold text-[#5fa4f9]">
                        {dotOptions.cols}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={80}
                      step={1}
                      value={dotOptions.cols}
                      onChange={(e) => handleDotOptionsChange({ cols: Number(e.target.value) })}
                      className="loly-slider"
                    />
                  </div>

                  {/* Min / Max Radius */}
                  <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#2b334b]">
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span className="text-[#9aa2b8]">{dotText.minRadius}</span>
                        <span className="font-mono-num text-white">
                          {dotOptions.minRadius.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={0.5}
                        step={0.01}
                        value={dotOptions.minRadius}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          handleDotOptionsChange({
                            minRadius: val,
                            maxRadius: Math.max(val, dotOptions.maxRadius),
                          });
                        }}
                        className="loly-slider"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span className="text-[#9aa2b8]">{dotText.maxRadius}</span>
                        <span className="font-mono-num text-white">
                          {dotOptions.maxRadius.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.25}
                        max={0.5}
                        step={0.01}
                        value={dotOptions.maxRadius}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          handleDotOptionsChange({
                            maxRadius: val,
                            minRadius: Math.min(val, dotOptions.minRadius),
                          });
                        }}
                        className="loly-slider"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {ASPECT_OPTIONS.map((ar) => (
                      <button
                        key={ar}
                        type="button"
                        onClick={() => handleParamsChange({ aspectRatio: ar })}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                          params.aspectRatio === ar
                            ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                            : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8]'
                        }`}
                      >
                        {t.aspectRatios[ar]}
                      </button>
                    ))}
                  </div>
                </div>
              ) : dotsSubTab === 'bokeh' ? (
                <div className="space-y-3">
                  {/* 1) Per-Dot Optical Bokeh: diffused & glowing light directly on the mosaic dots */}
                  <div className="p-2.5 rounded-lg bg-[#141822] border border-[#2b334b] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-semibold text-white">
                        {dotText.dotBokehTitle}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleDotOptionsChange({
                            dotBokehAmount: dotOptions.dotBokehAmount > 0.01 ? 0 : 0.68,
                          })
                        }
                        className={`px-2.5 py-1 rounded-md border text-[10px] font-semibold cursor-pointer shrink-0 ${
                          dotOptions.dotBokehAmount > 0.01
                            ? 'bg-[#1e5236] border-[#1fd88a] text-white'
                            : 'bg-[#1b2030] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                        }`}
                      >
                        {dotOptions.dotBokehAmount > 0.01
                          ? dotText.dotBokehToggleOn
                          : dotText.dotBokehToggleOff}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <div className="flex justify-between text-[10.5px] mb-1">
                          <span className="text-[#9aa2b8]">{dotText.dotBokehAmount}</span>
                          <span className="font-mono-num text-[#1fd88a] font-semibold">
                            {Math.round(dotOptions.dotBokehAmount * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={dotOptions.dotBokehAmount}
                          onChange={(e) =>
                            handleDotOptionsChange({ dotBokehAmount: Number(e.target.value) })
                          }
                          className="loly-slider loly-slider-green"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10.5px] mb-1">
                          <span className="text-[#9aa2b8]">{dotText.dotBokehGlow}</span>
                          <span className="font-mono-num text-white">
                            {Math.round(dotOptions.dotBokehGlow * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={dotOptions.dotBokehGlow}
                          disabled={dotOptions.dotBokehAmount <= 0.01}
                          onChange={(e) =>
                            handleDotOptionsChange({ dotBokehGlow: Number(e.target.value) })
                          }
                          className="loly-slider disabled:opacity-40"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 2) Preserved Ambient Lens Bokeh Halos */}
                  <div className="p-2.5 rounded-lg bg-[#141822] border border-[#2b334b] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-semibold text-white">
                        {dotText.bokehTitle}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleDotOptionsChange({
                            bokehAmount: dotOptions.bokehAmount > 0.01 ? 0 : 0.62,
                          })
                        }
                        className={`px-2.5 py-1 rounded-md border text-[10px] font-semibold cursor-pointer shrink-0 ${
                          dotOptions.bokehAmount > 0.01
                            ? 'bg-[#5a3c14] border-[#f59f33] text-white'
                            : 'bg-[#1b2030] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                        }`}
                      >
                        {dotOptions.bokehAmount > 0.01
                          ? dotText.bokehToggleOn
                          : dotText.bokehToggleOff}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <div className="flex justify-between text-[10.5px] mb-1">
                          <span className="text-[#9aa2b8]">{dotText.bokehAmount}</span>
                          <span className="font-mono-num text-[#f59f33] font-semibold">
                            {Math.round(dotOptions.bokehAmount * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={dotOptions.bokehAmount}
                          onChange={(e) =>
                            handleDotOptionsChange({ bokehAmount: Number(e.target.value) })
                          }
                          className="loly-slider loly-slider-gold"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10.5px] mb-1">
                          <span className="text-[#9aa2b8]">{dotText.bokehSize}</span>
                          <span className="font-mono-num text-white">
                            {dotOptions.bokehSize.toFixed(2)}×
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.7}
                          max={2.4}
                          step={0.05}
                          value={dotOptions.bokehSize}
                          disabled={dotOptions.bokehAmount <= 0.01}
                          onChange={(e) =>
                            handleDotOptionsChange({ bokehSize: Number(e.target.value) })
                          }
                          className="loly-slider disabled:opacity-40"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {/* Saturation & Contrast */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span className="text-[#9aa2b8]">{dotText.saturation}</span>
                        <span className="font-mono-num text-white">
                          {dotOptions.saturation.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.05}
                        value={dotOptions.saturation}
                        onChange={(e) =>
                          handleDotOptionsChange({ saturation: Number(e.target.value) })
                        }
                        className="loly-slider"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span className="text-[#9aa2b8]">{dotText.contrast}</span>
                        <span className="font-mono-num text-white">
                          {dotOptions.contrast.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.7}
                        max={1.6}
                        step={0.02}
                        value={dotOptions.contrast}
                        onChange={(e) =>
                          handleDotOptionsChange({ contrast: Number(e.target.value) })
                        }
                        className="loly-slider"
                      />
                    </div>
                  </div>

                  {/* Bead/LED Shading & Edge Sharpness */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span className="text-[#9aa2b8]">{dotText.shading}</span>
                        <span className="font-mono-num text-white">
                          {Math.round(dotOptions.shading * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.45}
                        step={0.01}
                        value={dotOptions.shading}
                        onChange={(e) =>
                          handleDotOptionsChange({ shading: Number(e.target.value) })
                        }
                        className="loly-slider loly-slider-gold"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span className="text-[#9aa2b8]">{dotText.sharpness}</span>
                        <span className="font-mono-num text-white">
                          {Math.round(dotOptions.edgeSharpness * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={dotOptions.edgeSharpness}
                        onChange={(e) =>
                          handleDotOptionsChange({ edgeSharpness: Number(e.target.value) })
                        }
                        className="loly-slider"
                      />
                    </div>
                  </div>

                  {/* Silhouette Threshold & Background Dim */}
                  <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#2b334b]">
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span className="text-[#9aa2b8]">{dotText.threshold}</span>
                        <span className="font-mono-num text-white">
                          {dotOptions.silhouetteThreshold.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.08}
                        max={0.4}
                        step={0.01}
                        value={dotOptions.silhouetteThreshold}
                        onChange={(e) =>
                          handleDotOptionsChange({ silhouetteThreshold: Number(e.target.value) })
                        }
                        className="loly-slider"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span className="text-[#9aa2b8]">{dotText.bgDim}</span>
                        <span className="font-mono-num text-white">
                          {Math.round(dotOptions.backgroundDim * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.95}
                        step={0.02}
                        value={dotOptions.backgroundDim}
                        onChange={(e) =>
                          handleDotOptionsChange({ backgroundDim: Number(e.target.value) })
                        }
                        className="loly-slider"
                      />
                    </div>
                  </div>

                  {/* Background Color & Optional External Mask */}
                  <div className="pt-1.5 border-t border-[#2b334b] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] text-[#9aa2b8]">{dotText.bgColor}</span>
                      <div className="flex items-center gap-1.5">
                        {DOT_BG_PRESETS.map((bg) => (
                          <button
                            key={bg.color}
                            type="button"
                            onClick={() => handleDotOptionsChange({ bgColor: bg.color })}
                            title={bg.labels[locale]}
                            className={`w-5 h-5 rounded-full border cursor-pointer ${
                              dotOptions.bgColor === bg.color
                                ? 'ring-2 ring-[#5fa4f9] border-white'
                                : 'border-[#2b334b]'
                            }`}
                            style={{ backgroundColor: bg.color }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] text-[#9aa2b8] truncate">
                        {externalMaskLabel
                          ? `${uiText.maskPrefix}: ${externalMaskLabel}`
                          : dotText.maskLabel}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => maskInputRef.current?.click()}
                          className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] hover:border-[#5fa4f9] text-[10px] font-semibold text-white cursor-pointer"
                        >
                          {dotText.maskUpload}
                        </button>
                        {dotOptions.externalMask && (
                          <button
                            type="button"
                            onClick={() => {
                              handleDotOptionsChange({ externalMask: null });
                              setExternalMaskLabel(null);
                            }}
                            className="px-2 py-1 rounded-md bg-[#4a2328] border border-[#e05252] text-[10px] font-semibold text-white cursor-pointer"
                          >
                            {dotText.maskClear}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
          {/* POLY · ADJUST (Unified Style + Geometry + Color Palette) */}
          {dockTab === 'adjust' && engineMode === 'poly' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9]">
                  Poly · {uiText.adjustTab}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono-num text-[10.5px] text-[#9aa2b8]">
                    {triangles.length} {s.trianglesUnit}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setParams(DEFAULT_PARAMS);
                      setPolyStyle('color');
                      polyEraseMaskRef.current = new Float32Array(
                        POLY_ERASE_MASK_SIZE * POLY_ERASE_MASK_SIZE
                      );
                      setPolyEraseVersion((v) => v + 1);
                    }}
                    className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                  >
                    {uiText.reset}
                  </button>
                </div>
              </div>

              {/* Sub-Tabs: Geometría | Color y 3D */}
              <div className="grid grid-cols-2 gap-1 bg-[#0b0d13] p-1 rounded-lg border border-[#2b334b]">
                <button
                  type="button"
                  onClick={() => setPolySubTab('geometry')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    polySubTab === 'geometry'
                      ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.polyGeo}
                </button>
                <button
                  type="button"
                  onClick={() => setPolySubTab('color')}
                  className={`py-1.5 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    polySubTab === 'color'
                      ? 'bg-[#5a3c14] text-white border border-[#f59f33]'
                      : 'text-[#9aa2b8] hover:text-white border border-transparent'
                  }`}
                >
                  {uiText.subTabs.polyColor}
                </button>
              </div>

              {polySubTab === 'geometry' ? (
                <div className="space-y-2.5">
              {/* Poly Style: Low-Poly vs Paint by Numbers */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#9aa2b8]">
                    {locale === 'en' ? 'Poly Style' : locale === 'fr' ? 'Style Poly' : 'Estilo Poly'}
                  </span>
                  <div className="grid grid-cols-2 gap-1 bg-[#0b0d13] p-0.5 rounded-lg border border-[#2b334b]">
                    <button
                      type="button"
                      onClick={() => setPolyStyle('color')}
                      className={`px-2.5 py-1 rounded-md text-[10.5px] font-semibold cursor-pointer ${
                        polyStyle === 'color'
                          ? 'bg-[#1f3b60] text-white border border-[#5fa4f9]'
                          : 'text-[#9aa2b8] hover:text-white'
                      }`}
                    >
                      Low-Poly
                    </button>
                    <button
                      type="button"
                      onClick={() => setPolyStyle('pbn')}
                      className={`px-2.5 py-1 rounded-md text-[10.5px] font-semibold cursor-pointer ${
                        polyStyle === 'pbn'
                          ? 'bg-[#5a3c14] text-white border border-[#f59f33]'
                          : 'text-[#9aa2b8] hover:text-white'
                      }`}
                    >
                      {s.modePbn}
                    </button>
                  </div>
                </div>

                {mode === 'pbn' && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#9aa2b8]">{s.pbnColorsLabel}</span>
                    <div className="flex flex-wrap items-center gap-1">
                      {([12, 16, 20] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => handleParamsChange({ pbnColors: cnt })}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-mono-num font-semibold border cursor-pointer ${
                            params.pbnColors === cnt
                              ? 'bg-[#5a3c14] border-[#f59f33] text-white'
                              : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8]'
                          }`}
                        >
                          {cnt}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setPbnShowColorRef((v) => !v)}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                          pbnShowColorRef
                            ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                            : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8]'
                        }`}
                      >
                        {pbnShowColorRef ? s.pbnReferenceToggle : s.pbnLineArtToggle}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Density & Edge Sensitivity */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5 pt-2 border-t border-[#2b334b]">
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-white font-semibold">{s.densityLabel}</span>
                    <span className="font-mono-num font-semibold text-[#5fa4f9]">{params.density} pts</span>
                  </div>
                  <input
                    type="range"
                    min={250}
                    max={2200}
                    step={25}
                    value={params.density}
                    onChange={(e) => handleParamsChange({ density: Number(e.target.value) })}
                    className="loly-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-[#9aa2b8]">{s.edgeLabel}</span>
                    <span className="font-mono-num font-semibold text-white">
                      {params.edgeSensitivity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={params.edgeSensitivity}
                    onChange={(e) =>
                      handleParamsChange({ edgeSensitivity: Number(e.target.value) })
                    }
                    className="loly-slider"
                  />
                </div>
              </div>

              {/* Aspect Ratio & Wireframe Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {ASPECT_OPTIONS.map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      onClick={() => handleParamsChange({ aspectRatio: ar })}
                      className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                        params.aspectRatio === ar
                          ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                          : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8]'
                      }`}
                    >
                      {t.aspectRatios[ar]}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => handleParamsChange({ showMesh: !params.showMesh })}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                    params.showMesh
                      ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                      : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8]'
                  }`}
                >
                  {s.meshLabel}
                </button>
              </div>

                </div>
              ) : (
              /* 8 Signature Color Palettes + 3D Facet Relief, Vibrance & Contrast */
              <div className="space-y-2.5">
                <span className="text-[11px] text-[#9aa2b8] block">{s.paletteLabel}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {PALETTE_ORDER.map((palId) => {
                    const active = params.palette === palId;
                    const swatches = PALETTE_SWATCHES[palId];
                    const unlocked = isPaletteUnlocked(palId, storeMode, billingIsPro);
                    return (
                      <button
                        key={palId}
                        type="button"
                        onClick={() => {
                          if (!unlocked) {
                            openProModal();
                            return;
                          }
                          handleParamsChange({ palette: palId });
                        }}
                        className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-[#1f3b60] border-[#5fa4f9] text-white shadow-sm'
                            : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <div className="flex items-center gap-1">
                            {swatches.map((hex: string, idx: number) => (
                              <span
                                key={idx}
                                className="w-3 h-3 rounded-full border border-white/20"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          {!unlocked && <Lock className="w-3 h-3 text-[#f59f33] shrink-0" />}
                        </div>
                        <div className="text-[10.5px] font-semibold truncate">
                          {t.palettes[palId]}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {params.palette !== 'natural' && (
                  <div className="pt-1 space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-white font-semibold">{s.paletteOpacityLabel}</span>
                      <span className="font-mono-num font-semibold text-[#1fd88a]">
                        {params.paletteOpacity ?? 84}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={params.paletteOpacity ?? 84}
                      onChange={(e) =>
                        handleParamsChange({ paletteOpacity: Number(e.target.value) })
                      }
                      className="loly-slider loly-slider-green"
                    />
                  </div>
                )}

                {/* 3D Crystal/Origami Facet Relief */}
                <div className="pt-1">
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-white font-semibold">{s.facetReliefLabel}</span>
                    <span className="font-mono-num font-semibold text-[#f59f33]">
                      {params.facetRelief ?? 38}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={2}
                    value={params.facetRelief ?? 38}
                    onChange={(e) =>
                      handleParamsChange({ facetRelief: Number(e.target.value) })
                    }
                    className="loly-slider loly-slider-gold"
                  />
                </div>

                {/* Perceptual Color Vibrance & Sculptural Contrast */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="flex justify-between text-[10.5px] mb-1">
                      <span className="text-[#9aa2b8]">{s.vibranceLabel}</span>
                      <span className="font-mono-num text-white">
                        {params.colorVibrance ?? 58}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={params.colorVibrance ?? 58}
                      onChange={(e) =>
                        handleParamsChange({ colorVibrance: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10.5px] mb-1">
                      <span className="text-[#9aa2b8]">{s.tonalContrastLabel}</span>
                      <span className="font-mono-num text-white">
                        {params.tonalContrast ?? 52}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={params.tonalContrast ?? 52}
                      onChange={(e) =>
                        handleParamsChange({ tonalContrast: Number(e.target.value) })
                      }
                      className="loly-slider"
                    />
                  </div>
                </div>
              </div>
              )}
            </div>
          )}

          {/* UNIFIED BRUSH TAB (Poly · Fluido · Vidrio · Óleo) */}
          {dockTab === 'brush' && engineMode === 'poly' && (
            <StudioBrushPanel
              sectionTitle={`Poly · ${uiText.brushTab}`}
              activeBadge={uiText.brushActiveBadge}
              polarity={brushPolarity}
              onPolarityChange={setBrushPolarity}
              addLabel={brushTool === 'eraseBg' ? s.eraseBgAdd : uiText.brushAdd}
              eraseLabel={brushTool === 'eraseBg' ? s.eraseBgRestore : uiText.brushErase}
              brushSize={brushSize}
              minSizePct={2}
              maxSizePct={22}
              brushSizeLabel={uiText.brushSize}
              onBrushSizeChange={setBrushSize}
              transparency={
                brushTool === 'eraseBg' || hasEraseBgMask
                  ? (params.eraseBgOpacity ?? 100) / 100
                  : undefined
              }
              transparencyLabel={
                brushTool === 'eraseBg' || hasEraseBgMask ? s.eraseBgOpacityLabel : undefined
              }
              onTransparencyChange={
                brushTool === 'eraseBg' || hasEraseBgMask
                  ? (alpha) => handleParamsChange({ eraseBgOpacity: Math.round(alpha * 100) })
                  : undefined
              }
              showMask={showBrushMask}
              showMaskLabel={uiText.showZone}
              onToggleShowMask={() => setShowBrushMask((v) => !v)}
              canUndo={undoStack.length > 0}
              undoLabel={s.undo}
              onUndo={handleUndoBrush}
              canClear={brushTool === 'eraseBg' ? hasEraseBgMask : hasGeoBrushStrokes}
              clearLabel={s.clearStrokes}
              onClear={handleClearBrush}
              hint={
                brushTool === 'eraseBg'
                  ? s.bgHint
                  : brushTool === 'simplify'
                    ? s.brushSimplifyTip
                    : s.brushTipBanner
              }
              topSlot={
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'detail', label: s.brushDetailHint, icon: <Sparkles className="w-3 h-3 shrink-0" /> },
                      { id: 'simplify', label: s.brushSimplify, icon: <Layers className="w-3 h-3 shrink-0" /> },
                      { id: 'eraseBg', label: s.brushEraseBg, icon: <Eraser className="w-3 h-3 shrink-0" /> },
                    ] as { id: BrushTool; label: string; icon: React.ReactNode }[]
                  ).map((tool) => {
                    const active = brushTool === tool.id;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => {
                          setBrushTool(tool.id);
                          setBrushPolarity('add');
                        }}
                        className={`py-2 px-1.5 rounded-lg border text-[10px] font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                          active
                            ? tool.id === 'eraseBg'
                              ? 'bg-[#4a1c2a] border-[#f43f5e] text-white shadow-sm'
                              : 'bg-[#1f3b60] border-[#5fa4f9] text-white shadow-sm'
                            : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                        }`}
                      >
                        {tool.icon}
                        <span className="truncate">{tool.label}</span>
                      </button>
                    );
                  })}
                </div>
              }
              extraControlsSlot={
                <>
                  {brushTool === 'detail' && (
                    <div className="pt-2 border-t border-[#2b334b]">
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="text-white font-semibold">{s.detailTrianglesLabel}</span>
                        <span className="font-mono-num font-semibold text-[#5fa4f9]">
                          {params.detailIntensity}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={2}
                        value={params.detailIntensity}
                        onChange={(e) =>
                          handleParamsChange({ detailIntensity: Number(e.target.value) })
                        }
                        className="loly-slider"
                      />
                      <div className="flex justify-between text-[10px] text-[#9aa2b8] mt-0.5">
                        <span>{s.detailTrianglesScaleLow}</span>
                        <span>{s.detailTrianglesScaleHigh}</span>
                      </div>
                    </div>
                  )}

                  {(brushTool === 'eraseBg' || hasEraseBgMask) && (
                    <div className="pt-2 border-t border-[#2b334b] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-semibold text-[#9aa2b8]">
                          {s.bgFillLabel}
                        </span>
                        <button
                          type="button"
                          onClick={handleAutoEraseBg}
                          className="px-2.5 py-1 rounded-lg bg-[#1e5236] border border-[#1fd88a] text-[10px] font-bold text-white hover:bg-[#266845] flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                        >
                          <Sparkles className="w-3 h-3 text-[#1fd88a]" />
                          <span>{s.eraseBgAutoBtn}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 gap-1">
                        {ERASE_BG_FILLS.map((fillId) => {
                          const active = params.eraseBgFill === fillId;
                          const swatchStyle: React.CSSProperties =
                            fillId === 'transparent'
                              ? {
                                  backgroundImage:
                                    'linear-gradient(45deg, #94a3b8 25%, transparent 25%), linear-gradient(-45deg, #94a3b8 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #94a3b8 75%), linear-gradient(-45deg, transparent 75%, #94a3b8 75%)',
                                  backgroundSize: '6px 6px',
                                  backgroundPosition: '0 0, 0 3px, 3px -3px, -3px 0',
                                  backgroundColor: '#1e2436',
                                }
                              : {
                                  backgroundColor:
                                    fillId === 'night'
                                      ? '#0b0d13'
                                      : fillId === 'black'
                                        ? '#000000'
                                        : fillId === 'white'
                                          ? '#FFFFFF'
                                          : '#F4EFE6',
                                };
                          return (
                            <button
                              key={fillId}
                              type="button"
                              onClick={() => handleParamsChange({ eraseBgFill: fillId })}
                              className={`py-1.5 px-1.5 rounded-md text-[10px] font-semibold border flex items-center justify-center gap-1.5 truncate cursor-pointer ${
                                active
                                  ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                                  : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                              }`}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-white/30 shrink-0"
                                style={swatchStyle}
                              />
                              <span className="truncate">{t.eraseBgFills[fillId]}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              }
            />
          )}

          {dockTab === 'brush' && engineMode === 'fluid' && (
            <StudioBrushPanel
              sectionTitle={`${fluidText.engineLabel} · ${uiText.brushTab}`}
              activeBadge={uiText.brushActiveBadge}
              polarity={fluidBrushPolarity}
              onPolarityChange={setFluidBrushPolarity}
              addLabel={fluidText.brushAdd}
              eraseLabel={fluidText.brushErase}
              brushSize={fluidBrushSize}
              brushSizeLabel={fluidText.brushSize}
              onBrushSizeChange={setFluidBrushSize}
              transparency={fluidBrushTransparency}
              transparencyLabel={fluidText.brushTransparency}
              onTransparencyChange={setFluidBrushTransparency}
              showMask={fluidShowMask}
              showMaskLabel={fluidText.showMask}
              onToggleShowMask={() => setFluidShowMask((v) => !v)}
              canUndo={fluidUndoStack.length > 0}
              undoLabel={s.undo}
              onUndo={handleUndoFluidMask}
              canClear={hasFluidMask}
              clearLabel={fluidText.clearMask}
              onClear={handleClearFluidMask}
              hint={fluidText.brushHint}
            />
          )}

          {dockTab === 'brush' && engineMode === 'fluted' && (
            <StudioBrushPanel
              sectionTitle={`${flutedText.engineLabel} · ${uiText.brushTab}`}
              activeBadge={uiText.brushActiveBadge}
              polarity={flutedBrushPolarity}
              onPolarityChange={setFlutedBrushPolarity}
              addLabel={flutedText.brushAdd}
              eraseLabel={flutedText.brushErase}
              brushSize={flutedBrushSize}
              brushSizeLabel={flutedText.brushSize}
              onBrushSizeChange={setFlutedBrushSize}
              transparency={flutedBrushTransparency}
              transparencyLabel={flutedText.brushTransparency}
              onTransparencyChange={setFlutedBrushTransparency}
              showMask={flutedShowMask}
              showMaskLabel={flutedText.showMask}
              onToggleShowMask={() => setFlutedShowMask((v) => !v)}
              canUndo={flutedUndoStack.length > 0}
              undoLabel={s.undo}
              onUndo={handleUndoFlutedMask}
              canClear={hasFlutedMask}
              clearLabel={flutedText.clearMask}
              onClear={handleClearFlutedMask}
              hint={flutedText.brushHint}
            />
          )}

          {dockTab === 'brush' && engineMode === 'wind' && (
            <StudioBrushPanel
              sectionTitle={`${windText.engineLabel} · ${uiText.brushTab}`}
              activeBadge={uiText.brushActiveBadge}
              polarity={windBrushPolarity}
              onPolarityChange={setWindBrushPolarity}
              addLabel={windText.brushAdd}
              eraseLabel={windText.brushErase}
              brushSize={windBrushSize}
              brushSizeLabel={windText.brushSize}
              onBrushSizeChange={setWindBrushSize}
              transparency={windBrushTransparency}
              transparencyLabel={windText.brushTransparency}
              onTransparencyChange={setWindBrushTransparency}
              showMask={windShowMask}
              showMaskLabel={windText.showMask}
              onToggleShowMask={() => setWindShowMask((v) => !v)}
              canUndo={windUndoStack.length > 0}
              undoLabel={s.undo}
              onUndo={handleUndoWindMask}
              canClear={windMaskVersion >= 0}
              onClear={handleClearWindMask}
              clearLabel={windText.clearMask}
              hint={windText.brushHint}
            />
          )}

          {dockTab === 'brush' && engineMode === 'matrix' && (
            <StudioBrushPanel
              sectionTitle={`${matrixText.engineLabel} · ${uiText.brushTab}`}
              activeBadge={uiText.brushActiveBadge}
              polarity={matrixBrushPolarity}
              onPolarityChange={setMatrixBrushPolarity}
              addLabel={matrixText.brushAdd}
              eraseLabel={matrixText.brushErase}
              brushSize={matrixBrushSize}
              brushSizeLabel={matrixText.brushSize}
              onBrushSizeChange={setMatrixBrushSize}
              transparency={matrixBrushTransparency}
              transparencyLabel={matrixText.brushTransparency}
              onTransparencyChange={setMatrixBrushTransparency}
              showMask={matrixShowMask}
              showMaskLabel={matrixText.showMask}
              onToggleShowMask={() => setMatrixShowMask((v) => !v)}
              canUndo={matrixUndoStack.length > 0}
              undoLabel={s.undo}
              onUndo={handleUndoMatrixMask}
              canClear={matrixMaskVersion >= 0}
              onClear={handleClearMatrixMask}
              clearLabel={matrixText.clearMask}
              hint={matrixText.brushHint}
            />
          )}

          {dockTab === 'brush' && engineMode === 'tear' && (
            <StudioBrushPanel
              sectionTitle={`${tearText.engineLabel} · ${uiText.brushTab}`}
              activeBadge={uiText.brushActiveBadge}
              polarity={tearBrushPolarity}
              onPolarityChange={setTearBrushPolarity}
              addLabel={tearText.brushAdd}
              eraseLabel={tearText.brushErase}
              brushSize={tearBrushSize}
              brushSizeLabel={tearText.brushSize}
              onBrushSizeChange={setTearBrushSize}
              transparency={tearBrushTransparency}
              transparencyLabel={tearText.brushTransparency}
              onTransparencyChange={setTearBrushTransparency}
              showMask={tearShowMask}
              showMaskLabel={tearText.showMask}
              onToggleShowMask={() => setTearShowMask((v) => !v)}
              canUndo={tearUndoStack.length > 0}
              undoLabel={s.undo}
              onUndo={handleUndoTearMask}
              canClear={tearMaskVersion >= 0}
              onClear={handleClearTearMask}
              clearLabel={tearText.clearMask}
              hint={tearText.brushHint}
            />
          )}

          {dockTab === 'brush' && engineMode === 'oil' && (
            <StudioBrushPanel
              sectionTitle={`${oilText.engineLabel} · ${uiText.brushTab}`}
              activeBadge={uiText.brushActiveBadge}
              polarity={oilBrushPolarity}
              onPolarityChange={setOilBrushPolarity}
              addLabel={oilText.brushAdd}
              eraseLabel={oilText.brushErase}
              brushSize={oilBrushSize}
              minSizePct={2}
              maxSizePct={16}
              brushSizeLabel={oilText.brushSize}
              onBrushSizeChange={setOilBrushSize}
              transparency={oilBrushTransparency}
              transparencyLabel={oilText.brushTransparency}
              onTransparencyChange={setOilBrushTransparency}
              showMask={oilShowMask}
              showMaskLabel={oilText.showMask}
              onToggleShowMask={() => setOilShowMask((v) => !v)}
              canUndo={oilUndoStack.length > 0}
              undoLabel={s.undo}
              onUndo={handleUndoOilMask}
              canClear={hasOilMask}
              clearLabel={oilText.clearMask}
              onClear={handleClearOilMask}
              hint={oilText.brushHint}
            />
          )}

          {dockTab === 'frames' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9]">
                  {s.multiframeGridLabel}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFrameGridId('3x1');
                    setGutterPercent(3.0);
                    setFrameFinish('oak');
                  }}
                  className="px-2 py-1 rounded-md bg-[#141822] border border-[#2b334b] text-[10px] font-semibold text-[#9aa2b8] hover:text-white cursor-pointer"
                >
                  {uiText.reset}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['1x1', '2x1', '3x1', '2x2', '3x2', '4x3'] as FrameGridId[]).map((gId) => (
                  <button
                    key={gId}
                    type="button"
                    onClick={() => {
                      setFrameGridId(gId);
                      setFrameView(true);
                    }}
                    className={`py-2 px-1.5 rounded-lg border text-[10.5px] font-semibold cursor-pointer ${
                      frameGridId === gId
                        ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                        : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                    }`}
                  >
                    {t.frameGrids[gId]}
                  </button>
                ))}
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#9aa2b8]">{s.gutterLabel}</span>
                  <span className="font-mono-num font-semibold text-white">
                    {gutterPercent.toFixed(1)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={0.5}
                  value={gutterPercent}
                  onChange={(e) => setGutterPercent(Number(e.target.value))}
                  className="loly-slider"
                />
              </div>

              <div className="space-y-1.5 pt-1 border-t border-[#2b334b]">
                <span className="text-[11px] text-[#9aa2b8] block">{s.frameFinishLabel}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['oak', 'black', 'white', 'frameless'] as FrameFinish[]).map((fin) => (
                    <button
                      key={fin}
                      type="button"
                      onClick={() => setFrameFinish(fin)}
                      className={`py-1.5 px-2 rounded-lg border text-[10.5px] font-semibold cursor-pointer ${
                        frameFinish === fin
                          ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                          : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
                      }`}
                    >
                      {t.frameFinishes[fin]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {dockTab === 'export' && (
            <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#1fd88a] block">
                {uiText.exportHeading}
              </span>

              {engineMode === 'dots' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2">
                    {storeMode && !billingIsPro && (
                      <button
                        type="button"
                        disabled={exportBusyKey !== null || !loadedImage}
                        onClick={() =>
                          loadedImage &&
                          void runExport('dots-free', () =>
                            downloadDotMosaicPng(loadedImage, workWidth, workHeight, dotOptions, 1)
                          )
                        }
                        className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                          <span className="truncate">{PRO_MESSAGES[locale].freePngExport}</span>
                        </span>
                        <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('dots-hd', () =>
                          downloadDotMosaicPng(loadedImage, workWidth, workHeight, dotOptions, 2)
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                        <span className="truncate">{dotText.exportHd}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('dots-ultra', () =>
                          downloadDotMosaicPng(loadedImage, workWidth, workHeight, dotOptions, 3)
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#5a3c14] border border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <CircleDot className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{dotText.exportUltra}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('dots-story', () =>
                          downloadDotMosaicStoryPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            dotOptions,
                            s.storySignature
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1f3b60] border border-[#5fa4f9] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                        <span className="truncate">{s.storyExportBtn}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('dots-mf', () =>
                          downloadArtworkMultiFramePdf(
                            renderMasterArtwork,
                            workWidth,
                            workHeight,
                            activeGridPreset,
                            gutterPercent,
                            locale,
                            'poppet-dots'
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Frame className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadMultiFramePdf}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                      )}
                    </button>
                  </div>
                </div>
              ) : engineMode === 'wind' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('wind-hd', () =>
                          downloadMotionWindPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            windParams,
                            windFocalOrigin,
                            2,
                            windMaskRef.current,
                            BRUSH_GRID_SIZE,
                            windBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                        <span className="truncate">{windText.exportHd}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('wind-ultra', () =>
                          downloadMotionWindPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            windParams,
                            windFocalOrigin,
                            3,
                            windMaskRef.current,
                            BRUSH_GRID_SIZE,
                            windBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#5a3c14] border border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Layers className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{windText.exportUltra}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('wind-story', () =>
                          downloadMotionWindStoryPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            windParams,
                            windFocalOrigin,
                            s.storySignature,
                            windMaskRef.current,
                            BRUSH_GRID_SIZE,
                            windBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1f3b60] border border-[#5fa4f9] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                        <span className="truncate">{s.storyExportBtn}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('wind-mf', () =>
                          downloadArtworkMultiFramePdf(
                            renderMasterArtwork,
                            workWidth,
                            workHeight,
                            activeGridPreset,
                            gutterPercent,
                            locale,
                            'poppet-wind'
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Frame className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadMultiFramePdf}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                    </button>
                  </div>
                </div>
              ) : engineMode === 'matrix' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('matrix-hd', () =>
                          downloadRgbMatrixPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            matrixParams,
                            matrixFocalOrigin,
                            2,
                            matrixMaskRef.current,
                            BRUSH_GRID_SIZE,
                            matrixBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                        <span className="truncate">{matrixText.exportHd}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('matrix-ultra', () =>
                          downloadRgbMatrixPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            matrixParams,
                            matrixFocalOrigin,
                            3,
                            matrixMaskRef.current,
                            BRUSH_GRID_SIZE,
                            matrixBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#5a3c14] border border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Layers className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{matrixText.exportUltra}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('matrix-story', () =>
                          downloadRgbMatrixStoryPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            matrixParams,
                            matrixFocalOrigin,
                            s.storySignature,
                            matrixMaskRef.current,
                            BRUSH_GRID_SIZE,
                            matrixBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1f3b60] border border-[#5fa4f9] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                        <span className="truncate">{s.storyExportBtn}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('matrix-mf', () =>
                          downloadArtworkMultiFramePdf(
                            renderMasterArtwork,
                            workWidth,
                            workHeight,
                            activeGridPreset,
                            gutterPercent,
                            locale,
                            'poppet-matrix'
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Frame className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadMultiFramePdf}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                    </button>
                  </div>
                </div>
              ) : engineMode === 'tear' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('tear-hd', () =>
                          downloadDisplaceTearPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            tearParams,
                            tearFocalOrigin,
                            2,
                            tearMaskRef.current,
                            BRUSH_GRID_SIZE,
                            tearBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                        <span className="truncate">{tearText.exportHd}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('tear-ultra', () =>
                          downloadDisplaceTearPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            tearParams,
                            tearFocalOrigin,
                            3,
                            tearMaskRef.current,
                            BRUSH_GRID_SIZE,
                            tearBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#5a3c14] border border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Layers className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{tearText.exportUltra}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('tear-story', () =>
                          downloadDisplaceTearStoryPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            tearParams,
                            tearFocalOrigin,
                            s.storySignature,
                            tearMaskRef.current,
                            BRUSH_GRID_SIZE,
                            tearBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1f3b60] border border-[#5fa4f9] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                        <span className="truncate">{s.storyExportBtn}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('tear-mf', () =>
                          downloadArtworkMultiFramePdf(
                            renderMasterArtwork,
                            workWidth,
                            workHeight,
                            activeGridPreset,
                            gutterPercent,
                            locale,
                            'poppet-tear'
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Frame className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadMultiFramePdf}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                    </button>
                  </div>
                </div>
              ) : engineMode === 'ink' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('ink-hd', () =>
                          downloadInkSplatterPng(loadedImage, workWidth, workHeight, inkConfig, 2)
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                        <span className="truncate">{inkText.exportHd}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('ink-ultra', () =>
                          downloadInkSplatterPng(loadedImage, workWidth, workHeight, inkConfig, 3)
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#5a3c14] border border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Layers className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{inkText.exportUltra}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('ink-story', () =>
                          downloadInkSplatterStoryPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            inkConfig,
                            s.storySignature
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1f3b60] border border-[#5fa4f9] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                        <span className="truncate">{s.storyExportBtn}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('ink-mf', () =>
                          downloadArtworkMultiFramePdf(
                            renderMasterArtwork,
                            workWidth,
                            workHeight,
                            activeGridPreset,
                            gutterPercent,
                            locale,
                            'poppet-ink'
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Frame className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadMultiFramePdf}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                    </button>
                  </div>
                </div>
              ) : engineMode === 'echo' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('echo-hd', () =>
                          downloadSilhouetteEchoPng(loadedImage, workWidth, workHeight, echoOptions, 2)
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                        <span className="truncate">{echoText.exportHd}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('echo-ultra', () =>
                          downloadSilhouetteEchoPng(loadedImage, workWidth, workHeight, echoOptions, 3)
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#5a3c14] border border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Layers className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{echoText.exportUltra}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('echo-story', () =>
                          downloadSilhouetteEchoStoryPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            echoOptions,
                            s.storySignature
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1f3b60] border border-[#5fa4f9] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                        <span className="truncate">{s.storyExportBtn}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('echo-mf', () =>
                          downloadArtworkMultiFramePdf(
                            renderMasterArtwork,
                            workWidth,
                            workHeight,
                            activeGridPreset,
                            gutterPercent,
                            locale,
                            'poppet-echo'
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Frame className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadMultiFramePdf}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                    </button>
                  </div>
                </div>
              ) : engineMode === 'oil' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2">
                    {storeMode && !billingIsPro && (
                      <button
                        type="button"
                        disabled={exportBusyKey !== null || !loadedImage}
                        onClick={() =>
                          loadedImage &&
                          void runExport('oil-free', () =>
                            downloadImpastoOilPng(loadedImage, workWidth, workHeight, oilConfig, 1, oilDetailMaskRef.current, BRUSH_GRID_SIZE, oilBrushTransparency)
                          )
                        }
                        className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                          <span className="truncate">{PRO_MESSAGES[locale].freePngExport}</span>
                        </span>
                        <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('oil-hd', () =>
                          downloadImpastoOilPng(loadedImage, workWidth, workHeight, oilConfig, 2, oilDetailMaskRef.current, BRUSH_GRID_SIZE, oilBrushTransparency)
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                        <span className="truncate">{oilText.exportHd}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('oil-ultra', () =>
                          downloadImpastoOilPng(loadedImage, workWidth, workHeight, oilConfig, 3, oilDetailMaskRef.current, BRUSH_GRID_SIZE, oilBrushTransparency)
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#5a3c14] border border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Brush className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{oilText.exportUltra}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('oil-story', () =>
                          downloadImpastoOilStoryPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            oilConfig,
                            s.storySignature,
                            oilDetailMaskRef.current,
                            BRUSH_GRID_SIZE,
                            oilBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1f3b60] border border-[#5fa4f9] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                        <span className="truncate">{s.storyExportBtn}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('oil-mf', () =>
                          downloadArtworkMultiFramePdf(
                            renderMasterArtwork,
                            workWidth,
                            workHeight,
                            activeGridPreset,
                            gutterPercent,
                            locale,
                            'poppet-oil'
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Frame className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadMultiFramePdf}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                      )}
                    </button>
                  </div>
                </div>
              ) : engineMode === 'fluted' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('fluted-hd', () =>
                          downloadFlutedGlassPng(loadedImage, workWidth, workHeight, flutedConfig, 2, flutedMaskRef.current, BRUSH_GRID_SIZE, flutedBrushTransparency)
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                        <span className="truncate">{flutedText.exportHd}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('fluted-ultra', () =>
                          downloadFlutedGlassPng(loadedImage, workWidth, workHeight, flutedConfig, 3, flutedMaskRef.current, BRUSH_GRID_SIZE, flutedBrushTransparency)
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#5a3c14] border border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Columns3 className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{flutedText.exportUltra}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('fluted-story', () =>
                          downloadFlutedGlassStoryPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            flutedConfig,
                            s.storySignature,
                            flutedMaskRef.current,
                            BRUSH_GRID_SIZE,
                            flutedBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1f3b60] border border-[#5fa4f9] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                        <span className="truncate">{s.storyExportBtn}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('fluted-mf', () =>
                          downloadArtworkMultiFramePdf(
                            renderMasterArtwork,
                            workWidth,
                            workHeight,
                            activeGridPreset,
                            gutterPercent,
                            locale,
                            'poppet-fluted'
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Frame className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadMultiFramePdf}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                    </button>
                  </div>
                </div>
              ) : engineMode === 'fluid' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('fluid-hd', () =>
                          downloadGlassWarpPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            fluidOptions,
                            2,
                            fluidMaskRef.current,
                            BRUSH_GRID_SIZE,
                            fluidBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                        <span className="truncate">{fluidText.exportHd}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('fluid-ultra', () =>
                          downloadGlassWarpPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            fluidOptions,
                            3,
                            fluidMaskRef.current,
                            BRUSH_GRID_SIZE,
                            fluidBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#5a3c14] border border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Droplets className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{fluidText.exportUltra}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('fluid-story', () =>
                          downloadGlassWarpStoryPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            fluidOptions,
                            s.storySignature,
                            fluidMaskRef.current,
                            BRUSH_GRID_SIZE,
                            fluidBrushTransparency
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1f3b60] border border-[#5fa4f9] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                        <span className="truncate">{s.storyExportBtn}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('fluid-mf', () =>
                          downloadArtworkMultiFramePdf(
                            renderMasterArtwork,
                            workWidth,
                            workHeight,
                            activeGridPreset,
                            gutterPercent,
                            locale,
                            'poppet-fluid'
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Frame className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadMultiFramePdf}</span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                    </button>
                  </div>
                </div>
              ) : engineMode === 'scanline' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2">
                    {storeMode && !billingIsPro && (
                      <button
                        type="button"
                        disabled={exportBusyKey !== null || !loadedImage}
                        onClick={() =>
                          loadedImage &&
                          void runExport('scanline-free', () =>
                            downloadScanlinePng(loadedImage, workWidth, workHeight, scanlineOptions, 1)
                          )
                        }
                        className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                          <span className="truncate">{PRO_MESSAGES[locale].freePngExport}</span>
                        </span>
                        <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('scanline-hd', () =>
                          downloadScanlinePng(loadedImage, workWidth, workHeight, scanlineOptions, 2)
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                        <span className="truncate">{scanText.exportHd}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('scanline-ultra', () =>
                          downloadScanlinePng(loadedImage, workWidth, workHeight, scanlineOptions, 3)
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#5a3c14] border border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Waves className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{scanText.exportUltra}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('scanline-story', () =>
                          downloadScanlineStoryPng(
                            loadedImage,
                            workWidth,
                            workHeight,
                            scanlineOptions,
                            s.storySignature
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1f3b60] border border-[#5fa4f9] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                        <span className="truncate">{s.storyExportBtn}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null || !loadedImage}
                      onClick={() =>
                        loadedImage &&
                        void runExport('scanline-mf', () =>
                          downloadArtworkMultiFramePdf(
                            renderMasterArtwork,
                            workWidth,
                            workHeight,
                            activeGridPreset,
                            gutterPercent,
                            locale,
                            'poppet-scanline'
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Frame className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadMultiFramePdf}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={exportBusyKey !== null}
                      onClick={() =>
                        void runExport('preview', () =>
                          downloadPreviewPng(
                            triangles,
                            workWidth,
                            workHeight,
                            mode,
                            params.showMesh,
                            getPolyEraseExportOpts(),
                            storeMode && !billingIsPro
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                        <span className="truncate">
                          {storeMode && !billingIsPro ? PRO_MESSAGES[locale].freePngExport : s.freePreviewBtn}
                        </span>
                      </span>
                      <Download className="w-3.5 h-3.5 text-[#1fd88a] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null}
                      onClick={() =>
                        void runExport('story', () =>
                          downloadStoryPng(
                            triangles,
                            workWidth,
                            workHeight,
                            mode,
                            params.showMesh,
                            s.storySignature,
                            getPolyEraseExportOpts()
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#1f3b60] border border-[#5fa4f9] text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                        <span className="truncate">{s.storyExportBtn}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#5fa4f9] shrink-0" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={exportBusyKey !== null}
                      onClick={() =>
                        void runExport('svg', () =>
                          downloadMasterSvg(triangles, workWidth, workHeight, mode, params.showMesh, getPolyEraseExportOpts())
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-xs font-bold text-white flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Layers className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadSvg}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null}
                      onClick={() =>
                        void runExport('png300', () =>
                          downloadMasterPng300Dpi(
                            triangles,
                            workWidth,
                            workHeight,
                            mode,
                            params.showMesh,
                            getPolyEraseExportOpts()
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#5a3c14] border border-[#f59f33] text-xs font-bold text-white flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadPng300}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null}
                      onClick={() => void runExport('pbn', handleExportPbnPdf)}
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-xs font-bold text-white flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadPbnPdf}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={exportBusyKey !== null}
                      onClick={() =>
                        void runExport('mf', () =>
                          downloadArtworkMultiFramePdf(
                            renderMasterArtwork,
                            workWidth,
                            workHeight,
                            activeGridPreset,
                            gutterPercent,
                            locale,
                            'poppet-poly'
                          )
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-[#141822] border border-[#2b334b] hover:border-[#f59f33] text-xs font-bold text-white flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Frame className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                        <span className="truncate">{t.modal.downloadMultiFramePdf}</span>
                      </span>
                      {storeMode && !billingIsPro ? (
                        <Lock className="w-3.5 h-3.5 text-[#f59f33] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#9aa2b8] shrink-0" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Native Store Billing (Google Play / Amazon Appstore) + In-App Legal Links */}
              <div className="pt-2.5 mt-2 border-t border-[#2b334b] space-y-2">
                {storeMode && (
                  <div className="rounded-lg bg-[#141822] border border-[#2b334b] p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#f59f33]">
                        PopPet Pro{' '}
                        {billingStore === 'amazon'
                          ? '· Amazon'
                          : billingStore === 'play'
                            ? '· Play'
                            : ''}
                      </span>
                      {billingIsPro ? (
                        <span className="px-2 py-0.5 rounded bg-[#1e5236] border border-[#1fd88a] text-[10px] font-bold text-[#1fd88a]">
                          {PRO_MESSAGES[locale].badgePro}
                        </span>
                      ) : (
                        <span className="font-mono-num text-[11px] font-semibold text-white">
                          {billingPrice || BillingService.getLocalizedPrice(locale)}
                        </span>
                      )}
                    </div>
                    {!billingIsPro && (
                      <button
                        type="button"
                        disabled={billingBusy}
                        onClick={openProModal}
                        className="w-full py-2 px-3 rounded-lg bg-[#f59f33] hover:bg-[#ffa93d] text-[#07090e] text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                      >
                        {`${PRO_MESSAGES[locale].buyCta} · ${billingPrice || BillingService.getLocalizedPrice(locale)}`}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={billingBusy}
                      onClick={() => void handleRestoreProNative()}
                      className="w-full py-1.5 px-2.5 rounded-lg bg-[#1b2030] border border-[#2b334b] hover:border-[#5fa4f9] text-[#9aa2b8] hover:text-white text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {PRO_MESSAGES[locale].restoreCta}
                    </button>
                    {billingNotice && (
                      <p className="text-[10px] text-[#5fa4f9] leading-snug">{billingNotice}</p>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-center gap-3 text-[10px] text-[#9aa2b8]">
                  <button
                    type="button"
                    onClick={() => openLegalModal('privacy')}
                    className="hover:text-[#5fa4f9] underline cursor-pointer"
                  >
                    {PRO_MESSAGES[locale].privacyLink}
                  </button>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={() => openLegalModal('terms')}
                    className="hover:text-[#5fa4f9] underline cursor-pointer"
                  >
                    {PRO_MESSAGES[locale].termsLink}
                  </button>
                </div>
              </div>
            </div>
          )}
          </div>
        </div>
      </aside>

      <ProModal
        open={proModalOpen}
        onClose={() => setProModalOpen(false)}
        locale={locale}
        priceLabel={billingPrice || BillingService.getLocalizedPrice(locale)}
        isPro={billingIsPro}
        busyAction={proModalBusy}
        onPurchase={() => void handlePurchaseProNative()}
        onRestore={() => void handleRestoreProNative()}
        initialDoc={proModalDoc}
        notice={billingNotice}
        storeLabel={billingStore === 'amazon' ? 'Amazon' : billingStore === 'play' ? 'Google Play' : null}
      />
    </div>
  );
}
