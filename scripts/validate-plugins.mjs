import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_NAMES = ['dveracity', 'dveracity-api-key'];
export const SKILL_NAMES = ['open-footprint-validation', 'regulatory-compliance-check', 'unit-integrity-check'];
const PLUGIN_KEYS = new Set(['name', 'displayName', 'description', 'shortDescription', 'setup', 'homepage', 'repository', 'logo', 'keywords', 'mcpServers']);
const STDIO_KEYS = new Set(['command', 'args', 'env', 'description']);
const HTTP_KEYS = new Set(['url', 'urlOptions', 'headers', 'transport', 'oauthClientId', 'oauthScopes', 'description']);
const SHADOW_FILES = ['plugin.json', '.mcp.json', 'mcp.json', 'mcp_config.json'];
const CREDENTIAL_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LOGO_RE = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.(?:svg|png|jpg|jpeg|webp)$/;
const RUNTIME_PLACEHOLDERS = new Set(['CLAUDE_PLUGIN_ROOT', 'PLUGIN_ROOT']);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const has = (value, key) => Object.hasOwn(value, key);
const references = value => [...value.matchAll(/\$\{([^}]*)\}/g)];
const credential = reference => reference.split(':-', 1)[0];
const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function assertDirectory(path) {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error(`${path}: expected a real directory, not a symlink`);
}

export function scanTree(root) {
  assertDirectory(root);
  const entries = new Map();
  function walk(directory, prefix) {
    for (const name of readdirSync(directory).sort()) {
      const path = join(directory, name);
      const relative = prefix ? `${prefix}/${name}` : name;
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) throw new Error(`${path}: symlinks are not allowed`);
      if (stat.isDirectory()) {
        entries.set(relative, 'directory');
        walk(path, relative);
      } else if (stat.isFile()) {
        entries.set(relative, 'file');
      } else {
        throw new Error(`${path}: only real files and directories are allowed`);
      }
    }
  }
  walk(root, '');
  return entries;
}

function unexpected(value, allowed, where, errors) {
  const extra = Object.keys(value).filter(key => !allowed.has(key));
  if (extra.length) errors.push(`${where}: unexpected keys ${extra.join(', ')}`);
}

function checkPlaceholders(value, where, errors, envKey) {
  const matches = references(value);
  if (value.replace(/\$\{([^}]*)\}/g, '').includes('${') || matches.some(match => match[1].includes('${'))) {
    errors.push(`${where}: malformed placeholder`);
  }
  for (const [, reference] of matches) {
    const name = credential(reference);
    if (RUNTIME_PLACEHOLDERS.has(name)) continue;
    if (!CREDENTIAL_NAME_RE.test(name)) errors.push(`${where}: placeholder ${name} is not a valid credential name`);
    else if (name.startsWith('MCP_')) errors.push(`${where}: placeholder ${name} uses the retired MCP_ prefix`);
    if (envKey !== undefined && name !== envKey) errors.push(`${where}: env ${envKey} must reference its own credential, not ${name}`);
  }
}

function checkString(value, where, errors, envKey) {
  if (!nonempty(value)) errors.push(`${where}: must be a non-empty string`);
  if (typeof value === 'string') checkPlaceholders(value, where, errors, envKey);
}

function endpoint(value) {
  try {
    if (typeof value !== 'string' || /\s/.test(value) || !value.startsWith('https://')) return null;
    const parsed = new URL(value);
    const parts = value.match(/^https:\/\/([^/?#]+)([^?#]*)/);
    if (!parts || !parsed.hostname) return null;
    const explicitPort = parts[1].match(/:(\d+)$/);
    return JSON.stringify([parsed.protocol, parsed.hostname, explicitPort ? Number(explicitPort[1]) : null, parts[2]]);
  } catch {
    return null;
  }
}

function checkUrlOptions(url, options, where, errors) {
  if (!Array.isArray(options) || options.some(option => !object(option) || Object.keys(option).sort().join(',') !== 'label,url' || !nonempty(option.label) || typeof option.url !== 'string')) {
    errors.push(`${where}: urlOptions must be a list of {label, url} objects`);
    return;
  }
  const urls = options.map(option => option.url);
  const typed = references(url).length === 1;
  if ((!typed && !urls.includes(url)) || new Set(urls).size !== urls.length) {
    errors.push(`${where}: urlOptions must list url once, and each URL once`);
  }
  const pattern = new RegExp(`^${url.split(/\$\{([^}]*)\}/g).map((text, index) => index % 2 ? '[A-Za-z0-9._-]+?' : text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('')}$`);
  for (const option of urls) {
    const fits = !option.includes('${') && (typed ? pattern.test(option) : endpoint(option) !== null && endpoint(option) === endpoint(url));
    if (!fits) errors.push(`${where}: urlOptions entry must ${typed ? 'fill only the typed placeholder with host-label characters' : 'differ from url only in the query'}`);
  }
}

function checkServer(config, where, errors) {
  if (!object(config)) {
    errors.push(`${where}: server must be an object`);
    return;
  }
  const stdio = has(config, 'command');
  unexpected(config, stdio ? STDIO_KEYS : HTTP_KEYS, where, errors);
  if (has(config, 'description')) checkString(config.description, `${where} description`, errors);
  if (stdio) {
    checkString(config.command, `${where} command`, errors);
    const args = has(config, 'args') ? config.args : [];
    const env = has(config, 'env') ? config.env : {};
    if (!Array.isArray(args)) errors.push(`${where}: args must be a list`);
    else args.forEach((arg, index) => checkString(arg, `${where} args[${index}]`, errors));
    if (!object(env)) errors.push(`${where}: env must be an object`);
    else for (const [key, value] of Object.entries(env)) checkString(value, `${where} env ${key}`, errors, key);
  } else {
    checkString(config.url, `${where} url`, errors);
    if (typeof config.url !== 'string' || endpoint(config.url.replace(/\$\{([^}]*)\}/g, 'placeholder')) === null) {
      errors.push(`${where}: needs a valid https url or a command`);
    }
    const headers = has(config, 'headers') ? config.headers : {};
    if (!object(headers)) errors.push(`${where}: headers must be an object`);
    else for (const [key, value] of Object.entries(headers)) checkString(value, `${where} headers ${key}`, errors);
    if (has(config, 'urlOptions') && typeof config.url === 'string') checkUrlOptions(config.url, config.urlOptions, where, errors);
    for (const key of ['transport', 'oauthClientId']) if (has(config, key)) checkString(config[key], `${where} ${key}`, errors);
    if (has(config, 'oauthScopes')) {
      if (!Array.isArray(config.oauthScopes) || config.oauthScopes.some(scope => !nonempty(scope))) errors.push(`${where}: oauthScopes must be a list of non-empty strings`);
    }
  }
}

function checkSetup(setup, where, errors) {
  if (!object(setup)) {
    errors.push(`${where}: setup must be an object`);
    return;
  }
  unexpected(setup, new Set(['notice', 'steps']), `${where} setup`, errors);
  if (!has(setup, 'notice') && !has(setup, 'steps')) errors.push(`${where}: setup needs notice or steps`);
  if (has(setup, 'notice') && !nonempty(setup.notice)) errors.push(`${where}: setup notice must be a non-empty string`);
  if (has(setup, 'steps') && (!Array.isArray(setup.steps) || !setup.steps.length || setup.steps.some(step => !nonempty(step)))) {
    errors.push(`${where}: setup steps must be a non-empty list of non-empty strings`);
  }
}

function scalar(value) {
  value = value.trim();
  if (value.startsWith('"')) {
    try { return JSON.parse(value); } catch { return null; }
  }
  if (value.startsWith("'")) return /^'(?:[^']|'')*'$/.test(value) ? value.slice(1, -1).replaceAll("''", "'") : null;
  value = value.replace(/(?:^|\s+)#.*$/, '').trim();
  if (/^(?:null|~|true|false|[-+]?(?:\d[\d_]*(?:\.[\d_]*)?(?:e[-+]?\d+)?|\.\d+(?:e[-+]?\d+)?|0x[\da-f_]+|0o[0-7_]+|\.inf|\.nan))$/i.test(value) || /^[\[\]{}|>!&*%@`]/.test(value) || /:\s|[\x00-\x1f]/.test(value)) return null;
  return value;
}

function checkFrontmatter(text, name, where, errors) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    errors.push(`${where}: missing or malformed YAML frontmatter`);
    return;
  }
  const fields = new Map();
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const field = line.match(/^([A-Za-z_][A-Za-z0-9_-]*):(?:[ \t]+(.*))?$/);
    if (!field || fields.has(field[1])) {
      errors.push(`${where}: malformed or duplicate frontmatter field`);
      continue;
    }
    if (field[1] === 'name' && field[2]?.trim() !== name) errors.push(`${where}: frontmatter name must be the unquoted directory name for plugin-template compatibility`);
    fields.set(field[1], scalar(field[2] ?? ''));
  }
  if (fields.get('name') !== name) errors.push(`${where}: frontmatter name must match directory ${name}`);
  if (!nonempty(fields.get('description')) || /[\r\n]/.test(fields.get('description'))) errors.push(`${where}: frontmatter description must be a non-empty single-line string`);
}

function checkPng(bytes, where, errors) {
  const fail = reason => errors.push(`${where}: PNG ${reason}`);
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    fail('signature or IHDR is invalid/truncated');
    return;
  }
  if (bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') {
    fail('must start with a 13-byte IHDR');
    return;
  }
  if (bytes.readUInt32BE(16) !== 512 || bytes.readUInt32BE(20) !== 512) fail('dimensions must be 512x512');
  if (![4, 6].includes(bytes[25])) fail('color type must be alpha-bearing 4 or 6');
  if (![8, 16].includes(bytes[24]) || bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] > 1) fail('IHDR encoding is invalid');
  let offset = 8;
  let imageData = false;
  let ended = false;
  while (offset < bytes.length) {
    if (bytes.length - offset < 12) { fail('chunk is truncated'); return; }
    const size = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    if (size > bytes.length - offset - 12) { fail('chunk is truncated'); return; }
    if (!/^[A-Za-z]{4}$/.test(type) || (offset !== 8 && type === 'IHDR')) fail('chunk structure is invalid');
    if (type === 'IDAT' && size > 0) imageData = true;
    offset += size + 12;
    if (type === 'IEND') {
      if (size !== 0 || offset !== bytes.length) fail('IEND must be empty and final');
      ended = true;
      break;
    }
  }
  if (!imageData || !ended) fail('requires complete IDAT and IEND chunks');
}

function parseJson(path, where, errors) {
  try { return JSON.parse(readFileSync(path, 'utf8')); }
  catch (error) { errors.push(`${where}: invalid JSON (${error.message})`); return undefined; }
}

function checkPlugin(root, slug, entries, names, errors) {
  const dir = join(root, 'plugins', slug);
  const where = `plugins/${slug}`;
  const requiredFile = file => {
    if (entries.get(file) !== 'file') {
      errors.push(`${where}: missing real file ${file}`);
      return false;
    }
    return true;
  };
  for (const shadow of SHADOW_FILES) if (entries.has(shadow)) errors.push(`${where}: shadow file ${shadow} is not allowed`);
  if (requiredFile('.devin-plugin/plugin.json')) {
    const data = parseJson(join(dir, '.devin-plugin/plugin.json'), where, errors);
    if (!object(data)) errors.push(`${where}: manifest must be an object`);
    else {
      unexpected(data, PLUGIN_KEYS, where, errors);
      if (typeof data.name !== 'string' || !KEBAB_RE.test(data.name)) errors.push(`${where}: name must be lowercase kebab-case`);
      if (data.name !== slug) errors.push(`${where}: name must match directory ${slug}`);
      if (names.has(data.name)) errors.push(`${where}: duplicate plugin name ${data.name}`);
      names.add(data.name);
      if (!nonempty(data.shortDescription) || data.shortDescription.length > 40) errors.push(`${where}: shortDescription must be non-empty and at most 40 characters`);
      if (!nonempty(data.description) || data.description.length < 60 || data.description.length > 130 || data.description !== data.description.trim() || /[\r\n!?]|\.(?:\s|$)/.test(data.description)) {
        errors.push(`${where}: description must be 60-130 characters, one sentence, with no trailing period`);
      }
      if (has(data, 'displayName') && (!nonempty(data.displayName) || data.displayName !== data.displayName.trim() || /[^\S ]/u.test(data.displayName))) errors.push(`${where}: displayName must be one non-empty line without surrounding whitespace`);
      if (has(data, 'setup')) checkSetup(data.setup, where, errors);
      if (typeof data.logo !== 'string' || !LOGO_RE.test(data.logo)) errors.push(`${where}: logo must be a plain repo-relative file path`);
      if (data.logo !== 'logo.png') errors.push(`${where}: logo must reference logo.png`);
      for (const key of ['homepage', 'repository']) if (has(data, key) && (!nonempty(data[key]) || endpoint(data[key]) === null)) errors.push(`${where}: ${key} must be an https URL`);
      if (has(data, 'keywords') && (!Array.isArray(data.keywords) || data.keywords.some(word => !nonempty(word)))) errors.push(`${where}: keywords must be a list of non-empty strings`);
      const servers = has(data, 'mcpServers') ? data.mcpServers : {};
      if (!object(servers)) errors.push(`${where}: mcpServers must be an object`);
      else {
        for (const [name, config] of Object.entries(servers)) checkServer(config, `${where} server ${name}`, errors);
        if (!Object.keys(servers).length && ![...entries.keys()].some(file => /^skills\/[^/]+\/SKILL\.md$/.test(file) && entries.get(file) === 'file')) errors.push(`${where}: needs mcpServers or at least one skill`);
      }
    }
  }
  if (requiredFile('logo.png')) checkPng(readFileSync(join(dir, 'logo.png')), `${where}/logo.png`, errors);
  if (requiredFile('AGENTS.md')) {
    const text = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
    const lines = text.replace(/\r?\n$/, '').split(/\r?\n/).length;
    if (!text.trim() || lines >= 45) errors.push(`${where}/AGENTS.md: must be non-empty and under 45 lines`);
  }
  if (entries.get('skills') !== 'directory') errors.push(`${where}: skills must be a real directory`);
  const skills = [...entries].filter(([file, kind]) => /^skills\/[^/]+$/.test(file) && kind === 'directory').map(([file]) => file.slice(7)).sort();
  if (JSON.stringify(skills) !== JSON.stringify(SKILL_NAMES)) errors.push(`${where}: skills must contain exactly ${SKILL_NAMES.join(', ')}`);
  for (const kind of ['skills', 'agents']) {
    if (entries.has(kind) && entries.get(kind) !== 'directory') errors.push(`${where}: ${kind} must be a directory`);
    for (const [file, type] of entries) {
      if (type !== 'directory' || !file.startsWith(`${kind}/`) || file.split('/').length !== 2) continue;
      const md = `${file}/${kind === 'skills' ? 'SKILL' : 'AGENT'}.md`;
      if (requiredFile(md)) checkFrontmatter(readFileSync(join(dir, md), 'utf8'), file.split('/')[1], `${where}/${md}`, errors);
    }
  }
  if (entries.has('hooks.json')) {
    if (requiredFile('hooks.json')) parseJson(join(dir, 'hooks.json'), `${where}/hooks.json`, errors);
  }
}

export function validatePlugins(root = defaultRoot) {
  root = resolve(root);
  const errors = [];
  const inventories = new Map();
  const names = new Set();
  try {
    assertDirectory(root);
    assertDirectory(join(root, 'plugins'));
    const entries = readdirSync(join(root, 'plugins')).sort();
    if (JSON.stringify(entries) !== JSON.stringify(PLUGIN_NAMES)) errors.push(`plugins: must contain exactly ${PLUGIN_NAMES.join(', ')}`);
    for (const slug of PLUGIN_NAMES) {
      try {
        const inventory = scanTree(join(root, 'plugins', slug));
        inventories.set(slug, inventory);
        checkPlugin(root, slug, inventory, names, errors);
      } catch (error) { errors.push(`plugins/${slug}: ${error.message}`); }
    }
    if (inventories.size === PLUGIN_NAMES.length) {
      const shared = inventory => [...inventory].filter(([file]) => file === 'logo.png' || file === 'AGENTS.md' || file === 'skills' || file.startsWith('skills/'));
      const left = new Map(shared(inventories.get(PLUGIN_NAMES[0])));
      const right = new Map(shared(inventories.get(PLUGIN_NAMES[1])));
      for (const file of new Set([...left.keys(), ...right.keys()])) {
        if (!left.has(file) || !right.has(file) || left.get(file) !== right.get(file)) errors.push(`shared assets: file-name/type parity mismatch at ${file}`);
        else if (left.get(file) === 'file' && !readFileSync(join(root, 'plugins', PLUGIN_NAMES[0], file)).equals(readFileSync(join(root, 'plugins', PLUGIN_NAMES[1], file)))) errors.push(`shared assets: byte parity mismatch at ${file}`);
      }
    }
  } catch (error) { errors.push(error.message); }
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = validatePlugins(process.argv[2] ?? defaultRoot);
  if (errors.length) {
    console.error(`Validation failed with ${errors.length} error(s):\n${errors.map(error => `  - ${error}`).join('\n')}`);
    process.exitCode = 1;
  } else console.log('Plugin validation passed (2 plugins, 6 skills, shared assets identical).');
}
