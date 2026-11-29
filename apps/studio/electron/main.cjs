const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createHash } = require('node:crypto');
const { inflateRawSync } = require('node:zlib');
const { PNG } = require('pngjs');
const execFileAsync = promisify(execFile);
const recentProjectsPath = path.join(app.getPath('userData'), 'recent-projects.json');
const validTargets = ['gb', 'gbc'];

async function readRecentProjects() {
  try {
    const entries = JSON.parse(await fs.readFile(recentProjectsPath, 'utf8'));
    if (!Array.isArray(entries)) return [];
    return entries.filter((entry) => entry && typeof entry.path === 'string' && path.isAbsolute(entry.path)
      && typeof entry.name === 'string' && validTargets.includes(entry.target) && typeof entry.lastOpenedAt === 'number');
  } catch { return []; }
}

async function writeRecentProjects(entries) {
  await fs.mkdir(path.dirname(recentProjectsPath), { recursive: true });
  await fs.writeFile(recentProjectsPath, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
}

function readZipEntries(value) {
  const archive = Buffer.from(value);
  if (archive.length < 22 || archive.length > 128 * 1024 * 1024) throw new Error('El ZIP está vacío o supera el límite de 128 MB.');
  let endOffset = -1;
  const searchStart = Math.max(0, archive.length - 65_557);
  for (let offset = archive.length - 22; offset >= searchStart; offset--) {
    if (archive.readUInt32LE(offset) === 0x06054b50) { endOffset = offset; break; }
  }
  if (endOffset < 0) throw new Error('El archivo seleccionado no es un ZIP válido.');
  const totalEntries = archive.readUInt16LE(endOffset + 10);
  const centralOffset = archive.readUInt32LE(endOffset + 16);
  if (totalEntries > 4096) throw new Error('El ZIP contiene demasiados archivos.');
  const files = [];
  let cursor = centralOffset, totalUncompressed = 0;
  for (let entryIndex = 0; entryIndex < totalEntries; entryIndex++) {
    if (cursor + 46 > archive.length || archive.readUInt32LE(cursor) !== 0x02014b50) throw new Error('El ZIP tiene un directorio central dañado.');
    const flags = archive.readUInt16LE(cursor + 8), method = archive.readUInt16LE(cursor + 10);
    const compressedSize = archive.readUInt32LE(cursor + 20), uncompressedSize = archive.readUInt32LE(cursor + 24);
    const fileNameLength = archive.readUInt16LE(cursor + 28), extraLength = archive.readUInt16LE(cursor + 30), commentLength = archive.readUInt16LE(cursor + 32);
    const localOffset = archive.readUInt32LE(cursor + 42);
    const fileName = archive.toString('utf8', cursor + 46, cursor + 46 + fileNameLength).replace(/\\/g, '/');
    cursor += 46 + fileNameLength + extraLength + commentLength;
    if (fileName.endsWith('/')) continue;
    if (fileName.startsWith('/') || fileName.split('/').some((part) => part === '..')) throw new Error('El ZIP contiene una ruta de archivo no válida.');
    const extension = path.posix.extname(fileName).toLowerCase();
    const isReadme = /^readme(?:\.[^.]+)?$/i.test(path.posix.basename(fileName));
    if (!['.png', '.json', '.md', '.txt'].includes(extension) && !isReadme) continue;
    if (flags & 1) throw new Error('No se admiten ZIP protegidos con contraseña.');
    if (uncompressedSize > 32 * 1024 * 1024) throw new Error(`El archivo ${path.posix.basename(fileName)} supera 32 MB.`);
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > 128 * 1024 * 1024) throw new Error('El contenido descomprimido del ZIP supera 128 MB.');
    if (localOffset + 30 > archive.length || archive.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`No se pudo leer ${path.posix.basename(fileName)} del ZIP.`);
    const localNameLength = archive.readUInt16LE(localOffset + 26), localExtraLength = archive.readUInt16LE(localOffset + 28);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = archive.subarray(dataOffset, dataOffset + compressedSize);
    let data;
    if (method === 0) data = Buffer.from(compressed);
    else if (method === 8) data = inflateRawSync(compressed, { maxOutputLength: 32 * 1024 * 1024 });
    else throw new Error(`El ZIP usa un método de compresión no compatible (${method}).`);
    if (data.length !== uncompressedSize) throw new Error(`El tamaño de ${path.posix.basename(fileName)} no coincide con el directorio ZIP.`);
    files.push({ name: fileName, data });
  }
  return files;
}

function fontCreditsFromReadme(readme, packageName) {
  if (!readme) return [];
  const lines = readme.replace(/^\uFEFF/, '').split(/\r?\n/);
  const sections = [];
  for (let index = 0; index < lines.length; index++) {
    const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(lines[index])
      || (index + 1 < lines.length && /^\s*(Credits?|Attributions?|Font licenses?[^\n]*?)\s*:?[\s]*$/i.test(lines[index]) && /^\s*[-=]{3,}\s*$/.test(lines[index + 1]) ? [null, lines[index].trim()] : null);
    if (!heading || !/credit|attribution|license/i.test(heading[1])) continue;
    const headingName = heading[1].replace(/[*_`]/g, '').trim();
    let sectionEnd = index + 1;
    while (sectionEnd < lines.length && !/^\s{0,3}#{1,6}\s+/.test(lines[sectionEnd])) sectionEnd++;
    const section = lines.slice(index + 1, sectionEnd).map((line) => line.trim()).filter((line) => line && !/^[-=]{3,}$/.test(line));
    let paragraph = [];
    const flush = () => {
      if (!paragraph.length) return;
      const text = paragraph.join(' ').replace(/^[-*+•]\s+/, '').replace(/^\d+[.)]\s+/, '').replace(/\[(.*?)\]\((.*?)\)/g, '$1').replace(/[*_`]/g, '').trim();
      if (text) sections.push({ id: createHash('sha1').update(`${packageName}\n${headingName}\n${text}`).digest('hex').slice(0, 16), source: packageName, section: headingName, text });
      paragraph = [];
    };
    for (const line of section) {
      if (/^[-*+•]\s+|^\d+[.)]\s+/.test(line)) { flush(); paragraph.push(line); flush(); }
      else paragraph.push(line);
    }
    flush();
    index = sectionEnd - 1;
  }
  return sections;
}

function gbStudioFontTiles(imageData) {
  const decoded = PNG.sync.read(imageData);
  if (decoded.width !== 128 || decoded.height !== 112) throw new Error(`La fuente ${decoded.width}×${decoded.height} no tiene el tamaño GB Studio esperado (128×112).`);
  const shades = new Uint8Array(decoded.width * decoded.height);
  for (let pixel = 0; pixel < shades.length; pixel++) {
    const offset = pixel * 4, alpha = decoded.data[offset + 3];
    if (alpha < 16) { shades[pixel] = 0; continue; }
    const red = decoded.data[offset], green = decoded.data[offset + 1], blue = decoded.data[offset + 2];
    if (red > 230 && blue > 230 && green < 40) { shades[pixel] = 0; continue; }
    const luminance = Math.round((red * 299 + green * 587 + blue * 114) / 1000);
    shades[pixel] = luminance > 190 ? 0 : luminance > 115 ? 1 : luminance > 45 ? 2 : 3;
  }
  const bytes = [];
  for (let tileIndex = 0; tileIndex < 224; tileIndex++) {
    const tileX = (tileIndex % 16) * 8, tileY = Math.floor(tileIndex / 16) * 8;
    for (let y = 0; y < 8; y++) {
      let high = 0, low = 0;
      for (let x = 0; x < 8; x++) {
        const shade = shades[(tileY + y) * decoded.width + tileX + x];
        high |= ((shade >> 1) & 1) << (7 - x);
        low |= (shade & 1) << (7 - x);
      }
      bytes.push(high, low);
    }
  }
  return Buffer.from(bytes);
}

async function importFontZip(_event, { projectPath, fileName, data }) {
  if (typeof projectPath !== 'string' || !path.isAbsolute(projectPath) || typeof fileName !== 'string' || !fileName.toLowerCase().endsWith('.zip') || !data) {
    throw new Error('Selecciona un ZIP de fuentes y un proyecto válido.');
  }
  const resolvedProject = await fs.realpath(projectPath);
  await fs.access(path.join(resolvedProject, 'gbfw.project.json'));
  const archiveFiles = readZipEntries(data);
  const readmeFile = archiveFiles.find((file) => /^readme(?:\.[^.]+)?$/i.test(path.posix.basename(file.name)));
  const readme = readmeFile?.data.toString('utf8') ?? '';
  const packageName = path.basename(fileName, path.extname(fileName));
  const jsonByStem = new Map(archiveFiles.filter((file) => path.posix.extname(file.name).toLowerCase() === '.json')
    .map((file) => [path.posix.basename(file.name, path.posix.extname(file.name)).toLowerCase(), file]));
  const fontFiles = archiveFiles.filter((file) => path.posix.extname(file.name).toLowerCase() === '.png');
  const fonts = [];
  const assetDirectory = path.join(resolvedProject, 'assets', 'fonts');
  await fs.mkdir(assetDirectory, { recursive: true });
  for (const imageFile of fontFiles) {
    let png;
    try { png = PNG.sync.read(imageFile.data); } catch { continue; }
    if (png.width !== 128 || png.height !== 112) continue;
    if (fonts.length >= 128) throw new Error('El ZIP contiene más de 128 fuentes compatibles. Divide el paquete en varios ZIP.');
    const stem = path.posix.basename(imageFile.name, path.posix.extname(imageFile.name));
    const jsonFile = jsonByStem.get(stem.toLowerCase());
    let definition = {};
    if (jsonFile) {
      try { definition = JSON.parse(jsonFile.data.toString('utf8')); }
      catch { throw new Error(`El JSON de mapeo de ${stem} no contiene JSON válido.`); }
    }
    const name = String(definition.name || stem).trim().slice(0, 100) || stem;
    const id = createHash('sha1').update(imageFile.data).update(jsonFile?.data ?? Buffer.alloc(0)).digest('hex').slice(0, 12);
    const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'font';
    const imageName = `${slug}-${id}.png`, definitionName = `${slug}-${id}.json`;
    const mapping = {};
    if (definition.mapping && typeof definition.mapping === 'object' && !Array.isArray(definition.mapping)) {
      for (const [character, tile] of Object.entries(definition.mapping)) {
        const index = Number(tile);
        if (character && Number.isInteger(index) && index >= 0 && index < 224) mapping[character] = index;
      }
    }
    const savedDefinition = { ...definition, name, ...(Object.keys(mapping).length ? { mapping } : {}) };
    await fs.writeFile(path.join(assetDirectory, imageName), imageFile.data);
    await fs.writeFile(path.join(assetDirectory, definitionName), `${JSON.stringify(savedDefinition, null, 2)}\n`, 'utf8');
    fonts.push({ id, name, source: packageName, image: `assets/fonts/${imageName}`, definition: `assets/fonts/${definitionName}`, tiles: gbStudioFontTiles(imageFile.data).toString('base64'), mapping });
  }
  if (!fonts.length) throw new Error('No se encontraron fuentes compatibles. GB Studio requiere PNG de 128×112 píxeles y un JSON opcional con mapping.');
  return { packageName, fonts, credits: fontCreditsFromReadme(readme, packageName), readmeName: readmeFile?.name ?? '' };
}

async function rememberProject(entry) {
  try {
    const entries = await readRecentProjects();
    const next = [{ ...entry, lastOpenedAt: Date.now() }, ...entries.filter((item) => path.resolve(item.path) !== path.resolve(entry.path))]
      .sort((left, right) => right.lastOpenedAt - left.lastOpenedAt);
    await writeRecentProjects(next);
  } catch { return; }
}

async function loadProject(projectPath) {
  if (typeof projectPath !== 'string' || !path.isAbsolute(projectPath)) throw new Error('La ruta del proyecto no es válida.');
  const resolvedProject = await fs.realpath(projectPath);
  let config;
  try {
    config = JSON.parse(await fs.readFile(path.join(resolvedProject, 'gbfw.project.json'), 'utf8'));
  } catch {
    throw new Error('La carpeta seleccionada no contiene un proyecto válido (falta gbfw.project.json).');
  }
  if (typeof config.name !== 'string' || !validTargets.includes(config.target?.platform)) {
    throw new Error('La configuración del proyecto no tiene un nombre o plataforma GB/GBC válida.');
  }
  let design = { elements: [] };
  try {
    design = JSON.parse(await fs.readFile(path.join(resolvedProject, 'game.design.json'), 'utf8'));
    if (!Array.isArray(design.elements)) throw new Error('El archivo de diseño no contiene una lista de elementos válida.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const loaded = { path: resolvedProject, name: config.name, target: config.target.platform, elements: design.elements };
  await rememberProject({ path: loaded.path, name: loaded.name, target: loaded.target });
  return loaded;
}

function buildPreviewSource(design, spriteAssets, target) {
  const characters = design.elements.filter((element) => element.toolId === 'character');
  const character = characters[0];
  if (!character) throw new Error('Añade un personaje al diseño antes de ejecutar el juego.');
  const scene = design.elements.find((element) => element.toolId === 'scene');
  const creditsScreen = design.elements.find((element) => element.toolId === 'credits');
  let importedFonts = [];
  try { importedFonts = JSON.parse(String(creditsScreen?.settings?.fonts || '[]')); if (!Array.isArray(importedFonts)) importedFonts = []; }
  catch { throw new Error('La biblioteca de fuentes importadas no tiene un formato válido.'); }
  const sceneActions = (() => {
    try { const actions = JSON.parse(String(scene?.settings?.actions || '[]')); return Array.isArray(actions) ? actions : []; }
    catch { throw new Error('La secuencia de la escena no tiene un formato válido.'); }
  })();
  const clearActorsAtStart = Boolean(scene?.settings?.clearActorsAtStart ?? true);
  const level = design.elements.find((element) => element.toolId === 'level' && element.id === String(scene?.settings?.levelId || ''))
    || design.elements.find((element) => element.toolId === 'level');
  const levelWidth = Math.max(20, Math.min(40, Number.parseInt(String(level?.settings?.size || '20'), 10) || 20));
  let levelTiles = [];
  try { const parsed = JSON.parse(String(level?.settings?.mapData || '[]')); if (Array.isArray(parsed)) levelTiles = parsed; }
  catch { throw new Error('El mapa del nivel no tiene un formato válido.'); }
  const levelMap = Array.from({ length: 32 * 18 }, (_, index) => {
    const x = index % 32, y = Math.floor(index / 32);
    return x < levelWidth ? Math.max(0, Math.min(3, Number(levelTiles[y * levelWidth + x]) || 0)) : 0;
  });
  const hasLevelMap = Boolean(level);
  const clearDialogueCode = hasLevelMap ? 'HIDE_WIN; set_bkg_tiles(0, 0, 32, 18, level_map);' : 'HIDE_WIN; cls();';
  const levelMapSource = hasLevelMap ? `
const uint8_t level_tiles[64] = {
  ${Array.from({ length: 64 }, (_, i) => {
    const tile = Math.floor(i / 16), row = Math.floor((i % 16) / 2), byte = i % 2;
    if (tile === 0) return '0x00';
    if (tile === 1) return byte === 0 ? '0x00' : '0xff';
    if (tile === 2) return row < 2 ? (byte === 0 ? '0xff' : '0x00') : (byte === 0 ? '0x00' : '0xff');
    return '0xff';
  }).join(', ')}
};
const uint8_t level_map[576] = { ${levelMap.join(', ')} };
` : '';
  let animations, controls;
  try { animations = JSON.parse(String(character.settings?.animations || '[]')); }
  catch { throw new Error('Las animaciones del personaje no tienen un formato válido.'); }
  try { controls = JSON.parse(String(character.settings?.controls || '{}')); } catch { controls = {}; }
  if (!Array.isArray(animations) || animations.length === 0) throw new Error('Añade una animación al personaje antes de ejecutar el juego.');
  const motionSets = design.elements.filter((element) => element.toolId === 'movement' && (!element.settings?.characterId || element.settings.characterId === character.id));
  const movementRules = motionSets.flatMap((element) => {
    try {
      const rules = JSON.parse(String(element.settings?.animationRules || '[]'));
      return Array.isArray(rules) ? rules : [];
    } catch { return []; }
  });
  const findMotionRule = (name) => movementRules.find((rule) => String(rule.animationName || '') === name);
  const records = characters.flatMap((actor, actorIndex) => {
    let actorAnimations;
    try { actorAnimations = JSON.parse(String(actor.settings?.animations || '[]')); }
    catch { throw new Error(`Las animaciones de “${actor.settings?.name || actor.title}” no tienen un formato válido.`); }
    if (!Array.isArray(actorAnimations) || actorAnimations.length === 0) throw new Error(`Añade una animación a “${actor.settings?.name || actor.title}” para usarlo en la escena.`);
    return actorAnimations.map((animation) => {
      if (!Array.isArray(animation.spriteIds) || animation.spriteIds.length === 0) throw new Error(`La animación “${animation.name}” no contiene frames.`);
      const frames = animation.spriteIds.map((id) => {
        const asset = spriteAssets.find((item) => item.id === id);
        if (!asset) throw new Error('Uno de los frames de la animación ya no está en la biblioteca de sprites.');
        if (![8, 16, 32].includes(asset.width) || ![8, 16, 32].includes(asset.height)) throw new Error(`El frame “${asset.name}” tiene dimensiones no compatibles con el hardware.`);
        if (!Array.isArray(asset.pixels) || asset.pixels.length !== asset.width * asset.height) throw new Error(`El frame “${asset.name}” tiene datos de píxeles incompletos.`);
        return asset;
      });
      const rule = actorIndex === 0 ? findMotionRule(animation.name) : undefined;
      const motion = actorIndex === 0 ? motionSets.find((item) => String(item.settings.animationName || '') === animation.name) || motionSets.find((item) => !String(item.settings.animationName || '')) : undefined;
      return { animation, frames, motion, rule, actorId: actor.id, actorIndex };
    });
  });
  const idleIndex = Math.max(0, records.findIndex(({ animation, actorIndex }) => actorIndex === 0 && (animation.name === controls.idleAnimation || /idle|reposo/i.test(animation.name))));
  const foundMove = records.findIndex(({ animation, actorIndex }) => actorIndex === 0 && (animation.name === controls.moveAnimation || /walk|run|caminar/i.test(animation.name)));
  let moveIndex = foundMove >= 0 ? foundMove : idleIndex;
  const allFrames = records.flatMap((record, animationIndex) => record.frames.map((asset) => ({ asset, animationIndex })));
  const width = Math.max(...allFrames.map(({ asset }) => asset.width));
  const height = Math.max(...allFrames.map(({ asset }) => asset.height));
  const tileColumns = width / 8, tileRows = height / 8;
  const tilesPerFrame = tileColumns * tileRows;
  if (tilesPerFrame * characters.length > 40) throw new Error('Los personajes de la escena superan el límite de sprites por frame de Game Boy.');
  const totalTiles = tilesPerFrame * allFrames.length;
  if (totalTiles > 251) throw new Error('Las animaciones superan la memoria disponible. Reduce el número o el tamaño de los frames.');
  const tileBytes = [];
  for (const { asset: frame } of allFrames) {
    for (let tileY = 0; tileY < height; tileY += 8) for (let tileX = 0; tileX < width; tileX += 8) {
      for (let y = 0; y < 8; y++) {
        let low = 0, high = 0;
        for (let x = 0; x < 8; x++) {
          const sourceX = tileX + x, sourceY = tileY + y;
          const shade = sourceX < frame.width && sourceY < frame.height
            ? Math.max(0, Math.min(3, Number(frame.pixels[sourceY * frame.width + sourceX]) || 0)) : 0;
          low |= (shade & 1) << (7 - x);
          high |= ((shade >> 1) & 1) << (7 - x);
        }
        tileBytes.push(`0x${high.toString(16).padStart(2, '0')}`, `0x${low.toString(16).padStart(2, '0')}`);
      }
    }
  }
  const colors = allFrames[0].asset.colors || ['#ffffff', '#aaaaaa', '#555555', '#000000'];
  const palette = colors.slice(0, 4).map((hex) => {
    const match = /^#?([\da-f]{6})$/i.exec(hex);
    const value = match ? match[1] : 'ffffff';
    const r = Math.floor(parseInt(value.slice(0, 2), 16) / 8);
    const g = Math.floor(parseInt(value.slice(2, 4), 16) / 8);
    const b = Math.floor(parseInt(value.slice(4, 6), 16) / 8);
    return `RGB(${r}, ${g}, ${b})`;
  });
  const animationStarts = [], animationLengths = [], animationDelays = [];
  const animationSpeeds = [], animationAccelerations = [], animationGravities = [], animationJumps = [], animationModes = [], returnAnimations = [];
  let frameOffset = 0;
  for (const { animation, frames, motion, rule, actorIndex } of records) {
    animationStarts.push(frameOffset); animationLengths.push(frames.length); frameOffset += frames.length;
    animationDelays.push(Math.max(1, Math.round(60 / Math.max(1, Math.min(24, Number(animation.fps) || 8)))));
    animationSpeeds.push(Math.max(1, Math.min(8, Math.round(Number(rule?.speed ?? motion?.settings.speed ?? 2) || 2))));
    animationAccelerations.push(Math.max(1, Math.min(255, Math.round((Number(rule?.acceleration ?? motion?.settings.acceleration ?? 0.5) || 0.5) * 100))));
    const mode = String(rule?.mode ?? motion?.settings.mode ?? 'Plataformas');
    const gravity = mode === 'Vista superior' ? 0 : Number(rule?.gravity ?? motion?.settings.gravity ?? 0) || 0;
    const weight = Math.max(0.1, Math.min(10, Number(rule?.weight ?? motion?.settings.weight ?? 1) || 1));
    animationGravities.push(Math.max(0, Math.min(1000, Math.round(gravity * weight * 100))));
    animationJumps.push(Math.max(1, Math.min(12, Math.round(Number(rule?.jump ?? motion?.settings.jump ?? 4) || 4))));
    animationModes.push(mode === 'Vista superior' ? 1 : 0);
    const returnName = String(rule?.returnAnimation ?? rule?.releaseAnimation ?? '');
    const returnIndex = returnName ? records.findIndex(({ animation: item, actorIndex: itemActor }) => itemActor === actorIndex && item.name === returnName) : -1;
    returnAnimations.push(returnIndex >= 0 ? returnIndex : 255);
  }
  const actorIdleAnimations = characters.map((actor, actorIndex) => {
    let actorControls = {};
    if (actorIndex === 0) actorControls = controls;
    else { try { actorControls = JSON.parse(String(actor.settings?.controls || '{}')); } catch { actorControls = {}; } }
    const actorRecords = records.map((record, index) => ({ record, index })).filter(({ record }) => record.actorIndex === actorIndex);
    const idle = actorRecords.find(({ record }) => record.animation.name === actorControls.idleAnimation || /idle|reposo/i.test(record.animation.name));
    return idle?.index ?? actorRecords[0]?.index ?? 0;
  });
  const baseMotion = motionSets.find((item) => !String(item.settings.animationName || ''));
  const baseSpeed = Math.max(1, Math.min(8, Math.round(Number(baseMotion?.settings.speed) || 2)));
  const idleDelayFrames = Math.max(0, Math.min(600, Math.round((Number(controls.idleDelayMs) || 2000) * 60 / 1000)));
  const actionBindings = new Map();
  const directionCodes = { 'D-pad ↑': 'J_UP', 'D-pad ↓': 'J_DOWN', 'D-pad ←': 'J_LEFT', 'D-pad →': 'J_RIGHT' };
  const directionTargets = { J_UP: moveIndex, J_DOWN: moveIndex, J_LEFT: moveIndex, J_RIGHT: moveIndex };
  let explicitVerticalMovement = false;
  function mapAnimationInput(name, input) {
    const index = records.findIndex((record) => record.animation.name === name);
    if (index < 0) return;
    if (input === 'D-pad') {
      moveIndex = index;
      for (const direction of Object.keys(directionTargets)) directionTargets[direction] = index;
    } else if (directionCodes[input]) {
      const direction = directionCodes[input];
      directionTargets[direction] = index;
      if (direction === 'J_UP' || direction === 'J_DOWN') explicitVerticalMovement = true;
    }
    else actionBindings.set(name, input);
  }
  for (const [name, input] of Object.entries(controls.bindings || {})) mapAnimationInput(name, input);
  for (const rule of movementRules) {
    const name = String(rule.animationName || ''), input = String(rule.input || 'Automático');
    if (name && input !== 'Automático') mapAnimationInput(name, input);
  }
  for (const motion of motionSets) {
    const name = String(motion.settings.animationName || ''), input = String(motion.settings.input || 'Automático');
    if (name && input !== 'Automático') mapAnimationInput(name, input);
  }
  const inputCode = { A: 'J_A', B: 'J_B', 'A + B': 'J_A | J_B', Start: 'J_START', Select: 'J_SELECT' };
  const actions = [...actionBindings.entries()].map(([name, input]) => {
    const index = records.findIndex((record) => record.animation.name === name);
    if (index < 0 || !inputCode[input] || index === idleIndex) return null;
    const condition = input === 'A + B' ? '((keys & J_A) && (keys & J_B))' : `(keys & ${inputCode[input]})`;
    const jump = /jump|salto/i.test(name) ? `velocity_y = -(int16_t)(${animationJumps[index]} * 100);` : '';
    return { index, condition, jump };
  }).filter(Boolean).sort((a, b) => Number(b.condition.includes('&&')) - Number(a.condition.includes('&&')));
  const triggerCode = actions.map((action, index) => `        ${index === 0 ? 'if' : 'else if'} (${action.condition}) { requested_animation = ${action.index}; ${action.jump} }`).join('\n');
  const directionTriggerCode = `        if (requested_animation == 255) {\n            if (keys & J_UP) requested_animation = ${directionTargets.J_UP};\n            else if (keys & J_DOWN) requested_animation = ${directionTargets.J_DOWN};\n            else if (keys & J_LEFT) requested_animation = ${directionTargets.J_LEFT};\n            else if (keys & J_RIGHT) requested_animation = ${directionTargets.J_RIGHT};\n        }`;
  const startX = Math.floor((160 - width) / 2) + 8;
  const startY = Math.floor((144 - height) / 2) + 16;
  const floorY = 160 - height;
  const actorStartsX = characters.map((_, index) => Math.min(168 - width, startX + index * (width + 8)));
  const actorStartsY = characters.map(() => startY);
  const sceneDialogueFunctions = [];
  const sceneActionCases = sceneActions.map((action, index) => {
    const actorIndex = Math.max(0, characters.findIndex((actor) => actor.id === String(action.characterId || character.id)));
    const requestedAnimation = String(action.animationName || '');
    const namedAnimation = requestedAnimation ? records.findIndex((record) => record.actorIndex === actorIndex && record.animation.name === requestedAnimation) : -1;
    const animationIndex = namedAnimation >= 0 ? namedAnimation : actorIndex === 0 ? idleIndex : actorIdleAnimations[actorIndex];
    const chooseAnimation = actorIndex === 0
      ? `actor_visible[0] = 1; select_animation(${animationIndex});`
      : `actor_visible[${actorIndex}] = 1; actor_animation[${actorIndex}] = ${animationIndex}; actor_frame[${actorIndex}] = 0;`;
    if (action.type === 'move') {
      const desiredX = Math.max(-256, Math.min(255, Number(action.x) || 0)) + 8;
      const desiredY = Math.max(-256, Math.min(255, Number(action.y) || 0)) + 16;
      const spawnX = Math.max(-256, Math.min(255, Number(action.startX ?? 16) || 0)) + 8;
      const spawnY = Math.max(-256, Math.min(255, Number(action.startY ?? 80) || 0)) + 16;
      const x = actorIndex === 0 ? 'sprite_x' : `actor_x[${actorIndex}]`;
      const y = actorIndex === 0 ? 'sprite_y' : `actor_y[${actorIndex}]`;
      const movementAnimation = requestedAnimation ? animationIndex : actorIndex === 0 ? moveIndex : actorIdleAnimations[actorIndex];
      const moveAnimation = actorIndex === 0 ? `select_animation(${movementAnimation});` : `actor_animation[${actorIndex}] = ${movementAnimation};`;
      const moveVisibility = `actor_visible[${actorIndex}] = 1;`;
      return `        case ${index}: {\n            if (scene_action_ticks == 0) { ${x} = ${spawnX}; ${y} = ${spawnY}; ${moveVisibility} scene_action_ticks = 1; }\n            ${moveAnimation}\n            if (${x} < ${desiredX}) ${x} = ${x} + 2 > ${desiredX} ? ${desiredX} : ${x} + 2;\n            else if (${x} > ${desiredX}) ${x} = ${x} - 2 < ${desiredX} ? ${desiredX} : ${x} - 2;\n            if (${y} < ${desiredY}) ${y} = ${y} + 2 > ${desiredY} ? ${desiredY} : ${y} + 2;\n            else if (${y} > ${desiredY}) ${y} = ${y} - 2 < ${desiredY} ? ${desiredY} : ${y} - 2;\n            if (${x} == ${desiredX} && ${y} == ${desiredY}) { scene_action_index++; scene_action_ticks = 0; }\n            break;\n        }`;
    }
    if (action.type === 'animation') {
      const duration = Math.max(1, Math.min(3600, Math.round(Number(action.duration) || 90)));
      return `        case ${index}: {\n            ${chooseAnimation}\n            if (++scene_action_ticks >= ${duration}) { scene_action_index++; scene_action_ticks = 0; }\n            break;\n        }`;
    }
    if (action.type === 'dialogue') {
      const dialogue = design.elements.find((element) => element.toolId === 'dialogue' && element.id === String(action.dialogueId || ''));
      if (!dialogue) throw new Error(`La acción de diálogo ${index + 1} no referencia un cuadro de texto válido.`);
      if (!String(action.text || '').trim()) throw new Error(`Escribe el texto de la acción de diálogo ${index + 1} en la escena.`);
      const functionName = `draw_scene_dialogue_${sceneDialogueFunctions.length}`;
      const fontId = String(dialogue.settings?.fontId || 'builtin');
      const selectedFont = fontId === 'builtin' ? undefined : importedFonts.find((font) => font.id === fontId);
      if (fontId !== 'builtin' && !selectedFont) throw new Error(`La fuente seleccionada para “${dialogue.title}” no está en la biblioteca del proyecto.`);
      const speaker = String(dialogue.settings?.speaker || 'narrator');
      const speakerCharacter = characters.find((actor) => actor.id === speaker || String(actor.settings?.name || '') === speaker);
      const speakerName = speaker === 'narrator' || speaker === 'Narrador' ? 'Narrador' : String(speakerCharacter?.settings?.name || speakerCharacter?.title || speaker);
      const dialogueData = buildDialogueSource(dialogue, functionName, action.text, speakerName, selectedFont);
      sceneDialogueFunctions.push(dialogueData.source);
      const advanceButton = { A: 'J_A', B: 'J_B', Start: 'J_START' }[String(dialogue.settings?.advance || 'A')] || 'J_A';
      const promptCode = dialogueData.promptCode;
      const actorOnDialogue = action.characterId ? `actor_visible[${actorIndex}] = 1;\n                ` : '';
      const animationOnDialogue = requestedAnimation ? `${chooseAnimation}\n                ` : '';
      const finishDialogue = `${clearDialogueCode} SHOW_BKG; scene_action_index++; scene_action_ticks = 0; scene_dialogue_phase = 0;`;
      return `        case ${index}: {\n            uint16_t dialogue_page_start, dialogue_page_end;\n            uint8_t dialogue_position, dialogue_clear_column;\n            if (scene_action_ticks == 0) {\n                ${actorOnDialogue}${animationOnDialogue}${functionName}();\n                scene_action_ticks = 1; scene_wait_release = 1; scene_dialogue_page = 0; scene_text_index = 0; scene_dialogue_ticks = 0; scene_dialogue_phase = 0;\n            }\n            dialogue_page_start = ${dialogueData.pageStartsName}[scene_dialogue_page];\n            dialogue_page_end = ${dialogueData.pageStartsName}[scene_dialogue_page + 1];\n            if (scene_dialogue_phase == 0) {\n                if (scene_text_index < dialogue_page_end - dialogue_page_start) {\n                    if (++scene_dialogue_ticks >= 2) {\n                        dialogue_position = ${dialogueData.positionsName}[dialogue_page_start + scene_text_index];\n                        set_win_tile_xy(1 + (dialogue_position % 15), 2 + (dialogue_position / 15), ${dialogueData.tilesName}[dialogue_page_start + scene_text_index]);\n                        scene_text_index++; scene_dialogue_ticks = 0;\n                    }\n                } else { ${promptCode} scene_dialogue_phase = 1; scene_wait_release = 1; }\n            } else if (scene_wait_release) { if (!(keys & (${advanceButton}))) scene_wait_release = 0; }\n            else if (keys & (${advanceButton})) {\n                if (scene_dialogue_page + 1 < ${dialogueData.pageCount}) {\n                    for (dialogue_clear_column = 1; dialogue_clear_column <= 18; dialogue_clear_column++) { set_win_tile_xy(dialogue_clear_column, 2, 128); set_win_tile_xy(dialogue_clear_column, 3, 128); set_win_tile_xy(dialogue_clear_column, 4, 128); }\n                    scene_dialogue_page++; scene_text_index = 0; scene_dialogue_ticks = 0; scene_dialogue_phase = 0; scene_wait_release = 1;\n                } else { ${finishDialogue} }\n            }\n            break;\n        }`;
    }
    return '';
  }).filter(Boolean);
  const sceneHasDialogue = sceneDialogueFunctions.length > 0;
  if (sceneHasDialogue && totalTiles > 124) throw new Error('La escena con diálogos supera el espacio de tiles disponible para la fuente y los personajes. Reduce la cantidad de frames.');
  const initialActorVisibility = characters.map(() => clearActorsAtStart && sceneActionCases.length ? 0 : 1).join(', ');
  const otherActorCode = characters.length > 1 ? `
uint8_t actor_animation[ACTOR_COUNT] = { ${actorIdleAnimations.join(', ')} };
uint8_t actor_frame[ACTOR_COUNT] = { 0 };
uint8_t actor_ticks[ACTOR_COUNT] = { 0 };
int16_t actor_x[ACTOR_COUNT] = { ${actorStartsX.join(', ')} };
int16_t actor_y[ACTOR_COUNT] = { ${actorStartsY.join(', ')} };

void show_other_frames(void) {
    uint8_t actor, tile, hidden;
    for (actor = 1; actor < ACTOR_COUNT; actor++) {
        uint8_t animation = actor_animation[actor];
        hidden = !actor_visible[actor] || actor_is_offscreen(actor_x[actor], actor_y[actor]);
        for (tile = 0; tile < TILES_PER_FRAME; tile++) {
            uint8_t x = tile % TILE_COLUMNS;
            uint8_t y = tile / TILE_COLUMNS;
            uint8_t sprite = actor * TILES_PER_FRAME + tile;
            set_sprite_tile(sprite, (animation_start[animation] + actor_frame[actor]) * TILES_PER_FRAME + tile + 4);
            if (hidden) move_sprite(sprite, 0, 0);
            else move_sprite(sprite, clamp_sprite_coordinate(actor_x[actor] + (x * 8)), clamp_sprite_coordinate(actor_y[actor] + (y * 8)));
        }
        if (++actor_ticks[actor] >= animation_delay[animation]) {
            actor_ticks[actor] = 0;
            if (++actor_frame[actor] >= animation_length[animation]) actor_frame[actor] = 0;
        }
    }
}
` : '';
  const sceneRuntimeCode = sceneActionCases.length ? `
        if (scene_action_index < SCENE_ACTION_COUNT) {
            switch (scene_action_index) {
${sceneActionCases.join('\n')}
                default: scene_action_index = SCENE_ACTION_COUNT; break;
            }
            if (++animation_ticks >= animation_delay[current_animation]) { animation_ticks = 0; if (++current_frame >= animation_length[current_animation]) current_frame = 0; }
            ${characters.length > 1 ? 'show_other_frames();' : ''}
            show_frame();
            continue;
        }` : '';
  return `#include <gb/gb.h>
#include <stdint.h>
${target === 'gbc' ? '#include <gb/cgb.h>\n' : ''}
#define ANIMATION_COUNT ${records.length}
#define ACTOR_COUNT ${characters.length}
#define SCENE_ACTION_COUNT ${sceneActionCases.length}
#define SCENE_CLEAR_ACTORS ${clearActorsAtStart ? 1 : 0}
#define TOTAL_FRAMES ${allFrames.length}
#define TILES_PER_FRAME ${tilesPerFrame}
#define TILE_COLUMNS ${tileColumns}
#define TILE_ROWS ${tileRows}
#define IDLE_ANIMATION ${idleIndex}
#define MOVE_ANIMATION ${moveIndex}
#define IDLE_DELAY ${idleDelayFrames}
#define BASE_SPEED ${baseSpeed}
#define DIRECTIONAL_VERTICAL ${explicitVerticalMovement ? 1 : 0}

const uint8_t animation_tiles[TOTAL_FRAMES * TILES_PER_FRAME * 16] = {
  ${tileBytes.join(', ')}
};
${levelMapSource}
const uint8_t animation_start[ANIMATION_COUNT] = { ${animationStarts.join(', ')} };
const uint8_t animation_length[ANIMATION_COUNT] = { ${animationLengths.join(', ')} };
const uint8_t animation_delay[ANIMATION_COUNT] = { ${animationDelays.join(', ')} };
const uint8_t animation_speed[ANIMATION_COUNT] = { ${animationSpeeds.join(', ')} };
const uint8_t animation_acceleration[ANIMATION_COUNT] = { ${animationAccelerations.join(', ')} };
const uint16_t animation_gravity[ANIMATION_COUNT] = { ${animationGravities.join(', ')} };
const uint8_t animation_jump[ANIMATION_COUNT] = { ${animationJumps.join(', ')} };
const uint8_t animation_mode[ANIMATION_COUNT] = { ${animationModes.join(', ')} };
const uint8_t return_animation[ANIMATION_COUNT] = { ${returnAnimations.join(', ')} };
${target === 'gbc' ? `const palette_color_t sprite_palette[4] = { ${palette.join(', ')} };\n` : ''}
${target === 'gbc' && (sceneHasDialogue || hasLevelMap) ? 'const palette_color_t background_palette[4] = { RGB(31, 31, 31), RGB(21, 21, 21), RGB(10, 10, 10), RGB(0, 0, 0) };\n' : ''}
${sceneDialogueFunctions.join('\n')}
uint8_t current_animation = IDLE_ANIMATION;
uint8_t current_frame = 0;
uint8_t animation_ticks = 0;
uint16_t idle_ticks = 0;
int16_t sprite_x = ${startX};
int16_t sprite_y = ${startY};
int16_t velocity_y = 0;
int16_t gravity_remainder = 0;
int16_t horizontal_velocity = 0;
int16_t horizontal_remainder = 0;
uint8_t scene_action_index = 0;
uint16_t scene_action_ticks = 0;
uint8_t scene_wait_release = 1;
uint16_t scene_dialogue_page = 0;
uint16_t scene_text_index = 0;
uint8_t scene_dialogue_ticks = 0;
uint8_t scene_dialogue_phase = 0;
uint8_t actor_visible[ACTOR_COUNT] = { ${initialActorVisibility} };
uint8_t clamp_sprite_coordinate(int16_t coordinate);
uint8_t actor_is_offscreen(int16_t x, int16_t y);
${otherActorCode}

void select_animation(uint8_t animation) {
    if (animation != current_animation && animation < ANIMATION_COUNT) {
        current_animation = animation;
        current_frame = 0;
        animation_ticks = 0;
    }
}

uint8_t clamp_sprite_coordinate(int16_t coordinate) {
    if (coordinate < 0) return 0;
    if (coordinate > 255) return 255;
    return (uint8_t)coordinate;
}

uint8_t actor_is_offscreen(int16_t x, int16_t y) {
    if (x + ${width} <= 8 || x >= 168 || y + ${height} <= 16 || y >= 160) return 1;
    return 0;
}

void show_frame(void) {
    uint8_t tile, hidden;
    hidden = !actor_visible[0] || actor_is_offscreen(sprite_x, sprite_y);
    for (tile = 0; tile < TILES_PER_FRAME; tile++) {
        uint8_t x = tile % TILE_COLUMNS;
        uint8_t y = tile / TILE_COLUMNS;
        set_sprite_tile(tile, (animation_start[current_animation] + current_frame) * TILES_PER_FRAME + tile + 4);
        if (hidden) move_sprite(tile, 0, 0);
        else move_sprite(tile, clamp_sprite_coordinate(sprite_x + (x * 8)), clamp_sprite_coordinate(sprite_y + (y * 8)));
    }
}

void main(void) {
    uint8_t keys;
    uint8_t requested_animation;
    uint8_t speed;
    uint8_t acceleration;
    uint8_t initial_sprite;
    BGP_REG = 0xE4;
    OBP0_REG = 0xE4;
    ${target === 'gbc' ? 'set_sprite_palette(0, 1, sprite_palette);' : ''}
    ${target === 'gbc' && (sceneHasDialogue || hasLevelMap) ? 'set_bkg_palette(0, 1, background_palette);' : ''}
    set_sprite_data(4, TOTAL_FRAMES * TILES_PER_FRAME, animation_tiles);
${hasLevelMap ? '    set_bkg_data(0, 4, level_tiles);\n    set_bkg_tiles(0, 0, 32, 18, level_map);' : ''}
${sceneHasDialogue ? '    move_win(7, 96);\n    HIDE_WIN;' : ''}
    SPRITES_8x8;
    SHOW_SPRITES;
${sceneHasDialogue || hasLevelMap ? '    SHOW_BKG;' : ''}
    if (SCENE_CLEAR_ACTORS && SCENE_ACTION_COUNT) {
        for (initial_sprite = 0; initial_sprite < (ACTOR_COUNT * TILES_PER_FRAME); initial_sprite++) move_sprite(initial_sprite, 0, 0);
    } else {
        show_frame();
${characters.length > 1 ? '        show_other_frames();' : ''}
    }
    DISPLAY_ON;
    while (1) {
        wait_vbl_done();
        keys = joypad();
        requested_animation = 255;
${sceneRuntimeCode}
${triggerCode || '        /* No action-button animation bindings configured. */'}
${directionTriggerCode}
        if (requested_animation == 255 && return_animation[current_animation] != 255 && return_animation[current_animation] != current_animation) {
            select_animation(return_animation[current_animation]);
            idle_ticks = 0;
        }
        if (keys & (J_LEFT | J_RIGHT | J_UP | J_DOWN)) {
            select_animation(requested_animation != 255 ? requested_animation : MOVE_ANIMATION);
            idle_ticks = 0;
            speed = animation_speed[current_animation];
            acceleration = animation_acceleration[current_animation];
            if (keys & J_LEFT) horizontal_velocity -= acceleration;
            else if (keys & J_RIGHT) horizontal_velocity += acceleration;
            if (horizontal_velocity > speed * 100) horizontal_velocity = speed * 100;
            if (horizontal_velocity < -(int16_t)(speed * 100)) horizontal_velocity = -(int16_t)(speed * 100);
            horizontal_remainder += horizontal_velocity;
            while (horizontal_remainder >= 100) { horizontal_remainder -= 100; if (sprite_x < (168 - ${width})) sprite_x++; }
            while (horizontal_remainder <= -100) { horizontal_remainder += 100; if (sprite_x > 8) sprite_x--; }
            if (animation_mode[current_animation] || DIRECTIONAL_VERTICAL) {
                if (keys & J_UP) sprite_y = sprite_y > (16 + speed) ? sprite_y - speed : 16;
                if (keys & J_DOWN) sprite_y = sprite_y < (${floorY} - speed) ? sprite_y + speed : ${floorY};
            } else if ((keys & J_UP) && sprite_y >= ${floorY}) velocity_y = -(int16_t)(animation_jump[current_animation] * 100);
        } else if (requested_animation != 255) {
            select_animation(requested_animation);
            idle_ticks = 0;
        } else if (keys) {
            idle_ticks = 0;
            horizontal_velocity = (horizontal_velocity * 3) / 4;
        } else {
            if (idle_ticks < IDLE_DELAY) idle_ticks++;
            if (idle_ticks >= IDLE_DELAY) select_animation(IDLE_ANIMATION);
            horizontal_velocity = (horizontal_velocity * 3) / 4;
        }
        if (animation_gravity[current_animation]) {
            uint16_t gravity = animation_gravity[current_animation];
            if (velocity_y < 400) velocity_y += gravity;
            gravity_remainder += velocity_y;
            while (gravity_remainder >= 100) { gravity_remainder -= 100; if (sprite_y < ${floorY}) sprite_y++; }
            while (gravity_remainder <= -100) { gravity_remainder += 100; if (sprite_y > 16) sprite_y--; }
            if (sprite_y >= ${floorY}) { sprite_y = ${floorY}; velocity_y = 0; gravity_remainder = 0; }
        }
        if (++animation_ticks >= animation_delay[current_animation]) {
            animation_ticks = 0;
            current_frame++;
            if (current_frame >= animation_length[current_animation]) current_frame = 0;
        }
        show_frame();
${characters.length > 1 ? '        show_other_frames();' : ''}
    }
}
`;
}

function buildDialogueFontBytes() {
  const glyphs = {
    ' ': '00000/00000/00000/00000/00000/00000/00000',
    A: '01110/10001/10001/11111/10001/10001/10001', B: '11110/10001/10001/11110/10001/10001/11110',
    C: '01111/10000/10000/10000/10000/10000/01111', D: '11110/10001/10001/10001/10001/10001/11110',
    E: '11111/10000/10000/11110/10000/10000/11111', F: '11111/10000/10000/11110/10000/10000/10000',
    G: '01111/10000/10000/10111/10001/10001/01111', H: '10001/10001/10001/11111/10001/10001/10001',
    I: '11111/00100/00100/00100/00100/00100/11111', J: '00111/00010/00010/00010/10010/10010/01100',
    K: '10001/10010/10100/11000/10100/10010/10001', L: '10000/10000/10000/10000/10000/10000/11111',
    M: '10001/11011/10101/10101/10001/10001/10001', N: '10001/11001/10101/10011/10001/10001/10001',
    O: '01110/10001/10001/10001/10001/10001/01110', P: '11110/10001/10001/11110/10000/10000/10000',
    Q: '01110/10001/10001/10001/10101/10010/01101', R: '11110/10001/10001/11110/10100/10010/10001',
    S: '01111/10000/10000/01110/00001/00001/11110', T: '11111/00100/00100/00100/00100/00100/00100',
    U: '10001/10001/10001/10001/10001/10001/01110', V: '10001/10001/10001/10001/10001/01010/00100',
    W: '10001/10001/10001/10101/10101/10101/01010', X: '10001/10001/01010/00100/01010/10001/10001',
    Y: '10001/10001/01010/00100/00100/00100/00100', Z: '11111/00001/00010/00100/01000/10000/11111',
    '0': '01110/10001/10011/10101/11001/10001/01110', '1': '00100/01100/00100/00100/00100/00100/01110',
    '2': '01110/10001/00001/00010/00100/01000/11111', '3': '11110/00001/00001/00110/00001/00001/11110',
    '4': '00010/00110/01010/10010/11111/00010/00010', '5': '11111/10000/10000/11110/00001/00001/11110',
    '6': '01110/10000/10000/11110/10001/10001/01110', '7': '11111/00001/00010/00100/01000/01000/01000',
    '8': '01110/10001/10001/01110/10001/10001/01110', '9': '01110/10001/10001/01111/00001/00001/01110',
    '.': '00000/00000/00000/00000/00000/00110/00110', ',': '00000/00000/00000/00000/00110/00110/00100',
    '!': '00100/00100/00100/00100/00100/00000/00100', '?': '01110/10001/00001/00010/00100/00000/00100',
    ':': '00000/00110/00110/00000/00110/00110/00000', ';': '00000/00110/00110/00000/00110/00110/00100',
    "'": '00100/00100/00000/00000/00000/00000/00000', '-': '00000/00000/00000/11111/00000/00000/00000',
    '_': '00000/00000/00000/00000/00000/00000/11111', '+': '00000/00100/00100/11111/00100/00100/00000',
    '=': '00000/11111/00000/11111/00000/00000/00000', '|': '00100/00100/00100/00100/00100/00100/00100',
    '(': '00010/00100/01000/01000/01000/00100/00010', ')': '01000/00100/00010/00010/00010/00100/01000',
    '*': '00000/10101/01110/11111/01110/10101/00000', '~': '00000/00000/01001/10110/00000/00000/00000',
    '/': '00001/00010/00010/00100/01000/01000/10000', '"': '01010/01010/00000/00000/00000/00000/00000',
    '&': '01100/10010/10100/01000/10101/10010/01101', '%': '11001/11010/00100/01000/10110/00110/00000',
    '#': '01010/11111/01010/01010/11111/01010/00000', '$': '00100/01111/10100/01110/00101/11110/00100',
    '[': '01110/01000/01000/01000/01000/01000/01110', ']': '01110/00010/00010/00010/00010/00010/01110',
    '<': '00010/00100/01000/10000/01000/00100/00010', '>': '01000/00100/00010/00001/00010/00100/01000',
  };
  const bytes = [];
  for (let code = 32; code < 128; code++) {
    const pattern = (glyphs[String.fromCharCode(code)] || glyphs['?']).split('/');
    for (let row = 0; row < 8; row++) {
      let bits = 0;
      for (let column = 0; column < 5; column++) if (pattern[row]?.[column] === '1') bits |= 1 << (6 - column);
      bytes.push(`0x${bits.toString(16).padStart(2, '0')}`, `0x${bits.toString(16).padStart(2, '0')}`);
    }
  }
  return bytes.join(', ');
}

function buildDialogueFrameBytes(styleIndex) {
  const styles = [
    { outer: 3, inner: 2, accent: 1, thickness: 2, motif: 'classic' },
    { outer: 2, inner: 1, accent: 1, thickness: 1, motif: 'bubble' },
    { outer: 3, inner: 2, accent: 1, thickness: 2, motif: 'parchment' },
    { outer: 2, inner: 0, accent: 1, thickness: 1, motif: 'modern' },
  ];
  const pieces = ['top-left', 'top', 'top-right', 'left', 'right', 'bottom-left', 'bottom', 'bottom-right'];
  const output = [];
  const selectedStyles = Number.isInteger(styleIndex) ? [styles[styleIndex] || styles[0]] : styles;
  for (const style of selectedStyles) for (const piece of pieces) {
    const pixels = Array.from({ length: 8 }, () => Array(8).fill(0));
    const isTop = piece.includes('top'), isBottom = piece.includes('bottom');
    const isLeft = piece.endsWith('left'), isRight = piece.endsWith('right');
    const isCorner = piece.includes('-');
    const horizontal = isTop || isBottom;
    for (let offset = 0; offset < style.thickness; offset++) {
      const value = offset === 0 ? style.outer : style.inner;
      if (horizontal) {
        const y = isTop ? offset : 7 - offset;
        for (let x = 0; x < 8; x++) {
          if (style.motif === 'bubble' && isCorner && offset === 0 && ((isLeft && x < 2) || (isRight && x > 5))) continue;
          pixels[y][x] = value;
        }
      }
      if (!horizontal && (piece === 'left' || piece === 'right')) {
        const x = piece === 'left' ? offset : 7 - offset;
        for (let y = 0; y < 8; y++) pixels[y][x] = value;
      }
      if (isCorner) {
        if (isLeft) {
          const x = offset;
          for (let y = 0; y < 8; y++) {
            if (style.motif === 'bubble' && offset === 0 && isTop && y < 2) continue;
            if (style.motif === 'bubble' && offset === 0 && isBottom && y > 5) continue;
            pixels[y][x] = value;
          }
        }
        if (isRight) {
          const x = 7 - offset;
          for (let y = 0; y < 8; y++) {
            if (style.motif === 'bubble' && offset === 0 && isTop && y < 2) continue;
            if (style.motif === 'bubble' && offset === 0 && isBottom && y > 5) continue;
            pixels[y][x] = value;
          }
        }
      }
    }
    if (style.motif === 'bubble' && isCorner) {
      const x = isLeft ? 1 : 6, y = isTop ? 1 : 6;
      pixels[y][x] = style.outer;
      pixels[isTop ? 0 : 7][isLeft ? 2 : 5] = style.outer;
      pixels[isTop ? 2 : 5][isLeft ? 0 : 7] = style.outer;
    }
    if (style.motif === 'classic') {
      if (isCorner) { pixels[3][3] = style.accent; pixels[4][4] = style.inner; }
      else if (horizontal) { pixels[3][3] = style.accent; pixels[3][4] = style.accent; }
      else { pixels[3][3] = style.accent; pixels[4][3] = style.accent; }
    } else if (style.motif === 'parchment') {
      if (isCorner) { pixels[2][3] = style.accent; pixels[3][2] = style.accent; pixels[4][3] = style.accent; pixels[3][4] = style.accent; }
      else if (horizontal) { pixels[3][2] = style.accent; pixels[3][5] = style.accent; }
      else { pixels[2][3] = style.accent; pixels[5][3] = style.accent; }
    } else if (style.motif === 'modern') {
      if (isCorner) { pixels[1][isLeft ? 3 : 4] = style.accent; pixels[isTop ? 3 : 4][isLeft ? 1 : 6] = style.accent; }
      else if (horizontal) { pixels[1][2] = style.accent; pixels[1][5] = style.accent; }
      else { pixels[2][1] = style.accent; pixels[5][1] = style.accent; }
    } else if (style.motif === 'bubble' && horizontal) {
      pixels[isTop ? 2 : 5][3] = style.accent;
    }
    for (let y = 0; y < 8; y++) {
      let high = 0, low = 0;
      for (let x = 0; x < 8; x++) {
        const shade = pixels[y][x];
        high |= ((shade >> 1) & 1) << (7 - x);
        low |= (shade & 1) << (7 - x);
      }
      output.push(`0x${high.toString(16).padStart(2, '0')}`, `0x${low.toString(16).padStart(2, '0')}`);
    }
  }
  return output.join(', ');
}

function buildDialogueSource(element, functionName = 'draw_dialogue', text, speaker, selectedFont) {
  const settings = element.settings || {};
  const style = String(settings.visualStyle || 'classic');
  const styleIndex = { classic: 0, bubble: 1, parchment: 2, modern: 3 }[style] ?? 0;
  const styleTile = 224 + styleIndex * 8;
  const sourceTileCount = selectedFont ? 224 : 96;
  const fontBytes = selectedFont
    ? Buffer.from(String(selectedFont.tiles || ''), 'base64')
    : Buffer.from(buildDialogueFontBytes().split(',').map((byte) => Number.parseInt(byte.trim().slice(2), 16)));
  if (fontBytes.length < sourceTileCount * 16) throw new Error(`La fuente “${selectedFont?.name || 'GB Studio'}” contiene datos incompletos.`);
  const fontMapping = selectedFont?.mapping && typeof selectedFont.mapping === 'object' ? selectedFont.mapping : {};
  const sourceGlyphSlots = new Map();
  const compactFontBytes = [];
  const glyphTile = (character) => {
    const mapped = Number(fontMapping[character]);
    const point = character.codePointAt(0) ?? 63;
    let sourceTile = Number.isInteger(mapped) ? mapped : point >= 32 && point <= 127 ? point - 32 : Number(fontMapping['?']);
    if (!Number.isInteger(sourceTile) || sourceTile < 0 || sourceTile >= sourceTileCount) sourceTile = Math.min(31, sourceTileCount - 1);
    if (!sourceGlyphSlots.has(sourceTile)) {
      if (sourceGlyphSlots.size >= 96) throw new Error('El diálogo utiliza más de 96 caracteres distintos y no caben en una fuente de Game Boy.');
      const slot = sourceGlyphSlots.size;
      sourceGlyphSlots.set(sourceTile, slot);
      for (let offset = sourceTile * 16; offset < sourceTile * 16 + 16; offset++) compactFontBytes.push(`0x${fontBytes[offset].toString(16).padStart(2, '0')}`);
    }
    return 128 + sourceGlyphSlots.get(sourceTile);
  };
  const printable = (value) => {
    const raw = String(value ?? '').normalize('NFC').replace(/[\r\n\t]+/g, ' ').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ');
    if (selectedFont) return raw.replace(/\s+/g, ' ').trim();
    return raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, ' ').toUpperCase().replace(/\s+/g, ' ').trim();
  };
  const fitSpeaker = (value) => Array.from(printable(value)).slice(0, 18).concat(Array(18).fill(' ')).slice(0, 18);
  const wrap = (value) => {
    const words = printable(value).split(' ').filter(Boolean);
    const lines = [];
    let line = [];
    for (const word of words) {
      const characters = Array.from(word);
      if (line.length && line.length + 1 + characters.length > 15) { lines.push(line.join('')); line = []; }
      if (characters.length <= 15) {
        line = line.length ? [...line, ' ', ...characters] : characters;
      } else {
        if (line.length) { lines.push(line.join('')); line = []; }
        while (characters.length > 15) lines.push(characters.splice(0, 15).join(''));
        line = characters;
      }
    }
    if (line.length) lines.push(line.join(''));
    const pages = [];
    for (let offset = 0; offset < lines.length; offset += 3) pages.push(lines.slice(offset, offset + 3));
    return pages.length ? pages : [['']];
  };
  const pages = wrap(text ?? settings.text ?? '');
  const textTiles = [], textPositions = [], pageStarts = [0];
  for (const page of pages) {
    for (let row = 0; row < 3; row++) {
      const line = Array.from(page[row] ?? '');
      for (let column = 0; column < line.length; column++) {
        textTiles.push(glyphTile(line[column]));
        textPositions.push(row * 15 + column);
      }
    }
    pageStarts.push(textTiles.length);
  }
  const speakerLine = fitSpeaker(speaker ?? settings.speaker ?? 'Narrador');
  const map = Array(120).fill(128);
  for (let x = 0; x < 20; x++) {
    map[x] = styleTile + (x === 0 ? 0 : x === 19 ? 2 : 1);
    map[100 + x] = styleTile + (x === 0 ? 5 : x === 19 ? 7 : 6);
  }
  for (let row = 1; row <= 4; row++) {
    map[row * 20] = styleTile + 3;
    map[row * 20 + 19] = styleTile + 4;
    const line = row === 1 ? speakerLine : Array(18).fill(' ');
    for (let column = 0; column < 18; column++) {
      map[row * 20 + column + 1] = glyphTile(line[column]);
    }
  }
  const prompt = `[${String(settings.advance || 'A').toUpperCase()}]`;
  const promptCode = Array.from(prompt).map((character, index) => `set_win_tile_xy(${19 - prompt.length + index}, 4, ${glyphTile(character)});`).join(' ');
  let customFramePixels = [];
  try {
    const parsed = JSON.parse(String(settings.frameTiles || '[]'));
    if (Array.isArray(parsed)) customFramePixels = parsed.flat().map((pixel) => Math.max(0, Math.min(3, Number(pixel) || 0)));
  } catch { customFramePixels = []; }
  const frameBytes = [];
  if (customFramePixels.length === 512) {
    for (let tile = 0; tile < 8; tile++) for (let row = 0; row < 8; row++) {
      let high = 0, low = 0;
      for (let column = 0; column < 8; column++) {
        const shade = customFramePixels[tile * 64 + row * 8 + column];
        high |= ((shade >> 1) & 1) << (7 - column);
        low |= (shade & 1) << (7 - column);
      }
      frameBytes.push(`0x${high.toString(16).padStart(2, '0')}`, `0x${low.toString(16).padStart(2, '0')}`);
    }
  } else frameBytes.push(...buildDialogueFrameBytes(styleIndex).split(', '));
  const mapName = `${functionName}_map`;
  const frameTilesName = `${functionName}_frame_tiles`;
  const fontTilesName = `${functionName}_font_tiles`;
  const tilesName = `${functionName}_text_tiles`;
  const positionsName = `${functionName}_text_positions`;
  const pageStartsName = `${functionName}_page_starts`;
  return {
    pageCount: pages.length, tilesName, positionsName, pageStartsName,
    promptCode,
    source: `const uint8_t ${mapName}[120] = { ${map.join(', ')} };\nconst uint8_t ${frameTilesName}[128] = { ${frameBytes.join(', ')} };\nconst uint8_t ${fontTilesName}[${compactFontBytes.length}] = { ${compactFontBytes.join(', ')} };\nconst uint8_t ${tilesName}[${Math.max(1, textTiles.length)}] = { ${textTiles.length ? textTiles.join(', ') : '128'} };\nconst uint8_t ${positionsName}[${Math.max(1, textPositions.length)}] = { ${textPositions.length ? textPositions.join(', ') : '0'} };\nconst uint16_t ${pageStartsName}[${pageStarts.length}] = { ${pageStarts.join(', ')} };\nvoid ${functionName}(void) {\n    move_win(7, 96);\n    set_win_data(128, ${sourceGlyphSlots.size}, ${fontTilesName});\n    set_win_data(${styleTile}, 8, ${frameTilesName});\n    set_win_tiles(0, 0, 20, 6, ${mapName});\n    SHOW_WIN;\n}\n`,
  };
}

async function buildPreview(_event, { projectPath, spriteAssets }) {
  if (typeof projectPath !== 'string' || !path.isAbsolute(projectPath) || !Array.isArray(spriteAssets)) {
    throw new Error('No se recibieron datos válidos para construir la vista previa.');
  }
  const resolvedProject = await fs.realpath(projectPath);
  const config = JSON.parse(await fs.readFile(path.join(resolvedProject, 'gbfw.project.json'), 'utf8'));
  const target = config.target?.platform;
  if (!['gb', 'gbc'].includes(target)) throw new Error('El proyecto no tiene un target Game Boy válido.');
  const design = JSON.parse(await fs.readFile(path.join(resolvedProject, 'game.design.json'), 'utf8'));
  if (!Array.isArray(design.elements)) throw new Error('El diseño del juego no contiene elementos válidos.');

  const root = path.resolve(__dirname, '../../..');
  const gbdkHome = process.env.GBDK_HOME || path.join(root, 'tools', 'gbdk', '4.6.0');
  const compiler = path.join(gbdkHome, 'bin', process.platform === 'win32' ? 'lcc.exe' : 'lcc');
  await fs.access(compiler).catch(() => { throw new Error(`No se encontró GBDK. Instálalo o define GBDK_HOME (se buscó: ${compiler}).`); });
  const outputDirectory = path.join(resolvedProject, 'dist');
  await fs.mkdir(outputDirectory, { recursive: true });
  const sourcePath = path.join(outputDirectory, 'studio-preview.c');
  const romName = `${config.name}.${target}`;
  const romPath = path.join(outputDirectory, romName);
  await fs.writeFile(sourcePath, buildPreviewSource(design, spriteAssets, target), 'utf8');
  // GBDK's Windows lcc splits absolute paths containing spaces while forwarding
  // arguments to SDCC, so compile using paths relative to the project cwd.
  const sourceRelative = path.relative(resolvedProject, sourcePath);
  const romRelative = path.relative(resolvedProject, romPath);
  const args = ['-Wl-m', sourceRelative, '-o', romRelative];
  if (target === 'gbc') args.unshift('-Wm-yC');
  try {
    await execFileAsync(compiler, args, { cwd: resolvedProject, windowsHide: true, timeout: 120000 });
  } catch (error) {
    throw new Error(`Falló la compilación de la ROM: ${error.stderr || error.stdout || error.message}`);
  }
  const rom = await fs.readFile(romPath);
  return { romName, romBase64: rom.toString('base64'), romPath };
}

const starterSource = `#include <gb/gb.h>
#include <gbfw/gbfw.h>

void main(void) {
    gb_game_init();
    while (1) {
        gb_input_update();
        wait_vbl_done();
    }
}
`;

async function createProject(_event, { name, target, parentDirectory }) {
  if (typeof name !== 'string' || !/^[\w-]+$/.test(name)) {
    throw new Error('El nombre solo puede contener letras, números, guion y guion bajo.');
  }
  if (!['gb', 'gbc'].includes(target)) throw new Error('Selecciona un target GB o GBC.');
  if (typeof parentDirectory !== 'string' || !path.isAbsolute(parentDirectory)) {
    throw new Error('Selecciona una carpeta de destino válida.');
  }

  const projectPath = path.join(parentDirectory, name);
  await fs.mkdir(projectPath, { recursive: false });
  try {
    await fs.mkdir(path.join(projectPath, 'src'));
    await fs.mkdir(path.join(projectPath, 'assets'));
    const config = {
      name,
      version: '1.0.0',
      frameworkVersion: '0.1.0',
      target: {
        platform: target,
        ...(target === 'gbc' ? { backwardCompatibility: 'gb' } : {}),
        cartridge: { mbc: 'mbc5', romSize: '1MB', ramSize: '32KB' },
      },
      compiler: { toolchain: 'gbdk', optimization: 'size' },
      graphics: { tileSize: 8, colorMode: 'auto' },
      build: { outputDirectory: 'dist', generateSymbols: true, generateMap: true, resourceReport: true },
    };
    await fs.writeFile(path.join(projectPath, 'gbfw.project.json'), `${JSON.stringify(config, null, 2)}\n`);
    await fs.writeFile(path.join(projectPath, 'src', 'main.c'), starterSource);
    await fs.writeFile(path.join(projectPath, '.gitignore'), 'dist/\n.gb-cache/\n');
    await fs.writeFile(path.join(projectPath, 'game.design.json'), `${JSON.stringify({ version: 1, project: name, target, elements: [] }, null, 2)}\n`);
    await rememberProject({ path: projectPath, name, target });
    return { path: projectPath, name, target };
  } catch (error) {
    await fs.rm(projectPath, { recursive: true, force: true });
    throw error;
  }
}

ipcMain.handle('studio:select-folder', async () => {
  const result = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
  return result.canceled ? null : result.filePaths[0];
});
ipcMain.handle('studio:list-recent-projects', async () => {
  const entries = await readRecentProjects();
  const checked = await Promise.all(entries.map(async (entry) => {
    try {
      await fs.access(path.join(entry.path, 'gbfw.project.json'));
      return entry;
    } catch { return null; }
  }));
  const valid = checked.filter(Boolean).sort((left, right) => right.lastOpenedAt - left.lastOpenedAt);
  if (valid.length !== entries.length) await writeRecentProjects(valid);
  return valid;
});
ipcMain.handle('studio:open-project', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Abrir proyecto de GB WorkStation Engine',
    properties: ['openDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return loadProject(result.filePaths[0]);
});
ipcMain.handle('studio:open-recent-project', async (_event, { projectPath }) => loadProject(projectPath));
ipcMain.handle('studio:remove-recent-project', async (_event, { projectPath }) => {
  if (typeof projectPath !== 'string' || !path.isAbsolute(projectPath)) throw new Error('La ruta del proyecto no es válida.');
  const entries = await readRecentProjects();
  await writeRecentProjects(entries.filter((entry) => path.resolve(entry.path) !== path.resolve(projectPath)));
  return { removed: true };
});
ipcMain.handle('studio:import-font-zip', importFontZip);
ipcMain.handle('studio:create-project', createProject);
ipcMain.handle('studio:build-preview', buildPreview);
ipcMain.handle('studio:save-design', async (_event, { projectPath, design }) => {
  if (typeof projectPath !== 'string' || !path.isAbsolute(projectPath) || !design || typeof design !== 'object' || !Array.isArray(design.elements)) {
    throw new Error('No se pudo guardar el diseño del juego.');
  }
  const resolvedProject = await fs.realpath(projectPath);
  const config = await fs.readFile(path.join(resolvedProject, 'gbfw.project.json'), 'utf8');
  JSON.parse(config);
  const designPath = path.join(resolvedProject, 'game.design.json');
  try {
    const resolvedDesign = await fs.realpath(designPath);
    if (path.dirname(resolvedDesign) !== resolvedProject) throw new Error('La ruta del diseño no pertenece al proyecto.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await fs.writeFile(designPath, `${JSON.stringify(design, null, 2)}\n`, 'utf8');
  return { saved: true };
});

function createWindow() {
  const window = new BrowserWindow({
    width: 1500,
    height: 1000,
    minWidth: 1200,
    minHeight: 850,
    backgroundColor: '#11151b',
    title: 'GB WorkStation Engine',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (!app.isPackaged) window.loadURL('http://127.0.0.1:5173');
  else window.loadFile(path.join(__dirname, '../dist/index.html'));
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
