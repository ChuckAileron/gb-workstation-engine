import { useEffect, useRef, useState, type FormEvent } from 'react';
import SpriteEditor from './SpriteEditor';
import EmulatorPanel from './EmulatorPanel';
import SpriteSheetExtractor from './SpriteSheetExtractor';
import PixelConverter from './pixel-converter/PixelConverter';

type Target = 'gb' | 'gbc';
type Field = { key: string; label: string; type?: 'text' | 'number' | 'select' | 'textarea' | 'checkbox' | 'visual-style' | 'scene-actions' | 'level-map' | 'dialogue-tiles' | 'font-library' | 'font-select' | 'credits-list'; options?: string[]; defaultValue?: string | number | boolean; hint?: string };
type Tool = { id: string; title: string; category: string; icon: string; description: string; fields: Field[] };
type GameElement = { id: string; toolId: string; title: string; category: string; settings: Record<string, string | number | boolean> };
type SceneAction = { id: string; type: 'move' | 'animation' | 'dialogue'; characterId: string; startX: number; startY: number; x: number; y: number; animationName: string; duration: number; dialogueId: string; text: string };
type SpriteAsset = { id: string; className: string; name: string; width: number; height: number; pixels: number[]; colors: string[] };
type ImportedFont = { id: string; name: string; source: string; image: string; definition: string; tiles: string; mapping: Record<string, number> };
type FontCredit = { id: string; source: string; section: string; text: string };
type CharacterAnimation = { name: string; spriteIds: string[]; fps?: number };
type CharacterControls = { idleAnimation: string; idleDelayMs: number; moveAnimation: string; bindings: Record<string, string> };
type MovementAnimationRule = { animationName: string; input: string; returnAnimation: string; mode: string; speed: number; acceleration: number; gravity: number; weight: number; jump: number };

const movementInputs = ['Automático', 'D-pad', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →', 'A', 'B', 'A + B', 'Start', 'Select'];
const movementModes = ['Plataformas', 'Vista superior'];
const dialogueStyles = [
  { id: 'classic', label: 'Marco clásico', background: '#c8d7a2', border: '#273526', accent: '#526b3e' },
  { id: 'bubble', label: 'Bocadillo', background: '#e5eaf0', border: '#283443', accent: '#7187a0' },
  { id: 'parchment', label: 'Pergamino', background: '#dfc28d', border: '#543c25', accent: '#9b7041' },
  { id: 'modern', label: 'Marco tecnológico', background: '#243741', border: '#80d7c2', accent: '#397b78' },
];
const dialogueTileNames = ['Esq. sup. izq.', 'Borde superior', 'Esq. sup. der.', 'Borde izquierdo', 'Borde derecho', 'Esq. inf. izq.', 'Borde inferior', 'Esq. inf. der.'];
const dialoguePalettes = {
  gb: ['#e8f2d0', '#a8c879', '#527b55', '#203c3a'],
  gbc: ['#fff4cf', '#f1a34a', '#d84a58', '#343b78'],
};

function createDefaultDialogueFrameTiles(style: string): number[] {
  const presets: Record<string, { outer: number; inner: number; accent: number; thickness: number }> = {
    classic: { outer: 3, inner: 2, accent: 1, thickness: 2 }, bubble: { outer: 2, inner: 1, accent: 1, thickness: 1 },
    parchment: { outer: 3, inner: 2, accent: 1, thickness: 2 }, modern: { outer: 2, inner: 0, accent: 1, thickness: 1 },
  };
  const preset = presets[style] ?? presets.classic;
  const parts = ['top-left', 'top', 'top-right', 'left', 'right', 'bottom-left', 'bottom', 'bottom-right'];
  return parts.flatMap((part) => {
    const pixels = Array(64).fill(0) as number[];
    const top = part.includes('top'), bottom = part.includes('bottom'), left = part.endsWith('left'), right = part.endsWith('right');
    const horizontal = top || bottom, corner = part.includes('-');
    for (let offset = 0; offset < preset.thickness; offset++) {
      const shade = offset === 0 ? preset.outer : preset.inner;
      if (horizontal) for (let x = 0; x < 8; x++) {
        if (preset.thickness === 1 && corner && offset === 0 && ((left && x < 2) || (right && x > 5))) continue;
        pixels[(top ? offset : 7 - offset) * 8 + x] = shade;
      }
      if (part === 'left' || part === 'right') for (let y = 0; y < 8; y++) pixels[y * 8 + (part === 'left' ? offset : 7 - offset)] = shade;
      if (corner && left) for (let y = 0; y < 8; y++) pixels[y * 8 + offset] = shade;
      if (corner && right) for (let y = 0; y < 8; y++) pixels[y * 8 + 7 - offset] = shade;
    }
    if (corner) pixels[3 * 8 + 3] = preset.accent;
    else if (horizontal) { pixels[1 * 8 + 3] = preset.accent; pixels[1 * 8 + 4] = preset.accent; }
    else { pixels[3 * 8 + 1] = preset.accent; pixels[4 * 8 + 1] = preset.accent; }
    return pixels;
  });
}

function readSceneActions(value: unknown): SceneAction[] {
  try {
    const actions = JSON.parse(String(value ?? '[]')) as Partial<SceneAction>[];
    return Array.isArray(actions) ? actions.filter((action) => action && ['move', 'animation', 'dialogue'].includes(String(action.type))).map((action, index) => ({
      id: String(action.id ?? `scene-action-${index}`), type: action.type as SceneAction['type'], characterId: String(action.characterId ?? ''),
      startX: Number(action.startX ?? 16), startY: Number(action.startY ?? 80), x: Number(action.x ?? 80), y: Number(action.y ?? 80), animationName: String(action.animationName ?? ''), duration: Number(action.duration ?? 90), dialogueId: String(action.dialogueId ?? ''), text: String(action.text ?? ''),
    })) : [];
  } catch { return []; }
}

function readProjectFonts(elements: GameElement[]): ImportedFont[] {
  const creditScreen = elements.find((element) => element.toolId === 'credits');
  try { const fonts = JSON.parse(String(creditScreen?.settings.fonts ?? '[]')); return Array.isArray(fonts) ? fonts as ImportedFont[] : []; } catch { return []; }
}

function readCreditEntries(value: unknown): FontCredit[] {
  try {
    const entries = JSON.parse(String(value ?? '[]')) as Partial<FontCredit>[];
    return Array.isArray(entries) ? entries.filter((entry) => entry && typeof entry === 'object').map((entry, index) => ({
      id: String(entry.id ?? `credit-${index}`), source: String(entry.source ?? 'Juego'), section: String(entry.section ?? 'Crédito'), text: String(entry.text ?? ''),
    })) : [];
  } catch { return []; }
}

function SceneSequenceEditor({ actions, characters, dialogues, onChange }: { actions: SceneAction[]; characters: GameElement[]; dialogues: GameElement[]; onChange: (actions: SceneAction[]) => void }) {
  function addAction(type: SceneAction['type']) {
    const characterId = characters[0]?.id ?? '';
    const animations = readElementAnimations(characters.find((character) => character.id === characterId));
    onChange([...actions, { id: `scene-action-${Date.now()}`, type, characterId, startX: 16, startY: 80, x: 80, y: 80, animationName: animations[0]?.name ?? '', duration: 90, dialogueId: dialogues[0]?.id ?? '', text: '' }]);
  }

  function updateAction(index: number, patch: Partial<SceneAction>) {
    onChange(actions.map((action, actionIndex) => actionIndex === index ? { ...action, ...patch } : action));
  }

  function moveAction(index: number, direction: -1 | 1) {
    const next = [...actions];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  return <div className="scene-sequence-editor">
    <div className="scene-action-add-row"><button type="button" onClick={() => addAction('move')}>＋ Mover personaje</button><button type="button" onClick={() => addAction('animation')}>＋ Reproducir animación</button><button type="button" onClick={() => addAction('dialogue')}>＋ Mostrar diálogo</button></div>
    {actions.length === 0 ? <p className="scene-action-empty">Añade acciones para construir la secuencia que se ejecutará en el juego.</p> : <ol className="scene-action-list">{actions.map((action, index) => {
      const character = characters.find((item) => item.id === action.characterId) ?? characters[0];
      const animations = readElementAnimations(character);
      const dialogue = dialogues.find((item) => item.id === action.dialogueId);
      return <li className="scene-action-card" key={action.id}>
        <header><span className="scene-action-number">{String(index + 1).padStart(2, '0')}</span><strong>{action.type === 'move' ? 'Mover personaje' : action.type === 'animation' ? 'Reproducir animación' : 'Mostrar diálogo'}</strong><div className="scene-action-order"><button type="button" aria-label="Mover acción arriba" disabled={index === 0} onClick={() => moveAction(index, -1)}>↑</button><button type="button" aria-label="Mover acción abajo" disabled={index === actions.length - 1} onClick={() => moveAction(index, 1)}>↓</button><button type="button" aria-label="Eliminar acción" onClick={() => onChange(actions.filter((_, i) => i !== index))}>×</button></div></header>
        {action.type === 'dialogue' ? <><label className="scene-action-field"><span>Diseño y voz</span><select value={action.dialogueId} onChange={(event) => updateAction(index, { dialogueId: event.target.value })}><option value="">Selecciona un diseño de cuadro…</option>{dialogues.map((item) => <option key={item.id} value={item.id}>{String(item.settings.designName || item.title)} · {dialogueSpeakerName(item, characters)}</option>)}</select></label><label className="scene-action-field scene-dialogue-content"><span>Texto de esta acción</span><textarea rows={3} value={action.text} placeholder="Escribe el texto que se mostrará en este momento de la escena…" onChange={(event) => updateAction(index, { text: event.target.value })} /></label>{dialogue && <div className={`scene-dialogue-preview dialogue-preview-${String(dialogue.settings.visualStyle || 'classic')}`}><strong>{dialogueSpeakerName(dialogue, characters)}</strong><p>{action.text || 'Aquí aparecerá el texto de esta acción de la escena.'}</p><span>▼</span></div>}<label className="scene-action-field"><span>Personaje durante el texto</span><select value={action.characterId} onChange={(event) => { const selected = characters.find((item) => item.id === event.target.value); updateAction(index, { characterId: event.target.value, animationName: readElementAnimations(selected)[0]?.name ?? '' }); }}><option value="">Sin cambiar animación</option>{characters.map((item) => <option key={item.id} value={item.id}>{String(item.settings.name || item.title)}</option>)}</select></label>{action.characterId && <label className="scene-action-field"><span>Animación durante el texto</span><select value={action.animationName} onChange={(event) => updateAction(index, { animationName: event.target.value })}><option value="">Mantener animación actual</option>{animations.map((animation) => <option key={animation.name}>{animation.name}</option>)}</select></label>}</> : <>
          <label className="scene-action-field"><span>Personaje</span><select value={character?.id ?? ''} onChange={(event) => { const selected = characters.find((item) => item.id === event.target.value); updateAction(index, { characterId: event.target.value, animationName: readElementAnimations(selected)[0]?.name ?? '' }); }}><option value="">Selecciona un personaje…</option>{characters.map((item) => <option key={item.id} value={item.id}>{String(item.settings.name || item.title)}</option>)}</select></label>
          {action.type === 'move' && <><div className="scene-action-coordinates"><label className="scene-action-field"><span>Inicio X</span><input type="number" min="-256" max="255" value={action.startX} onChange={(event) => updateAction(index, { startX: Number(event.target.value) })} /></label><label className="scene-action-field"><span>Inicio Y</span><input type="number" min="-256" max="255" value={action.startY} onChange={(event) => updateAction(index, { startY: Number(event.target.value) })} /></label></div><div className="scene-action-coordinates"><label className="scene-action-field"><span>Destino X</span><input type="number" min="-256" max="255" value={action.x} onChange={(event) => updateAction(index, { x: Number(event.target.value) })} /></label><label className="scene-action-field"><span>Destino Y</span><input type="number" min="-256" max="255" value={action.y} onChange={(event) => updateAction(index, { y: Number(event.target.value) })} /></label></div><small className="scene-action-hint">Coordenadas en píxeles; un inicio negativo permite entrar desde fuera del borde de pantalla.</small></>}
          <label className="scene-action-field"><span>{action.type === 'move' ? 'Animación durante el movimiento' : 'Animación'}</span><select value={action.animationName} onChange={(event) => updateAction(index, { animationName: event.target.value })}><option value="">Usar animación actual</option>{animations.map((animation) => <option key={animation.name}>{animation.name}</option>)}</select></label>
          {action.type === 'animation' && <label className="scene-action-field"><span>Duración (frames)</span><input type="number" min="1" max="3600" value={action.duration} onChange={(event) => updateAction(index, { duration: Math.max(1, Number(event.target.value) || 1) })} /></label>}
        </>}
        {action.type === 'dialogue' && !dialogues.length && <small className="scene-action-hint">Crea primero un elemento en la herramienta Cuadro de texto.</small>}
      </li>;
    })}</ol>}
    <small className="scene-action-hint">Las acciones se ejecutan en orden. En el juego, cada diálogo espera el botón configurado antes de continuar.</small>
  </div>;
}

function readElementAnimations(element: GameElement | undefined): CharacterAnimation[] {
  try { return JSON.parse(String(element?.settings.animations ?? '[]')) as CharacterAnimation[]; } catch { return []; }
}

function dialogueSpeakerName(dialogue: GameElement, characters: GameElement[]): string {
  return resolveDialogueSpeaker(dialogue.settings.speaker, characters);
}

function resolveDialogueSpeaker(value: unknown, characters: GameElement[]): string {
  const speaker = String(value ?? 'narrator');
  if (!speaker || speaker === 'narrator' || speaker === 'Narrador') return 'Narrador';
  const character = characters.find((item) => item.id === speaker || String(item.settings.name || '') === speaker);
  return character ? String(character.settings.name || character.title) : speaker;
}

function dialogueSpeakerId(value: unknown, characters: GameElement[]): string {
  const speaker = String(value ?? 'narrator');
  if (!speaker || speaker === 'narrator' || speaker === 'Narrador') return 'narrator';
  return characters.find((item) => item.id === speaker || String(item.settings.name || '') === speaker)?.id ?? 'narrator';
}

function LevelMapEditor({ value, size, onChange }: { value: unknown; size: string; onChange: (value: string) => void }) {
  const columns = Number.parseInt(size, 10) || 20;
  const rows = 18;
  let map: number[] = [];
  try { const parsed = JSON.parse(String(value ?? '[]')); if (Array.isArray(parsed)) map = parsed; } catch { /* use an empty map */ }
  const cells = Array.from({ length: columns * rows }, (_, index) => Number(map[index]) || 0);
  const [brush, setBrush] = useState(1);
  const brushes = [{ value: 0, label: 'Vacío' }, { value: 1, label: 'Suelo' }, { value: 2, label: 'Plataforma' }, { value: 3, label: 'Pared' }];
  return <div className="level-map-editor">
    <div className="level-map-brushes" role="group" aria-label="Tipo de tile">{brushes.map((item) => <button key={item.value} type="button" className={brush === item.value ? 'selected' : ''} aria-pressed={brush === item.value} onClick={() => setBrush(item.value)}><i className={`level-tile tile-${item.value}`} />{item.label}</button>)}</div>
    <div className="level-map-canvas-wrap"><div className="level-map-canvas" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, aspectRatio: `${columns} / ${rows}` }} role="grid" aria-label={`Mapa de nivel de ${columns} por ${rows} tiles`}>{cells.map((tile, index) => <button key={index} type="button" role="gridcell" aria-label={`Tile ${index % columns + 1}, ${Math.floor(index / columns) + 1}: ${brushes[tile]?.label ?? 'Vacío'}`} className={`level-map-cell tile-${tile}`} onClick={() => { cells[index] = brush; onChange(JSON.stringify(cells)); }} />)}</div></div>
    <small>Pinta el mapa con el tile seleccionado. El nivel se guarda separado de las secuencias de escena.</small>
  </div>;
}

function readDialogueFramePixels(value: unknown, style: string): number[] {
  try {
    const parsed = JSON.parse(String(value ?? '[]')) as number[];
    const flat = Array.isArray(parsed) ? parsed.flat().map((shade) => Math.max(0, Math.min(3, Number(shade) || 0))) : [];
    if (flat.length === 512) return flat;
  } catch { /* display the style preset until the user edits a tile */ }
  return createDefaultDialogueFrameTiles(style);
}

function DialogueFrameCanvas({ pixels, colors, speaker, advance, className = '' }: { pixels: number[]; colors: string[]; speaker: string; advance: string; className?: string }) {
  const previewRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = previewRef.current, context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    context.imageSmoothingEnabled = false;
    context.fillStyle = colors[0]; context.fillRect(0, 0, 160, 48);
    const borderTiles = new Map<number, number>();
    for (let x = 0; x < 20; x++) { borderTiles.set(x, x === 0 ? 0 : x === 19 ? 2 : 1); borderTiles.set(100 + x, x === 0 ? 5 : x === 19 ? 7 : 6); }
    for (let y = 1; y <= 4; y++) { borderTiles.set(y * 20, 3); borderTiles.set(y * 20 + 19, 4); }
    for (const [position, tile] of borderTiles) for (let py = 0; py < 8; py++) for (let px = 0; px < 8; px++) {
      context.fillStyle = colors[pixels[tile * 64 + py * 8 + px]];
      context.fillRect((position % 20) * 8 + px, Math.floor(position / 20) * 8 + py, 1, 1);
    }
    context.fillStyle = colors[3]; context.font = '6px monospace'; context.textBaseline = 'top';
    context.fillText(speaker.toUpperCase().slice(0, 18), 8, 9, 144);
    context.fillText('HOLA, SOY TU', 8, 17, 120);
    context.fillText('PERSONAJE.', 8, 25, 120);
    const prompt = `[${advance.toUpperCase()}]`;
    context.fillText(prompt, 160 - prompt.length * 6 - 8, 33, 48);
  }, [pixels, colors, speaker, advance]);
  return <canvas ref={previewRef} className={className} width={160} height={48} aria-label="Vista previa del cuadro con texto de ejemplo" />;
}

function DialogueTileEditor({ value, style, designName, speaker, advance, target, onChange, onStyleChange, onDesignNameChange, onNewDesign }: { value: unknown; style: string; designName: string; speaker: string; advance: string; target: Target; onChange: (value: string) => void; onStyleChange: (style: string) => void; onDesignNameChange: (name: string) => void; onNewDesign: () => void }) {
  const colors = dialoguePalettes[target];
  const pixels = readDialogueFramePixels(value, style);
  const [selectedTile, setSelectedTile] = useState(0);
  const [shade, setShade] = useState(3);
  const painting = useRef(false);

  function changePixel(index: number, color: number) {
    const next = [...pixels]; next[selectedTile * 64 + index] = color; onChange(JSON.stringify(next));
  }

  return <div className="dialogue-tile-editor">
    <div className="dialogue-design-gallery"><div className="dialogue-design-gallery-heading"><div><strong>Diseños de cuadro</strong><small>Selecciona un preset como base o crea uno propio.</small></div><button type="button" onClick={onNewDesign}>＋ Nuevo diseño</button></div><div className="dialogue-design-gallery-options">{dialogueStyles.map((preset) => <button key={preset.id} type="button" className={style === preset.id ? 'selected' : ''} aria-pressed={style === preset.id} onClick={() => { onStyleChange(preset.id); onDesignNameChange(preset.label); onChange(JSON.stringify(createDefaultDialogueFrameTiles(preset.id))); }}><DialogueFrameCanvas pixels={createDefaultDialogueFrameTiles(preset.id)} colors={dialoguePalettes[target]} speaker="HÉROE" advance="A" /><strong>{preset.label}</strong></button>)}</div></div>
    <div className="dialogue-tile-editor-layout">
      <div className="dialogue-tile-workbench">
        <div className="dialogue-tile-picker">{dialogueTileNames.map((tileName, tileIndex) => <button key={tileName} type="button" className={selectedTile === tileIndex ? 'selected' : ''} onClick={() => setSelectedTile(tileIndex)} aria-label={`Editar tile ${tileName}`}><span className="dialogue-tile-thumbnail">{pixels.slice(tileIndex * 64, tileIndex * 64 + 64).map((colorIndex, pixelIndex) => <i key={pixelIndex} style={{ backgroundColor: colors[colorIndex] }} />)}</span><small>{tileName}</small></button>)}</div>
        <div className="dialogue-pixel-editor-heading"><strong>{dialogueTileNames[selectedTile]} · {designName || 'Diseño personalizado'}</strong><button type="button" onClick={() => onChange(JSON.stringify(createDefaultDialogueFrameTiles(style)))}>Restaurar preset</button></div>
        <div className="dialogue-pixel-grid" onPointerUp={() => { painting.current = false; }} onPointerLeave={() => { painting.current = false; }}>{pixels.slice(selectedTile * 64, selectedTile * 64 + 64).map((colorIndex, index) => <button key={index} type="button" aria-label={`Píxel ${index % 8 + 1}, ${Math.floor(index / 8) + 1}`} style={{ backgroundColor: colors[colorIndex] }} onPointerDown={(event) => { event.preventDefault(); painting.current = true; changePixel(index, shade); }} onPointerEnter={() => { if (painting.current) changePixel(index, shade); }} />)}</div>
        <div className="dialogue-tile-palette"><div className="dialogue-color-swatches">{colors.map((color, colorIndex) => <button key={color} type="button" className={shade === colorIndex ? 'selected' : ''} style={{ backgroundColor: color }} aria-label={`Color ${colorIndex}`} onClick={() => setShade(colorIndex)} />)}</div><button type="button" className={shade === 0 ? 'selected' : ''} onClick={() => setShade(0)}>Borrador</button></div>
      </div>
      <div className="dialogue-live-preview"><div className="dialogue-live-preview-heading"><strong>Vista previa en vivo</strong><small>Texto de ejemplo · {speaker} · [{advance}]</small></div><div className="dialogue-live-preview-stage"><DialogueFrameCanvas pixels={pixels} colors={colors} speaker={speaker} advance={advance} /></div></div>
    </div>
    <small className="dialogue-tile-editor-hint">Edita las ocho piezas del marco en tiles de 8×8 píxeles. La vista previa usa el conjunto completo.</small>
  </div>;
}

function FontZipImporter({ projectPath, fonts, onImported }: { projectPath: string; fonts: ImportedFont[]; onImported: (result: { packageName: string; fonts: ImportedFont[]; credits: FontCredit[]; readmeName: string }) => Promise<void> }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState(false);

  async function importFile(file?: File) {
    if (!file) return;
    setBusy(true); setFeedback('Leyendo fuentes y README…'); setError(false);
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      const result = await window.gbfwStudio.importFontZip({ projectPath, fileName: file.name, data });
      await onImported(result);
      setFeedback(`Importadas ${result.fonts.length} fuente(s)${result.credits.length ? ` y ${result.credits.length} crédito(s)` : ''} desde ${result.packageName}.`);
    } catch (cause) {
      setError(true); setFeedback(cause instanceof Error ? cause.message : 'No se pudo importar el ZIP de fuentes.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return <div className="font-zip-importer">
    <div className="font-zip-toolbar"><button type="button" className="sprite-export-c" disabled={busy} onClick={() => inputRef.current?.click()}>{busy ? 'Importando…' : '↑ Importar ZIP de fuentes'}</button><small>ZIP con PNG 128×112 y JSON opcional en formato GB Studio.</small><input ref={inputRef} type="file" accept=".zip,application/zip" hidden onChange={(event) => void importFile(event.target.files?.[0])} /></div>
    {fonts.length > 0 ? <div className="font-zip-library">{fonts.map((font) => <div key={font.id}><strong>{font.name}</strong><small>{font.source} · {font.mapping && Object.keys(font.mapping).length ? `${Object.keys(font.mapping).length} mappings` : 'ASCII'}</small></div>)}</div> : <p className="font-zip-empty">Todavía no hay fuentes importadas. La fuente incluida permanece disponible.</p>}
    {feedback && <small className={`font-zip-feedback ${error ? 'error' : ''}`} role="status">{feedback}</small>}
  </div>;
}

function CreditsEditor({ value, onChange }: { value: unknown; onChange: (credits: FontCredit[]) => void }) {
  const entries = readCreditEntries(value);
  function update(index: number, patch: Partial<FontCredit>) { onChange(entries.map((entry, entryIndex) => entryIndex === index ? { ...entry, ...patch } : entry)); }
  function move(index: number, direction: -1 | 1) {
    const next = [...entries], target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]]; onChange(next);
  }
  return <div className="credits-editor">
    <div className="credits-editor-toolbar"><small>Los créditos extraídos del README aparecen aquí; puedes editarlos y añadir otros.</small><button type="button" className="sprite-export-c" onClick={() => onChange([...entries, { id: `credit-${Date.now()}`, source: 'Juego', section: 'Crédito', text: '' }])}>＋ Añadir crédito</button></div>
    {entries.length ? <ol className="credits-entry-list">{entries.map((entry, index) => <li key={entry.id} className="credits-entry"><header><span>{String(index + 1).padStart(2, '0')}</span><strong>{entry.source}{entry.section ? ` · ${entry.section}` : ''}</strong><div><button type="button" aria-label="Mover crédito arriba" disabled={index === 0} onClick={() => move(index, -1)}>↑</button><button type="button" aria-label="Mover crédito abajo" disabled={index === entries.length - 1} onClick={() => move(index, 1)}>↓</button><button type="button" aria-label="Eliminar crédito" onClick={() => onChange(entries.filter((_, entryIndex) => entryIndex !== index))}>×</button></div></header><label><span>Fuente / autor</span><input value={entry.source} onChange={(event) => update(index, { source: event.target.value })} /></label><label><span>Atribución</span><textarea rows={2} value={entry.text} onChange={(event) => update(index, { text: event.target.value })} /></label></li>)}</ol> : <div className="credits-empty">No hay créditos todavía. Importa un ZIP con README o agrega una atribución manualmente.</div>}
  </div>;
}

function defaultMovementRule(animationName: string, returnAnimation: string): MovementAnimationRule {
  return { animationName, input: 'Automático', returnAnimation, mode: 'Plataformas', speed: 2, acceleration: 0.5, gravity: 0.35, weight: 1, jump: 4 };
}

function legacyMovementRules(element: GameElement, animations: CharacterAnimation[]): MovementAnimationRule[] {
  const fallback = animations.find((animation) => /idle|reposo/i.test(animation.name))?.name ?? animations[0]?.name ?? '';
  const selectedName = String(element.settings.animationName ?? '');
  return animations.map((animation) => {
    const base = defaultMovementRule(animation.name, fallback);
    if (selectedName && selectedName !== animation.name) return base;
    return {
      ...base,
      input: String(element.settings.input ?? base.input),
      mode: String(element.settings.mode ?? base.mode),
      speed: Number(element.settings.speed ?? base.speed),
      acceleration: Number(element.settings.acceleration ?? base.acceleration),
      gravity: Number(element.settings.gravity ?? base.gravity),
      weight: Number(element.settings.weight ?? base.weight),
      jump: Number(element.settings.jump ?? base.jump),
    };
  });
}

function readMovementRules(value: unknown): MovementAnimationRule[] {
  try {
    const parsed = JSON.parse(String(value ?? '[]')) as Partial<MovementAnimationRule>[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((rule) => rule && String(rule.animationName ?? '')).map((rule) => ({
      animationName: String(rule.animationName),
      input: String(rule.input ?? 'Automático'),
      returnAnimation: String(rule.returnAnimation ?? ''),
      mode: String(rule.mode ?? 'Plataformas'),
      speed: Number(rule.speed ?? 2),
      acceleration: Number(rule.acceleration ?? 0.5),
      gravity: Number(rule.gravity ?? 0.35),
      weight: Number(rule.weight ?? 1),
      jump: Number(rule.jump ?? 4),
    }));
  } catch { return []; }
}

const tools: Tool[] = [
  { id: 'character', title: 'Personaje', category: 'Juego', icon: '◉', description: 'Define al protagonista y sus características dentro del mundo.', fields: [
    { key: 'name', label: 'Nombre', defaultValue: 'Héroe' },
    { key: 'width', label: 'Ancho (px)', type: 'number', defaultValue: 16 }, { key: 'height', label: 'Alto (px)', type: 'number', defaultValue: 16 },
    { key: 'startPosition', label: 'Posición inicial', defaultValue: 'Centro de la escena' }, { key: 'health', label: 'Puntos de vida', type: 'number', defaultValue: 3 },
  ] },
  { id: 'movement', title: 'Físicas de movimiento', category: 'Juego', icon: '↗', description: 'Ajusta cómo se mueve y salta cada animación del personaje.', fields: [
    { key: 'name', label: 'Nombre de las físicas', defaultValue: 'Físicas principales' }, { key: 'characterId', label: 'Personaje', type: 'select' },
  ] },
  { id: 'action', title: 'Elemento de acción / uso', category: 'Juego', icon: '✦', description: 'Coloca objetos con los que el personaje puede interactuar.', fields: [
    { key: 'name', label: 'Nombre del elemento', defaultValue: 'Objeto interactivo' }, { key: 'interaction', label: 'Acción', type: 'select', options: ['Usar', 'Recoger', 'Activar', 'Hablar'] },
    { key: 'button', label: 'Botón de interacción', type: 'select', options: ['A', 'B', 'Arriba'] }, { key: 'range', label: 'Distancia de uso (px)', type: 'number', defaultValue: 12 },
    { key: 'effect', label: 'Descripción del efecto', type: 'textarea', defaultValue: 'Describe qué ocurre al interactuar…' },
  ] },
  { id: 'enemy', title: 'Enemigo', category: 'Juego', icon: '♟', description: 'Crea un enemigo y define sus atributos básicos.', fields: [
    { key: 'name', label: 'Nombre', defaultValue: 'Enemigo' }, { key: 'sprite', label: 'Sprite', defaultValue: 'Seleccionar recurso…' },
    { key: 'health', label: 'Puntos de vida', type: 'number', defaultValue: 2 }, { key: 'damage', label: 'Daño', type: 'number', defaultValue: 1 },
    { key: 'speed', label: 'Velocidad', type: 'number', defaultValue: 1 }, { key: 'behavior', label: 'Comportamiento', type: 'select', options: ['Patrullar', 'Perseguir', 'Estático', 'Personalizado'] },
  ] },
  { id: 'ai', title: 'Comportamiento (IA)', category: 'Juego', icon: '⌘', description: 'Configura estados y reglas sencillas para la IA del enemigo.', fields: [
    { key: 'name', label: 'Nombre del comportamiento', defaultValue: 'IA básica' }, { key: 'enemy', label: 'Enemigo asociado', defaultValue: 'Seleccionar enemigo…' },
    { key: 'initialState', label: 'Estado inicial', type: 'select', options: ['Patrullando', 'Esperando', 'Persiguiendo'] },
    { key: 'detection', label: 'Distancia de detección (px)', type: 'number', defaultValue: 48 }, { key: 'onDetect', label: 'Al detectar al jugador', type: 'select', options: ['Perseguir', 'Atacar', 'Alertar'] },
    { key: 'onLost', label: 'Al perder al jugador', type: 'select', options: ['Volver a patrullar', 'Esperar', 'Buscar'] },
  ] },
  { id: 'level', title: 'Nivel', category: 'Niveles', icon: '▦', description: 'Crea un mapa jugable de forma independiente a las escenas y sus secuencias.', fields: [
    { key: 'name', label: 'Nombre del nivel', defaultValue: 'Nivel 1' }, { key: 'size', label: 'Tamaño del mapa', type: 'select', options: ['20 × 18 tiles', '30 × 18 tiles', '40 × 18 tiles'] },
    { key: 'mapData', label: 'Mapa de tiles', type: 'level-map', defaultValue: '[]' }, { key: 'tileset', label: 'Tileset', defaultValue: 'Seleccionar recurso…' },
    { key: 'camera', label: 'Cámara', type: 'select', options: ['Fija', 'Seguir al personaje'] },
  ] },
  { id: 'scene', title: 'Escena', category: 'Pantallas', icon: '▦', description: 'Crea una secuencia visual de movimientos, animaciones y diálogos dentro de un nivel.', fields: [
    { key: 'name', label: 'Nombre de la escena', defaultValue: 'Escena de introducción' },
    { key: 'levelId', label: 'Nivel donde ocurre', type: 'select' }, { key: 'clearActorsAtStart', label: 'Ocultar actores hasta que la escena los active', type: 'checkbox', defaultValue: true },
    { key: 'actions', label: 'Secuencia de acciones', type: 'scene-actions', defaultValue: '[]' },
  ] },
  { id: 'dialogue', title: 'Cuadro de texto', category: 'Pantallas', icon: '▤', description: 'Añade diálogos y mensajes que aparecen durante el juego.', fields: [
    { key: 'designName', label: 'Nombre del diseño', defaultValue: 'Marco clásico' }, { key: 'speaker', label: 'Quién está hablando', type: 'select', defaultValue: 'narrator' },
    { key: 'visualStyle', label: 'Diseño del cuadro de texto', type: 'visual-style', defaultValue: 'classic' }, { key: 'frameTiles', label: 'Tiles del marco', type: 'dialogue-tiles', defaultValue: '[]' },
    { key: 'advance', label: 'Avanzar con', type: 'select', options: ['A', 'B', 'Start'] },
  ] },
  { id: 'title', title: 'Pantalla de inicio', category: 'Pantallas', icon: '▣', description: 'Diseña la portada y la entrada al juego.', fields: [
    { key: 'name', label: 'Nombre', defaultValue: 'Pantalla de inicio' }, { key: 'title', label: 'Título del juego', defaultValue: 'Mi aventura' },
    { key: 'prompt', label: 'Texto de acción', defaultValue: 'Pulsa START para comenzar' }, { key: 'startButton', label: 'Botón para comenzar', type: 'select', options: ['START'] },
    { key: 'nextScene', label: 'Escena inicial', defaultValue: 'Seleccionar escena…' },
  ] },
  { id: 'pause', title: 'Pantalla de pausa', category: 'Pantallas', icon: 'Ⅱ', description: 'Configura la pausa del juego asociada al botón START.', fields: [
    { key: 'name', label: 'Nombre', defaultValue: 'Menú de pausa' }, { key: 'title', label: 'Título', defaultValue: 'PAUSA' },
    { key: 'toggleButton', label: 'Botón para pausar / continuar', type: 'select', options: ['START'] }, { key: 'options', label: 'Opciones', defaultValue: 'Continuar, Salir al inicio' },
  ] },
  { id: 'selection', title: 'Pantalla de selección', category: 'Pantallas', icon: '▤', description: 'Crea una selección de personaje, nivel u opciones asociada a SELECT.', fields: [
    { key: 'name', label: 'Nombre', defaultValue: 'Selección de personaje' }, { key: 'title', label: 'Título', defaultValue: 'ELIGE TU PERSONAJE' },
    { key: 'items', label: 'Elementos disponibles', defaultValue: 'Personaje 1, Personaje 2' }, { key: 'openButton', label: 'Botón para abrir selección', type: 'select', options: ['SELECT'] },
    { key: 'confirmButton', label: 'Botón para confirmar', type: 'select', options: ['A'] },
  ] },
  { id: 'hud', title: 'HUD', category: 'Pantallas', icon: '▱', description: 'Define la información de juego visible durante la partida.', fields: [
    { key: 'name', label: 'Nombre del HUD', defaultValue: 'HUD principal' }, { key: 'health', label: 'Mostrar vida', type: 'checkbox', defaultValue: true },
    { key: 'lives', label: 'Mostrar vidas', type: 'checkbox', defaultValue: true }, { key: 'score', label: 'Mostrar puntuación', type: 'checkbox', defaultValue: true },
    { key: 'position', label: 'Ubicación', type: 'select', options: ['Parte superior', 'Parte inferior'] },
  ] },
  { id: 'credits', title: 'Pantalla de créditos', category: 'Pantallas', icon: '≡', description: 'Lista, edita y ordena los créditos y atribuciones del videojuego.', fields: [
    { key: 'name', label: 'Nombre de la pantalla', defaultValue: 'Créditos' },
  ] },
];

export default function App() {
  const [name, setName] = useState('MyGame');
  const [target, setTarget] = useState<Target>('gb');
  const [parentDirectory, setParentDirectory] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [project, setProject] = useState<{ path: string; name: string; target: Target } | null>(null);
  const [selectedTool, setSelectedTool] = useState(tools[0].id);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string | number | boolean>>({});
  const [elements, setElements] = useState<GameElement[]>([]);
  const [saveState, setSaveState] = useState('Cambios guardados');
  const [spriteAssets, setSpriteAssets] = useState<SpriteAsset[]>([]);
  const [showAnimationPicker, setShowAnimationPicker] = useState(false);
  const [animationName, setAnimationName] = useState('Idle');
  const [characterAnimationFps, setCharacterAnimationFps] = useState(8);
  const [editingAnimationIndex, setEditingAnimationIndex] = useState<number | null>(null);
  const [selectedSpriteIds, setSelectedSpriteIds] = useState<string[]>([]);
  const [buildingRom, setBuildingRom] = useState(false);
  const [romMessage, setRomMessage] = useState('');
  const [romError, setRomError] = useState(false);
  const [rom, setRom] = useState<{ romName: string; romBase64: string; romPath: string } | null>(null);
  const [savedElementId, setSavedElementId] = useState('');
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>([]);
  const [showRecentProjects, setShowRecentProjects] = useState(false);
  const saveFeedbackTimer = useRef<number | null>(null);

  const activeTool = tools.find((tool) => tool.id === selectedTool) ?? tools[0];
  const characterAnimations: CharacterAnimation[] = (() => {
    try { return JSON.parse(String(values.animations ?? '[]')) as CharacterAnimation[]; } catch { return []; }
  })();
  const characterControls: CharacterControls = (() => {
    try {
      const controls = JSON.parse(String(values.controls ?? '{}')) as Partial<CharacterControls>;
      const idle = characterAnimations.find((animation) => /idle|reposo/i.test(animation.name))?.name ?? characterAnimations[0]?.name ?? '';
      const move = characterAnimations.find((animation) => /walk|run|caminar/i.test(animation.name))?.name ?? characterAnimations[1]?.name ?? '';
      return { idleAnimation: controls.idleAnimation ?? idle, idleDelayMs: controls.idleDelayMs ?? 2000, moveAnimation: controls.moveAnimation ?? move, bindings: controls.bindings ?? {} };
    } catch { return { idleAnimation: characterAnimations.find((animation) => /idle|reposo/i.test(animation.name))?.name ?? '', idleDelayMs: 2000, moveAnimation: characterAnimations.find((animation) => /walk|run|caminar/i.test(animation.name))?.name ?? '', bindings: {} }; }
  })();
  const physicsCharacter = elements.find((element) => element.id === values.characterId && element.toolId === 'character');
  const physicsAnimations: CharacterAnimation[] = (() => {
    try { return JSON.parse(String(physicsCharacter?.settings.animations ?? '[]')) as CharacterAnimation[]; } catch { return []; }
  })();
  const physicsDefaultReturn = physicsAnimations.find((animation) => /idle|reposo/i.test(animation.name))?.name ?? physicsAnimations[0]?.name ?? '';
  const physicsCharacterControls: CharacterControls = (() => {
    try {
      const controls = JSON.parse(String(physicsCharacter?.settings.controls ?? '{}')) as Partial<CharacterControls>;
      return { idleAnimation: controls.idleAnimation ?? physicsDefaultReturn, idleDelayMs: controls.idleDelayMs ?? 2000, moveAnimation: controls.moveAnimation ?? '', bindings: controls.bindings ?? {} };
    } catch { return { idleAnimation: physicsDefaultReturn, idleDelayMs: 2000, moveAnimation: '', bindings: {} }; }
  })();
  const movementRules = readMovementRules(values.animationRules);

  useEffect(() => {
    if (!project || (selectedTool !== 'character' && selectedTool !== 'movement')) return;
    try { setSpriteAssets(JSON.parse(localStorage.getItem(`gbfw-sprite-library:${project.path}`) ?? '[]') as SpriteAsset[]); }
    catch { setSpriteAssets([]); }
  }, [project?.path, selectedTool]);

  useEffect(() => {
    void refreshRecentProjects();
  }, []);

  useEffect(() => () => {
    if (saveFeedbackTimer.current !== null) window.clearTimeout(saveFeedbackTimer.current);
  }, []);

  async function chooseFolder() {
    const selected = await window.gbfwStudio.selectFolder();
    if (selected) setParentDirectory(selected);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      const result = await window.gbfwStudio.createProject({ name: name.trim(), target, parentDirectory });
      setProject(result);
      setElements([]);
      void refreshRecentProjects();
    } catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : 'No se pudo crear el proyecto.');
    } finally {
      setBusy(false);
    }
  }

  async function refreshRecentProjects() {
    try { setRecentProjects(await window.gbfwStudio.listRecentProjects()); }
    catch { setRecentProjects([]); }
  }

  function activateProject(result: { path: string; name: string; target: Target; elements: GameElement[] }) {
    setProject({ path: result.path, name: result.name, target: result.target });
    setElements(result.elements);
    setSaveState('Cambios guardados');
    setSelectedTool('character');
    setValues({});
    setShowRecentProjects(false);
    setMessage('');
    setError(false);
  }

  async function openProject() {
    setMessage('');
    setError(false);
    try {
      const result = await window.gbfwStudio.openProject();
      if (result) {
        activateProject(result);
        void refreshRecentProjects();
      }
    } catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : 'No se pudo abrir el proyecto.');
    }
  }

  async function openRecentProject(projectPath: string) {
    setMessage('');
    setError(false);
    try {
      const result = await window.gbfwStudio.openRecentProject(projectPath);
      activateProject(result);
      void refreshRecentProjects();
    } catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : 'No se pudo abrir el proyecto reciente.');
    }
  }

  async function removeRecentProject(projectPath: string) {
    try {
      await window.gbfwStudio.removeRecentProject(projectPath);
      await refreshRecentProjects();
    } catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : 'No se pudo quitar el proyecto del historial.');
    }
  }

  function formatRecentDate(timestamp: number) {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('es-ES', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function clearElementSaveFeedback() {
    if (saveFeedbackTimer.current !== null) {
      window.clearTimeout(saveFeedbackTimer.current);
      saveFeedbackTimer.current = null;
    }
    setSavedElementId('');
  }

  function showElementSaveFeedback(elementId: string) {
    if (saveFeedbackTimer.current !== null) window.clearTimeout(saveFeedbackTimer.current);
    setSavedElementId(elementId);
    saveFeedbackTimer.current = window.setTimeout(() => {
      setSavedElementId('');
      saveFeedbackTimer.current = null;
    }, 1400);
  }

  async function importFontArchive(result: { packageName: string; fonts: ImportedFont[]; credits: FontCredit[]; readmeName: string }) {
    const existingScreen = elements.find((element) => element.toolId === 'credits');
    const existingFonts = readProjectFonts(elements);
    const nextFonts = [...existingFonts];
    for (const font of result.fonts) if (!nextFonts.some((item) => item.id === font.id)) nextFonts.push(font);
    const existingCredits = readCreditEntries(existingScreen?.settings.entries);
    const nextCredits = [...existingCredits];
    const creditKeys = new Set(nextCredits.map((entry) => `${entry.source}\n${entry.section}\n${entry.text}`));
    for (const credit of result.credits) {
      const key = `${credit.source}\n${credit.section}\n${credit.text}`;
      if (!creditKeys.has(key)) { nextCredits.push(credit); creditKeys.add(key); }
    }
    const screenId = existingScreen?.id ?? `credits-${Date.now()}`;
    const screen: GameElement = {
      id: screenId, toolId: 'credits', title: String(existingScreen?.settings.name || existingScreen?.title || 'Créditos'), category: 'Pantallas',
      settings: { ...(existingScreen?.settings ?? {}), name: String(existingScreen?.settings.name || 'Créditos'), entries: JSON.stringify(nextCredits), fonts: JSON.stringify(nextFonts) },
    };
    const nextElements = existingScreen ? elements.map((element) => element.id === existingScreen.id ? screen : element) : [...elements, screen];
    setElements(nextElements);
    if (selectedTool === 'dialogue') setValues((current) => ({ ...current, fontId: current.fontId && current.fontId !== 'builtin' ? current.fontId : result.fonts[0]?.id ?? 'builtin' }));
    await persistDesign(nextElements);
  }

  async function persistDesign(nextElements: GameElement[]): Promise<boolean> {
    if (!project) return false;
    setSaveState('Guardando…');
    try {
      await window.gbfwStudio.saveDesign({ projectPath: project.path, design: { version: 1, project: project.name, target: project.target, elements: nextElements } });
      setSaveState('Cambios guardados');
      return true;
    } catch (cause) {
      setSaveState(cause instanceof Error ? cause.message : 'No se pudo guardar el diseño');
      return false;
    }
  }

  async function buildGameRom() {
    if (!project) return;
    setBuildingRom(true); setRomError(false); setRomMessage('Compilando con GBDK…'); setRom(null);
    try {
      const assets = JSON.parse(localStorage.getItem(`gbfw-sprite-library:${project.path}`) ?? '[]') as SpriteAsset[];
      setSpriteAssets(assets);
      await window.gbfwStudio.saveDesign({ projectPath: project.path, design: { version: 1, project: project.name, target: project.target, elements } });
      const result = await window.gbfwStudio.buildPreview({ projectPath: project.path, spriteAssets: assets });
      setRom(result); setRomMessage('ROM compilada correctamente.');
    } catch (cause) {
      setRomError(true); setRomMessage(cause instanceof Error ? cause.message : 'No se pudo compilar la ROM.');
    } finally { setBuildingRom(false); }
  }

  function beginNewDialogueDesign() {
    clearElementSaveFeedback();
    setSelectedElementId(null);
    setShowAnimationPicker(false);
    setValues({ designName: 'Nuevo diseño', speaker: 'narrator', fontId: 'builtin', visualStyle: 'classic', frameTiles: JSON.stringify(createDefaultDialogueFrameTiles('classic')), advance: 'A' });
  }

  function addElement(event: FormEvent) {
    event.preventDefault();
    if (!project) return;
    const settings = Object.fromEntries(activeTool.fields.map((field) => [field.key, values[field.key] ?? field.defaultValue ?? '']));
    if (activeTool.id === 'character') settings.animations = String(values.animations ?? '[]');
    if (activeTool.id === 'character') settings.controls = JSON.stringify(characterControls);
    if (activeTool.id === 'movement') settings.animationRules = JSON.stringify(movementRules);
    if (activeTool.id === 'dialogue') settings.fontId = String(values.fontId ?? 'builtin');
    if (activeTool.id === 'credits') {
      settings.entries = JSON.stringify(readCreditEntries(values.entries));
      settings.fonts = String(elements.find((element) => element.toolId === 'credits')?.settings.fonts ?? '[]');
    }
    if (activeTool.id === 'dialogue') {
      let framePixels: number[] = [];
      try { const parsed = JSON.parse(String(settings.frameTiles ?? '[]')); if (Array.isArray(parsed)) framePixels = parsed.flat(); } catch { /* use selected preset */ }
      if (framePixels.length !== 512) settings.frameTiles = JSON.stringify(createDefaultDialogueFrameTiles(String(settings.visualStyle || 'classic')));
    }
    const existing = elements.find((element) => element.id === selectedElementId && element.toolId === activeTool.id)
      ?? (activeTool.id === 'credits' ? elements.find((element) => element.toolId === 'credits') : undefined);
    const wasEditing = Boolean(existing);
    const id = existing?.id ?? `${activeTool.id}-${Date.now()}`;
    const title = activeTool.id === 'dialogue'
      ? String(settings.designName || `Cuadro · ${dialogueSpeakerName({ id, toolId: 'dialogue', title: activeTool.title, category: activeTool.category, settings }, elements.filter((element) => element.toolId === 'character'))}`)
      : String(settings.name || activeTool.title);
    const item: GameElement = { id, toolId: activeTool.id, title, category: activeTool.category, settings };
    const nextElements = existing ? elements.map((element) => element.id === existing.id ? item : element) : [...elements, item];
    setElements(nextElements);
    setSelectedElementId(item.id);
    setValues(settings);
    setShowAnimationPicker(false);
    setEditingAnimationIndex(null);
    void persistDesign(nextElements).then((saved) => {
      if (saved && activeTool.id === 'movement' && wasEditing) showElementSaveFeedback(item.id);
    });
  }

  function addCharacterAnimation() {
    if (!animationName.trim() || selectedSpriteIds.length === 0) return;
    const animation = { name: animationName.trim(), spriteIds: [...selectedSpriteIds], fps: characterAnimationFps };
    const next = [...characterAnimations];
    if (editingAnimationIndex === null) next.push(animation);
    else next[editingAnimationIndex] = animation;
    setValues({ ...values, animations: JSON.stringify(next) });
    setAnimationName(''); setSelectedSpriteIds([]); setCharacterAnimationFps(8); setEditingAnimationIndex(null); setShowAnimationPicker(false);
  }

  function openAnimationEditor(index: number) {
    const animation = characterAnimations[index];
    if (!animation) return;
    setEditingAnimationIndex(index); setAnimationName(animation.name); setSelectedSpriteIds([...animation.spriteIds]);
    setCharacterAnimationFps(animation.fps ?? 8); setShowAnimationPicker(true);
  }

  function beginAddAnimation() {
    setEditingAnimationIndex(null); setAnimationName(''); setSelectedSpriteIds([]); setCharacterAnimationFps(8); setShowAnimationPicker(true);
  }

  function updateCharacterControls(patch: Partial<CharacterControls>) {
    setValues((current) => {
      let previous: Partial<CharacterControls> = {};
      try { previous = JSON.parse(String(current.controls ?? '{}')) as Partial<CharacterControls>; } catch { /* use defaults */ }
      const merged = { ...characterControls, ...previous, ...patch, bindings: { ...characterControls.bindings, ...previous.bindings, ...patch.bindings } };
      return { ...current, controls: JSON.stringify(merged) };
    });
  }

  function updateMovementRule(animationName: string, patch: Partial<MovementAnimationRule>) {
    setValues((current) => {
      const rules = readMovementRules(current.animationRules);
      const index = rules.findIndex((rule) => rule.animationName === animationName);
      const base = index >= 0 ? rules[index] : defaultMovementRule(animationName, physicsCharacterControls.idleAnimation || physicsDefaultReturn);
      const next = { ...base, ...patch, animationName };
      if (index >= 0) rules[index] = next;
      else rules.push(next);
      return { ...current, animationRules: JSON.stringify(rules) };
    });
  }

  function readAnimations(element: GameElement | undefined): CharacterAnimation[] {
    try { return JSON.parse(String(element?.settings.animations ?? '[]')) as CharacterAnimation[]; } catch { return []; }
  }

  function removeCharacterAnimation(index: number) {
    setValues({ ...values, animations: JSON.stringify(characterAnimations.filter((_, itemIndex) => itemIndex !== index)) });
    if (editingAnimationIndex === index) { setEditingAnimationIndex(null); setShowAnimationPicker(false); }
  }

  function selectElement(element: GameElement) {
    clearElementSaveFeedback();
    const settings = { ...element.settings };
    if (element.toolId === 'movement' && !settings.animationRules) settings.animationRules = JSON.stringify(legacyMovementRules(element, readAnimations(element)));
    setSelectedElementId(element.id); setSelectedTool(element.toolId); setValues(settings);
    setShowAnimationPicker(false); setEditingAnimationIndex(null);
  }

  function stopEditingElement() {
    clearElementSaveFeedback();
    setSelectedElementId(null); setValues({}); setShowAnimationPicker(false); setEditingAnimationIndex(null);
  }

  function firstCharacterSprite(element: GameElement): SpriteAsset | undefined {
    if (element.toolId !== 'character') return undefined;
    try {
      const animations = JSON.parse(String(element.settings.animations ?? '[]')) as CharacterAnimation[];
      const firstSpriteId = animations[0]?.spriteIds[0];
      return spriteAssets.find((asset) => asset.id === firstSpriteId);
    } catch { return undefined; }
  }

  function removeElement(id: string) {
    const nextElements = elements.filter((element) => element.id !== id);
    setElements(nextElements);
    if (selectedElementId === id) stopEditingElement();
    void persistDesign(nextElements);
  }

  if (project) return (
    <div className="studio-shell">
      <aside className="studio-sidebar">
        <div className="brand"><div className="brand-mark">GB</div><div><strong>GB WORKSTATION ENGINE</strong><span>STUDIO</span></div></div>
        <div className="studio-project"><small>PROYECTO ACTUAL</small><strong>{project.name}</strong><span>{project.target.toUpperCase()} · Visual-first</span></div>
        <div className="tool-nav-heading">HERRAMIENTAS</div>
          <div className="tool-group"><div className="tool-group-title">Recursos</div><button className={`tool-nav-item ${selectedTool === 'sprite-editor' ? 'active' : ''}`} onClick={() => { setSelectedTool('sprite-editor'); stopEditingElement(); }} type="button"><span>▦</span>Editor de sprites</button><button className={`tool-nav-item ${selectedTool === 'sprite-sheet-extractor' ? 'active' : ''}`} onClick={() => { setSelectedTool('sprite-sheet-extractor'); stopEditingElement(); }} type="button"><span>▧</span>Extractor de sprite sheets</button><button className={`tool-nav-item ${selectedTool === 'pixel-converter' ? 'active' : ''}`} onClick={() => { setSelectedTool('pixel-converter'); stopEditingElement(); }} type="button"><span>◈</span>Convertir a pixel</button><button className={`tool-nav-item ${selectedTool === 'emulator' ? 'active' : ''}`} onClick={() => { setSelectedTool('emulator'); stopEditingElement(); }} type="button"><span>▶</span>Ejecutar juego</button></div>
          {['Juego', 'Niveles', 'Pantallas'].map((category) => <div className="tool-group" key={category}>
          <div className="tool-group-title">{category}</div>
          {tools.filter((tool) => tool.category === category).map((tool) => <button key={tool.id} className={`tool-nav-item ${selectedTool === tool.id ? 'active' : ''}`} onClick={() => { const existing = tool.id === 'credits' ? elements.find((element) => element.toolId === 'credits') : undefined; if (existing) selectElement(existing); else { setSelectedTool(tool.id); stopEditingElement(); } }} type="button"><span>{tool.icon}</span>{tool.title}</button>)}
        </div>)}
        <div className="studio-sidebar-footer"><span className="status-dot" />{saveState}</div>
      </aside>
      <main className="studio-main">
        <header className="studio-topbar"><div><span>{project.name}</span><b>/</b><strong>Diseño del juego</strong></div><div className="studio-top-actions"><span className="target-pill">{project.target.toUpperCase()}</span><span className="design-save-status">{saveState}</span></div></header>
        <div className="studio-workspace">
          {selectedTool === 'emulator' ? rom ? <EmulatorPanel romBase64={rom.romBase64} romName={rom.romName} romPath={rom.romPath} onRebuild={buildGameRom} /> : <section className="build-preview-panel"><div className="tool-icon-large">▶</div><div className="eyebrow">PROBAR TU JUEGO</div><h1>Compila y ejecuta</h1><p>Se generará una ROM real con GBDK a partir del personaje, sus animaciones, controles y físicas.</p><button className="add-element-button" type="button" disabled={buildingRom} onClick={buildGameRom}>{buildingRom ? 'Compilando ROM…' : '▶ Construir ROM y ejecutar'}</button>{romMessage && <div className={`build-preview-message ${romError ? 'error' : ''}`} role="status">{romMessage}</div>}</section> : selectedTool === 'sprite-editor' ? <SpriteEditor target={project.target} projectPath={project.path} /> : selectedTool === 'sprite-sheet-extractor' ? <SpriteSheetExtractor target={project.target} projectPath={project.path} /> : selectedTool === 'pixel-converter' ? <PixelConverter target={project.target} /> : <><section className="tool-panel">
             <div className="tool-panel-heading"><span className="tool-icon-large">{activeTool.icon}</span><div><div className="eyebrow">{selectedElementId ? 'EDITANDO ELEMENTO' : `HERRAMIENTA · ${activeTool.category.toUpperCase()}`}</div><h1>{selectedElementId ? elements.find((element) => element.id === selectedElementId)?.title ?? activeTool.title : activeTool.title}</h1><p>{selectedElementId ? 'Modifica sus propiedades y guarda los cambios.' : activeTool.description}</p></div>{selectedElementId && <button className="sprite-export-c" type="button" onClick={stopEditingElement}>Cerrar edición</button>}</div>
              <form className={`tool-form ${activeTool.id === 'character' ? 'character-tool-form' : ''} ${activeTool.id === 'movement' ? 'movement-tool-form' : ''}`} onSubmit={addElement} onChange={() => clearElementSaveFeedback()}>
                 {activeTool.fields.map((field) => field.type === 'visual-style' ? <div key={field.key} className="design-field dialogue-style-field">
                  <span>{field.label}</span><div className="dialogue-style-options" role="group" aria-label={field.label}>{dialogueStyles.map((style) => <button key={style.id} type="button" className={`dialogue-style-option ${String(values[field.key] ?? field.defaultValue) === style.id ? 'selected' : ''}`} aria-pressed={String(values[field.key] ?? field.defaultValue) === style.id} onClick={() => setValues({ ...values, [field.key]: style.id })}><svg className={`dialogue-style-preview dialogue-sprite-${style.id}`} viewBox="0 0 144 58" role="img" aria-label={`Sprite de cuadro ${style.label}`} shapeRendering="crispEdges"><rect x="3" y="3" width="138" height="52" fill={style.background} stroke={style.border} strokeWidth="5"/><rect x="10" y="10" width="124" height="38" fill="none" stroke={style.accent} strokeWidth="2"/><path d="M8 15h8v-5h8v5h-5v5h-6v-5zm112 0h8v-5h8v5h-5v5h-6v-5zM8 43h8v5h8v-5h-5v-5h-6v5zm112 0h8v5h8v-5h-5v-5h-6v5z" fill={style.border}/><rect x="18" y="21" width="5" height="5" fill={style.accent}/><rect x="27" y="21" width="5" height="5" fill={style.accent}/><rect x="36" y="21" width="5" height="5" fill={style.accent}/><rect x="18" y="30" width="5" height="5" fill={style.border}/><rect x="27" y="30" width="5" height="5" fill={style.border}/><rect x="36" y="30" width="5" height="5" fill={style.border}/><rect x="112" y="21" width="12" height="17" fill={style.accent}/><rect x="115" y="24" width="6" height="6" fill={style.background}/><rect x="109" y="38" width="18" height="3" fill={style.border}/>{style.id === 'bubble' && <path d="M112 53h10v5h-5v-3h-5z" fill={style.border}/ >}{style.id === 'parchment' && <><rect x="64" y="5" width="16" height="3" fill={style.accent}/><rect x="64" y="50" width="16" height="3" fill={style.accent}/></>}{style.id === 'modern' && <><rect x="14" y="7" width="5" height="3" fill={style.accent}/><rect x="125" y="48" width="5" height="3" fill={style.accent}/></>}</svg><strong>{style.label}</strong></button>)}</div>
                </div> : field.type === 'scene-actions' ? <div key={field.key} className="design-field scene-actions-field"><span>{field.label}</span><SceneSequenceEditor actions={readSceneActions(values[field.key] ?? field.defaultValue)} characters={elements.filter((element) => element.toolId === 'character')} dialogues={elements.filter((element) => element.toolId === 'dialogue')} onChange={(actions) => setValues({ ...values, [field.key]: JSON.stringify(actions) })} /></div> : field.type === 'dialogue-tiles' ? <div key={field.key} className="design-field dialogue-tiles-field"><DialogueTileEditor value={values[field.key] ?? field.defaultValue} style={String(values.visualStyle ?? 'classic')} designName={String(values.designName ?? 'Marco clásico')} speaker={resolveDialogueSpeaker(values.speaker ?? 'narrator', elements.filter((element) => element.toolId === 'character'))} advance={String(values.advance ?? 'A')} target={project.target} onChange={(frameTiles) => setValues({ ...values, [field.key]: frameTiles })} onStyleChange={(visualStyle) => setValues({ ...values, visualStyle })} onDesignNameChange={(designName) => setValues({ ...values, designName })} onNewDesign={beginNewDialogueDesign} /></div> : field.type === 'level-map' ? <div key={field.key} className="design-field level-map-field"><span>{field.label}</span><LevelMapEditor value={values[field.key] ?? field.defaultValue} size={String(values.size ?? '20 × 18 tiles')} onChange={(mapData) => setValues({ ...values, [field.key]: mapData })} /></div> : <label key={field.key} className={`design-field ${field.type === 'checkbox' ? 'checkbox-field' : ''}`}>
                  <span>{field.label}</span>
                  {activeTool.id === 'dialogue' && field.key === 'speaker' ? <select value={dialogueSpeakerId(values.speaker ?? field.defaultValue, elements.filter((element) => element.toolId === 'character'))} onChange={(event) => setValues({ ...values, speaker: event.target.value })}><option value="narrator">Narrador</option>{elements.filter((element) => element.toolId === 'character').map((element) => <option key={element.id} value={element.id}>{String(element.settings.name || element.title)}</option>)}</select>
                    : activeTool.id === 'movement' && field.key === 'characterId' ? <select value={String(values.characterId ?? '')} required onChange={(event) => setValues({ ...values, characterId: event.target.value, animationRules: '[]' })}><option value="">Selecciona el personaje…</option>{elements.filter((element) => element.toolId === 'character').map((element) => <option key={element.id} value={element.id}>{element.title}</option>)}</select>
                    : activeTool.id === 'scene' && field.key === 'levelId' ? <select value={String(values.levelId ?? '')} onChange={(event) => setValues({ ...values, levelId: event.target.value })}><option value="">Selecciona un nivel…</option>{elements.filter((element) => element.toolId === 'level').map((element) => <option key={element.id} value={element.id}>{element.title}</option>)}</select>
                    : field.type === 'textarea' ? <textarea rows={3} value={String(values[field.key] ?? field.defaultValue ?? '')} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })} />
                  : field.type === 'select' ? <select value={String(values[field.key] ?? field.options?.[0] ?? '')} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })}>{field.options?.map((option) => <option key={option}>{option}</option>)}</select>
                    : field.type === 'checkbox' ? <input type="checkbox" checked={Boolean(values[field.key] ?? field.defaultValue)} onChange={(event) => setValues({ ...values, [field.key]: event.target.checked })} />
                      : <input type={field.type ?? 'text'} value={String(values[field.key] ?? field.defaultValue ?? '')} onChange={(event) => setValues({ ...values, [field.key]: field.type === 'number' ? Number(event.target.value) : event.target.value })} />}
                 </label>)}
               {activeTool.id === 'dialogue' && <section className="dialogue-font-settings"><label className="design-field"><span>Fuente del texto</span><select value={String(values.fontId ?? 'builtin')} onChange={(event) => setValues({ ...values, fontId: event.target.value })}><option value="builtin">Fuente integrada · Pixel 5×7</option>{readProjectFonts(elements).map((font) => <option key={font.id} value={font.id}>{font.name} · {font.source}</option>)}</select></label><div className="design-field"><span>Importar fuentes ZIP compatibles con GB Studio</span><FontZipImporter projectPath={project.path} fonts={readProjectFonts(elements)} onImported={importFontArchive} /></div></section>}
               {activeTool.id === 'credits' && <section className="credits-screen-editor"><div className="credits-screen-heading"><strong>Atribuciones y créditos</strong><small>Se importan automáticamente desde las secciones de crédito, atribución o licencia del README de cada paquete ZIP.</small></div><CreditsEditor value={values.entries ?? '[]'} onChange={(entries) => setValues({ ...values, entries: JSON.stringify(entries) })} /></section>}
               {activeTool.id === 'character' && <section className="character-animation-field"><div className="character-animation-heading"><div><strong>Animaciones</strong><small>Asigna secuencias creadas con los sprites guardados.</small></div><button type="button" className="sprite-export-c" onClick={beginAddAnimation}>＋ Añadir animación</button></div>
                 {characterAnimations.length > 0 && <div className="character-animation-list">{characterAnimations.map((animation, index) => <div className="character-animation-row" key={`${animation.name}-${index}`}><button type="button" className="character-animation-edit" onClick={() => openAnimationEditor(index)}><strong>{animation.name} · {animation.fps ?? 8} FPS</strong><small>{animation.spriteIds.map((id) => spriteAssets.find((asset) => asset.id === id)?.name ?? 'Sprite eliminado').join(' → ')}</small><span>Editar frames y FPS</span></button><button type="button" aria-label={`Eliminar animación ${animation.name}`} onClick={() => removeCharacterAnimation(index)}>×</button></div>)}</div>}
                 {showAnimationPicker && <div className="character-animation-picker"><label className="design-field"><span>Nombre de la animación</span><input value={animationName} onChange={(event) => setAnimationName(event.target.value)} placeholder="Ej. Idle, Walk, Jump" /></label><div className="design-field"><span>Frames · {selectedSpriteIds.length} elegidos</span><div className="sprite-frame-multiselect">{spriteAssets.map((asset) => <label className="sprite-frame-option" key={asset.id}><input type="checkbox" checked={selectedSpriteIds.includes(asset.id)} onChange={(event) => setSelectedSpriteIds((current) => event.target.checked ? [...current, asset.id] : current.filter((id) => id !== asset.id))} /><span><strong>{asset.className}</strong><small>{asset.name} · {asset.width}×{asset.height}</small></span></label>)}{spriteAssets.length === 0 && <small className="character-no-sprites">No hay sprites guardados. Crea y guarda frames en el Editor de sprites primero.</small>}</div></div><label className="design-field character-fps-field"><span>Velocidad de animación</span><input type="number" min="1" max="24" value={characterAnimationFps} onChange={(event) => setCharacterAnimationFps(Math.max(1, Math.min(24, Number(event.target.value) || 1)))} /><small>Frames por segundo</small></label><button type="button" className="add-element-button" disabled={!animationName.trim() || selectedSpriteIds.length === 0} onClick={addCharacterAnimation}>{editingAnimationIndex === null ? 'Guardar animación' : 'Guardar cambios de animación'} ({selectedSpriteIds.length} frames)</button></div>}
                 {characterAnimations.length > 0 && <div className="character-controls-config"><div className="character-controls-heading"><strong>Controles del personaje</strong><small>Sin input entra en reposo; puedes mapear cada dirección a una animación.</small></div><div className="character-control-defaults"><label><span>Animación idle</span><select value={characterControls.idleAnimation} onChange={(event) => updateCharacterControls({ idleAnimation: event.target.value })}><option value="">Sin animación idle</option>{characterAnimations.map((animation) => <option key={animation.name}>{animation.name}</option>)}</select></label><label><span>Espera antes de idle (ms)</span><input type="number" min="0" max="10000" step="100" value={characterControls.idleDelayMs} onChange={(event) => updateCharacterControls({ idleDelayMs: Math.max(0, Number(event.target.value) || 0) })} /></label><label><span>Animación de movimiento predeterminada</span><select value={characterControls.moveAnimation} onChange={(event) => updateCharacterControls({ moveAnimation: event.target.value })}><option value="">Sin animación de movimiento</option>{characterAnimations.map((animation) => <option key={animation.name}>{animation.name}</option>)}</select></label></div><div className="character-control-bindings"><strong>Input para cada animación</strong>{characterAnimations.map((animation) => <label key={animation.name}><span>{animation.name}</span><select value={characterControls.bindings[animation.name] ?? (animation.name === characterControls.moveAnimation ? 'D-pad' : '')} onChange={(event) => updateCharacterControls({ bindings: { [animation.name]: event.target.value } })}><option value="">Automática / sin input</option><option value="D-pad">Cualquier dirección del D-pad</option><option value="D-pad ↑">D-pad arriba</option><option value="D-pad ↓">D-pad abajo</option><option value="D-pad ←">D-pad izquierda</option><option value="D-pad →">D-pad derecha</option><option value="A">Botón A</option><option value="B">Botón B</option><option value="A + B">A + B</option><option value="Start">Start</option><option value="Select">Select</option></select></label>)}</div></div>}
                 </section>}
               {activeTool.id === 'movement' && physicsAnimations.length > 0 && <section className="movement-animation-config">
                  <div className="movement-animation-heading"><div><strong>Animaciones y físicas</strong><small>Configura input, animación al soltarlo, física y rapidez para cada animación del personaje.</small></div><span>{physicsAnimations.length} animaciones</span></div>
                  <div className="movement-animation-grid">
                    <div className="movement-grid-header"><span>Animación</span><span>Input que la activa</span><span>Animación al soltar</span><span>Modo</span><span>Velocidad</span><span>Aceleración</span><span>Gravedad</span><span>Peso</span><span>Salto</span></div>
                    {physicsAnimations.map((animation) => { const rule = movementRules.find((item) => item.animationName === animation.name) ?? defaultMovementRule(animation.name, physicsCharacterControls.idleAnimation || physicsDefaultReturn); return <div className="movement-animation-row" key={animation.name}>
                      <div className="movement-grid-animation"><strong>{animation.name}</strong><small>{animation.spriteIds.length} frames · {animation.fps ?? 8} FPS</small></div>
                      <label><span>Input</span><select value={rule.input} onChange={(event) => updateMovementRule(animation.name, { input: event.target.value })}>{movementInputs.map((input) => <option key={input}>{input}</option>)}</select></label>
                      <label><span>Al soltar</span><select value={rule.returnAnimation} onChange={(event) => updateMovementRule(animation.name, { returnAnimation: event.target.value })}><option value="">Sin cambio (idle automático)</option>{physicsAnimations.map((option) => <option key={option.name} value={option.name}>{option.name}</option>)}</select></label>
                      <label><span>Modo</span><select value={rule.mode} onChange={(event) => updateMovementRule(animation.name, { mode: event.target.value })}>{movementModes.map((mode) => <option key={mode}>{mode}</option>)}</select></label>
                      <label><span>Velocidad</span><input type="number" min="1" max="8" step="1" value={rule.speed} onChange={(event) => updateMovementRule(animation.name, { speed: Number(event.target.value) })} /></label>
                      <label><span>Aceleración</span><input type="number" min="0.1" max="2.55" step="0.1" value={rule.acceleration} onChange={(event) => updateMovementRule(animation.name, { acceleration: Number(event.target.value) })} /></label>
                      <label><span>Gravedad</span><input type="number" min="0" max="10" step="0.05" value={rule.gravity} onChange={(event) => updateMovementRule(animation.name, { gravity: Number(event.target.value) })} /></label>
                      <label><span>Peso</span><input type="number" min="0.1" max="10" step="0.1" value={rule.weight} onChange={(event) => updateMovementRule(animation.name, { weight: Number(event.target.value) })} /></label>
                      <label><span>Salto</span><input type="number" min="1" max="12" step="1" value={rule.jump} onChange={(event) => updateMovementRule(animation.name, { jump: Number(event.target.value) })} /></label>
                    </div>; })}
                  </div>
                  <small className="movement-grid-tip">El input se guarda en <code>animationRules</code> y también se aplica en la ROM generada. Si no eliges animación al soltar, se mantiene el reposo automático del personaje.</small>
                </section>}
               {activeTool.id === 'movement' && physicsAnimations.length === 0 && elements.every((element) => element.toolId !== 'character') && <p className="movement-character-hint">Primero añade y guarda un personaje con animaciones. Luego selecciónalo aquí para configurar sus físicas.</p>}
               <button className={`add-element-button ${activeTool.id === 'movement' && savedElementId === selectedElementId ? 'saved' : ''}`} type="submit">{activeTool.id === 'movement' && savedElementId === selectedElementId ? '✓ Guardado' : selectedElementId ? 'Guardar cambios del elemento' : <><span>＋</span> Añadir {activeTool.title.toLowerCase()} al juego</>}</button>
            </form>
          </section>
          <section className="game-preview-panel">
            <div className="panel-title-row"><div><span className="eyebrow">VISTA DEL PROYECTO</span><h2>Diseño del juego</h2></div><span className="target-pill">{project.target.toUpperCase()} · 160 × 144</span></div>
            <div className="game-screen"><div className="screen-grid" />{elements.length === 0 ? <div className="preview-empty"><span>＋</span><strong>Tu juego comienza aquí</strong><small>Elige una herramienta y añade los primeros elementos.</small></div> : <div className="preview-elements">{elements.slice(-8).map((element, index) => { const sprite = firstCharacterSprite(element); return <div className={`preview-token token-${element.toolId} ${sprite ? 'has-sprite-preview' : ''}`} key={element.id} style={{ left: `${17 + ((index * 23) % 65)}%`, top: `${18 + ((index * 19) % 60)}%` }} title={element.title}>{sprite ? <span className="game-sprite-preview" style={{ gridTemplateColumns: `repeat(${sprite.width}, 1fr)`, gridTemplateRows: `repeat(${sprite.height}, 1fr)`, aspectRatio: `${sprite.width} / ${sprite.height}` }}>{sprite.pixels.map((shade, pixelIndex) => <i key={pixelIndex} style={{ backgroundColor: sprite.colors[shade] }} />)}</span> : element.toolId === 'character' ? '●' : element.toolId === 'enemy' ? '◆' : element.toolId === 'scene' ? '▦' : element.toolId === 'hud' ? '♥' : '✦'}</div>; })}</div>}<div className="screen-resolution">GAME BOY · PREVIEW</div></div>
            <div className="scene-overview"><div className="overview-heading"><strong>Elementos del juego</strong><span>{elements.length} creados</span></div>{elements.length === 0 ? <p>Aquí aparecerán personajes, escenas, enemigos y pantallas que configures.</p> : <div className="element-list">{elements.map((element) => <div className={`element-row selectable ${selectedElementId === element.id ? 'selected' : ''}`} key={element.id} role="button" tabIndex={0} aria-pressed={selectedElementId === element.id} onClick={() => selectElement(element)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectElement(element); } }}><span className={`element-dot dot-${element.toolId}`}>{tools.find((tool) => tool.id === element.toolId)?.icon}</span><div><strong>{element.title}</strong><small>{tools.find((tool) => tool.id === element.toolId)?.title} · Clic para editar</small></div><button type="button" aria-label={`Eliminar ${element.title}`} onClick={(event) => { event.stopPropagation(); removeElement(element.id); }}>×</button></div>)}</div>}</div>
          </section></>}
          </div>
        <footer className="studio-statusbar"><span><i /> DISEÑADOR VISUAL</span><span>{project.path}</span><span>{saveState}</span></footer>
      </main>
    </div>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar"><div className="brand"><div className="brand-mark">GB</div><div><strong>GB WORKSTATION ENGINE</strong><span>STUDIO</span></div></div><div className="side-section">WORKSPACE</div><button className={`nav-item ${!showRecentProjects ? 'active' : ''}`} type="button" onClick={() => setShowRecentProjects(false)}><span className="nav-icon">＋</span> Nuevo proyecto</button><button className={`nav-item ${showRecentProjects ? 'active' : ''}`} type="button" onClick={() => setShowRecentProjects(true)}><span className="nav-icon">▣</span> Abrir proyecto{recentProjects.length > 0 && <span className="nav-count">{recentProjects.length}</span>}</button><div className="sidebar-bottom"><span className="status-dot" /> Framework v0.1.0</div></aside>
      <main className="main-area"><header className="topbar"><span>INICIO</span><div className="topbar-right"><span className="online-dot" /> Entorno listo</div></header><section className="content">{showRecentProjects ? <section className="recent-projects-card"><div className="recent-projects-heading"><div><div className="eyebrow">ACCESO RÁPIDO</div><h2>Proyectos recientes</h2><p>Continúa donde lo dejaste o selecciona otra carpeta.</p></div><button className="browse-button" type="button" onClick={openProject}>Explorar carpeta</button></div>{recentProjects.length === 0 ? <div className="recent-projects-empty">Todavía no hay proyectos abiertos en esta aplicación. Crea uno o abre una carpeta de proyecto.</div> : <div className="recent-projects-list">{recentProjects.map((project) => <div className="recent-project-row" key={project.path}><button className="recent-project-open" type="button" onClick={() => openRecentProject(project.path)}><span className="recent-project-icon">▣</span><span className="recent-project-info"><strong>{project.name}</strong><small>{project.path}</small></span><span className="target-pill">{project.target.toUpperCase()}</span><span className="recent-project-date">{formatRecentDate(project.lastOpenedAt)}</span></button><button className="recent-project-remove" type="button" aria-label={`Quitar ${project.name} del historial`} onClick={() => removeRecentProject(project.path)}>×</button></div>)}</div>}</section> : <><div className="intro"><div className="eyebrow">TU PRÓXIMA AVENTURA EMPIEZA AQUÍ</div><h1>Crea un nuevo juego</h1><p>Configura tu proyecto y empieza a construir para la consola portátil clásica.</p></div>
        <form className="project-card" onSubmit={submit}><div className="card-heading"><div><h2>Configuración del proyecto</h2><p>Elige el nombre, destino y plataforma de tu juego.</p></div><div className="step-badge">01 <span>/ 01</span></div></div>
          <label className="field-label" htmlFor="project-name">NOMBRE DEL PROYECTO</label><div className="input-wrap"><span className="input-symbol">▧</span><input id="project-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="MiJuego" required pattern="[A-Za-z0-9_-]+" /><span className="input-suffix">.gbfw</span></div><div className="hint">Usa letras, números, guiones o guion bajo.</div>
          <label className="field-label location-label" htmlFor="project-location">UBICACIÓN</label><div className="location-row"><div className="input-wrap location-input"><span className="input-symbol">⌖</span><input id="project-location" value={parentDirectory} readOnly placeholder="Selecciona dónde guardar el proyecto" required /><span className="path-preview">/{name || 'MiJuego'}</span></div><button className="browse-button" type="button" onClick={chooseFolder}>Explorar</button></div>
          <label className="field-label target-label">PLATAFORMA DE DESTINO</label><div className="target-options"><button type="button" className={`target-card ${target === 'gb' ? 'selected' : ''}`} onClick={() => setTarget('gb')} aria-pressed={target === 'gb'}><span className="console-icon monochrome"><i /><i /><i /></span><span className="target-copy"><strong>Game Boy</strong><small>Clásico · 4 tonos</small></span><span className="radio" /></button><button type="button" className={`target-card ${target === 'gbc' ? 'selected' : ''}`} onClick={() => setTarget('gbc')} aria-pressed={target === 'gbc'}><span className="console-icon color"><i /><i /><i /></span><span className="target-copy"><strong>Game Boy Color</strong><small>Color · 32.768 colores</small></span><span className="radio" /></button></div>
          <div className="card-footer"><div className="starter-note"><span>✦</span><div><strong>Diseña tu juego de forma visual</strong><small>Personajes, escenas, físicas, enemigos y pantallas.</small></div></div><button className="create-button" type="submit" disabled={busy || !parentDirectory || !name.trim()}>{busy ? 'Creando…' : 'Crear proyecto'} <span>→</span></button></div>{message && <div className={`feedback ${error ? 'feedback-error' : 'feedback-success'}`} role="status">{message}</div>}
        </form></>}<footer className="page-footer"><span>GB WORKSTATION ENGINE <b>•</b> DESARROLLO PARA GAME BOY</span><span>Hecho para crear, jugar y compartir.</span></footer></section></main>
    </div>
  );
}
