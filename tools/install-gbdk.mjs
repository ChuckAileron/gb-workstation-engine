#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { access, cp, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const VERSION = '4.6.0';
const RELEASE = `https://github.com/gbdk-2020/gbdk-2020/releases/download/${VERSION}`;
const artifacts = {
  'win32-x64': ['gbdk-win64.zip', 'be247b674b81d990fdf50d1017c86c691833d80f539493b44c6b61af1ad21383'],
  'linux-x64': ['gbdk-linux64.tar.gz', 'c033dac026b99c080f07c2a659eb25976f65ca114cb15d1570bbb23c99c27e35'],
  'linux-arm64': ['gbdk-linux-arm64.tar.gz', '003bdb93b4a46702ec04cb9758be5032431deab024dff5637171183a7cea6f5b'],
  'darwin-x64': ['gbdk-macos.tar.gz', '490748e5f100ae2421aef38196ac93c76c2af86efc81edf817bc4d0af725ad44'],
  'darwin-arm64': ['gbdk-macos-arm64.tar.gz', '36bf2b005d5a87c7c343e0ddafb42f53578bf22e52a78f17c4aa74b80e71bc8a'],
};

async function locateToolchain(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = await locateToolchain(full);
      if (found) return found;
    }
    if (entry.isFile() && /^lcc(?:\.exe)?$/i.test(entry.name) && path.basename(path.dirname(full)).toLowerCase() === 'bin') {
      return path.dirname(path.dirname(full));
    }
  }
  return undefined;
}

async function main() {
  const artifact = artifacts[`${process.platform}-${process.arch}`];
  if (!artifact) throw new Error(`No GBDK ${VERSION} release asset for ${process.platform}-${process.arch}.`);
  const [archiveName, expectedHash] = artifact;
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const installDir = path.join(repoRoot, 'tools', 'gbdk', VERSION);
  const executable = path.join(installDir, 'bin', process.platform === 'win32' ? 'lcc.exe' : 'lcc');
  try { await access(executable); console.log(`GBDK ${VERSION} is already installed at ${installDir}`); return; } catch { /* install */ }

  const temp = await mkdtemp(path.join(os.tmpdir(), 'gbfw-gbdk-'));
  try {
    const archive = path.join(temp, archiveName);
    const response = await fetch(`${RELEASE}/${archiveName}`, { redirect: 'follow' });
    if (!response.ok || !response.body) throw new Error(`Download failed: HTTP ${response.status}`);
    await pipeline(response.body, createWriteStream(archive));
    const actualHash = createHash('sha256').update(await readFile(archive)).digest('hex');
    if (actualHash !== expectedHash) throw new Error(`SHA-256 mismatch for ${archiveName}: ${actualHash}`);

    const extracted = path.join(temp, 'extracted');
    await mkdir(extracted);
    const result = process.platform === 'win32'
      ? spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Expand-Archive', '-LiteralPath', archive, '-DestinationPath', extracted], { stdio: 'inherit' })
      : spawnSync('tar', ['-xf', archive, '-C', extracted], { stdio: 'inherit' });
    if (result.status !== 0) throw new Error('Could not extract the GBDK archive.');
    const source = await locateToolchain(extracted);
    if (!source) throw new Error('The downloaded archive does not contain bin/lcc.');
    await mkdir(path.dirname(installDir), { recursive: true });
    await rm(installDir, { recursive: true, force: true });
    await cp(source, installDir, { recursive: true });
    console.log(`Installed GBDK ${VERSION} at ${installDir}`);
    console.log('The build CLI will use this local toolchain automatically.');
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

main().catch((error) => { console.error(`GBDK install failed: ${error.message}`); process.exitCode = 1; });
