import { access, readFile } from 'node:fs/promises';
import path from 'node:path';

export interface ProjectConfig {
  name: string;
  version: string;
  frameworkVersion: string;
  target: { platform: 'gb' | 'gbc'; backwardCompatibility?: 'gb'; cartridge: { mbc: string; romSize: string; ramSize: string } };
  compiler: { toolchain: 'gbdk'; optimization: 'size' | 'speed' };
  graphics: { tileSize: 8; colorMode: 'mono' | 'color' | 'auto' };
  build: { outputDirectory: string; generateSymbols: boolean; generateMap: boolean; resourceReport: boolean };
}

export async function loadProject(root: string): Promise<ProjectConfig> {
  const file = path.join(root, 'gbfw.project.json');
  const config = JSON.parse(await readFile(file, 'utf8')) as Partial<ProjectConfig>;
  const errors: string[] = [];
  if (!config.name || !/^[\w-]+$/.test(config.name)) errors.push('name must contain only letters, numbers, _ or -.');
  if (!config.target || !['gb', 'gbc'].includes(config.target.platform)) errors.push('target.platform must be "gb" or "gbc".');
  if (config.target?.platform === 'gb' && config.target.backwardCompatibility) errors.push('backwardCompatibility is only valid for a GBC target.');
  if (!config.compiler || config.compiler.toolchain !== 'gbdk') errors.push('compiler.toolchain must be "gbdk".');
  if (config.graphics?.tileSize !== 8) errors.push('graphics.tileSize must be 8 for Game Boy hardware.');
  if (!config.build?.outputDirectory) errors.push('build.outputDirectory is required.');
  if (errors.length) throw new Error(`Invalid gbfw.project.json:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  return config as ProjectConfig;
}

export async function findProjectRoot(start = process.cwd()): Promise<string> {
  let current = path.resolve(start);
  while (true) {
    try { await access(path.join(current, 'gbfw.project.json')); return current; } catch { /* keep walking */ }
    const parent = path.dirname(current);
    if (parent === current) throw new Error('No gbfw.project.json found. Run this command from a project directory.');
    current = parent;
  }
}
