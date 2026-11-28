#!/usr/bin/env node
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findProjectRoot, loadProject } from './project.js';
import { generateCResource, processPng, toCIdentifier } from './assets.js';

const version = '0.1.0';
const usage = `GB Framework ${version}\n\nUsage:\n  gbfw create <name> [--target gb|gbc]\n  gbfw assets build\n  gbfw build [--target gb|gbc]\n  gbfw inspect\n  gbfw --version`;

function run(command: string, args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(`${command} exited with code ${code}`)));
  });
}

async function createProject(name: string, target: string) {
  if (!/^[\w-]+$/.test(name)) throw new Error('Project name may contain only letters, numbers, _ or -.');
  if (!['gb', 'gbc'].includes(target)) throw new Error('Target must be gb or gbc.');
  const root = path.resolve(name);
  await mkdir(path.join(root, 'src'), { recursive: true });
  await mkdir(path.join(root, 'assets'), { recursive: true });
  const config = { name, version: '1.0.0', frameworkVersion: version, target: { platform: target, ...(target === 'gbc' ? { backwardCompatibility: 'gb' } : {}), cartridge: { mbc: 'mbc5', romSize: '1MB', ramSize: '32KB' } }, compiler: { toolchain: 'gbdk', optimization: 'size' }, graphics: { tileSize: 8, colorMode: 'auto' }, build: { outputDirectory: 'dist', generateSymbols: true, generateMap: true, resourceReport: true } };
  await writeFile(path.join(root, 'gbfw.project.json'), `${JSON.stringify(config, null, 2)}\n`);
  await writeFile(path.join(root, 'src', 'main.c'), `#include <gb/gb.h>\n#include <gbfw/gbfw.h>\n\nvoid main(void) {\n    gb_game_init();\n    while (1) {\n        gb_input_update();\n        wait_vbl_done();\n    }\n}\n`);
  await writeFile(path.join(root, '.gitignore'), 'dist/\n.gb-cache/\n');
  console.log(`Created ${root}\nNext: cd ${name} && gbfw inspect`);
}

async function listFiles(directory: string, base = directory): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const files: string[] = [];
  for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(fullPath, base));
    else if (entry.isFile()) files.push(path.relative(base, fullPath));
  }
  return files;
}

async function assetBuild(root: string) {
  const assets = path.join(root, 'assets');
  const inputs = await listFiles(assets);
  const output = path.join(root, 'build', 'assets');
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  const manifestResources: Array<Record<string, unknown>> = [];
  const reports: Array<Record<string, unknown>> = [];
  const cHeaders: string[] = [];
  const cSources: string[] = [];
  const usedIds = new Set<string>();
  let inputTileCount = 0;
  let uniqueTileCount = 0;
  let generatedBytes = 0;
  for (const file of inputs) {
    const sourceName = file.split(path.sep).join('/');
    const id = toCIdentifier(sourceName);
    const ext = path.extname(file).toLowerCase();
    if (usedIds.has(id.toLowerCase())) throw new Error(`Asset name collision after C identifier conversion: ${file}`);
    usedIds.add(id.toLowerCase());
    if (ext !== '.png') {
      manifestResources.push({ id, source: `assets/${sourceName}`, type: ext.slice(1), status: 'not-processed' });
      reports.push({ resource: sourceName, severity: 'warning', message: 'Only PNG image conversion is currently supported.' });
      continue;
    }
    const { converted, hash } = await processPng(path.join(assets, file));
    const c = generateCResource(id, converted);
    const parsedSource = path.posix.parse(sourceName);
    const relativeStem = path.posix.join('generated', parsedSource.dir, parsedSource.name);
    const binaryPath = `${relativeStem}.2bpp`;
    const mapPath = `${relativeStem}.tilemap`;
    await mkdir(path.dirname(path.join(output, binaryPath)), { recursive: true });
    await writeFile(path.join(output, binaryPath), Buffer.from(converted.tileData));
    await writeFile(path.join(output, mapPath), Buffer.from(converted.tileMap));
    cHeaders.push(c.header);
    cSources.push(c.source);
    inputTileCount += converted.tileCount;
    uniqueTileCount += converted.uniqueTileCount;
    generatedBytes += converted.tileData.length;
    manifestResources.push({ id, source: `assets/${sourceName}`, type: 'png', status: 'processed', width: converted.width, height: converted.height, tileCount: converted.tileCount, uniqueTileCount: converted.uniqueTileCount, binary: binaryPath.split(path.sep).join('/'), tilemap: mapPath.split(path.sep).join('/'), sha256: hash });
    reports.push({ resource: sourceName, severity: 'info', message: `${converted.width}x${converted.height}: ${converted.tileCount} tile references, ${converted.uniqueTileCount} unique tiles.` });
  }
  if (cHeaders.length) {
    await writeFile(path.join(output, 'assets.h'), `#ifndef GBFW_GENERATED_ASSETS_H\n#define GBFW_GENERATED_ASSETS_H\n\n${cHeaders.join('\n')}\n#endif\n`);
    await writeFile(path.join(output, 'assets.c'), cSources.join('\n'));
  }
  const manifest = { version: 1, format: 'gbfw-resource-manifest', resources: manifestResources };
  await writeFile(path.join(output, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const report = { version: 1, files: inputs.length, processedImages: manifestResources.filter((resource) => resource.status === 'processed').length, tileReferences: inputTileCount, uniqueTiles: uniqueTileCount, tileBytes: generatedBytes, savingsBytes: (inputTileCount - uniqueTileCount) * 16, diagnostics: reports };
  await writeFile(path.join(output, 'resource_report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Processed ${report.processedImages} PNG image(s), ${uniqueTileCount} unique tile(s) -> build/assets/`);
  return { sourceFile: cHeaders.length ? path.join(output, 'assets.c') : undefined, includeDirectory: output, report };
}

async function build(root: string, requestedTarget?: string) {
  const project = await loadProject(root);
  const target = requestedTarget ?? project.target.platform;
  if (!['gb', 'gbc'].includes(target)) throw new Error('--target must be gb or gbc.');
  if (target === 'gb' && project.target.platform === 'gbc' && !project.target.backwardCompatibility) throw new Error('A GBC project must explicitly declare backwardCompatibility: "gb" to build for GB.');
  const assetResult = await assetBuild(root);
  const outDir = path.resolve(root, project.build.outputDirectory);
  await mkdir(outDir, { recursive: true });
  const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const runtimeInclude = path.join(cliRoot, 'packages', 'runtime', 'include');
  const localGbdkHome = path.join(cliRoot, 'tools', 'gbdk', '4.6.0');
  const runtimeDir = path.join(cliRoot, 'packages', 'runtime', 'src');
  const sources = [path.join(root, 'src', 'main.c'), ...[
    path.join(runtimeDir, 'core', 'gb_game.c'),
    path.join(runtimeDir, 'input', 'gb_input.c'),
    path.join(runtimeDir, 'collision', 'gb_collision.c'),
    path.join(runtimeDir, 'scene', 'gb_scene.c'),
  ]];
  if (assetResult.sourceFile) sources.push(assetResult.sourceFile);
  const args = ['-m', '-I', runtimeInclude, '-I', assetResult.includeDirectory, ...sources, '-o', path.join(outDir, `${project.name}.${target}`)];
  if (target === 'gbc') args.unshift('-Wm-yC');
  console.log(`Building ${project.name} for ${target.toUpperCase()}...`);
  const gbdkHome = process.env.GBDK_HOME ?? localGbdkHome;
  const localCompiler = path.join(gbdkHome, 'bin', process.platform === 'win32' ? 'lcc.exe' : 'lcc');
  let compiler = localCompiler;
  try { await import('node:fs/promises').then(({ access }) => access(localCompiler)); }
  catch {
    if (process.env.GBDK_HOME) throw new Error(`GBDK_HOME is set but lcc was not found at ${localCompiler}`);
    compiler = 'lcc';
  }
  await run(compiler, args, root);
  await writeFile(path.join(outDir, 'resource_report.json'), `${JSON.stringify({ project: project.name, target, rom: `${project.name}.${target}`, status: 'built', resources: assetResult.report }, null, 2)}\n`);
  console.log(`ROM created: ${path.join(outDir, `${project.name}.${target}`)}`);
}

async function main() {
  const [command, subcommand, ...rest] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h') { console.log(usage); return; }
  if (command === '--version' || command === '-v') { console.log(version); return; }
  if (command === 'create') { const name = subcommand; if (!name) throw new Error('Usage: gbfw create <name> [--target gb|gbc]'); const idx = rest.indexOf('--target'); await createProject(name, idx >= 0 ? rest[idx + 1] : 'gb'); return; }
  const root = await findProjectRoot();
  if (command === 'inspect') { const p = await loadProject(root); console.log(JSON.stringify({ name: p.name, target: p.target.platform, cartridge: p.target.cartridge, valid: true }, null, 2)); return; }
  if (command === 'assets' && subcommand === 'build') { await loadProject(root); await assetBuild(root); return; }
  if (command === 'build') { const idx = [subcommand, ...rest].indexOf('--target'); const argv = [subcommand, ...rest]; await build(root, idx >= 0 ? argv[idx + 1] : undefined); return; }
  throw new Error(`Unknown command: ${command}\n\n${usage}`);
}

main().catch((error: unknown) => { console.error(`gbfw: ${error instanceof Error ? error.message : String(error)}`); process.exitCode = 1; });
