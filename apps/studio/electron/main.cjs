const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const execFileAsync = promisify(execFile);

function buildPreviewSource(design, spriteAssets, target) {
  const character = design.elements.find((element) => element.toolId === 'character');
  if (!character) throw new Error('Añade un personaje al diseño antes de ejecutar el juego.');
  let animations, controls;
  try { animations = JSON.parse(String(character.settings?.animations || '[]')); }
  catch { throw new Error('Las animaciones del personaje no tienen un formato válido.'); }
  try { controls = JSON.parse(String(character.settings?.controls || '{}')); } catch { controls = {}; }
  if (!Array.isArray(animations) || animations.length === 0) throw new Error('Añade una animación al personaje antes de ejecutar el juego.');
  const motionSets = design.elements.filter((element) => element.toolId === 'movement' && element.settings?.characterId === character.id);
  const records = animations.map((animation) => {
    if (!Array.isArray(animation.spriteIds) || animation.spriteIds.length === 0) throw new Error(`La animación “${animation.name}” no contiene frames.`);
    const frames = animation.spriteIds.map((id) => {
      const asset = spriteAssets.find((item) => item.id === id);
      if (!asset) throw new Error('Uno de los frames de la animación ya no está en la biblioteca de sprites.');
      if (![8, 16, 32].includes(asset.width) || ![8, 16, 32].includes(asset.height)) throw new Error(`El frame “${asset.name}” tiene dimensiones no compatibles con el hardware.`);
      if (!Array.isArray(asset.pixels) || asset.pixels.length !== asset.width * asset.height) throw new Error(`El frame “${asset.name}” tiene datos de píxeles incompletos.`);
      return asset;
    });
    const motion = motionSets.find((item) => String(item.settings.animationName || '') === animation.name) || motionSets.find((item) => !String(item.settings.animationName || ''));
    return { animation, frames, motion };
  });
  const idleIndex = Math.max(0, records.findIndex(({ animation }) => animation.name === controls.idleAnimation || /idle|reposo/i.test(animation.name)));
  const foundMove = records.findIndex(({ animation }) => animation.name === controls.moveAnimation || /walk|run|caminar/i.test(animation.name));
  let moveIndex = foundMove >= 0 ? foundMove : idleIndex;
  const allFrames = records.flatMap((record, animationIndex) => record.frames.map((asset) => ({ asset, animationIndex })));
  const width = Math.max(...allFrames.map(({ asset }) => asset.width));
  const height = Math.max(...allFrames.map(({ asset }) => asset.height));
  const tileColumns = width / 8, tileRows = height / 8;
  const tilesPerFrame = tileColumns * tileRows;
  if (tilesPerFrame > 40) throw new Error('El personaje supera el límite de sprites por frame de Game Boy.');
  const totalTiles = tilesPerFrame * allFrames.length;
  if (totalTiles > 255) throw new Error('Las animaciones superan la memoria disponible. Reduce el número o el tamaño de los frames.');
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
  const animationSpeeds = [], animationAccelerations = [], animationGravities = [], animationJumps = [], animationModes = [];
  let frameOffset = 0;
  for (const { animation, frames, motion } of records) {
    animationStarts.push(frameOffset); animationLengths.push(frames.length); frameOffset += frames.length;
    animationDelays.push(Math.max(1, Math.round(60 / Math.max(1, Math.min(24, Number(animation.fps) || 8)))));
    animationSpeeds.push(Math.max(1, Math.min(8, Math.round(Number(motion?.settings.speed) || 2))));
    animationAccelerations.push(Math.max(1, Math.min(255, Math.round((Number(motion?.settings.acceleration) || 0.5) * 100))));
    const mode = motion?.settings.mode || 'Plataformas';
    const gravity = mode === 'Vista superior' ? 0 : Number(motion?.settings.gravity) || 0;
    const weight = Math.max(0.1, Math.min(10, Number(motion?.settings.weight) || 1));
    animationGravities.push(Math.max(0, Math.min(1000, Math.round(gravity * weight * 100))));
    animationJumps.push(Math.max(1, Math.min(12, Math.round(Number(motion?.settings.jump) || 4))));
    animationModes.push(mode === 'Vista superior' ? 1 : 0);
  }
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
  return `#include <gb/gb.h>
#include <stdint.h>
${target === 'gbc' ? '#include <gb/cgb.h>\n' : ''}
#define ANIMATION_COUNT ${records.length}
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
const uint8_t animation_start[ANIMATION_COUNT] = { ${animationStarts.join(', ')} };
const uint8_t animation_length[ANIMATION_COUNT] = { ${animationLengths.join(', ')} };
const uint8_t animation_delay[ANIMATION_COUNT] = { ${animationDelays.join(', ')} };
const uint8_t animation_speed[ANIMATION_COUNT] = { ${animationSpeeds.join(', ')} };
const uint8_t animation_acceleration[ANIMATION_COUNT] = { ${animationAccelerations.join(', ')} };
const uint16_t animation_gravity[ANIMATION_COUNT] = { ${animationGravities.join(', ')} };
const uint8_t animation_jump[ANIMATION_COUNT] = { ${animationJumps.join(', ')} };
const uint8_t animation_mode[ANIMATION_COUNT] = { ${animationModes.join(', ')} };
${target === 'gbc' ? `const palette_color_t sprite_palette[4] = { ${palette.join(', ')} };\n` : ''}
uint8_t current_animation = IDLE_ANIMATION;
uint8_t current_frame = 0;
uint8_t animation_ticks = 0;
uint16_t idle_ticks = 0;
uint8_t sprite_x = ${startX};
uint8_t sprite_y = ${startY};
int16_t velocity_y = 0;
int16_t gravity_remainder = 0;
int16_t horizontal_velocity = 0;
int16_t horizontal_remainder = 0;

void select_animation(uint8_t animation) {
    if (animation != current_animation && animation < ANIMATION_COUNT) {
        current_animation = animation;
        current_frame = 0;
        animation_ticks = 0;
    }
}

void show_frame(void) {
    uint8_t tile;
    for (tile = 0; tile < TILES_PER_FRAME; tile++) {
        uint8_t x = tile % TILE_COLUMNS;
        uint8_t y = tile / TILE_COLUMNS;
        set_sprite_tile(tile, (animation_start[current_animation] + current_frame) * TILES_PER_FRAME + tile);
        move_sprite(tile, sprite_x + (x * 8), sprite_y + (y * 8));
    }
}

void main(void) {
    uint8_t keys;
    uint8_t requested_animation;
    uint8_t speed;
    uint8_t acceleration;
    BGP_REG = 0xE4;
    OBP0_REG = 0xE4;
    ${target === 'gbc' ? 'set_sprite_palette(0, 1, sprite_palette);' : ''}
    set_sprite_data(0, TOTAL_FRAMES * TILES_PER_FRAME, animation_tiles);
    SPRITES_8x8;
    SHOW_SPRITES;
    show_frame();
    DISPLAY_ON;
    while (1) {
        wait_vbl_done();
        keys = joypad();
        requested_animation = 255;
${triggerCode || '        /* No action-button animation bindings configured. */'}
${directionTriggerCode}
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
    }
}
`;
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
ipcMain.handle('studio:open-project', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Abrir proyecto de GB WorkStudio',
    properties: ['openDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  const projectPath = await fs.realpath(result.filePaths[0]);
  let config;
  try {
    config = JSON.parse(await fs.readFile(path.join(projectPath, 'gbfw.project.json'), 'utf8'));
  } catch {
    throw new Error('La carpeta seleccionada no contiene un proyecto válido (falta gbfw.project.json).');
  }
  if (typeof config.name !== 'string' || !['gb', 'gbc'].includes(config.target?.platform)) {
    throw new Error('La configuración del proyecto no tiene un nombre o plataforma GB/GBC válida.');
  }

  let design = { elements: [] };
  try {
    design = JSON.parse(await fs.readFile(path.join(projectPath, 'game.design.json'), 'utf8'));
    if (!Array.isArray(design.elements)) throw new Error('El archivo de diseño no contiene una lista de elementos válida.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return { path: projectPath, name: config.name, target: config.target.platform, elements: design.elements };
});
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
    title: 'GB WorkStudio',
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
