import type { ConversionConfig, WorkerRequest, WorkerResponse } from '../types/engine';
import { spatialNormalize } from './spatialNormalizer';
import { applyToneMapping } from './toneMapper';
import { buildGbcPalettes } from './gbcQuantizer';
import { ditherAndQuantize } from './dithering';
import { analyzeTiles } from './vramAnalyzer';

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const start = performance.now();
  try {
    const { image, config, requestId } = event.data;
    const normalized = spatialNormalize(image, config);
    const toned = applyToneMapping(normalized, config);

    let gbcTilePalettes: number[] | null = null;
    let gbcPalettes = null;
    if (config.hardwareMode === 'GBC') {
      const gbc = buildGbcPalettes(toned, config.gbcMaxPalettes);
      gbcTilePalettes = gbc.tilePalettes;
      gbcPalettes = gbc.palettes;
    }

    const quantized = ditherAndQuantize(toned, config, gbcTilePalettes, gbcPalettes);
    const analysis = analyzeTiles(quantized.pixelIndices, quantized.imageData.width, quantized.imageData.height, config, quantized.tilePaletteIndices, quantized.palettes);
    const response: WorkerResponse = {
      requestId,
      normalizedImageData: normalized,
      processedImageData: quantized.imageData,
      analysis,
      executionTimeMs: performance.now() - start,
    };
    (self as unknown as Worker).postMessage(response, [response.normalizedImageData.data.buffer, response.processedImageData.data.buffer, response.analysis.tileMap.buffer, response.analysis.uniqueTilesData.buffer, ...(response.analysis.attributeMap ? [response.analysis.attributeMap.buffer] : [])]);
  } catch (error) {
    (self as unknown as Worker).postMessage({ requestId: event.data.requestId, error: error instanceof Error ? error.message : String(error) });
  } finally {
    event.data.image.close();
  }
};
