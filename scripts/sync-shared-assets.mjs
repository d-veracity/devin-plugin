import { mkdirSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDirectory, scanTree, SKILL_NAMES } from './validate-plugins.mjs';

const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isShared = file => file === 'logo.png' || file === 'AGENTS.md' || file === 'skills' || file.startsWith('skills/');

function replaceFile(path, bytes) {
  const temporary = `${path}.sync-${randomUUID()}`;
  try {
    // Rename avoids modifying any unrelated hard-linked inode in place.
    writeFileSync(temporary, bytes, { flag: 'wx' });
    renameSync(temporary, path);
  } finally {
    try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

export function syncSharedAssets(root = defaultRoot) {
  root = resolve(root);
  assertDirectory(root);
  assertDirectory(join(root, 'plugins'));
  const source = join(root, 'plugins', 'dveracity');
  const destination = join(root, 'plugins', 'dveracity-api-key');
  const from = scanTree(source);
  const to = scanTree(destination);
  for (const file of ['logo.png', 'AGENTS.md', ...SKILL_NAMES.map(name => `skills/${name}/SKILL.md`)]) {
    if (from.get(file) !== 'file') throw new Error(`Canonical source is missing real file ${file}`);
  }
  if (from.get('skills') !== 'directory') throw new Error('Canonical skills must be a real directory');
  const shared = new Map([...from].filter(([file]) => isShared(file)));
  for (const [file, kind] of shared) {
    if (to.has(file) && to.get(file) !== kind) throw new Error(`Cannot safely sync file/directory conflict at ${file}`);
  }
  const files = [...shared].filter(([, kind]) => kind === 'file').map(([file]) => [file, readFileSync(join(source, file))]);
  const stale = [...to].filter(([file]) => file.startsWith('skills/') && !shared.has(file));
  for (const [file, kind] of stale) if (kind === 'file') unlinkSync(join(destination, file));
  for (const [file] of stale.filter(([, kind]) => kind === 'directory').sort(([a], [b]) => b.split('/').length - a.split('/').length)) rmdirSync(join(destination, file));
  for (const [file, kind] of shared) if (kind === 'directory') mkdirSync(join(destination, file), { recursive: true });
  let copied = 0;
  for (const [file, bytes] of files) {
    if (to.get(file) === 'file' && readFileSync(join(destination, file)).equals(bytes)) continue;
    replaceFile(join(destination, file), bytes);
    copied += 1;
  }
  return { copied, removed: stale.filter(([, kind]) => kind === 'file').length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = syncSharedAssets(process.argv[2] ?? defaultRoot);
    console.log(`Shared assets synced from dveracity: ${result.copied} copied, ${result.removed} stale skill files removed.`);
  } catch (error) {
    console.error(`Sync failed: ${error.message}`);
    process.exitCode = 1;
  }
}
