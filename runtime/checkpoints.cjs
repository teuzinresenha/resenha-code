// Checkpoints por tarefa: fotografia do diretório de trabalho do projeto (arquivos
// rastreados + não rastreados, respeitando .gitignore) gravada como objeto git no próprio
// repositório, sem commit, sem tocar no índice nem no worktree. Restaurar devolve os
// arquivos da foto e apaga os que nasceram depois dela.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const REF_PREFIX = 'refs/resenha/checkpoints/';
const META_FILE = 'resenha-checkpoints.json';
const MAX_TRACKED_FILES = 50000;
const KEEP_DEFAULT = 50;

function git(cwd, args, options = {}) {
  const result = spawnSync('git', ['-C', cwd, ...args], {
    encoding: options.encoding === 'buffer' ? 'buffer' : 'utf8',
    input: options.input,
    env: options.env || process.env,
    timeout: options.timeout || 30000,
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true
  });
  if (result.error) throw new Error('git indisponível: ' + result.error.message);
  return result;
}

function mustGit(cwd, args, options = {}) {
  const result = git(cwd, args, options);
  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || '').trim().split(/\r?\n/)[0] || ('código ' + result.status);
    throw new Error('git ' + args[0] + ' falhou: ' + detail);
  }
  return result;
}

function repoRoot(dir) {
  if (typeof dir !== 'string' || !dir.trim()) throw new Error('Nenhum projeto aberto para criar checkpoint.');
  if (!fs.existsSync(dir)) throw new Error('A pasta do projeto não existe mais.');
  const result = git(dir, ['rev-parse', '--show-toplevel']);
  if (result.status !== 0) throw new Error('O projeto aberto não é um repositório git; checkpoint precisa de git para guardar a foto.');
  const root = String(result.stdout || '').trim();
  if (!root) throw new Error('Não foi possível localizar a raiz do repositório.');
  return path.resolve(root);
}

function gitDir(root) {
  const result = mustGit(root, ['rev-parse', '--absolute-git-dir']);
  return path.resolve(String(result.stdout || '').trim());
}

function headCommit(root) {
  const result = git(root, ['rev-parse', '--verify', '-q', 'HEAD']);
  return result.status === 0 ? String(result.stdout || '').trim() : '';
}

function currentBranch(root) {
  const result = git(root, ['symbolic-ref', '--short', '-q', 'HEAD']);
  return result.status === 0 ? String(result.stdout || '').trim() : '';
}

// Índice temporário: git add -A dentro dele enxerga rastreados e não rastreados do
// worktree, inclusive os ignorados pelo .gitignore do projeto, sem sujar o índice real.
function withTempIndex(fn) {
  const tmp = path.join(os.tmpdir(), 'resenha-ckpt-' + process.pid + '-' + crypto.randomBytes(6).toString('hex') + '.index');
  const env = { ...process.env, GIT_INDEX_FILE: tmp };
  try {
    return fn(env);
  } finally {
    try { fs.rmSync(tmp, { force: true }); } catch {}
  }
}

function stageAll(root, env) {
  const add = mustGit(root, ['add', '-A', '--', '.'], { env, timeout: 120000 });
  if (add.status !== 0) throw new Error('Falha ao fotografar o worktree.');
}

function listedPaths(root, env, args) {
  const result = mustGit(root, args, { env, encoding: 'buffer', timeout: 120000 });
  const raw = Buffer.isBuffer(result.stdout) ? result.stdout.toString('utf8') : String(result.stdout || '');
  return raw.split('\0').map(item => item.replace(/\r$/, '')).filter(Boolean);
}

function readMeta(dir) {
  try {
    const value = JSON.parse(fs.readFileSync(path.join(dir, META_FILE), 'utf8'));
    return Array.isArray(value?.items) ? value : { items: [] };
  } catch { return { items: [] }; }
}

function writeMeta(dir, meta) {
  const file = path.join(dir, META_FILE);
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(meta, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function publicEntry(entry) {
  return {
    id: entry.id,
    label: entry.label,
    createdAt: entry.createdAt,
    branch: entry.branch,
    files: entry.files,
    clean: !!entry.clean,
    auto: !!entry.auto
  };
}

function createCheckpoint(projectDir, options = {}) {
  const root = repoRoot(projectDir);
  const label = typeof options.label === 'string' ? options.label.trim().slice(0, 200) : '';
  const keep = Number.isInteger(options.keep) && options.keep > 0 ? Math.min(options.keep, 200) : KEEP_DEFAULT;
  const dir = gitDir(root);
  const head = headCommit(root);
  const branch = currentBranch(root);

  const snapshot = withTempIndex(env => {
    stageAll(root, env);
    const files = listedPaths(root, env, ['ls-files', '-z']);
    if (files.length > MAX_TRACKED_FILES) throw new Error('Projeto grande demais para checkpoint (' + files.length + ' arquivos; limite ' + MAX_TRACKED_FILES + ').');
    const tree = String(mustGit(root, ['write-tree'], { env }).stdout || '').trim();
    return { files, tree };
  });

  const clean = !!head && snapshot.tree === String(mustGit(root, ['rev-parse', head + '^{tree}']).stdout || '').trim();
  const parentArgs = head ? ['-p', head] : [];
  const message = 'resenha checkpoint\n\n' + (label || 'checkpoint') + '\n';
  const commit = String(mustGit(root, ['commit-tree', snapshot.tree, ...parentArgs], { input: message }).stdout || '').trim();
  const id = commit.slice(0, 12);
  mustGit(root, ['update-ref', REF_PREFIX + id, commit]);

  const meta = readMeta(dir);
  const entry = {
    id,
    commit,
    label: label || (clean ? 'sem alterações' : 'checkpoint'),
    createdAt: new Date().toISOString(),
    branch,
    files: snapshot.files.length,
    clean,
    auto: !!options.auto
  };
  meta.items = [entry, ...meta.items.filter(item => item.id !== id)].slice(0, keep);
  const kept = new Set(meta.items.map(item => item.id));
  writeMeta(dir, meta);

  for (const old of readMetaRefs(root)) {
    if (!kept.has(old)) {
      git(root, ['update-ref', '-d', REF_PREFIX + old]);
    }
  }
  return publicEntry(entry);
}

function readMetaRefs(root) {
  const result = git(root, ['for-each-ref', '--format=%(refname)', REF_PREFIX]);
  if (result.status !== 0) return [];
  return String(result.stdout || '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line.startsWith(REF_PREFIX))
    .map(line => line.slice(REF_PREFIX.length));
}

function listCheckpoints(projectDir) {
  const root = repoRoot(projectDir);
  const dir = gitDir(root);
  const meta = readMeta(dir);
  const alive = new Set(readMetaRefs(root));
  return meta.items.filter(item => alive.has(item.id)).map(publicEntry);
}

function removeCheckpoint(projectDir, id) {
  const root = repoRoot(projectDir);
  validateId(id);
  const dir = gitDir(root);
  const meta = readMeta(dir);
  meta.items = meta.items.filter(item => item.id !== id);
  writeMeta(dir, meta);
  git(root, ['update-ref', '-d', REF_PREFIX + id]);
  return { id, removed: true };
}

function validateId(id) {
  if (typeof id !== 'string' || !/^[0-9a-f]{12}$/.test(id)) throw new Error('Checkpoint inválido.');
}

function restoreCheckpoint(projectDir, id) {
  validateId(id);
  const root = repoRoot(projectDir);
  const commit = String(git(root, ['rev-parse', '--verify', '-q', REF_PREFIX + id]).stdout || '').trim();
  if (!commit) throw new Error('Checkpoint não encontrado no repositório.');

  const snapshot = new Set(listedPaths(root, process.env, ['ls-tree', '-r', '--name-only', '-z', commit]));
  const current = withTempIndex(env => {
    stageAll(root, env);
    return listedPaths(root, env, ['ls-files', '-z']);
  });

  // Restaura os arquivos da foto (inclusive apagados depois dela) e sincroniza o índice.
  if (snapshot.size) {
    const checkout = mustGit(root, ['checkout', commit, '--', '.'], { timeout: 120000 });
    if (checkout.status !== 0) throw new Error('Falha ao restaurar os arquivos do checkpoint.');
  }

  // Apaga o que nasceu depois da foto. Só caminhos dentro da raiz e que eram arquivos.
  let removed = 0;
  for (const relative of current) {
    if (snapshot.has(relative)) continue;
    const target = path.resolve(root, relative);
    if (!target.startsWith(root + path.sep)) continue;
    try {
      if (fs.lstatSync(target).isDirectory()) continue;
      fs.rmSync(target, { force: true });
      removed += 1;
    } catch {}
    const parent = path.dirname(target);
    try {
      if (parent !== root && fs.readdirSync(parent).length === 0) fs.rmdirSync(parent);
    } catch {}
  }

  // Índice volta a espelhar o worktree (o que o usuário tinha staged antes some: é um rollback).
  mustGit(root, ['add', '-A', '--', '.'], { timeout: 120000 });
  return { id, restored: snapshot.size, removed };
}

module.exports = { createCheckpoint, listCheckpoints, restoreCheckpoint, removeCheckpoint };
