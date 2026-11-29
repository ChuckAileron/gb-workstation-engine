export type HardwareMode = 'DMG' | 'GBC';
export type ResizeMode = 'LETTERBOX' | 'CROP' | 'STRETCH';
export type DitherAlgorithm =
  | 'NONE'
  | 'FLOYD_STEINBERG'
  | 'ATKINSON'
  | 'JARVIS_JUDICE_NINKE'
  | 'STUCKI'
  | 'SIERRA_LITE'
  | 'BAYER_2X2'
  | 'BAYER_4X4'
  | 'BAYER_8X8';

export interface RGBColor { r: number; g: number; b: number; }
export type GBSubPalette = [RGBColor, RGBColor, RGBColor, RGBColor];

export interface ConversionConfig {
  hardwareMode: HardwareMode;
  targetWidth: number;
  targetHeight: number;
  resizeMode: ResizeMode;
  letterboxColorIndex: 0 | 1 | 2 | 3;
  brightness: number;
  contrast: number;
  gamma: number;
  ditherAlgorithm: DitherAlgorithm;
  ditherIntensity: number;
  dmgPalette: GBSubPalette;
  gbcMaxPalettes: number;
  tileMergeThreshold: number;
}

export interface TileAnalysisResult {
  totalTiles: number;
  uniqueTiles: number;
  vramLimit: number;
  isOverflow: boolean;
  overflowCount: number;
  tileMap: Uint16Array;
  uniqueTilesData: Uint8Array;
  attributeMap?: Uint8Array;
  generatedPalettes: GBSubPalette[];
}

export interface WorkerResponse {
  requestId: number;
  normalizedImageData: ImageData;
  processedImageData: ImageData;
  analysis: TileAnalysisResult;
  executionTimeMs: number;
}

export interface CExportOptions {
  variableName: string;
  deduplicateTiles: boolean;
  includeTileMap: boolean;
  includePalettes: boolean;
  spriteMode8x16: boolean;
}

export interface WorkerRequest {
  requestId: number;
  image: ImageBitmap;
  config: ConversionConfig;
}
