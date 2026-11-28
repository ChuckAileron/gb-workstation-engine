import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

const GB_PALETTE = ['#e8f2d0', '#a8c879', '#527b55', '#203c3a'];
const GBC_PALETTE = ['#fff4cf', '#f1a34a', '#d84a58', '#343b78'];
type SpriteAsset = { id: string; className: string; name: string; width: number; height: number; pixels: number[]; colors: string[] };
type SourceImage = { url: string; width: number; height: number; rgba: Uint8ClampedArray };
type ExtractedCell = { id: number; x: number; y: number; pixels: number[]; nonEmpty: boolean };
const EMPTY_CELLS: ExtractedCell[] = [];
const MAX_CELLS = 4096;
const NAME_PAGE_SIZE = 40;

export default function SpriteSheetExtractor({ target, projectPath }: { target: 'gb' | 'gbc'; projectPath: string }) {
  const colors = target === 'gbc' ? GBC_PALETTE : GB_PALETTE;
  const storageKey = `gbfw-sprite-library:${projectPath}`;
  const [library, setLibrary] = useState<SpriteAsset[]>(() => {
    try { return JSON.parse(localStorage.getItem(storageKey) ?? '[]') as SpriteAsset[]; } catch { return []; }
  });
  const [source, setSource] = useState<SourceImage | null>(null);
  const [extractMode, setExtractMode] = useState<'grid' | 'single'>('grid');
  const [cellWidth, setCellWidth] = useState(16);
  const [cellHeight, setCellHeight] = useState(16);
  const [gapX, setGapX] = useState(0);
  const [gapY, setGapY] = useState(0);
  const [gridOffsetX, setGridOffsetX] = useState(0);
  const [gridOffsetY, setGridOffsetY] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [defaultClass, setDefaultClass] = useState('Héroe');
  const [namePrefix, setNamePrefix] = useState('Frame');
  const [classes, setClasses] = useState<Record<number, string>>({});
  const [names, setNames] = useState<Record<number, string>>({});
  const [namePage, setNamePage] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const imageFrameRef = useRef<HTMLDivElement>(null);
  const gridDrag = useRef<{ pointerX: number; pointerY: number; startX: number; startY: number } | null>(null);

  const columns = source ? extractMode === 'single' ? Number(gridOffsetX + cellWidth <= source.width) : Math.floor(Math.max(0, source.width - gridOffsetX + gapX) / (cellWidth + gapX)) : 0;
  const rows = source ? extractMode === 'single' ? Number(gridOffsetY + cellHeight <= source.height) : Math.floor(Math.max(0, source.height - gridOffsetY + gapY) / (cellHeight + gapY)) : 0;
  const paletteRgb = useMemo(() => colors.map((hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]), [colors]);
  const cells = useMemo<ExtractedCell[]>(() => {
    if (!source || columns * rows > MAX_CELLS) return EMPTY_CELLS;
    const result: ExtractedCell[] = [];
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const pixels: number[] = []; let nonEmpty = false;
      for (let y = 0; y < cellHeight; y++) for (let x = 0; x < cellWidth; x++) {
        const sourceX = gridOffsetX + column * (cellWidth + (extractMode === 'grid' ? gapX : 0)) + x;
        const sourceY = gridOffsetY + row * (cellHeight + (extractMode === 'grid' ? gapY : 0)) + y;
        const offset = (sourceY * source.width + sourceX) * 4;
        const r = source.rgba[offset], g = source.rgba[offset + 1], b = source.rgba[offset + 2], alpha = source.rgba[offset + 3];
        if (alpha < 32) { pixels.push(0); continue; }
        nonEmpty = true;
        let best = 0, distance = Number.POSITIVE_INFINITY;
        paletteRgb.forEach(([pr, pg, pb], shade) => {
          const score = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
          if (score < distance) { distance = score; best = shade; }
        });
        pixels.push(best);
      }
      result.push({ id: row * columns + column, x: column, y: row, pixels, nonEmpty });
    }
    return result;
  }, [source, columns, rows, cellWidth, cellHeight, gapX, gapY, extractMode, gridOffsetX, gridOffsetY, paletteRgb]);
  const selectedCells = cells.filter((cell) => selected.has(cell.id));
  const pageCount = Math.max(1, Math.ceil(selectedCells.length / NAME_PAGE_SIZE));
  const visibleCells = selectedCells.slice(namePage * NAME_PAGE_SIZE, (namePage + 1) * NAME_PAGE_SIZE);

  useEffect(() => { localStorage.setItem(storageKey, JSON.stringify(library)); }, [library, storageKey]);
  useEffect(() => () => { if (source) URL.revokeObjectURL(source.url); }, [source]);
  useEffect(() => {
    setSelected(new Set(cells.length <= 512 ? cells.filter((cell) => cell.nonEmpty).map((cell) => cell.id) : []));
    setClasses({}); setNames({}); setNamePage(0);
  }, [source?.url, cellWidth, cellHeight, gapX, gapY, extractMode, columns, rows]);

  async function loadImage(file?: File) {
    if (!file) return;
    setMessage(''); setError(false);
    if (!file.type.startsWith('image/')) { setError(true); setMessage('Selecciona un archivo de imagen válido.'); return; }
    const url = URL.createObjectURL(file), image = new Image();
    image.onload = () => {
      if (image.naturalWidth > 4096 || image.naturalHeight > 4096) { URL.revokeObjectURL(url); setError(true); setMessage('La imagen supera el límite de 4096 × 4096 px.'); return; }
      const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) { URL.revokeObjectURL(url); setError(true); setMessage('No se pudo leer la imagen.'); return; }
      context.drawImage(image, 0, 0);
      setGridOffsetX(0); setGridOffsetY(0);
      setSource({ url, width: image.naturalWidth, height: image.naturalHeight, rgba: context.getImageData(0, 0, canvas.width, canvas.height).data });
      setMessage('');
    };
    image.onerror = () => { URL.revokeObjectURL(url); setError(true); setMessage('No se pudo abrir esa imagen.'); };
    image.src = url;
  }

  function toggleCell(id: number) {
    setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
    setNamePage(0);
  }

  function startGridDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!source) return;
    event.preventDefault();
    gridDrag.current = { pointerX: event.clientX, pointerY: event.clientY, startX: gridOffsetX, startY: gridOffsetY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveGrid(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = gridDrag.current, image = imageFrameRef.current?.querySelector('img');
    if (!drag || !source || !image) return;
    const bounds = image.getBoundingClientRect();
    const scaleX = source.width / bounds.width, scaleY = source.height / bounds.height;
    setGridOffsetX(Math.max(0, Math.min(source.width - cellWidth, Math.round(drag.startX + (event.clientX - drag.pointerX) * scaleX))));
    setGridOffsetY(Math.max(0, Math.min(source.height - cellHeight, Math.round(drag.startY + (event.clientY - drag.pointerY) * scaleY))));
  }

  function finishGridDrag() { gridDrag.current = null; setMessage(''); setError(false); }

  function saveSelected() {
    const chosen = cells.filter((cell) => selected.has(cell.id));
    if (!chosen.length) { setError(true); setMessage('Selecciona al menos una celda para guardar.'); return; }
    const created: SpriteAsset[] = chosen.map((cell) => ({
      id: `sheet-${Date.now()}-${cell.id}-${Math.random().toString(36).slice(2, 7)}`,
      className: (classes[cell.id] ?? defaultClass).trim() || 'Sin clase',
      name: (names[cell.id] ?? `${namePrefix} ${String(extractMode === 'single' ? library.length + 1 : cell.id + 1).padStart(2, '0')}`).trim() || `Sprite ${cell.id + 1}`,
       width: cellWidth, height: cellHeight, pixels: cell.pixels, colors: [...colors],
    }));
    setLibrary((current) => [...current, ...created]);
    setError(false); setMessage(`${created.length} sprite${created.length === 1 ? '' : 's'} añadido${created.length === 1 ? '' : 's'} a la biblioteca.`);
  }

  return <div className="sprite-editor sheet-extractor">
    <header className="sprite-heading"><div><div className="eyebrow">RECURSOS · IMPORTAR</div><h1>Extractor de sprite sheets</h1><p>Carga una imagen, marca las celdas que quieres extraer y guárdalas en la biblioteca del proyecto.</p></div><span className="target-pill">{target.toUpperCase()} · 4 COLORES</span></header>
    <section className="sheet-import-panel">
      <label className="sheet-upload"><span>Elegir imagen del dispositivo</span><input type="file" accept="image/*" onChange={(event) => { void loadImage(event.target.files?.[0]); event.currentTarget.value = ''; }} /><small>PNG, WebP, JPEG u otra imagen compatible</small></label>
      <div className="sheet-grid-options"><div className="sheet-cell-size"><label><span>Ancho de celda</span><select value={cellWidth} onChange={(event) => { const size = Number(event.target.value); setCellWidth(size); setGridOffsetX((offset) => Math.min(offset, Math.max(0, (source?.width ?? size) - size))); setMessage(''); setError(false); }}>{[8, 16, 32].map((size) => <option key={size} value={size}>{size} px</option>)}</select></label><label><span>Alto de celda</span><select value={cellHeight} onChange={(event) => { const size = Number(event.target.value); setCellHeight(size); setGridOffsetY((offset) => Math.min(offset, Math.max(0, (source?.height ?? size) - size))); setMessage(''); setError(false); }}>{[8, 16, 32].map((size) => <option key={size} value={size}>{size} px</option>)}</select></label><label><span>Separación X</span><input type="number" min="0" max="64" step="1" value={gapX} disabled={extractMode === 'single'} onChange={(event) => { setGapX(Math.max(0, Math.min(64, Number(event.target.value) || 0))); setMessage(''); setError(false); }} /></label><label><span>Separación Y</span><input type="number" min="0" max="64" step="1" value={gapY} disabled={extractMode === 'single'} onChange={(event) => { setGapY(Math.max(0, Math.min(64, Number(event.target.value) || 0))); setMessage(''); setError(false); }} /></label></div>
        <div className="sheet-grid-offset"><strong>Origen de grilla (px)</strong><label><span>X</span><input type="number" min="0" max={Math.max(0, (source?.width ?? 1) - cellWidth)} value={gridOffsetX} disabled={!source} onChange={(event) => setGridOffsetX(Math.max(0, Math.min(Math.max(0, (source?.width ?? 0) - cellWidth), Number(event.target.value) || 0)))} /></label><label><span>Y</span><input type="number" min="0" max={Math.max(0, (source?.height ?? 1) - cellHeight)} value={gridOffsetY} disabled={!source} onChange={(event) => setGridOffsetY(Math.max(0, Math.min(Math.max(0, (source?.height ?? 0) - cellHeight), Number(event.target.value) || 0)))} /></label><small>Arrastra el control ✥ sobre la imagen para alinear la grilla.</small></div>
      </div>
      <div className="sheet-naming-options"><div className="sheet-extract-mode"><strong>Modo de extracción</strong><button type="button" className={extractMode === 'grid' ? 'selected' : ''} aria-pressed={extractMode === 'grid'} onClick={() => { setExtractMode('grid'); setMessage(''); }}>Hoja completa</button><button type="button" className={extractMode === 'single' ? 'selected' : ''} aria-pressed={extractMode === 'single'} onClick={() => { setExtractMode('single'); setMessage(''); }}>Un solo sprite</button></div><label className="design-field"><span>Clase / personaje predeterminado</span><input value={defaultClass} onChange={(event) => setDefaultClass(event.target.value)} placeholder="Ej. Héroe" /></label><label className="design-field"><span>Prefijo para nombres</span><input value={namePrefix} onChange={(event) => setNamePrefix(event.target.value)} placeholder="Ej. Idle Frame" /></label></div>
    </section>
    {source && <section className="sheet-preview-panel"><div className="sheet-section-heading"><div><span className="eyebrow">VISTA DE LA HOJA</span><strong>{source.width} × {source.height} px · {extractMode === 'single' ? 'recuadro único' : `${columns} columnas × ${rows} filas · ${cells.length} celdas completas`}</strong></div><span>{selected.size} seleccionadas</span></div>{columns * rows > MAX_CELLS && <div className="sheet-message error">La cuadrícula tiene más de {MAX_CELLS} celdas. Aumenta el ancho o alto de celda para mostrarla.</div>}{extractMode === 'grid' && cells.length > 512 && selected.size === 0 && <div className="sheet-message">La hoja es grande: selecciona las celdas que necesitas. Puedes cambiar el tamaño de celda si los sprites abarcan varias celdas.</div>}<div className="sheet-image-frame" ref={imageFrameRef}><div className="sheet-image-content"><img src={source.url} alt="Hoja de sprites seleccionada" /><div className="sheet-cell-overlay" style={{ left: 0, top: 0, width: '100%', height: '100%' }}><button type="button" className="sheet-grid-origin" aria-label="Arrastrar origen de la grilla" title="Arrastra para reposicionar la grilla" style={{ left: `${gridOffsetX / source.width * 100}%`, top: `${gridOffsetY / source.height * 100}%` }} onPointerDown={startGridDrag} onPointerMove={moveGrid} onPointerUp={finishGridDrag} onPointerCancel={finishGridDrag}>✥</button>{cells.map((cell) => <button type="button" key={cell.id} className={selected.has(cell.id) ? 'selected' : ''} title={`Celda ${cell.id + 1}`} aria-pressed={selected.has(cell.id)} style={{ left: `${(gridOffsetX + cell.x * (cellWidth + (extractMode === 'grid' ? gapX : 0))) / source.width * 100}%`, top: `${(gridOffsetY + cell.y * (cellHeight + (extractMode === 'grid' ? gapY : 0))) / source.height * 100}%`, width: `${cellWidth / source.width * 100}%`, height: `${cellHeight / source.height * 100}%` }} onClick={() => toggleCell(cell.id)} />)}</div></div></div>
      <div className="sheet-selection-actions">{extractMode === 'grid' && <><button type="button" className="sprite-export-c" onClick={() => { setSelected(new Set(cells.map((cell) => cell.id))); setNamePage(0); }}>Seleccionar todas</button><button type="button" className="sprite-export-c" onClick={() => { setSelected(new Set()); setNamePage(0); }}>Limpiar selección</button></>}<button type="button" className="add-element-button" disabled={!selected.size} onClick={saveSelected}>＋ Guardar {selected.size} en la biblioteca</button></div>
    </section>}
    {source && selectedCells.length > 0 && <section className="sheet-naming-panel"><div className="sheet-section-heading"><div><span className="eyebrow">NOMBRES EN LA BIBLIOTECA</span><strong>Personaliza la clase y el nombre de cada sprite · {selectedCells.length} seleccionados</strong></div>{extractMode === 'grid' && <div className="sheet-pagination"><button type="button" disabled={namePage === 0} onClick={() => setNamePage((page) => Math.max(0, page - 1))}>←</button><span>{namePage + 1} / {pageCount}</span><button type="button" disabled={namePage >= pageCount - 1} onClick={() => setNamePage((page) => Math.min(pageCount - 1, page + 1))}>→</button></div>}</div><div className="sheet-sprite-grid">{visibleCells.map((cell) => <article className="sheet-sprite-card" key={cell.id}><div className="sheet-sprite-thumb" style={{ gridTemplateColumns: `repeat(${cellWidth}, 1fr)`, gridTemplateRows: `repeat(${cellHeight}, 1fr)`, aspectRatio: `${cellWidth} / ${cellHeight}` }}>{cell.pixels.map((shade, index) => <i key={index} style={{ backgroundColor: colors[shade] }} />)}</div><div className="sheet-sprite-fields"><label><span>Clase</span><input value={classes[cell.id] ?? defaultClass} onChange={(event) => setClasses((current) => ({ ...current, [cell.id]: event.target.value }))} /></label><label><span>Nombre</span><input value={names[cell.id] ?? `${namePrefix} ${String(extractMode === 'single' ? library.length + 1 : cell.id + 1).padStart(2, '0')}`} onChange={(event) => setNames((current) => ({ ...current, [cell.id]: event.target.value }))} /></label></div></article>)}</div></section>}
    {!source && <div className="sheet-empty">Selecciona una imagen de sprite sheet para empezar. Después podrás elegir el tamaño de celda y marcar los sprites que quieras extraer.</div>}
    {message && <div className={`sheet-message ${error ? 'error' : ''}`} role="status">{message}</div>}
    <section className="sheet-library-count"><span>Biblioteca actual</span><strong>{library.length} sprites guardados</strong></section>
  </div>;
}
