'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveProjectDir, isDirectory } = require('../runtime/project.cjs');

test('isDirectory so aceita diretorios existentes', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'resenha-proj-'));
  try {
    const file = path.join(root, 'arquivo.txt');
    fs.writeFileSync(file, 'x');
    assert.equal(isDirectory(root), true);
    assert.equal(isDirectory(file), false);
    assert.equal(isDirectory(path.join(root, 'nao-existe')), false);
    assert.equal(isDirectory(''), false);
    assert.equal(isDirectory(null), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('resolveProjectDir usa a dica quando e diretorio', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'resenha-proj-'));
  try {
    const hint = path.join(root, 'projeto');
    fs.mkdirSync(hint);
    assert.equal(resolveProjectDir({ home: root, database: path.join(root, 'sem.db') }, hint), path.resolve(hint));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('resolveProjectDir cai na home sem dica valida nem banco', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'resenha-proj-'));
  try {
    const home = path.join(root, 'home');
    fs.mkdirSync(home);
    assert.equal(resolveProjectDir({ home, database: path.join(root, 'sem.db') }, ''), path.resolve(home));
    assert.equal(resolveProjectDir({ home, database: path.join(root, 'sem.db') }, path.join(root, 'nao-existe')), path.resolve(home));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('resolveProjectDir usa o projeto mais recente do banco do motor', t => {
  let DatabaseSync;
  try { ({ DatabaseSync } = require('node:sqlite')); } catch { t.skip('node:sqlite indisponivel'); return; }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'resenha-proj-'));
  try {
    const home = path.join(root, 'home');
    const recent = path.join(root, 'recente');
    fs.mkdirSync(home);
    fs.mkdirSync(recent);
    const dbFile = path.join(root, 'engine.db');
    const db = new DatabaseSync(dbFile);
    db.exec('create table project (worktree text, time_archived integer, time_active integer)');
    db.prepare('insert into project (worktree, time_archived, time_active) values (?, ?, ?)').run(recent, null, 20);
    db.prepare('insert into project (worktree, time_archived, time_active) values (?, ?, ?)').run(home, null, 10);
    db.close();
    assert.equal(resolveProjectDir({ home, database: dbFile }, ''), path.resolve(recent));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
