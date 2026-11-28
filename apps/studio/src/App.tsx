import { useEffect, useState, type FormEvent } from 'react';
import SpriteEditor from './SpriteEditor';
import EmulatorPanel from './EmulatorPanel';
import SpriteSheetExtractor from './SpriteSheetExtractor';

type Target = 'gb' | 'gbc';
type Field = { key: string; label: string; type?: 'text' | 'number' | 'select' | 'textarea' | 'checkbox'; options?: string[]; defaultValue?: string | number | boolean; hint?: string };
type Tool = { id: string; title: string; category: string; icon: string; description: string; fields: Field[] };
type GameElement = { id: string; toolId: string; title: string; category: string; settings: Record<string, string | number | boolean> };
type SpriteAsset = { id: string; className: string; name: string; width: number; height: number; pixels: number[]; colors: string[] };
type CharacterAnimation = { name: string; spriteIds: string[]; fps?: number };
type CharacterControls = { idleAnimation: string; idleDelayMs: number; moveAnimation: string; bindings: Record<string, string> };

const tools: Tool[] = [
  { id: 'character', title: 'Personaje', category: 'Juego', icon: '◉', description: 'Define al protagonista y sus características dentro del mundo.', fields: [
    { key: 'name', label: 'Nombre', defaultValue: 'Héroe' },
    { key: 'width', label: 'Ancho (px)', type: 'number', defaultValue: 16 }, { key: 'height', label: 'Alto (px)', type: 'number', defaultValue: 16 },
    { key: 'startPosition', label: 'Posición inicial', defaultValue: 'Centro de la escena' }, { key: 'health', label: 'Puntos de vida', type: 'number', defaultValue: 3 },
  ] },
  { id: 'movement', title: 'Físicas de movimiento', category: 'Juego', icon: '↗', description: 'Ajusta cómo se mueve y salta el personaje.', fields: [
    { key: 'name', label: 'Nombre de las físicas', defaultValue: 'Físicas principales' }, { key: 'characterId', label: 'Personaje', type: 'select' },
    { key: 'animationName', label: 'Animación asociada', type: 'select' }, { key: 'input', label: 'Input que activa la animación', type: 'select', options: ['Automático', 'D-pad', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →', 'A', 'B', 'A + B', 'Start', 'Select'] },
    { key: 'mode', label: 'Tipo de movimiento', type: 'select', options: ['Plataformas', 'Vista superior'] },
    { key: 'speed', label: 'Velocidad (px / frame)', type: 'number', defaultValue: 2 }, { key: 'acceleration', label: 'Aceleración', type: 'number', defaultValue: 0.5 },
    { key: 'gravity', label: 'Gravedad', type: 'number', defaultValue: 0.35 }, { key: 'weight', label: 'Peso', type: 'number', defaultValue: 1 }, { key: 'jump', label: 'Fuerza de salto', type: 'number', defaultValue: 4 },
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
  { id: 'scene', title: 'Escena', category: 'Pantallas', icon: '▦', description: 'Crea un nivel o espacio de juego y define su escenario.', fields: [
    { key: 'name', label: 'Nombre de la escena', defaultValue: 'Nivel 1' }, { key: 'size', label: 'Tamaño del mapa', type: 'select', options: ['20 × 18 tiles', '40 × 18 tiles', 'Mapa personalizado'] },
    { key: 'tileset', label: 'Tileset', defaultValue: 'Seleccionar tileset…' }, { key: 'music', label: 'Música', defaultValue: 'Sin música' },
    { key: 'camera', label: 'Cámara', type: 'select', options: ['Fija', 'Seguir al personaje'] },
  ] },
  { id: 'dialogue', title: 'Cuadro de texto', category: 'Pantallas', icon: '▤', description: 'Añade diálogos y mensajes que aparecen durante el juego.', fields: [
    { key: 'name', label: 'Nombre del diálogo', defaultValue: 'Nuevo diálogo' }, { key: 'speaker', label: 'Personaje que habla', defaultValue: 'Narrador' },
    { key: 'text', label: 'Texto', type: 'textarea', defaultValue: 'Escribe aquí el texto que verá el jugador.' }, { key: 'advance', label: 'Avanzar con', type: 'select', options: ['A', 'B', 'Start'] },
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

  useEffect(() => {
    if (!project || selectedTool !== 'character') return;
    try { setSpriteAssets(JSON.parse(localStorage.getItem(`gbfw-sprite-library:${project.path}`) ?? '[]') as SpriteAsset[]); }
    catch { setSpriteAssets([]); }
  }, [project?.path, selectedTool]);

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
    } catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : 'No se pudo crear el proyecto.');
    } finally {
      setBusy(false);
    }
  }

  async function openProject() {
    setMessage('');
    setError(false);
    try {
      const result = await window.gbfwStudio.openProject();
      if (result) {
        setProject(result);
        setElements(result.elements);
        setSaveState('Cambios guardados');
      }
    } catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : 'No se pudo abrir el proyecto.');
    }
  }

  async function persistDesign(nextElements: GameElement[]) {
    if (!project) return;
    setSaveState('Guardando…');
    try {
      await window.gbfwStudio.saveDesign({ projectPath: project.path, design: { version: 1, project: project.name, target: project.target, elements: nextElements } });
      setSaveState('Cambios guardados');
    } catch (cause) {
      setSaveState(cause instanceof Error ? cause.message : 'No se pudo guardar el diseño');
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

  function addElement(event: FormEvent) {
    event.preventDefault();
    if (!project) return;
    const settings = Object.fromEntries(activeTool.fields.map((field) => [field.key, values[field.key] ?? field.defaultValue ?? '']));
    if (activeTool.id === 'character') settings.animations = String(values.animations ?? '[]');
    if (activeTool.id === 'character') settings.controls = JSON.stringify(characterControls);
    const existing = elements.find((element) => element.id === selectedElementId && element.toolId === activeTool.id);
    const item: GameElement = { id: existing?.id ?? `${activeTool.id}-${Date.now()}`, toolId: activeTool.id, title: String(settings.name || activeTool.title), category: activeTool.category, settings };
    const nextElements = existing ? elements.map((element) => element.id === existing.id ? item : element) : [...elements, item];
    setElements(nextElements);
    setSelectedElementId(item.id);
    setValues(settings);
    setShowAnimationPicker(false);
    setEditingAnimationIndex(null);
    void persistDesign(nextElements);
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

  function readAnimations(element: GameElement | undefined): CharacterAnimation[] {
    try { return JSON.parse(String(element?.settings.animations ?? '[]')) as CharacterAnimation[]; } catch { return []; }
  }

  function removeCharacterAnimation(index: number) {
    setValues({ ...values, animations: JSON.stringify(characterAnimations.filter((_, itemIndex) => itemIndex !== index)) });
    if (editingAnimationIndex === index) { setEditingAnimationIndex(null); setShowAnimationPicker(false); }
  }

  function selectElement(element: GameElement) {
    setSelectedElementId(element.id); setSelectedTool(element.toolId); setValues({ ...element.settings });
    setShowAnimationPicker(false); setEditingAnimationIndex(null);
  }

  function stopEditingElement() {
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
        <div className="brand"><div className="brand-mark">GB</div><div><strong>GB FRAMEWORK</strong><span>STUDIO</span></div></div>
        <div className="studio-project"><small>PROYECTO ACTUAL</small><strong>{project.name}</strong><span>{project.target.toUpperCase()} · Visual-first</span></div>
        <div className="tool-nav-heading">HERRAMIENTAS</div>
          <div className="tool-group"><div className="tool-group-title">Recursos</div><button className={`tool-nav-item ${selectedTool === 'sprite-editor' ? 'active' : ''}`} onClick={() => { setSelectedTool('sprite-editor'); stopEditingElement(); }} type="button"><span>▦</span>Editor de sprites</button><button className={`tool-nav-item ${selectedTool === 'sprite-sheet-extractor' ? 'active' : ''}`} onClick={() => { setSelectedTool('sprite-sheet-extractor'); stopEditingElement(); }} type="button"><span>▧</span>Extractor de sprite sheets</button><button className={`tool-nav-item ${selectedTool === 'emulator' ? 'active' : ''}`} onClick={() => { setSelectedTool('emulator'); stopEditingElement(); }} type="button"><span>▶</span>Ejecutar juego</button></div>
          {['Juego', 'Pantallas'].map((category) => <div className="tool-group" key={category}>
          <div className="tool-group-title">{category}</div>
          {tools.filter((tool) => tool.category === category).map((tool) => <button key={tool.id} className={`tool-nav-item ${selectedTool === tool.id ? 'active' : ''}`} onClick={() => { setSelectedTool(tool.id); stopEditingElement(); }} type="button"><span>{tool.icon}</span>{tool.title}</button>)}
        </div>)}
        <div className="studio-sidebar-footer"><span className="status-dot" />{saveState}</div>
      </aside>
      <main className="studio-main">
        <header className="studio-topbar"><div><span>{project.name}</span><b>/</b><strong>Diseño del juego</strong></div><div className="studio-top-actions"><span className="target-pill">{project.target.toUpperCase()}</span><span className="design-save-status">{saveState}</span></div></header>
        <div className="studio-workspace">
          {selectedTool === 'emulator' ? rom ? <EmulatorPanel romBase64={rom.romBase64} romName={rom.romName} romPath={rom.romPath} onRebuild={buildGameRom} /> : <section className="build-preview-panel"><div className="tool-icon-large">▶</div><div className="eyebrow">PROBAR TU JUEGO</div><h1>Compila y ejecuta</h1><p>Se generará una ROM real con GBDK a partir del personaje, sus animaciones, controles y físicas.</p><button className="add-element-button" type="button" disabled={buildingRom} onClick={buildGameRom}>{buildingRom ? 'Compilando ROM…' : '▶ Construir ROM y ejecutar'}</button>{romMessage && <div className={`build-preview-message ${romError ? 'error' : ''}`} role="status">{romMessage}</div>}</section> : selectedTool === 'sprite-editor' ? <SpriteEditor target={project.target} projectPath={project.path} /> : selectedTool === 'sprite-sheet-extractor' ? <SpriteSheetExtractor target={project.target} projectPath={project.path} /> : <><section className="tool-panel">
             <div className="tool-panel-heading"><span className="tool-icon-large">{activeTool.icon}</span><div><div className="eyebrow">{selectedElementId ? 'EDITANDO ELEMENTO' : `HERRAMIENTA · ${activeTool.category.toUpperCase()}`}</div><h1>{selectedElementId ? elements.find((element) => element.id === selectedElementId)?.title ?? activeTool.title : activeTool.title}</h1><p>{selectedElementId ? 'Modifica sus propiedades y guarda los cambios.' : activeTool.description}</p></div>{selectedElementId && <button className="sprite-export-c" type="button" onClick={stopEditingElement}>Cerrar edición</button>}</div>
             <form className={`tool-form ${activeTool.id === 'character' ? 'character-tool-form' : ''}`} onSubmit={addElement}>
              {activeTool.fields.map((field) => <label key={field.key} className={`design-field ${field.type === 'checkbox' ? 'checkbox-field' : ''}`}>
                <span>{field.label}</span>
                {activeTool.id === 'movement' && field.key === 'characterId' ? <select value={String(values.characterId ?? '')} required onChange={(event) => setValues({ ...values, characterId: event.target.value, animationName: '' })}><option value="">Selecciona el personaje…</option>{elements.filter((element) => element.toolId === 'character').map((element) => <option key={element.id} value={element.id}>{element.title}</option>)}</select>
                  : activeTool.id === 'movement' && field.key === 'animationName' ? <select value={String(values.animationName ?? '')} onChange={(event) => setValues({ ...values, animationName: event.target.value })}><option value="">Físicas base del personaje</option>{physicsAnimations.map((animation) => <option key={animation.name} value={animation.name}>{animation.name}</option>)}</select>
                    : field.type === 'textarea' ? <textarea rows={3} value={String(values[field.key] ?? field.defaultValue ?? '')} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })} />
                  : field.type === 'select' ? <select value={String(values[field.key] ?? field.options?.[0] ?? '')} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })}>{field.options?.map((option) => <option key={option}>{option}</option>)}</select>
                    : field.type === 'checkbox' ? <input type="checkbox" checked={Boolean(values[field.key] ?? field.defaultValue)} onChange={(event) => setValues({ ...values, [field.key]: event.target.checked })} />
                      : <input type={field.type ?? 'text'} value={String(values[field.key] ?? field.defaultValue ?? '')} onChange={(event) => setValues({ ...values, [field.key]: field.type === 'number' ? Number(event.target.value) : event.target.value })} />}
               </label>)}
              {activeTool.id === 'character' && <section className="character-animation-field"><div className="character-animation-heading"><div><strong>Animaciones</strong><small>Asigna secuencias creadas con los sprites guardados.</small></div><button type="button" className="sprite-export-c" onClick={beginAddAnimation}>＋ Añadir animación</button></div>
                 {characterAnimations.length > 0 && <div className="character-animation-list">{characterAnimations.map((animation, index) => <div className="character-animation-row" key={`${animation.name}-${index}`}><button type="button" className="character-animation-edit" onClick={() => openAnimationEditor(index)}><strong>{animation.name} · {animation.fps ?? 8} FPS</strong><small>{animation.spriteIds.map((id) => spriteAssets.find((asset) => asset.id === id)?.name ?? 'Sprite eliminado').join(' → ')}</small><span>Editar frames y FPS</span></button><button type="button" aria-label={`Eliminar animación ${animation.name}`} onClick={() => removeCharacterAnimation(index)}>×</button></div>)}</div>}
                 {showAnimationPicker && <div className="character-animation-picker"><label className="design-field"><span>Nombre de la animación</span><input value={animationName} onChange={(event) => setAnimationName(event.target.value)} placeholder="Ej. Idle, Walk, Jump" /></label><div className="design-field"><span>Frames · {selectedSpriteIds.length} elegidos</span><div className="sprite-frame-multiselect">{spriteAssets.map((asset) => <label className="sprite-frame-option" key={asset.id}><input type="checkbox" checked={selectedSpriteIds.includes(asset.id)} onChange={(event) => setSelectedSpriteIds((current) => event.target.checked ? [...current, asset.id] : current.filter((id) => id !== asset.id))} /><span><strong>{asset.className}</strong><small>{asset.name} · {asset.width}×{asset.height}</small></span></label>)}{spriteAssets.length === 0 && <small className="character-no-sprites">No hay sprites guardados. Crea y guarda frames en el Editor de sprites primero.</small>}</div></div><label className="design-field character-fps-field"><span>Velocidad de animación</span><input type="number" min="1" max="24" value={characterAnimationFps} onChange={(event) => setCharacterAnimationFps(Math.max(1, Math.min(24, Number(event.target.value) || 1)))} /><small>Frames por segundo</small></label><button type="button" className="add-element-button" disabled={!animationName.trim() || selectedSpriteIds.length === 0} onClick={addCharacterAnimation}>{editingAnimationIndex === null ? 'Guardar animación' : 'Guardar cambios de animación'} ({selectedSpriteIds.length} frames)</button></div>}
                 {characterAnimations.length > 0 && <div className="character-controls-config"><div className="character-controls-heading"><strong>Controles del personaje</strong><small>Sin input entra en reposo; puedes mapear cada dirección a una animación.</small></div><div className="character-control-defaults"><label><span>Animación idle</span><select value={characterControls.idleAnimation} onChange={(event) => updateCharacterControls({ idleAnimation: event.target.value })}><option value="">Sin animación idle</option>{characterAnimations.map((animation) => <option key={animation.name}>{animation.name}</option>)}</select></label><label><span>Espera antes de idle (ms)</span><input type="number" min="0" max="10000" step="100" value={characterControls.idleDelayMs} onChange={(event) => updateCharacterControls({ idleDelayMs: Math.max(0, Number(event.target.value) || 0) })} /></label><label><span>Animación de movimiento predeterminada</span><select value={characterControls.moveAnimation} onChange={(event) => updateCharacterControls({ moveAnimation: event.target.value })}><option value="">Sin animación de movimiento</option>{characterAnimations.map((animation) => <option key={animation.name}>{animation.name}</option>)}</select></label></div><div className="character-control-bindings"><strong>Input para cada animación</strong>{characterAnimations.map((animation) => <label key={animation.name}><span>{animation.name}</span><select value={characterControls.bindings[animation.name] ?? (animation.name === characterControls.moveAnimation ? 'D-pad' : '')} onChange={(event) => updateCharacterControls({ bindings: { [animation.name]: event.target.value } })}><option value="">Automática / sin input</option><option value="D-pad">Cualquier dirección del D-pad</option><option value="D-pad ↑">D-pad arriba</option><option value="D-pad ↓">D-pad abajo</option><option value="D-pad ←">D-pad izquierda</option><option value="D-pad →">D-pad derecha</option><option value="A">Botón A</option><option value="B">Botón B</option><option value="A + B">A + B</option><option value="Start">Start</option><option value="Select">Select</option></select></label>)}</div></div>}
                </section>}
              {activeTool.id === 'movement' && elements.every((element) => element.toolId !== 'character') && <p className="movement-character-hint">Primero añade y guarda un personaje. Luego selecciónalo aquí para crear físicas base o asociadas a una animación.</p>}
              <button className="add-element-button" type="submit">{selectedElementId ? 'Guardar cambios del elemento' : <><span>＋</span> Añadir {activeTool.title.toLowerCase()} al juego</>}</button>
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
      <aside className="sidebar"><div className="brand"><div className="brand-mark">GB</div><div><strong>GB FRAMEWORK</strong><span>STUDIO</span></div></div><div className="side-section">WORKSPACE</div><button className="nav-item active"><span className="nav-icon">＋</span> Nuevo proyecto</button><button className="nav-item" type="button" onClick={openProject}><span className="nav-icon">▣</span> Abrir proyecto</button><div className="sidebar-bottom"><span className="status-dot" /> Framework v0.1.0</div></aside>
      <main className="main-area"><header className="topbar"><span>INICIO</span><div className="topbar-right"><span className="online-dot" /> Entorno listo</div></header><section className="content"><div className="intro"><div className="eyebrow">TU PRÓXIMA AVENTURA EMPIEZA AQUÍ</div><h1>Crea un nuevo juego</h1><p>Configura tu proyecto y empieza a construir para la consola portátil clásica.</p></div>
        <form className="project-card" onSubmit={submit}><div className="card-heading"><div><h2>Configuración del proyecto</h2><p>Elige el nombre, destino y plataforma de tu juego.</p></div><div className="step-badge">01 <span>/ 01</span></div></div>
          <label className="field-label" htmlFor="project-name">NOMBRE DEL PROYECTO</label><div className="input-wrap"><span className="input-symbol">▧</span><input id="project-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="MiJuego" required pattern="[A-Za-z0-9_-]+" /><span className="input-suffix">.gbfw</span></div><div className="hint">Usa letras, números, guiones o guion bajo.</div>
          <label className="field-label location-label" htmlFor="project-location">UBICACIÓN</label><div className="location-row"><div className="input-wrap location-input"><span className="input-symbol">⌖</span><input id="project-location" value={parentDirectory} readOnly placeholder="Selecciona dónde guardar el proyecto" required /><span className="path-preview">/{name || 'MiJuego'}</span></div><button className="browse-button" type="button" onClick={chooseFolder}>Explorar</button></div>
          <label className="field-label target-label">PLATAFORMA DE DESTINO</label><div className="target-options"><button type="button" className={`target-card ${target === 'gb' ? 'selected' : ''}`} onClick={() => setTarget('gb')} aria-pressed={target === 'gb'}><span className="console-icon monochrome"><i /><i /><i /></span><span className="target-copy"><strong>Game Boy</strong><small>Clásico · 4 tonos</small></span><span className="radio" /></button><button type="button" className={`target-card ${target === 'gbc' ? 'selected' : ''}`} onClick={() => setTarget('gbc')} aria-pressed={target === 'gbc'}><span className="console-icon color"><i /><i /><i /></span><span className="target-copy"><strong>Game Boy Color</strong><small>Color · 32.768 colores</small></span><span className="radio" /></button></div>
          <div className="card-footer"><div className="starter-note"><span>✦</span><div><strong>Diseña tu juego de forma visual</strong><small>Personajes, escenas, físicas, enemigos y pantallas.</small></div></div><button className="create-button" type="submit" disabled={busy || !parentDirectory || !name.trim()}>{busy ? 'Creando…' : 'Crear proyecto'} <span>→</span></button></div>{message && <div className={`feedback ${error ? 'feedback-error' : 'feedback-success'}`} role="status">{message}</div>}
        </form><footer className="page-footer"><span>GB FRAMEWORK <b>•</b> DESARROLLO PARA GAME BOY</span><span>Hecho para crear, jugar y compartir.</span></footer></section></main>
    </div>
  );
}
