import { useEffect, useRef, useState } from 'react';
import { createSpriteSheetCanvas, downloadBlob, encodeAnimatedGif, type AnimationSprite } from './animationExport';

const GB_COLORS = ['#e8f2d0', '#a8c879', '#527b55', '#203c3a'];
const GBC_COLORS = ['#fff4cf', '#f1a34a', '#d84a58', '#343b78'];
const PALETTES = {
  gb: [
    { name: 'Verde clásico', colors: GB_COLORS },
    { name: 'Gris LCD', colors: ['#f4f4f0', '#b9b9b2', '#74746f', '#30302e'] },
    { name: 'Ámbar', colors: ['#fff0c2', '#e9b75d', '#a96b36', '#4b342d'] },
    { name: 'Azul acero', colors: ['#e1f1ed', '#9cbdbb', '#577e86', '#293e50'] },
    { name: 'Rosa antiguo', colors: ['#fce6dc', '#d9a8a2', '#9d626d', '#49394e'] },
    { name: 'Menta', colors: ['#e4f5db', '#a4d0a0', '#578b79', '#2b4e4b'] },
  ],
  gbc: [
    { name: 'Aventura', colors: GBC_COLORS },
    { name: 'Verde bosque', colors: ['#eff7c8', '#a7c957', '#52834a', '#263c3a'] },
    { name: 'Océano', colors: ['#e0fbfc', '#90e0ef', '#397b9b', '#25345c'] },
    { name: 'Atardecer', colors: ['#fff0d5', '#ffb563', '#ed6a5a', '#613659'] },
    { name: 'Lavanda', colors: ['#f5e9ff', '#c9a7eb', '#8164b5', '#39345e'] },
    { name: 'Dulce', colors: ['#fff0f3', '#f7a8b8', '#d85d87', '#703c70'] },
    { name: 'Tierra', colors: ['#f6edcf', '#d1a76b', '#91613c', '#443b35'] },
    { name: 'Neón', colors: ['#f7ffd1', '#b7ec63', '#46b59b', '#353577'] },
  ],
};
const STARTER = [
  '0000000000000000','0000000110000000','0000001111000000','0000011111100000',
  '0000111111110000','0001111111111000','0011101110111000','0011101110111000',
  '0011111111111000','0001111111110000','0000110111100000','0001111111110000',
  '0011011111101100','0110001111000110','1100001111000011','0000000000000000',
].join('').split('').map((pixel) => pixel === '1' ? 2 : 0);

type SpriteSize = { width: number; height: number };
type SpriteAsset = { id: string; className: string; name: string; width: number; height: number; pixels: number[]; colors: string[] };
type AnimationFrame = { key: string; spriteId: string };
type EditorSnapshot = { pixels: number[]; dimensions: SpriteSize };
const snapshot = (pixels: number[], dimensions: SpriteSize): EditorSnapshot => ({ pixels: [...pixels], dimensions: { ...dimensions } });

export default function SpriteEditor({ target, projectPath }: { target: 'gb' | 'gbc'; projectPath: string }) {
  const paletteOptions = PALETTES[target];
  const [colors, setColors] = useState(target === 'gbc' ? GBC_COLORS : GB_COLORS);
  const [selectedPalette, setSelectedPalette] = useState(target === 'gbc' ? 'Aventura' : 'Verde clásico');
  const [dimensions, setDimensions] = useState<SpriteSize>({ width: 16, height: 16 });
  const [pixels, setPixels] = useState<number[]>(STARTER);
  const [history, setHistory] = useState<EditorSnapshot[]>([]);
  const [redoHistory, setRedoHistory] = useState<EditorSnapshot[]>([]);
  const [color, setColor] = useState(3);
  const [tool, setTool] = useState<'pencil' | 'eraser' | 'fill'>('pencil');
  const [showGrid, setShowGrid] = useState(true);
  const [name, setName] = useState('Idle Frame 1');
  const [className, setClassName] = useState('Héroe');
  const storageKey = `gbfw-sprite-library:${projectPath}`;
  const [library, setLibrary] = useState<SpriteAsset[]>(() => {
    try { return JSON.parse(localStorage.getItem(storageKey) ?? '[]') as SpriteAsset[]; } catch { return []; }
  });
  const [animationFrames, setAnimationFrames] = useState<AnimationFrame[]>([]);
  const [selectedAnimationFrameKeys, setSelectedAnimationFrameKeys] = useState<Set<string>>(new Set());
  const [frameToAdd, setFrameToAdd] = useState('');
  const [animationFps, setAnimationFps] = useState(8);
  const [animationIndex, setAnimationIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [classFilter, setClassFilter] = useState('');
  const [editingAssetId, setEditingAssetId] = useState('');
  const [savedAssetId, setSavedAssetId] = useState('');
  const [animationExportMessage, setAnimationExportMessage] = useState('');
  const painting = useRef(false);
  const saveFeedbackTimer = useRef<number | null>(null);

  useEffect(() => { localStorage.setItem(storageKey, JSON.stringify(library)); }, [library, storageKey]);
  useEffect(() => {
    if (!isPlaying || animationFrames.length < 2) return;
    const timer = window.setInterval(() => setAnimationIndex((index) => (index + 1) % animationFrames.length), 1000 / animationFps);
    return () => window.clearInterval(timer);
  }, [isPlaying, animationFrames.length, animationFps]);

  const classGroups = library.reduce<Record<string, number>>((groups, asset) => {
    const group = asset.className?.trim() || 'Sin clase';
    groups[group] = (groups[group] ?? 0) + 1;
    return groups;
  }, {});
  const classNames = Object.keys(classGroups).sort((left, right) => left.localeCompare(right, 'es'));
  const visibleLibrary = classFilter ? library.filter((asset) => (asset.className?.trim() || 'Sin clase') === classFilter) : library;
  const editingAsset = editingAssetId ? library.find((asset) => asset.id === editingAssetId) : undefined;

  useEffect(() => {
    if (classFilter && !classNames.includes(classFilter)) setClassFilter('');
  }, [classFilter, classNames]);

  useEffect(() => {
    if (editingAssetId && !library.some((asset) => asset.id === editingAssetId)) {
      setEditingAssetId('');
      setSavedAssetId('');
    }
  }, [editingAssetId, library]);

  useEffect(() => () => {
    if (saveFeedbackTimer.current !== null) window.clearTimeout(saveFeedbackTimer.current);
  }, []);

  const activeAnimationSprite = library.find((asset) => asset.id === animationFrames[animationIndex % Math.max(animationFrames.length, 1)]?.spriteId);

  function clearSaveFeedback() {
    if (saveFeedbackTimer.current !== null) {
      window.clearTimeout(saveFeedbackTimer.current);
      saveFeedbackTimer.current = null;
    }
    setSavedAssetId('');
  }

  function addToLibrary() {
    const asset: SpriteAsset = { id: `${Date.now()}-${Math.random()}`, className: className.trim() || 'Sin clase', name: name.trim() || 'Sprite', width: dimensions.width, height: dimensions.height, pixels: [...pixels], colors: [...colors] };
    setLibrary((current) => [...current, asset]);
    setClassFilter(asset.className);
    setEditingAssetId(asset.id);
    clearSaveFeedback();
    setFrameToAdd(asset.id);
  }

  function saveAssetChanges() {
    if (!editingAssetId) return;
    const savedId = editingAssetId;
    const updated: SpriteAsset = { id: savedId, className: className.trim() || 'Sin clase', name: name.trim() || 'Sprite', width: dimensions.width, height: dimensions.height, pixels: [...pixels], colors: [...colors] };
    setLibrary((current) => current.map((asset) => asset.id === savedId ? updated : asset));
    setClassFilter(updated.className);
    setFrameToAdd(savedId);
    if (saveFeedbackTimer.current !== null) window.clearTimeout(saveFeedbackTimer.current);
    setSavedAssetId(savedId);
    saveFeedbackTimer.current = window.setTimeout(() => {
      setSavedAssetId('');
      saveFeedbackTimer.current = null;
    }, 1400);
  }

  function addAnimationFrame() {
    if (!frameToAdd) return;
    const frame = { key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, spriteId: frameToAdd };
    setAnimationFrames((frames) => [...frames, frame]);
    setSelectedAnimationFrameKeys((keys) => new Set([...keys, frame.key]));
    if (!animationFrames.length) setAnimationIndex(0);
  }

  function moveAnimationFrame(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= animationFrames.length) return;
    const next = [...animationFrames]; [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
    setAnimationFrames(next);
  }

  function removeAnimationFrame(index: number) {
    const removed = animationFrames[index];
    const next = animationFrames.filter((_, frameIndex) => frameIndex !== index);
    setAnimationFrames(next);
    setSelectedAnimationFrameKeys((keys) => { const selection = new Set(keys); if (removed) selection.delete(removed.key); return selection; });
    setAnimationIndex((current) => Math.min(current, Math.max(0, next.length - 1)));
  }

  function removeSpriteFromAnimation(spriteId: string) {
    const next = animationFrames.filter((frame) => frame.spriteId !== spriteId);
    const remainingKeys = new Set(next.map((frame) => frame.key));
    setAnimationFrames(next);
    setSelectedAnimationFrameKeys((keys) => new Set([...keys].filter((key) => remainingKeys.has(key))));
    setAnimationIndex((current) => Math.min(current, Math.max(0, next.length - 1)));
  }

  function getAnimationSprites(frames: AnimationFrame[]): AnimationSprite[] {
    return frames.map((frame) => library.find((asset) => asset.id === frame.spriteId)).filter((asset): asset is SpriteAsset => Boolean(asset));
  }

  function animationFilename(suffix: string): string {
    const base = (activeAnimationSprite?.className || 'animacion').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'animacion';
    return `${base}-${suffix}`;
  }

  async function exportSelectedSpriteSheet() {
    const selectedFrames = animationFrames.filter((frame) => selectedAnimationFrameKeys.has(frame.key));
    const sprites = getAnimationSprites(selectedFrames);
    if (!sprites.length) return;
    try {
      const canvas = createSpriteSheetCanvas(sprites);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('No se pudo generar el PNG del spritesheet.')), 'image/png'));
      downloadBlob(blob, `${animationFilename('spritesheet')}.png`);
      setAnimationExportMessage(`Spritesheet exportado con ${sprites.length} frames seleccionados.`);
    } catch (error) { setAnimationExportMessage(error instanceof Error ? error.message : 'No se pudo exportar el spritesheet.'); }
  }

  function exportAnimationGif() {
    const sprites = getAnimationSprites(animationFrames);
    if (!sprites.length) return;
    try {
      const gif = encodeAnimatedGif(sprites, animationFps);
      const gifBuffer = gif.buffer.slice(gif.byteOffset, gif.byteOffset + gif.byteLength) as ArrayBuffer;
      downloadBlob(new Blob([gifBuffer], { type: 'image/gif' }), `${animationFilename('animacion')}.gif`);
      setAnimationExportMessage(`GIF exportado con ${sprites.length} frames a ${animationFps} FPS.`);
    } catch (error) { setAnimationExportMessage(error instanceof Error ? error.message : 'No se pudo exportar el GIF.'); }
  }

  function loadAsset(asset: SpriteAsset) {
    setPixels([...asset.pixels]); setDimensions({ width: asset.width ?? 16, height: asset.height ?? 16 }); setColors([...asset.colors]); setName(asset.name); setClassName(asset.className); setHistory([]); setRedoHistory([]); setEditingAssetId(asset.id); clearSaveFeedback();
  }

  function resizeCanvas(size: SpriteSize) {
    setRedoHistory([]);
    setHistory((past) => [...past.slice(-29), snapshot(pixels, dimensions)]);
    setPixels(Array.from({ length: size.width * size.height }, (_, index) => {
      const x = index % size.width, y = Math.floor(index / size.width);
      return x < dimensions.width && y < dimensions.height ? pixels[y * dimensions.width + x] : 0;
    }));
    setDimensions(size);
  }

  function transform(kind: 'flip-x' | 'flip-y' | 'rotate' | 'shift-left' | 'shift-right' | 'shift-up' | 'shift-down') {
    setRedoHistory([]);
    const rotate = kind === 'rotate';
    const nextSize = rotate ? { width: dimensions.height, height: dimensions.width } : dimensions;
    const next = Array(nextSize.width * nextSize.height).fill(0) as number[];
    pixels.forEach((shade, index) => {
      const x = index % dimensions.width, y = Math.floor(index / dimensions.width);
      let nx = x, ny = y;
      if (kind === 'flip-x') nx = dimensions.width - 1 - x;
      if (kind === 'flip-y') ny = dimensions.height - 1 - y;
      if (rotate) { nx = dimensions.height - 1 - y; ny = x; }
      if (kind === 'shift-left') nx = (x + dimensions.width - 1) % dimensions.width;
      if (kind === 'shift-right') nx = (x + 1) % dimensions.width;
      if (kind === 'shift-up') ny = (y + dimensions.height - 1) % dimensions.height;
      if (kind === 'shift-down') ny = (y + 1) % dimensions.height;
      next[ny * nextSize.width + nx] = shade;
    });
    setHistory((past) => [...past.slice(-29), snapshot(pixels, dimensions)]); setPixels(next); setDimensions(nextSize);
  }

  function paint(index: number) {
    if (tool === 'fill') {
      const from = pixels[index], to = color;
      if (from === to) return;
      const next = [...pixels], pending = [index];
      while (pending.length) {
        const current = pending.pop()!;
        if (next[current] !== from) continue;
        next[current] = to;
        const x = current % dimensions.width, y = Math.floor(current / dimensions.width);
        if (x > 0) pending.push(current - 1); if (x < dimensions.width - 1) pending.push(current + 1);
        if (y > 0) pending.push(current - dimensions.width); if (y < dimensions.height - 1) pending.push(current + dimensions.width);
      }
      setHistory((past) => [...past.slice(-29), snapshot(pixels, dimensions)]); setRedoHistory([]); setPixels(next); return;
    }
    const value = tool === 'eraser' ? 0 : color;
    setPixels((current) => {
      if (current[index] === value) return current;
      setHistory((past) => [...past.slice(-29), snapshot(current, dimensions)]);
      setRedoHistory([]);
      const next = [...current]; next[index] = value; return next;
    });
  }

  function undo() {
    const previous = history.at(-1);
    if (!previous) return;
    setRedoHistory((future) => [...future, snapshot(pixels, dimensions)]);
    setPixels(previous.pixels); setDimensions(previous.dimensions); setHistory((past) => past.slice(0, -1));
  }

  function redo() {
    const next = redoHistory.at(-1);
    if (!next) return;
    setHistory((past) => [...past, snapshot(pixels, dimensions)]);
    setPixels(next.pixels); setDimensions(next.dimensions); setRedoHistory((future) => future.slice(0, -1));
  }

  function download() {
    const canvas = document.createElement('canvas'); canvas.width = dimensions.width; canvas.height = dimensions.height;
    const context = canvas.getContext('2d'); if (!context) return;
    pixels.forEach((shade, index) => { context.fillStyle = colors[shade]; context.fillRect(index % dimensions.width, Math.floor(index / dimensions.width), 1, 1); });
    const link = document.createElement('a'); link.download = `${name || 'sprite'}.png`; link.href = canvas.toDataURL('image/png'); link.click();
  }

  function downloadC() {
    const bytes: string[] = [];
    for (let tileY = 0; tileY < dimensions.height; tileY += 8) for (let tileX = 0; tileX < dimensions.width; tileX += 8) {
      for (let y = 0; y < 8; y++) {
        let low = 0, high = 0;
        for (let x = 0; x < 8; x++) { const shade = pixels[(tileY + y) * dimensions.width + tileX + x]; low |= (shade & 1) << (7 - x); high |= ((shade >> 1) & 1) << (7 - x); }
        bytes.push(`0x${high.toString(16).padStart(2, '0')}`, `0x${low.toString(16).padStart(2, '0')}`);
      }
    }
    const blob = new Blob([`// ${name || 'sprite'} · ${dimensions.width}x${dimensions.height} · Game Boy 2bpp\nconst unsigned char ${name.replace(/[^a-zA-Z0-9_]/g, '_') || 'sprite'}[] = {\n  ${bytes.join(', ')}\n};\n`], { type: 'text/plain' });
    const link = document.createElement('a'); link.download = `${name || 'sprite'}.c`; link.href = URL.createObjectURL(blob); link.click(); URL.revokeObjectURL(link.href);
  }

  return <div className="sprite-editor">
    <header className="sprite-heading"><div><div className="eyebrow">RECURSOS · PIXEL ART</div><h1>Editor de sprites</h1><p>Dibuja sprites de Game Boy con una paleta auténtica de 4 tonos.</p></div><span className="target-pill">{dimensions.width} × {dimensions.height} PX · 2 BPP</span></header>
    <div className="sprite-layout">
      <section className="sprite-canvas-panel">
        <div className="sprite-panel-heading"><div><span className="eyebrow">LIENZO</span><strong>Sprite · {dimensions.width} × {dimensions.height}</strong></div><div className="sprite-actions"><button type="button" title="Deshacer" disabled={!history.length} onClick={undo}>↶</button><button type="button" title="Rehacer" disabled={!redoHistory.length} onClick={redo}>↷</button><button type="button" title="Voltear horizontal" onClick={() => transform('flip-x')}>↔</button><button type="button" title="Voltear vertical" onClick={() => transform('flip-y')}>↕</button><button type="button" title="Rotar 90°" disabled={dimensions.width !== dimensions.height} onClick={() => transform('rotate')}>⟳</button><button type="button" title="Desplazar a la izquierda" onClick={() => transform('shift-left')}>←</button><button type="button" onClick={() => setShowGrid(!showGrid)}>{showGrid ? '▦' : '□'}</button><button type="button" onClick={() => { setHistory([...history, snapshot(pixels, dimensions)]); setRedoHistory([]); setPixels(Array(dimensions.width * dimensions.height).fill(0)); }}>Limpiar</button></div></div>
        {editingAsset && <div className="sprite-edit-status"><span>Editando <strong>{editingAsset.className} · {editingAsset.name}</strong></span><button type="button" className={`add-element-button ${savedAssetId === editingAssetId ? 'saved' : ''}`} onClick={saveAssetChanges}>{savedAssetId === editingAssetId ? '✓ Guardado' : 'Guardar cambios del sprite'}</button></div>}
        <label className="sprite-size-field"><span>Tamaño del lienzo</span><select value={`${dimensions.width}x${dimensions.height}`} onChange={(event) => { const [width, height] = event.target.value.split('x').map(Number); resizeCanvas({ width, height }); }}>{['8x8', '8x16', '16x16', '32x32'].map((size) => <option key={size} value={size}>{size.replace('x', ' × ')} px</option>)}</select></label>
        <div className="pixel-stage"><div className={`pixel-grid ${showGrid ? '' : 'grid-hidden'}`} style={{ gridTemplateColumns: `repeat(${dimensions.width}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${dimensions.height}, minmax(0, 1fr))`, aspectRatio: `${dimensions.width} / ${dimensions.height}` }} onPointerLeave={() => { painting.current = false; }}>
          {pixels.map((shade, index) => <button key={index} type="button" aria-label={`Píxel ${index % dimensions.width}, ${Math.floor(index / dimensions.width)}`} style={{ backgroundColor: colors[shade] }} onPointerDown={(event) => { event.preventDefault(); if (tool === 'fill') { paint(index); return; } painting.current = true; paint(index); }} onPointerEnter={() => { if (painting.current && tool !== 'fill') paint(index); }} onPointerUp={() => { painting.current = false; }} />)}
        </div></div>
        <div className="sprite-canvas-footer"><span>{dimensions.width} × {dimensions.height} píxeles</span><span>{pixels.filter((pixel) => pixel !== 0).length} píxeles activos</span></div>
      </section>
      <aside className="sprite-controls">
        <label className="design-field"><span>Clase / personaje</span><input value={className} onChange={(event) => setClassName(event.target.value)} placeholder="Ej. Héroe" /></label>
        <label className="design-field"><span>Nombre del sprite / frame</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ej. Idle Frame 1" /></label>
        <div className="sprite-control-group"><span className="eyebrow">HERRAMIENTAS</span><div className="sprite-tool-buttons"><button type="button" className={tool === 'pencil' ? 'selected' : ''} onClick={() => setTool('pencil')}>✎ <span>Lápiz</span></button><button type="button" className={tool === 'eraser' ? 'selected' : ''} onClick={() => setTool('eraser')}>▱ <span>Borrador</span></button><button type="button" className={tool === 'fill' ? 'selected' : ''} onClick={() => setTool('fill')}>▧ <span>Relleno</span></button></div><div className="sprite-transform-actions"><button type="button" onClick={() => transform('shift-up')}>↑</button><button type="button" onClick={() => transform('shift-down')}>↓</button><button type="button" onClick={() => transform('shift-left')}>←</button><button type="button" onClick={() => transform('shift-right')}>→</button></div></div>
        <div className="sprite-control-group"><span className="eyebrow">PALETAS {target === 'gbc' ? 'GAME BOY COLOR' : 'GAME BOY'}</span><select className="sprite-palette-select" aria-label="Seleccionar paleta" value={selectedPalette} onChange={(event) => { const option = paletteOptions.find((palette) => palette.name === event.target.value); if (option) { setSelectedPalette(option.name); setColors([...option.colors]); } }}><optgroup label="Paletas preestablecidas">{paletteOptions.map((palette) => <option key={palette.name} value={palette.name}>{palette.name}</option>)}</optgroup>{target === 'gbc' && <option value="Personalizada">Personalizada</option>}</select><div className="sprite-palette">{colors.map((shade, index) => <label key={index} aria-label={`Color ${index}`} className={`sprite-color-swatch ${color === index ? 'selected' : ''}`} style={{ backgroundColor: shade }}><input type="color" value={shade} disabled={target === 'gb'} title={target === 'gb' ? 'Elige una paleta monocromática preestablecida' : `Editar color ${index + 1}`} onChange={(event) => { const rgb = event.target.value.match(/[\da-f]{2}/gi)?.map((part) => Math.floor(parseInt(part, 16) / 8) * 8) ?? [0, 0, 0]; const next = [...colors]; next[index] = `#${rgb.map((part) => part.toString(16).padStart(2, '0')).join('')}`; setColors(next); setSelectedPalette('Personalizada'); }} /><button type="button" aria-label={`Seleccionar tono ${index}`} aria-pressed={color === index} onClick={() => { setColor(index); setTool('pencil'); }} /></label>)}</div><div className="palette-labels"><span>{target === 'gbc' ? 'RGB 15 bits · editable' : '4 tonos · preestablecidos'}</span><span>4 colores / sprite</span></div></div>
        <div className="sprite-control-group sprite-export"><span className="eyebrow">EXPORTAR</span><button type="button" className="add-element-button" onClick={download}>↓ Descargar PNG</button><button type="button" className="sprite-export-c" onClick={downloadC}>Exportar datos C · 2bpp</button><small>PNG a tamaño original · {target === 'gbc' ? 'color RGB555' : 'paleta monocromática'} · compatible con GBDK</small></div>
      </aside>
    </div>
    <section className="sprite-library"><div className="sprite-library-heading"><div><span className="eyebrow">RECURSOS DEL PROYECTO</span><h2>Biblioteca de sprites <small>{classFilter ? `${visibleLibrary.length} / ${library.length}` : library.length}</small></h2><p>Guarda cada dibujo como un sprite o frame asociado a una clase.</p></div><button type="button" className="add-element-button" onClick={addToLibrary}>＋ Añadir a biblioteca</button></div>
      <div className="sprite-library-body">
        <aside className="sprite-class-filter" aria-label="Filtrar sprites por clase">
          <span className="eyebrow">CLASES / PERSONAJES</span>
          <button type="button" className={classFilter === '' ? 'selected' : ''} onClick={() => setClassFilter('')}><strong>Todas las clases</strong><span>{library.length}</span></button>
          {classNames.map((group) => <button type="button" key={group} className={classFilter === group ? 'selected' : ''} onClick={() => setClassFilter(group)}><strong title={group}>{group}</strong><span>{classGroups[group]}</span></button>)}
          {classNames.length === 0 && <small className="sprite-class-filter-empty">Guarda sprites para crear grupos por clase.</small>}
        </aside>
        <div className="sprite-library-content">
          {library.length === 0 ? <div className="sprite-library-empty">Aún no hay sprites guardados. Define la clase y el nombre del frame, y añádelo a la biblioteca.</div> : visibleLibrary.length === 0 ? <div className="sprite-library-filter-empty">No hay sprites en la clase “{classFilter}”.</div> : <div className="sprite-library-grid">{visibleLibrary.map((asset) => { const width = asset.width ?? 16, height = asset.height ?? 16; return <article className={`sprite-asset-card ${editingAssetId === asset.id ? 'editing' : ''}`} key={asset.id}><button type="button" className="sprite-asset-preview" title={`Editar ${asset.className} · ${asset.name}`} onClick={() => loadAsset(asset)}><span style={{ gridTemplateColumns: `repeat(${width}, 1fr)`, gridTemplateRows: `repeat(${height}, 1fr)`, aspectRatio: `${width} / ${height}` }}>{asset.pixels.map((shade, index) => <i key={index} style={{ backgroundColor: asset.colors[shade] }} />)}</span></button><div className="sprite-asset-info"><strong>{asset.className}</strong><span>{width}×{height} · {asset.name}</span></div><button type="button" className="sprite-asset-delete" aria-label={`Eliminar ${asset.name}`} onClick={() => { setLibrary((current) => current.filter((item) => item.id !== asset.id)); removeSpriteFromAnimation(asset.id); if (editingAssetId === asset.id) { setEditingAssetId(''); clearSaveFeedback(); } }}>×</button></article>; })}</div>}
        </div>
      </div>
    </section>
    <section className="animation-panel">
      <header className="sprite-library-heading"><div><span className="eyebrow">PREVISUALIZACIÓN</span><h2>Visualizador de animaciones</h2><p>Elige sprites de la biblioteca para crear una secuencia de frames.</p></div><div className="animation-controls"><label>FPS <input type="range" min="1" max="24" value={animationFps} onChange={(event) => setAnimationFps(Number(event.target.value))} /><strong>{animationFps}</strong></label><button type="button" className="add-element-button" disabled={animationFrames.length === 0} onClick={() => setIsPlaying((playing) => !playing)}>{isPlaying ? 'Ⅱ Pausar' : '▶ Reproducir'}</button></div></header>
      <div className="animation-builder"><select aria-label="Elegir frame de la biblioteca" value={frameToAdd} onChange={(event) => setFrameToAdd(event.target.value)}><option value="">Selecciona un sprite…</option>{library.map((asset) => <option key={asset.id} value={asset.id}>{asset.className} · {asset.name}</option>)}</select><button type="button" className="sprite-export-c" disabled={!frameToAdd} onClick={addAnimationFrame}>＋ Agregar frame</button></div>
      <div className="animation-export-controls"><div><strong>Exportar animación</strong><small>Spritesheet: solo los frames marcados, en una fila. GIF: secuencia completa a {animationFps} FPS.</small></div><div className="animation-export-buttons"><button type="button" className="sprite-export-c" disabled={!animationFrames.length} onClick={() => setSelectedAnimationFrameKeys(new Set(animationFrames.map((frame) => frame.key)))}>Seleccionar todos</button><button type="button" className="sprite-export-c" disabled={!selectedAnimationFrameKeys.size} onClick={() => setSelectedAnimationFrameKeys(new Set())}>Limpiar selección</button><button type="button" className="sprite-export-c" disabled={!selectedAnimationFrameKeys.size} onClick={() => void exportSelectedSpriteSheet()}>↓ Spritesheet ({selectedAnimationFrameKeys.size})</button><button type="button" className="add-element-button" disabled={!animationFrames.length} onClick={exportAnimationGif}>↓ GIF animado</button></div></div>
      {animationExportMessage && <div className="animation-export-message" role="status">{animationExportMessage}</div>}
      <div className="animation-workspace"><div className="animation-preview"><div className="animation-stage">{activeAnimationSprite ? <span style={{ gridTemplateColumns: `repeat(${activeAnimationSprite.width}, 1fr)`, gridTemplateRows: `repeat(${activeAnimationSprite.height}, 1fr)`, aspectRatio: `${activeAnimationSprite.width} / ${activeAnimationSprite.height}` }}>{activeAnimationSprite.pixels.map((shade, index) => <i key={index} style={{ backgroundColor: activeAnimationSprite.colors[shade] }} />)}</span> : <small>{animationFrames.length ? 'No se encontró el frame seleccionado.' : 'Agrega frames para previsualizar la animación.'}</small>}</div><div className="animation-caption"><strong>{activeAnimationSprite ? `${activeAnimationSprite.className} · ${activeAnimationSprite.name}` : 'Sin animación'}</strong><span>{animationFrames.length ? `${(animationIndex % animationFrames.length) + 1} / ${animationFrames.length} frames` : '0 frames'}</span></div></div>
        <div className="animation-frame-list">{animationFrames.map((frame, index) => { const asset = library.find((item) => item.id === frame.spriteId); const selected = selectedAnimationFrameKeys.has(frame.key); return <div className={`animation-frame-row ${index === animationIndex ? 'current' : ''} ${selected ? 'export-selected' : ''}`} key={frame.key}><label className="animation-frame-export-check" title="Incluir en el spritesheet"><input type="checkbox" aria-label={`Seleccionar frame ${index + 1} para el spritesheet`} checked={selected} onChange={(event) => setSelectedAnimationFrameKeys((keys) => { const next = new Set(keys); if (event.target.checked) next.add(frame.key); else next.delete(frame.key); return next; })} /></label><button type="button" className="animation-frame-select" onClick={() => { setAnimationIndex(index); setIsPlaying(false); }}><span>{String(index + 1).padStart(2, '0')}</span><strong>{asset ? `${asset.className} · ${asset.name}` : 'Frame eliminado'}</strong></button><button type="button" aria-label="Mover frame hacia arriba" disabled={index === 0} onClick={() => moveAnimationFrame(index, -1)}>↑</button><button type="button" aria-label="Mover frame hacia abajo" disabled={index === animationFrames.length - 1} onClick={() => moveAnimationFrame(index, 1)}>↓</button><button type="button" aria-label="Quitar frame de la animación" onClick={() => removeAnimationFrame(index)}>×</button></div>; })}{animationFrames.length === 0 && <div className="animation-empty">Añade sprites guardados arriba para definir los frames y su orden.</div>}</div></div>
    </section>
  </div>;
}
