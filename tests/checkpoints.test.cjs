'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createCheckpoint, listCheckpoints, restoreCheckpoint, removeCheckpoint } = require('../runtime/checkpoints.cjs');

// O git pode converter LF para CRLF no checkout conforme core.autocrlf da máquina.
const read = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

function run(cwd, args) {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  assert.equal(result.status, 0, 'git ' + args.join(' ') + ' falhou: ' + result.stderr);
  return result.stdout;
}

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resenha-ckpt-'));
  run(dir, ['init', '-q']);
  run(dir, ['config', 'user.email', 'teste@exemplo.local']);
  run(dir, ['config', 'user.name', 'Teste']);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'um\n');
  fs.writeFileSync(path.join(dir, 'b.txt'), 'dois\n');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'main.js'), 'v1\n');
  run(dir, ['add', '-A']);
  run(dir, ['commit', '-q', '-m', 'inicial']);
  return dir;
}

test('checkpoint fotografa worktree sujo e restaura tudo ao estado anterior', () => {
  const dir = repo();
  try {
    const mark = createCheckpoint(dir, { label: 'antes da tarefa' });
    assert.match(mark.id, /^[0-9a-f]{12}$/);
    assert.equal(mark.files, 3);
    assert.equal(mark.clean, true);

    // Simula o agente trabalhando: altera, cria, apaga.
    fs.writeFileSync(path.join(dir, 'a.txt'), 'alterado pelo agente\n');
    fs.writeFileSync(path.join(dir, 'novo.txt'), 'criado pelo agente\n');
    fs.rmSync(path.join(dir, 'src', 'main.js'));

    const result = restoreCheckpoint(dir, mark.id);
    assert.equal(read(path.join(dir, 'a.txt')), 'um\n');
    assert.equal(read(path.join(dir, 'src', 'main.js')), 'v1\n');
    assert.equal(fs.existsSync(path.join(dir, 'novo.txt')), false);
    assert.equal(result.removed, 1);
    assert.equal(run(dir, ['status', '--porcelain']).trim(), '');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkpoint preserva arquivo nao rastreado que ja existia e respeita .gitignore', () => {
  const dir = repo();
  try {
    fs.writeFileSync(path.join(dir, '.gitignore'), 'ignorado/\n');
    fs.mkdirSync(path.join(dir, 'ignorado'));
    fs.writeFileSync(path.join(dir, 'ignorado', 'cache.bin'), 'x');
    fs.writeFileSync(path.join(dir, 'rascunho.txt'), 'rascunho original\n');
    const mark = createCheckpoint(dir, { label: 'com rascunho' });

    fs.writeFileSync(path.join(dir, 'rascunho.txt'), 'sobrescrito\n');
    fs.writeFileSync(path.join(dir, 'ignorado', 'cache.bin'), 'y');
    restoreCheckpoint(dir, mark.id);

    assert.equal(read(path.join(dir, 'rascunho.txt')), 'rascunho original\n');
    // Ignorado nao entra na foto: o restore nao mexe nele nem o apaga.
    assert.equal(fs.readFileSync(path.join(dir, 'ignorado', 'cache.bin'), 'utf8'), 'y');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('lista em ordem do mais recente, remove um e recusa pasta sem git', () => {
  const dir = repo();
  try {
    const first = createCheckpoint(dir, { label: 'um' });
    fs.writeFileSync(path.join(dir, 'c.txt'), 'novo\n');
    const second = createCheckpoint(dir, { label: 'dois' });
    const items = listCheckpoints(dir);
    assert.equal(items.length, 2);
    assert.equal(items[0].id, second.id);
    assert.equal(items[0].label, 'dois');
    assert.equal(items[1].id, first.id);
    removeCheckpoint(dir, first.id);
    assert.deepEqual(listCheckpoints(dir).map(item => item.id), [second.id]);
    assert.throws(() => restoreCheckpoint(dir, 'zzzzzzzzzzzz'), /Checkpoint inválido/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'resenha-ckpt-plain-'));
  try {
    assert.throws(() => createCheckpoint(plain), /não é um repositório git/);
  } finally {
    fs.rmSync(plain, { recursive: true, force: true });
  }
});
