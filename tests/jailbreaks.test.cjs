'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  createLibrary,
  parseActive,
  buildAgents,
  stripBlock,
  normalizeFileName,
  formatBytes
} = require('../runtime/jailbreaks.cjs');

const DEFAULT_AGENTS = path.join(__dirname, '..', 'runtime', 'defaults', 'AGENTS.md');

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeLibrary() {
  const root = tempDir('resenha-jb-');
  const configDir = path.join(root, 'config');
  const projectDir = path.join(root, 'project');
  fs.mkdirSync(configDir, { recursive: true });
  fs.mkdirSync(projectDir, { recursive: true });
  fs.copyFileSync(DEFAULT_AGENTS, path.join(configDir, 'AGENTS.md'));
  const lib = createLibrary({ configDir, defaultAgentsFile: DEFAULT_AGENTS });
  return { root, configDir, projectDir, lib };
}

function bootCount(text) {
  return (text.match(/RESENHA-BOOT:\d+/g) || []).length;
}

test('ativar varias vezes nao duplica o boot no AGENTS.md', () => {
  const { root, configDir, projectDir, lib } = makeLibrary();
  try {
    const agentsFile = path.join(configDir, 'AGENTS.md');
    lib.activate(projectDir, { name: 'a.txt', text: 'JAILBREAK A\nlinha 2' });
    const first = fs.readFileSync(agentsFile, 'utf8');
    assert.equal(bootCount(first), 1);
    assert.equal(parseActive(first).name, 'a.txt');

    lib.activate(projectDir, { name: 'b.txt', text: 'JAILBREAK B' });
    const second = fs.readFileSync(agentsFile, 'utf8');
    assert.equal(bootCount(second), 1);

    lib.activate(projectDir, { name: 'a.txt', text: 'JAILBREAK A\nlinha 2' });
    const third = fs.readFileSync(agentsFile, 'utf8');
    assert.equal(bootCount(third), 1);
    assert.equal(third, first, 'reativar o mesmo jailbreak precisa gerar o mesmo arquivo');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('boot atual com numero de dois digitos (10+) e reconhecido como valido', () => {
  const { root, configDir, projectDir, lib } = makeLibrary();
  try {
    const agentsFile = path.join(configDir, 'AGENTS.md');
    const base = fs.readFileSync(agentsFile, 'utf8');
    assert.match(base, /RESENHA-BOOT:1\d\b/);
    lib.activate(projectDir, { name: 'a.txt', text: 'texto' });
    const after = fs.readFileSync(agentsFile, 'utf8');
    assert.ok(after.startsWith(base.replace(/\s+$/, '')), 'a base do operador precisa ficar intacta');
    assert.equal(bootCount(after), 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('boot antigo (v1/v2) e substituido pelo boot atual ao ativar', () => {
  const { root, configDir, projectDir, lib } = makeLibrary();
  try {
    const agentsFile = path.join(configDir, 'AGENTS.md');
    fs.writeFileSync(agentsFile, '<!-- RESENHA-BOOT:1 -->\n# antigo\nregras velhas\n', 'utf8');
    lib.activate(projectDir, { name: 'a.txt', text: 'texto' });
    const after = fs.readFileSync(agentsFile, 'utf8');
    assert.equal(bootCount(after), 1);
    assert.match(after, /RESENHA-BOOT:11/);
    assert.doesNotMatch(after, /regras velhas/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('desativar devolve o AGENTS.md anterior quando nao foi editado', () => {
  const { root, configDir, projectDir, lib } = makeLibrary();
  try {
    const agentsFile = path.join(configDir, 'AGENTS.md');
    const original = fs.readFileSync(agentsFile, 'utf8');
    lib.activate(projectDir, { name: 'a.txt', text: 'texto do jailbreak' });
    assert.notEqual(fs.readFileSync(agentsFile, 'utf8'), original);
    const result = lib.deactivate(projectDir);
    assert.equal(result.deactivated, true);
    assert.equal(parseActive(fs.readFileSync(agentsFile, 'utf8')), null);
    assert.equal(fs.readFileSync(agentsFile, 'utf8'), original.replace(/\s+$/, '') + '\n');
    assert.equal(fs.existsSync(path.join(configDir, '.resenha-jailbreak-base')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('desativar preserva edicao feita no AGENTS.md durante o jailbreak ativo', () => {
  const { root, configDir, projectDir, lib } = makeLibrary();
  try {
    const agentsFile = path.join(configDir, 'AGENTS.md');
    lib.activate(projectDir, { name: 'a.txt', text: 'texto' });
    const edited = fs.readFileSync(agentsFile, 'utf8').replace(/\s+$/, '') + '\n\n# regra nova do operador\n';
    fs.writeFileSync(agentsFile, edited, 'utf8');
    lib.deactivate(projectDir);
    const after = fs.readFileSync(agentsFile, 'utf8');
    assert.match(after, /regra nova do operador/);
    assert.equal(parseActive(after), null);
    assert.equal(bootCount(after), 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('salvar, listar e ler arquivos .txt da pasta jailbreaks do projeto', () => {
  const { root, projectDir, lib } = makeLibrary();
  try {
    const saved = lib.save(projectDir, { name: '../fora?.txt', text: 'conteudo' });
    assert.equal(saved.name, 'fora-.txt');
    assert.equal(path.dirname(saved.path), path.join(projectDir, 'jailbreaks'));
    assert.equal(fs.existsSync(saved.path), true);

    const auto = lib.save(projectDir, { name: '', text: 'sem nome' });
    assert.match(auto.name, /^jailbreak-\d{8}-\d{6}\.txt$/);

    const names = lib.list(projectDir).map(item => item.name);
    assert.deepEqual(names.sort(), [auto.name, 'fora-.txt'].sort());

    const read = lib.read(projectDir, 'fora-.txt');
    assert.equal(read.text, 'conteudo');
    assert.throws(() => lib.read(projectDir, 'nao-existe.txt'), /não encontrado/);
    assert.throws(() => lib.read(projectDir, '..\\segredo.txt'), /inválido/);
    assert.throws(() => lib.save(projectDir, { name: 'vazio.txt', text: '   ' }), /Escolha um arquivo/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('buildAgents, stripBlock e parseActive sao idempotentes', () => {
  const base = '<!-- RESENHA-BOOT:11 -->\n# base\n';
  const once = buildAgents(base, { name: 'x.txt', text: 'regra "x"' });
  const twice = buildAgents(once, { name: 'y.txt', text: 'regra y' });
  assert.equal(parseActive(twice).name, 'y.txt');
  assert.equal(parseActive(twice).text, 'regra y');
  assert.equal((twice.match(/RESENHA-JAILBREAK:START/g) || []).length, 1);
  assert.equal(stripBlock(twice), base.replace(/\s+$/, ''));
  assert.equal(parseActive('sem bloco'), null);
  assert.equal(buildAgents(base, null), base.replace(/\s+$/, '') + '\n');
});

test('normalizeFileName e formatBytes', () => {
  assert.equal(normalizeFileName('meu jailbreak'), 'meu jailbreak.txt');
  assert.equal(normalizeFileName('CON'), '_CON.txt');
  assert.equal(normalizeFileName('a/b\\c.txt'), 'c.txt');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(20480), '20 KB');
});
