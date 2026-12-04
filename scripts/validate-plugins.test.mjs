import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { validatePlugins } from './validate-plugins.mjs';
import { syncSharedAssets } from './sync-shared-assets.mjs';

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const slugs = ['dveracity', 'dveracity-api-key'];
const skills = ['open-footprint-validation', 'regulatory-compliance-check', 'unit-integrity-check'];
const logoSha256 = 'f52312aa529b6cfed5dce84b2d363869d4a2c7b29789bf1cffcd13a55e940c4c';
const plugin = (root, slug = slugs[0]) => join(root, 'plugins', slug);
const manifestPath = (root, slug) => join(plugin(root, slug), '.devin-plugin', 'plugin.json');
const readManifest = (root, slug) => JSON.parse(readFileSync(manifestPath(root, slug), 'utf8'));
const put = (path, bytes) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, bytes); };

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'dveracity-plugins-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(repository, 'plugins'), join(root, 'plugins'), { recursive: true, verbatimSymlinks: true });
  assert.deepEqual(validatePlugins(root), [], 'repository seed must be valid before mutation');
  return root;
}

function changeManifest(root, mutate, slug = slugs[0]) {
  const data = readManifest(root, slug);
  mutate(data);
  writeFileSync(manifestPath(root, slug), `${JSON.stringify(data, null, 2)}\n`);
}

function rejects(root, pattern) {
  const errors = validatePlugins(root);
  assert.ok(errors.length > 0, 'mutation must fail validation');
  assert.match(errors.join('\n'), pattern);
}

function sharedWrite(root, file, bytes) {
  for (const slug of slugs) put(join(plugin(root, slug), file), bytes);
}

function snapshot(root) {
  const files = new Map();
  function walk(path, prefix) {
    for (const name of readdirSync(path).sort()) {
      const full = join(path, name);
      const key = `${prefix}/${name}`;
      const stat = lstatSync(full);
      if (stat.isDirectory()) { files.set(key, 'directory'); walk(full, key); }
      else if (stat.isSymbolicLink()) files.set(key, 'symlink');
      else files.set(key, readFileSync(full).toString('hex'));
    }
  }
  walk(root, '');
  return files;
}

function png(colorType = 6) {
  function chunk(type, bytes) {
    const body = Buffer.concat([Buffer.from(type), bytes]);
    let crc = 0xffffffff;
    for (const byte of body) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    const result = Buffer.alloc(bytes.length + 12);
    result.writeUInt32BE(bytes.length);
    body.copy(result, 4);
    result.writeUInt32BE((crc ^ 0xffffffff) >>> 0, result.length - 4);
    return result;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(512, 0);
  header.writeUInt32BE(512, 4);
  header[8] = 8;
  header[9] = colorType;
  const pixels = Buffer.alloc(512 * (1 + 512 * (colorType === 4 ? 2 : 4)));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

test('repository seed has exact plugins, skills, auth modes, and pinned brand logo', () => {
  assert.deepEqual(validatePlugins(repository), []);
  assert.deepEqual(readdirSync(join(repository, 'plugins')).sort(), slugs);
  for (const slug of slugs) {
    const data = readManifest(repository, slug);
    assert.equal(data.name, slug);
    assert.equal(data.description, 'Validate emissions payloads against Open Footprint, check unit coherence, and evaluate regulatory compliance');
    assert.equal(data.shortDescription, 'Emissions and regulatory data checks');
    assert.equal(data.homepage, 'https://dveracity.com/docs/devin');
    assert.equal(data.repository, 'https://github.com/d-veracity/devin-plugin');
    assert.deepEqual(Object.keys(data.mcpServers), [slug]);
    assert.equal(data.mcpServers[slug].url, 'https://api.dveracity.com/mcp');
    assert.deepEqual(data.mcpServers[slug].headers, slug === 'dveracity' ? undefined : { 'X-Api-Key': '${DVERACITY_API_KEY}' });
    assert.deepEqual(readdirSync(join(plugin(repository, slug), 'skills')).sort(), skills);
    assert.equal(createHash('sha256').update(readFileSync(join(plugin(repository, slug), 'logo.png'))).digest('hex'), logoSha256);
  }
});

test('package and CI use dependency-free Node 22 validation with no deployment', () => {
  const pkg = JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8'));
  assert.equal(pkg.private, true);
  assert.equal(pkg.scripts.test, 'node --test scripts/*.test.mjs && node scripts/validate-plugins.mjs');
  assert.equal(pkg.scripts.sync, 'node scripts/sync-shared-assets.mjs');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  const workflow = readFileSync(join(repository, '.github/workflows/validate.yml'), 'utf8');
  assert.match(workflow, /on:\n  push:\n  pull_request:/);
  assert.match(workflow, /permissions:\n  contents: read/);
  assert.match(workflow, /node-version: '22'/);
  assert.match(workflow, /run: node --test scripts\/\*\.test\.mjs && node scripts\/validate-plugins\.mjs/);
  assert.doesNotMatch(workflow, /pull_request_target|id-token|contents: write|npm publish|deploy/i);
});

const manifestMutations = [
  ['missing name', data => { delete data.name; }, /name must/],
  ['non-string name', data => { data.name = 7; }, /name must/],
  ['uppercase name', data => { data.name = 'Dveracity'; }, /lowercase kebab/],
  ['dotted name', data => { data.name = 'dveracity.test'; }, /lowercase kebab/],
  ['name mismatch', data => { data.name = 'another'; }, /name must match/],
  ['empty description', data => { data.description = ''; }, /description must/],
  ['non-string description', data => { data.description = {}; }, /description must/],
  ['short description body', data => { data.description = 'a'.repeat(59); }, /description must/],
  ['long description body', data => { data.description = 'a'.repeat(131); }, /description must/],
  ['trailing description period', data => { data.description += '.'; }, /description must/],
  ['multiple sentences', data => { data.description = `${'a'.repeat(60)}. Another sentence`; }, /one sentence/],
  ['description exclamation', data => { data.description = `${'a'.repeat(60)}! More`; }, /one sentence/],
  ['description newline', data => { data.description = `${'a'.repeat(60)}\nMore`; }, /one sentence/],
  ['missing short description', data => { delete data.shortDescription; }, /shortDescription/],
  ['empty short description', data => { data.shortDescription = '  '; }, /shortDescription/],
  ['non-string short description', data => { data.shortDescription = ['label']; }, /shortDescription/],
  ['long short description', data => { data.shortDescription = 'a'.repeat(41); }, /shortDescription/],
  ['blank display name', data => { data.displayName = ''; }, /displayName/],
  ['null display name', data => { data.displayName = null; }, /displayName/],
  ['numeric display name', data => { data.displayName = 1; }, /displayName/],
  ['padded display name', data => { data.displayName = ' dVeracity'; }, /displayName/],
  ['multiline display name', data => { data.displayName = 'dVeracity\nAPI'; }, /displayName/],
  ['tab display name', data => { data.displayName = 'dVeracity\tAPI'; }, /displayName/],
  ['unicode whitespace display name', data => { data.displayName = 'dVeracity\u00a0API'; }, /displayName/],
  ['null setup', data => { data.setup = null; }, /setup must/],
  ['array setup', data => { data.setup = []; }, /setup must/],
  ['empty setup', data => { data.setup = {}; }, /setup needs/],
  ['unknown setup key', data => { data.setup.extra = 'x'; }, /setup: unexpected keys/],
  ['empty setup notice', data => { data.setup.notice = ' '; }, /setup notice/],
  ['non-string setup notice', data => { data.setup.notice = 3; }, /setup notice/],
  ['empty setup steps', data => { data.setup.steps = []; }, /setup steps/],
  ['non-array setup steps', data => { data.setup.steps = 'one'; }, /setup steps/],
  ['blank setup step', data => { data.setup.steps = ['one', ' ']; }, /setup steps/],
  ['non-string setup step', data => { data.setup.steps = [null]; }, /setup steps/],
  ['missing logo', data => { delete data.logo; }, /logo must/],
  ['non-string logo', data => { data.logo = {}; }, /logo must/],
  ['logo traversal', data => { data.logo = '../logo.png'; }, /plain repo-relative/],
  ['absolute logo', data => { data.logo = '/logo.png'; }, /plain repo-relative/],
  ['dot-directory logo', data => { data.logo = './logo.png'; }, /plain repo-relative/],
  ['remote logo', data => { data.logo = 'https://example.com/logo.png'; }, /logo must/],
  ['wrong local logo', data => { data.logo = 'images/brand.png'; }, /reference logo.png/],
  ['non-object servers', data => { data.mcpServers = []; }, /mcpServers must/],
  ['null servers', data => { data.mcpServers = null; }, /mcpServers must/],
  ['non-string homepage', data => { data.homepage = false; }, /homepage/],
  ['non-https repository', data => { data.repository = 'http://example.com/repo'; }, /repository/],
  ['non-list keywords', data => { data.keywords = 'one'; }, /keywords/],
  ['blank keyword', data => { data.keywords = ['']; }, /keywords/],
];
for (const key of ['version', 'author', 'license', 'requiredPlugins', 'optionalPlugins', 'forbiddenPlugins', 'unknown']) {
  manifestMutations.push([`forbidden manifest key ${key}`, data => { data[key] = key === 'version' ? '1.0.0' : []; }, /unexpected keys/]);
}
for (const [name, mutate, pattern] of manifestMutations) test(`rejects ${name}`, t => {
  const root = fixture(t);
  changeManifest(root, mutate);
  rejects(root, pattern);
});

for (const length of [60, 130]) test(`accepts description boundary ${length}`, t => {
  const root = fixture(t);
  changeManifest(root, data => { data.description = 'a'.repeat(length); data.shortDescription = 'b'.repeat(40); });
  assert.deepEqual(validatePlugins(root), []);
});

test('accepts notice-only, steps-only, combined setup, and optional metadata omission', t => {
  const root = fixture(t);
  for (const setup of [{ notice: 'Read this' }, { steps: ['Connect', 'Run discovery'] }, { notice: 'Read', steps: ['Connect'] }]) {
    changeManifest(root, data => { data.setup = setup; });
    assert.deepEqual(validatePlugins(root), []);
  }
  changeManifest(root, data => { delete data.setup; delete data.displayName; delete data.mcpServers; });
  assert.deepEqual(validatePlugins(root), []);
});

for (const value of [null, [], 'text', 12, true]) test(`rejects top-level manifest ${JSON.stringify(value)}`, t => {
  const root = fixture(t);
  writeFileSync(manifestPath(root), JSON.stringify(value));
  rejects(root, /manifest must be an object/);
});

test('reports malformed JSON without throwing', t => {
  const root = fixture(t);
  writeFileSync(manifestPath(root), '{');
  rejects(root, /invalid JSON/);
});

test('rejects duplicate names independently of directory matching', t => {
  const root = fixture(t);
  changeManifest(root, data => { data.name = 'dveracity'; }, slugs[1]);
  rejects(root, /duplicate plugin name/);
});

const serverMutations = [
  ['null config', null, /server must be an object/],
  ['array config', [], /server must be an object/],
  ['missing url', {}, /https url/],
  ['non-string url', { url: 9 }, /non-empty string/],
  ['insecure url', { url: 'http://example.com/mcp' }, /https url/],
  ['empty host', { url: 'https://' }, /https url/],
  ['whitespace url', { url: 'https://example.com/a b' }, /https url/],
  ['headers array', { url: 'https://example.com/mcp', headers: [] }, /headers must/],
  ['headers null', { url: 'https://example.com/mcp', headers: null }, /headers must/],
  ['non-string header', { url: 'https://example.com/mcp', headers: { Key: 3 } }, /non-empty string/],
  ['empty header', { url: 'https://example.com/mcp', headers: { Key: ' ' } }, /non-empty string/],
  ['unknown HTTP key', { url: 'https://example.com/mcp', extra: true }, /unexpected keys/],
  ['mixed transports', { command: 'node', url: 'https://example.com/mcp' }, /unexpected keys/],
  ['non-string command', { command: null }, /command: must/],
  ['empty command', { command: '' }, /command: must/],
  ['args object', { command: 'node', args: {} }, /args must/],
  ['non-string arg', { command: 'node', args: [4] }, /args\[0\]/],
  ['env array', { command: 'node', env: [] }, /env must/],
  ['env null', { command: 'node', env: null }, /env must/],
  ['non-string env', { command: 'node', env: { KEY: {} } }, /env KEY: must/],
  ['env credential mismatch', { command: 'node', env: { KEY: '${OTHER}' } }, /own credential/],
  ['env default mismatch', { command: 'node', env: { KEY: '${OTHER:-value}' } }, /own credential/],
  ['retired prefix in URL', { url: 'https://${MCP_HOST}.example.com/mcp' }, /retired MCP_ prefix/],
  ['retired prefix in command', { command: '${MCP_COMMAND}' }, /retired MCP_ prefix/],
  ['retired prefix in args', { command: 'node', args: ['${MCP_ARG}'] }, /retired MCP_ prefix/],
  ['retired prefix in env', { command: 'node', env: { MCP_KEY: '${MCP_KEY}' } }, /retired MCP_ prefix/],
  ['invalid credential in URL', { url: 'https://${1HOST}.example.com/mcp' }, /credential name/],
  ['invalid credential in args', { command: 'node', args: ['${1ARG}'] }, /credential name/],
  ['unknown stdio key', { command: 'node', transport: 'stdio' }, /unexpected keys/],
  ['empty server description', { command: 'node', description: '' }, /description/],
  ['non-string server description', { url: 'https://example.com/mcp', description: {} }, /description/],
  ['non-string transport', { url: 'https://example.com/mcp', transport: 3 }, /transport/],
  ['non-string oauth ID', { url: 'https://example.com/mcp', oauthClientId: [] }, /oauthClientId/],
  ['non-array oauth scopes', { url: 'https://example.com/mcp', oauthScopes: 'one' }, /oauthScopes/],
  ['blank oauth scope', { url: 'https://example.com/mcp', oauthScopes: [''] }, /oauthScopes/],
];
for (const value of ['${}', '${1KEY}', '${API-KEY}', '${MCP_KEY}', '${MCP_KEY:-default}', '${KEY', '${KEY:-${OTHER}}']) {
  serverMutations.push([`bad header placeholder ${value}`, { url: 'https://example.com/mcp', headers: { Key: value } }, /placeholder|credential/]);
}
for (const [name, config, pattern] of serverMutations) test(`rejects server ${name}`, t => {
  const root = fixture(t);
  changeManifest(root, data => { data.mcpServers = { test: config }; });
  rejects(root, pattern);
});

const goodServers = [
  { command: 'node', args: ['${PLUGIN_ROOT}/server.mjs', '${CLAUDE_PLUGIN_ROOT}/config', '${ARG:-fallback}'], env: { KEY: '${KEY}', OTHER: '${OTHER:-default}', PATH: '${PLUGIN_ROOT}/bin' }, description: 'Local server' },
  { command: '${COMMAND:-node}' },
  { url: 'https://example.com/mcp', headers: { Key: '${_KEY}', Lower: '${key_1:-fallback}', Runtime: '${PLUGIN_ROOT}' }, description: 'HTTP server', transport: 'sse', oauthClientId: 'client', oauthScopes: ['read'] },
  { url: 'https://${TENANT:-default}.example.com/mcp', urlOptions: [{ label: 'US', url: 'https://us-1.example.com/mcp' }, { label: 'EU', url: 'https://eu_2.example.com/mcp' }] },
  { url: 'https://example.com/mcp?region=us', urlOptions: [{ label: 'US', url: 'https://example.com/mcp?region=us' }, { label: 'EU', url: 'https://example.com/mcp?region=eu' }] },
  { url: 'https://example.com/${PATH}', urlOptions: [{ label: 'Path', url: 'https://example.com/a.b_c-1' }] },
];
for (const [index, config] of goodServers.entries()) test(`accepts supported server shape ${index + 1}`, t => {
  const root = fixture(t);
  changeManifest(root, data => { data.mcpServers = { test: config }; });
  assert.deepEqual(validatePlugins(root), []);
});

const baseUrl = 'https://example.com/mcp?one=1';
const option = (url, label = 'Choice') => ({ label, url });
const badOptions = [
  ['not a list', baseUrl, {}, /list of/],
  ['null option', baseUrl, [null], /list of/],
  ['unknown option key', baseUrl, [{ label: 'One', url: baseUrl, extra: true }], /list of/],
  ['empty label', baseUrl, [option(baseUrl, ' ')], /list of/],
  ['non-string label', baseUrl, [option(baseUrl, 4)], /list of/],
  ['non-string option URL', baseUrl, [option(null)], /list of/],
  ['missing default', baseUrl, [option('https://example.com/mcp?two=2')], /list url once/],
  ['duplicate URL', baseUrl, [option(baseUrl), option(baseUrl)], /each URL once/],
  ['empty untyped options', baseUrl, [], /list url once/],
  ['changed host', baseUrl, [option(baseUrl), option('https://other.com/mcp?one=1')], /only in the query/],
  ['changed path', baseUrl, [option(baseUrl), option('https://example.com/other?one=1')], /only in the query/],
  ['changed port', baseUrl, [option(baseUrl), option('https://example.com:8443/mcp?one=1')], /only in the query/],
  ['explicit default port', baseUrl, [option(baseUrl), option('https://example.com:443/mcp?one=1')], /only in the query/],
  ['malformed port', baseUrl, [option(baseUrl), option('https://example.com:bad/mcp?one=1')], /only in the query/],
  ['changed protocol', baseUrl, [option(baseUrl), option('http://example.com/mcp?one=1')], /only in the query/],
  ['unresolved option', 'https://${TENANT}.example.com/mcp', [option('https://${TENANT}.example.com/mcp')], /typed placeholder/],
  ['typed slash injection', 'https://${TENANT}.example.com/mcp', [option('https://evil/path.example.com/mcp')], /typed placeholder/],
  ['typed credential injection', 'https://${TENANT}.example.com/mcp', [option('https://user@evil.example.com/mcp')], /typed placeholder/],
  ['typed port injection', 'https://${TENANT}.example.com/mcp', [option('https://host:80.example.com/mcp')], /typed placeholder/],
  ['typed percent injection', 'https://${TENANT}.example.com/mcp', [option('https://%2f.example.com/mcp')], /typed placeholder/],
  ['typed suffix change', 'https://${TENANT}.example.com/mcp', [option('https://us.evil.com/mcp')], /typed placeholder/],
  ['two placeholders', 'https://${TENANT}.example.com/${PATH}', [option('https://us.example.com/mcp')], /urlOptions/],
];
for (const [name, url, urlOptions, pattern] of badOptions) test(`rejects urlOptions ${name}`, t => {
  const root = fixture(t);
  changeManifest(root, data => { data.mcpServers = { test: { url, urlOptions } }; });
  rejects(root, pattern);
});

for (const file of ['plugin.json', '.mcp.json', 'mcp.json', 'mcp_config.json']) test(`rejects shadow file ${file}`, t => {
  const root = fixture(t);
  put(join(plugin(root), file), '{}');
  rejects(root, /shadow file/);
});

for (const file of ['.devin-plugin/plugin.json', 'logo.png', 'AGENTS.md', 'skills/open-footprint-validation/SKILL.md']) test(`rejects missing ${file}`, t => {
  const root = fixture(t);
  rmSync(join(plugin(root), file));
  rejects(root, /missing real file/);
});

for (const [name, mutate, pattern] of [
  ['extra plugin', root => mkdirSync(join(root, 'plugins', 'extra')), /must contain exactly/],
  ['missing plugin', root => rmSync(plugin(root, slugs[1]), { recursive: true }), /must contain exactly/],
  ['extra skill', root => put(join(plugin(root), 'skills', 'extra', 'SKILL.md'), '---\nname: extra\ndescription: Extra skill\n---\n'), /skills must contain exactly/],
  ['missing skill', root => rmSync(join(plugin(root), 'skills', skills[0]), { recursive: true }), /skills must contain exactly/],
  ['skills is a file', root => { rmSync(join(plugin(root), 'skills'), { recursive: true }); put(join(plugin(root), 'skills'), 'not a directory'); }, /skills must be/],
]) test(`rejects ${name}`, t => { const root = fixture(t); mutate(root); rejects(root, pattern); });

const malformedFrontmatter = [
  ['absent', '# A skill'],
  ['unclosed', '---\nname: open-footprint-validation\ndescription: Test'],
  ['bad closing delimiter', '---\nname: open-footprint-validation\ndescription: Test\n---bad\n'],
  ['wrong name', '---\nname: wrong\ndescription: Test\n---\n'],
  ['quoted name incompatible with template', '---\nname: "open-footprint-validation"\ndescription: Test\n---\n'],
  ['comment-only description', '---\nname: open-footprint-validation\ndescription: # comment\n---\n'],
  ['numeric description', '---\nname: open-footprint-validation\ndescription: 123\n---\n'],
  ['exponent description', '---\nname: open-footprint-validation\ndescription: 1e3\n---\n'],
  ['hex description', '---\nname: open-footprint-validation\ndescription: 0xFF\n---\n'],
  ['blank quoted description', '---\nname: open-footprint-validation\ndescription: " "\n---\n'],
  ['missing name', '---\ndescription: Test\n---\n'],
  ['missing description', '---\nname: open-footprint-validation\n---\n'],
  ['empty description', '---\nname: open-footprint-validation\ndescription:\n---\n'],
  ['quoted empty description', '---\nname: open-footprint-validation\ndescription: ""\n---\n'],
  ['null description', '---\nname: open-footprint-validation\ndescription: null\n---\n'],
  ['boolean description', '---\nname: open-footprint-validation\ndescription: true\n---\n'],
  ['array description', '---\nname: open-footprint-validation\ndescription: [one, two]\n---\n'],
  ['block description', '---\nname: open-footprint-validation\ndescription: |\n  Two lines\n---\n'],
  ['escaped newline description', '---\nname: open-footprint-validation\ndescription: "First\\nSecond"\n---\n'],
  ['duplicate field', '---\nname: open-footprint-validation\nname: open-footprint-validation\ndescription: Test\n---\n'],
  ['bad YAML line', '---\nname open-footprint-validation\ndescription: Test\n---\n'],
  ['unclosed quote', '---\nname: open-footprint-validation\ndescription: "Test\n---\n'],
  ['invalid plain colon', '---\nname: open-footprint-validation\ndescription: Thing: more\n---\n'],
];
for (const [name, text] of malformedFrontmatter) test(`rejects frontmatter ${name}`, t => {
  const root = fixture(t);
  sharedWrite(root, 'skills/open-footprint-validation/SKILL.md', text);
  rejects(root, /frontmatter/);
});

for (const description of ['A clear description', '"A quoted description"', "'A quoted description'", "'An author''s description'"]) test(`accepts scalar frontmatter ${description}`, t => {
  const root = fixture(t);
  sharedWrite(root, 'skills/open-footprint-validation/SKILL.md', `---\r\nname: open-footprint-validation\r\ndescription: ${description}\r\n---\r\nBody\r\n`);
  assert.deepEqual(validatePlugins(root), []);
});

for (const lines of [44, 45, 46]) test(`AGENTS line boundary ${lines}`, t => {
  const root = fixture(t);
  sharedWrite(root, 'AGENTS.md', `${Array(lines).fill('Instruction').join('\n')}\n`);
  if (lines < 45) assert.deepEqual(validatePlugins(root), []);
  else rejects(root, /under 45 lines/);
});

test('rejects empty AGENTS', t => {
  const root = fixture(t);
  sharedWrite(root, 'AGENTS.md', ' \n');
  rejects(root, /non-empty and under 45/);
});

test('validates optional agents and hooks without forbidden manifest governance fields', t => {
  const root = fixture(t);
  put(join(plugin(root), 'agents', 'reviewer', 'AGENT.md'), '---\nname: reviewer\ndescription: Review outputs\n---\nBody\n');
  put(join(plugin(root), 'hooks.json'), '{}');
  assert.deepEqual(validatePlugins(root), []);
  put(join(plugin(root), 'agents', 'reviewer', 'AGENT.md'), '---\nname: wrong\ndescription: Review\n---\n');
  rejects(root, /frontmatter name/);
  rmSync(join(plugin(root), 'agents', 'reviewer', 'AGENT.md'));
  rejects(root, /missing real file agents\/reviewer\/AGENT.md/);
  put(join(plugin(root), 'hooks.json'), '{');
  rejects(root, /hooks.json: invalid JSON/);
});

for (const colorType of [4, 6]) test(`accepts complete alpha PNG type ${colorType}`, t => {
  const root = fixture(t);
  sharedWrite(root, 'logo.png', png(colorType));
  assert.deepEqual(validatePlugins(root), []);
});

const pngMutations = [
  ['signature', bytes => { bytes[0] = 0; return bytes; }, /signature/],
  ['width', bytes => { bytes.writeUInt32BE(256, 16); return bytes; }, /512x512/],
  ['height', bytes => { bytes.writeUInt32BE(1024, 20); return bytes; }, /512x512/],
  ['non-alpha type', bytes => { bytes[25] = 2; return bytes; }, /alpha-bearing/],
  ['palette type', bytes => { bytes[25] = 3; return bytes; }, /alpha-bearing/],
  ['IHDR length', bytes => { bytes.writeUInt32BE(12, 8); return bytes; }, /13-byte IHDR/],
  ['IHDR name', bytes => { bytes.write('NOPE', 12); return bytes; }, /13-byte IHDR/],
  ['invalid bit depth', bytes => { bytes[24] = 4; return bytes; }, /encoding/],
  ['invalid compression', bytes => { bytes[26] = 1; return bytes; }, /encoding/],
  ['invalid filter', bytes => { bytes[27] = 1; return bytes; }, /encoding/],
  ['invalid interlace', bytes => { bytes[28] = 2; return bytes; }, /encoding/],
  ['truncated signature', bytes => bytes.subarray(0, 7), /truncated/],
  ['truncated IHDR', bytes => bytes.subarray(0, 28), /truncated/],
  ['header only', bytes => bytes.subarray(0, 33), /IDAT and IEND/],
  ['truncated last chunk', bytes => bytes.subarray(0, bytes.length - 1), /truncated/],
  ['truncated data', bytes => bytes.subarray(0, 42), /truncated/],
  ['trailing bytes', bytes => Buffer.concat([bytes, Buffer.from('x')]), /IEND/],
];
for (const [name, mutate, pattern] of pngMutations) test(`rejects PNG ${name}`, t => {
  const root = fixture(t);
  sharedWrite(root, 'logo.png', mutate(png()));
  rejects(root, pattern);
});

for (const file of ['AGENTS.md', 'logo.png', 'skills/open-footprint-validation/SKILL.md']) test(`detects shared byte drift in ${file}`, t => {
  const root = fixture(t);
  const target = join(plugin(root, slugs[1]), file);
  writeFileSync(target, Buffer.concat([readFileSync(target), Buffer.from('\n')]));
  rejects(root, /byte parity mismatch/);
});

for (const action of ['extra', 'missing', 'renamed', 'type']) test(`detects shared file-name parity ${action}`, t => {
  const root = fixture(t);
  sharedWrite(root, 'skills/open-footprint-validation/reference.txt', 'Reference\n');
  const path = join(plugin(root, slugs[1]), 'skills/open-footprint-validation/reference.txt');
  if (action === 'extra') put(join(plugin(root, slugs[1]), 'skills/unit-integrity-check/extra.txt'), 'Extra');
  if (action === 'missing') rmSync(path);
  if (action === 'renamed') renameSync(path, `${path}.renamed`);
  if (action === 'type') { rmSync(path); mkdirSync(path); }
  rejects(root, /file-name\/type parity mismatch/);
});

const symlinkCases = [
  ['external file', (root, outside) => { rmSync(join(plugin(root), 'AGENTS.md')); symlinkSync(join(outside, 'sentinel'), join(plugin(root), 'AGENTS.md')); }],
  ['external directory', (root, outside) => symlinkSync(outside, join(plugin(root), 'external'))],
  ['internal file', root => symlinkSync('AGENTS.md', join(plugin(root), 'internal'))],
  ['broken link', root => symlinkSync('not-found', join(plugin(root), 'broken'))],
  ['cycle', root => symlinkSync('.', join(plugin(root), 'cycle'))],
  ['root skill directory', (root, outside) => { rmSync(join(plugin(root), 'skills'), { recursive: true }); symlinkSync(outside, join(plugin(root), 'skills')); }],
  ['skill subdirectory', (root, outside) => { rmSync(join(plugin(root), 'skills', skills[0]), { recursive: true }); symlinkSync(outside, join(plugin(root), 'skills', skills[0])); }],
  ['manifest directory', (root, outside) => { rmSync(join(plugin(root), '.devin-plugin'), { recursive: true }); symlinkSync(outside, join(plugin(root), '.devin-plugin')); }],
  ['plugin root', root => { rmSync(plugin(root, slugs[1]), { recursive: true }); symlinkSync('dveracity', plugin(root, slugs[1])); }],
  ['plugins parent', root => { renameSync(join(root, 'plugins'), join(root, 'actual-plugins')); symlinkSync('actual-plugins', join(root, 'plugins')); }],
];
for (const [name, mutate] of symlinkCases) test(`rejects ${name} symlink without following it`, t => {
  const root = fixture(t);
  const outside = join(root, 'outside');
  put(join(outside, 'sentinel'), 'Do not modify');
  mutate(root, outside);
  rejects(root, /symlink/);
  const before = snapshot(root);
  assert.throws(() => syncSharedAssets(root), /symlink/);
  assert.deepEqual(snapshot(root), before);
  assert.equal(readFileSync(join(outside, 'sentinel'), 'utf8'), 'Do not modify');
});

test('rejects symlinked repository root', t => {
  const root = fixture(t);
  const link = join(root, 'linked-root');
  symlinkSync(root, link);
  rejects(link, /symlink/);
  assert.throws(() => syncSharedAssets(link), /symlink/);
});

test('sync repairs shared files, prunes only stale skill files, and preserves manifests and unrelated files', t => {
  const root = fixture(t);
  const beforeSource = snapshot(plugin(root));
  const manifest = readFileSync(manifestPath(root, slugs[1]));
  const destination = plugin(root, slugs[1]);
  writeFileSync(join(destination, 'AGENTS.md'), 'Changed');
  rmSync(join(destination, 'logo.png'));
  rmSync(join(destination, 'skills', skills[0], 'SKILL.md'));
  put(join(destination, 'skills', 'stale', 'nested', 'old.txt'), 'Remove only this stale skill file');
  put(join(destination, 'outside-skills.txt'), 'Preserve this');
  const result = syncSharedAssets(root);
  assert.deepEqual(result, { copied: 3, removed: 1 });
  assert.deepEqual(validatePlugins(root), []);
  assert.deepEqual(readFileSync(manifestPath(root, slugs[1])), manifest);
  assert.equal(readFileSync(join(destination, 'outside-skills.txt'), 'utf8'), 'Preserve this');
  assert.deepEqual(snapshot(plugin(root)), beforeSource);
  const after = snapshot(root);
  assert.deepEqual(syncSharedAssets(root), { copied: 0, removed: 0 });
  assert.deepEqual(snapshot(root), after);
});

test('sync replaces destination files without mutating external hard links', t => {
  const root = fixture(t);
  const external = join(root, 'external.txt');
  put(external, 'Keep external content');
  const target = join(plugin(root, slugs[1]), 'AGENTS.md');
  rmSync(target);
  linkSync(external, target);
  assert.deepEqual(syncSharedAssets(root), { copied: 1, removed: 0 });
  assert.equal(readFileSync(external, 'utf8'), 'Keep external content');
  assert.deepEqual(validatePlugins(root), []);
});

test('sync copies nested canonical skill assets by filename and content', t => {
  const root = fixture(t);
  put(join(plugin(root), 'skills', skills[0], 'references', 'nested', 'example.json'), '{"ok":true}\n');
  rejects(root, /file-name\/type parity/);
  assert.deepEqual(syncSharedAssets(root), { copied: 1, removed: 0 });
  assert.deepEqual(validatePlugins(root), []);
});

test('sync recreates a missing destination skills tree', t => {
  const root = fixture(t);
  rmSync(join(plugin(root, slugs[1]), 'skills'), { recursive: true });
  assert.deepEqual(syncSharedAssets(root), { copied: 3, removed: 0 });
  assert.deepEqual(validatePlugins(root), []);
});

for (const file of ['logo.png', 'AGENTS.md', 'skills/open-footprint-validation/SKILL.md']) test(`sync refuses incomplete canonical ${file} without destination changes`, t => {
  const root = fixture(t);
  rmSync(join(plugin(root), file));
  const before = snapshot(plugin(root, slugs[1]));
  assert.throws(() => syncSharedAssets(root), /missing real file/);
  assert.deepEqual(snapshot(plugin(root, slugs[1])), before);
});

for (const file of ['logo.png', 'AGENTS.md', 'skills/open-footprint-validation/SKILL.md', 'skills']) test(`sync refuses conflicting destination ${file} before pruning`, t => {
  const root = fixture(t);
  const target = join(plugin(root, slugs[1]), file);
  rmSync(target, { recursive: true });
  if (file === 'skills') put(target, 'Do not erase');
  else { mkdirSync(target); put(join(target, 'sentinel'), 'Do not erase'); }
  if (file !== 'skills') put(join(plugin(root, slugs[1]), 'skills', 'stale', 'old.txt'), 'Keep on preflight failure');
  const before = snapshot(plugin(root, slugs[1]));
  assert.throws(() => syncSharedAssets(root), /conflict/);
  assert.deepEqual(snapshot(plugin(root, slugs[1])), before);
});

test('sync rejects destination skill-tree symlink without changing its external target', t => {
  const root = fixture(t);
  const external = join(root, 'outside');
  put(join(external, 'sentinel'), 'Keep');
  rmSync(join(plugin(root, slugs[1]), 'skills'), { recursive: true });
  symlinkSync(external, join(plugin(root, slugs[1]), 'skills'));
  assert.throws(() => syncSharedAssets(root), /symlink/);
  assert.equal(readFileSync(join(external, 'sentinel'), 'utf8'), 'Keep');
});

test('validator CLI defaults to repository, ignores cwd, and returns nonzero for invalid root', t => {
  const root = fixture(t);
  const script = join(repository, 'scripts', 'validate-plugins.mjs');
  const valid = spawnSync(process.execPath, [script], { cwd: tmpdir(), encoding: 'utf8' });
  assert.equal(valid.status, 0, valid.stderr);
  assert.match(valid.stdout, /Plugin validation passed/);
  rmSync(join(plugin(root), 'logo.png'));
  const invalid = spawnSync(process.execPath, [script, root], { encoding: 'utf8' });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /missing real file logo.png/);
});

test('sync CLI handles explicit fixture root and fails safely for invalid root', t => {
  const root = fixture(t);
  const script = join(repository, 'scripts', 'sync-shared-assets.mjs');
  rmSync(join(plugin(root, slugs[1]), 'logo.png'));
  const valid = spawnSync(process.execPath, [script, root], { cwd: tmpdir(), encoding: 'utf8' });
  assert.equal(valid.status, 0, valid.stderr);
  assert.match(valid.stdout, /1 copied/);
  assert.deepEqual(validatePlugins(root), []);
  const invalid = spawnSync(process.execPath, [script, join(root, 'missing')], { encoding: 'utf8' });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Sync failed/);
});
