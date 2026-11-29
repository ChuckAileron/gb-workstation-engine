import { useEffect, useRef, useState } from 'react';
import type { CExportOptions, ConversionConfig, DitherAlgorithm, GBSubPalette, HardwareMode, ResizeMode, TileAnalysisResult, WorkerResponse } from './types/engine';
import { DMG_PRESETS } from './engine/colorSpace';
import { exportPng1x, exportPng3x, downloadText } from './utils/exporter';
import { exportCSource, exportHSource, sanitizeCIdentifier } from './utils/cExporter';

const DEFAULT_DMG = DMG_PRESETS['GB Studio Default'];
const defaultConfig: ConversionConfig = {
  hardwareMode: 'DMG', targetWidth: 160, targetHeight: 144, resizeMode: 'LETTERBOX', letterboxColorIndex: 0,
  brightness: 0, contrast: 0, gamma: 1.0, ditherAlgorithm: 'FLOYD_STEINBERG', ditherIntensity: 1.0,
  dmgPalette: DEFAULT_DMG, gbcMaxPalettes: 8, tileMergeThreshold: 0,
};

const DITHER_OPTIONS: { value: DitherAlgorithm; label: string }[] = [
  ['NONE','None'],['FLOYD_STEINBERG','Floyd-Steinberg'],['ATKINSON','Atkinson'],['JARVIS_JUDICE_NINKE','Jarvis-Judice-Ninke'],
  ['STUCKI','Stucki'],['SIERRA_LITE','Sierra Lite'],['BAYER_2X2','Bayer 2x2'],['BAYER_4X4','Bayer 4x4'],['BAYER_8X8','Bayer 8x8'],
].map(([value,label]) => ({ value: value as DitherAlgorithm, label }));

export default function PixelConverter({ target }: { target?: 'gb' | 'gbc' }) {
  const [config, setConfig] = useState<ConversionConfig>({ ...defaultConfig, hardwareMode: target === 'gbc' ? 'GBC' : 'DMG' });
  useEffect(() => { if (target) setConfig(c => ({ ...c, hardwareMode: target === 'gbc' ? 'GBC' : 'DMG' })); }, [target]);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [result, setResult] = useState<WorkerResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [zoom, setZoom] = useState<number | "fit">(2);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cOpts, setCOpts] = useState<CExportOptions>({ variableName: 'gb_asset', deduplicateTiles: true, includeTileMap: true, includePalettes: true, spriteMode8x16: false });
  const workerRef = useRef<Worker | null>(null);
  const reqId = useRef(0);
  const beforeRef = useRef<HTMLCanvasElement>(null);
  const afterRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const w = new Worker(new URL('./engine/processor.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = w;
    w.onmessage = (ev: MessageEvent<WorkerResponse | { requestId: number; error: string }>) => {
      if (ev.data.requestId !== reqId.current) return;
      setBusy(false);
      if ('error' in ev.data) { setResult(null); setError(ev.data.error); return; }
      setError('');
      setNotice('');
      setResult(ev.data);
    };
    w.onerror = (event) => { setBusy(false); setResult(null); setError(event.message || 'Falló el procesamiento de la imagen.'); };
    return () => w.terminate();
  }, []);

  useEffect(() => {
    if (!sourceFile || !workerRef.current) return;
    const id = ++reqId.current;
    setBusy(true);
    const timer = setTimeout(async () => {
      if (id !== reqId.current) return;
      try {
        const bmp = await createImageBitmap(sourceFile);
        if (id !== reqId.current) { bmp.close(); return; }
        workerRef.current?.postMessage({ requestId: id, image: bmp, config }, [bmp]);
      } catch (e) { if (id === reqId.current) { setBusy(false); setError(e instanceof Error ? e.message : String(e)); } }
    }, 24);
    return () => clearTimeout(timer);
  }, [sourceFile, config]);

  useEffect(() => { drawBefore(); }, [result, showGrid, zoom]);
  useEffect(() => { drawAfter(); }, [result, showGrid, zoom]);
  useEffect(() => {
    const wrappers = [beforeRef.current?.parentElement, afterRef.current?.parentElement].filter((element): element is HTMLDivElement => Boolean(element));
    if (!wrappers.length || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => { drawBefore(); drawAfter(); });
    wrappers.forEach(wrapper => observer.observe(wrapper));
    return () => observer.disconnect();
  }, [result, showGrid, zoom]);

  function effectiveZoom(w:number,h:number,wrap?:HTMLDivElement|null){
    if (zoom !== 'fit') return zoom;
    const cw = Math.max(1, (wrap?.clientWidth ?? 320) - 16);
    const ch = Math.max(wrap?.clientHeight ?? 220, Math.floor(window.innerHeight * 0.55)) - 16;
    return Math.max(0.25, Math.min(cw / w, ch / h));
  }
  function drawBefore() {
    const c = beforeRef.current; if (!c || !result) return;
    const { width: w, height: h } = result.normalizedImageData;
    const z = effectiveZoom(w,h,c.parentElement as HTMLDivElement|null);
    c.width = w * z; c.height = h * z;
    const ctx = c.getContext('2d'); if (!ctx) return;
    const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
    tmp.getContext('2d')!.putImageData(result.normalizedImageData, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0,0,c.width,c.height);
    ctx.drawImage(tmp, 0, 0, c.width, c.height);
    if (showGrid) drawGrid(ctx, w, h, z);
  }
  function drawAfter() {
    const c = afterRef.current; if (!c || !result) return;
    const { width: w, height: h } = result.processedImageData;
    const z = effectiveZoom(w,h,c.parentElement as HTMLDivElement|null);
    c.width = w * z; c.height = h * z;
    const ctx = c.getContext('2d'); if (!ctx) return;
    const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
    tmp.getContext('2d')!.putImageData(result.processedImageData, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0,0,c.width,c.height);
    ctx.drawImage(tmp, 0, 0, c.width, c.height);
    if (showGrid) drawGrid(ctx, w, h, z);
  }
  function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number, z: number) {
    ctx.strokeStyle = 'rgba(255,0,128,0.45)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 8) { ctx.beginPath(); ctx.moveTo(x * z + 0.5, 0); ctx.lineTo(x * z + 0.5, h * z); ctx.stroke(); }
    for (let y = 0; y <= h; y += 8) { ctx.beginPath(); ctx.moveTo(0, y * z + 0.5); ctx.lineTo(w * z, y * z + 0.5); ctx.stroke(); }
  }

  async function loadFile(file?: File) {
    if (!file) return;
    const loadId = ++reqId.current;
    setBusy(false);
    setResult(null);
    setError('');
    setNotice('');
    try {
      const bmp = await createImageBitmap(file);
      if (loadId !== reqId.current) { bmp.close(); return; }
      if (bmp.width > 4096 || bmp.height > 4096) {
        bmp.close();
        setError('La imagen supera el límite de 4096 × 4096 px.');
        return;
      }
      bmp.close();
      setSourceFile(file);
      setResult(null);
      setCOpts(o => ({ ...o, variableName: sanitizeCIdentifier(file.name.replace(/\.[^.]+$/, '') || 'gb_asset') }));
    } catch { if (loadId === reqId.current) setError('No se pudo cargar la imagen.'); }
  }

  function update<K extends keyof ConversionConfig>(key: K, value: ConversionConfig[K]) { setConfig(c => ({ ...c, [key]: value })); }
  function setDim(key: 'targetWidth' | 'targetHeight', val: number) {
    const dimension = Math.max(8, Math.round(val / 8) * 8);
    update(key, dimension);
    if (key === 'targetHeight' && dimension % 16 !== 0) setCOpts(options => ({ ...options, spriteMode8x16: false }));
  }
  function applyPreset(name: string) { const p = DMG_PRESETS[name]; if (p) update('dmgPalette', p.map(c=>({...c})) as GBSubPalette); }

  async function doExport1x() {
    if (!result) return;
    try { await exportPng1x(result.processedImageData, `${sanitizeCIdentifier(cOpts.variableName)}_1x.png`); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo exportar el PNG 1x.'); }
  }
  async function doExport3x() {
    if (!result) return;
    try { await exportPng3x(result.processedImageData, `${sanitizeCIdentifier(cOpts.variableName)}_3x.png`); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo exportar el PNG 3x.'); }
  }
  function doExportC() {
    if (!result) return;
    const name = sanitizeCIdentifier(cOpts.variableName);
    try {
      const src = exportCSource(result.analysis, result.processedImageData.width, result.processedImageData.height, cOpts, config.hardwareMode);
      downloadText(src, `${name}.c`);
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  function doExportH() {
    if (!result) return;
    const name = sanitizeCIdentifier(cOpts.variableName);
    try {
      const src = exportHSource(result.analysis, result.processedImageData.width, result.processedImageData.height, cOpts, config.hardwareMode);
      downloadText(src, `${name}.h`);
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  async function copyC() {
    if (!result) return;
    try {
      const src = exportCSource(result.analysis, result.processedImageData.width, result.processedImageData.height, cOpts, config.hardwareMode);
      await navigator.clipboard.writeText(src);
      setError('');
      setNotice('Código C copiado al portapapeles.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo copiar el código C.'); }
  }

  const analysis: TileAnalysisResult | null = result?.analysis ?? null;
  const vramPct = analysis ? Math.min(100, (analysis.uniqueTiles / analysis.vramLimit) * 100) : 0;

  return <div className="pixel-converter">
    <header className="sprite-heading"><div><div className="eyebrow">RECURSOS · CONVERSOR</div><h1>Convertir a pixel</h1><p>Convierte imágenes a activos compatibles con Game Boy / GBC, GB Studio y GBDK-2020.</p></div>{busy && <span className="target-pill">PROCESANDO…</span>}</header>
    <div className="pxc-layout">
      <aside className="pxc-controls">
        <label className="sheet-upload pxc-upload" onDragOver={e=>{e.preventDefault(); e.currentTarget.classList.add('drag-over');}} onDragLeave={e=>e.currentTarget.classList.remove('drag-over')} onDrop={e=>{e.preventDefault(); e.currentTarget.classList.remove('drag-over'); void loadFile(e.dataTransfer.files?.[0]);}}><span>Cargar imagen</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { void loadFile(e.target.files?.[0]); e.currentTarget.value=''; }} /><small>PNG, JPEG o WebP · también puedes arrastrar un archivo aquí</small></label>
        <div className="pxc-group"><strong>Hardware & resolución</strong>
          <div className="pxc-row"><label><span>Modo</span><select value={config.hardwareMode} onChange={e=>update('hardwareMode', e.target.value as HardwareMode)}><option value="DMG">DMG</option><option value="GBC">GBC</option></select></label>
          <label><span>Resize</span><select value={config.resizeMode} onChange={e=>update('resizeMode', e.target.value as ResizeMode)}><option value="LETTERBOX">Letterbox</option><option value="CROP">Crop</option><option value="STRETCH">Stretch</option></select></label></div>
          {config.resizeMode==='LETTERBOX' && <label><span>Color letterbox</span><select value={config.letterboxColorIndex} onChange={e=>update('letterboxColorIndex', Number(e.target.value) as 0|1|2|3)}>{[0,1,2,3].map(i=><option key={i} value={i}>Índice {i}</option>)}</select></label>}
          <div className="pxc-row"><label><span>Ancho</span><input type="number" step="8" min="8" value={config.targetWidth} onChange={e=>setDim('targetWidth', +e.target.value)} /></label>
          <label><span>Alto</span><input type="number" step="8" min="8" value={config.targetHeight} onChange={e=>setDim('targetHeight', +e.target.value)} /></label></div>
          <div className="pxc-presets">{[['160x144','160','144'],['256x256','256','256'],['16x16','16','16'],['32x32','32','32']].map(([l,w,h])=><button key={l} type="button" onClick={()=>{setConfig(c=>({...c,targetWidth:+w,targetHeight:+h})); setCOpts(options=>({...options,spriteMode8x16:false}));}}>{l}</button>)}</div>
        </div>
        <div className="pxc-group"><strong>Preprocesamiento</strong>
          <label><span>Brillo {config.brightness} <button type="button" className="pxc-inline-reset" aria-label="Restablecer brillo" onClick={()=>update('brightness',0)}>↺</button></span><input type="range" min="-100" max="100" value={config.brightness} onChange={e=>update('brightness',+e.target.value)} /></label>
          <label><span>Contraste {config.contrast} <button type="button" className="pxc-inline-reset" aria-label="Restablecer contraste" onClick={()=>update('contrast',0)}>↺</button></span><input type="range" min="-100" max="100" value={config.contrast} onChange={e=>update('contrast',+e.target.value)} /></label>
          <label><span>Gamma {config.gamma.toFixed(2)} <button type="button" className="pxc-inline-reset" aria-label="Restablecer gamma" onClick={()=>update('gamma',1)}>↺</button></span><input type="range" min="0.1" max="3" step="0.05" value={config.gamma} onChange={e=>update('gamma',+e.target.value)} /></label>
        </div>
        <div className="pxc-group"><strong>Dithering</strong>
          <label><span>Algoritmo</span><select value={config.ditherAlgorithm} onChange={e=>update('ditherAlgorithm', e.target.value as DitherAlgorithm)}>{DITHER_OPTIONS.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
          <label><span>Intensidad {Math.round(config.ditherIntensity*100)}%</span><input type="range" min="0" max="1" step="0.01" value={config.ditherIntensity} onChange={e=>update('ditherIntensity',+e.target.value)} /></label>
        </div>
        <div className="pxc-group"><strong>Paleta</strong>
          {config.hardwareMode==='DMG' ? <>
            <label><span>Preset DMG</span><select onChange={e=>applyPreset(e.target.value)} defaultValue="GB Studio Default">{Object.keys(DMG_PRESETS).map(n=><option key={n} value={n}>{n}</option>)}</select></label>
            <div className="pxc-palette">{config.dmgPalette.map((c,i)=><span key={i} title={`Índice ${i}`} style={{background:`rgb(${c.r},${c.g},${c.b})`}} />)}</div>
          </> : <>
            <label><span>Máx. paletas GBC</span><input type="number" min="1" max="8" value={config.gbcMaxPalettes} onChange={e=>update('gbcMaxPalettes', Math.max(1,Math.min(8,+e.target.value||8)))} /></label>
            <div className="pxc-gbc-palettes">{(analysis?.generatedPalettes ?? []).map((p,pi)=><div key={pi} className="pxc-palette">{p.map((c,i)=><span key={i} style={{background:`rgb(${c.r},${c.g},${c.b})`}} />)}</div>)}</div>
          </>}
          <label><span>Fusión tiles (0-15)</span><input type="number" min="0" max="15" value={config.tileMergeThreshold} onChange={e=>update('tileMergeThreshold', Math.max(0,Math.min(15,+e.target.value||0)))} /></label>
        </div>
        <div className="pxc-group pxc-export-group"><strong>Exportar</strong>
          <div className="pxc-export-row"><button type="button" className="sprite-export-c" disabled={!result || busy} onClick={()=>void doExport1x()}>PNG 1x</button><button type="button" className="sprite-export-c" disabled={!result || busy} onClick={()=>void doExport3x()}>PNG 3x</button></div>
          <label><span>Nombre C</span><input value={cOpts.variableName} onChange={e=>setCOpts(o=>({...o,variableName:e.target.value}))} /></label>
          <div className="pxc-checks">
            <label><input type="checkbox" checked={cOpts.deduplicateTiles} onChange={e=>setCOpts(o=>({...o,deduplicateTiles:e.target.checked}))} />Deduplicar</label>
            <label><input type="checkbox" checked={cOpts.includeTileMap} onChange={e=>setCOpts(o=>({...o,includeTileMap:e.target.checked}))} />Mapa de tiles</label>
            <label><input type="checkbox" checked={cOpts.includePalettes} onChange={e=>setCOpts(o=>({...o,includePalettes:e.target.checked}))} />Paletas</label>
            <label title="El alto debe ser múltiplo de 16 px"><input type="checkbox" checked={cOpts.spriteMode8x16} disabled={!result || result.processedImageData.height % 16 !== 0} onChange={e=>setCOpts(o=>({...o,spriteMode8x16:e.target.checked}))} />Sprite 8x16</label>
          </div>
          <div className="pxc-export-row"><button type="button" className="add-element-button" disabled={!result || busy} onClick={doExportC}>Exportar .c</button><button type="button" className="sprite-export-c" disabled={!result || busy} onClick={doExportH}>Exportar .h</button><button type="button" className="sprite-export-c" disabled={!result || busy} onClick={()=>void copyC()}>Copiar C</button></div>
        </div>
        {error && <div className="sheet-message error">{error}</div>}
        {notice && <div className="sheet-message" role="status">{notice}</div>}
      </aside>
      <section className="pxc-viewer">
        <div className="pxc-viewer-bar">
          <label><input type="checkbox" checked={showGrid} onChange={e=>setShowGrid(e.target.checked)} /> Grilla 8x8</label>
          <div className="pxc-zoom">{([1,2,3,4] as const).map(z=><button key={z} type="button" className={zoom===z?'selected':''} onClick={()=>setZoom(z)}>{z}x</button>)}<button type="button" className={zoom==='fit'?'selected':''} onClick={()=>setZoom('fit')}>Fit</button></div>
          {result && <span className="pxc-time">{result.executionTimeMs.toFixed(1)} ms</span>}
        </div>
        <div className="pxc-canvas-row">
          <div><span className="eyebrow">ANTES · NORMALIZADA</span><div className="pxc-canvas-wrap">{result ? <canvas ref={beforeRef} /> : <div className="sheet-empty">{busy ? 'Procesando imagen…' : 'Carga una imagen.'}</div>}</div></div>
          <div><span className="eyebrow">DESPUÉS · PIXELADA</span><div className="pxc-canvas-wrap">{result ? <canvas ref={afterRef} /> : <div className="sheet-empty">{busy ? 'Procesando imagen…' : 'Resultado aquí.'}</div>}</div></div>
        </div>
        {analysis && <div className={`pxc-vram ${analysis.isOverflow ? 'overflow' : ''}`}>
          <div className="pxc-vram-head"><span>Unique Tiles: {analysis.uniqueTiles} / {analysis.vramLimit}</span><span>{analysis.totalTiles} tiles totales</span></div>
          <div className="pxc-vram-bar"><i style={{width:`${vramPct}%`}} /></div>
          {analysis.isOverflow && <div className="pxc-vram-warn">Límite de VRAM excedido por {analysis.overflowCount} tiles. Cambia a tramado Bayer 4x4, aumenta el contraste o incrementa el umbral de fusión de tiles.</div>}
        </div>}
      </section>
    </div>
  </div>;
}
