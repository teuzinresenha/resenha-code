#!/usr/bin/env node
// AutoWARP — vigia serviços locais da família OpenCode (OpenCode, SpikerCode, Resenha Code, forks),
// detecta o fim do limite gratuito na sessão, troca o IP do Cloudflare WARP até sair um IP novo
// e reenvia a continuação na mesma sessão. Só biblioteca padrão do Node.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const freeLimitReset = require('./free-limit-reset.cjs');
const SCRIPT = fileURLToPath(import.meta.url);
const VERSION = '1.0.3';
const HOME = os.homedir();
const APPDATA = process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming');
const LOCALAPPDATA = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local');

const STATE_DIR = process.env.AUTOWARP_STATE_DIR || (process.platform === 'win32'
  ? path.join(LOCALAPPDATA, 'resenha-autowarp')
  : path.join(process.env.XDG_STATE_HOME || path.join(HOME, '.local', 'state'), 'resenha-autowarp'));
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const LOG_FILE = path.join(STATE_DIR, 'autowarp.log');
const PID_FILE = path.join(STATE_DIR, 'daemon.pid');
const HEARTBEAT_FILE = path.join(STATE_DIR, 'heartbeat.json');
const STOP_FILE = path.join(STATE_DIR, 'stop.flag');
const CONFIG_FILE = process.env.AUTOWARP_CONFIG || path.join(STATE_DIR, 'config.json');

const DEFAULTS = {
  // 'auto' varre os locais conhecidos; 'listed' usa só serviceFiles (testes / uso restrito)
  discovery: 'auto',
  pollMs: 3000,
  discoveryTtlMs: 15000,
  recentMinutes: 60,
  startGraceMinutes: 15,
  continuation: 'Continue de onde você parou. Retome exatamente a tarefa anterior do ponto em que foi interrompida e siga até concluir.',
  ipProbeUrl: 'https://www.cloudflare.com/cdn-cgi/trace',
  warpCli: '',
  warpArgs: [],
  maxRotateAttempts: 12,
  rotateFailWaitMs: 15000,
  rotateCooldownMs: 12000,
  // Depois de N continuações seguidas que voltam ao mesmo limite, pausa em vez de insistir
  // a cada 60 s (o retryAfterMs do provedor define a espera, limitada por min/max).
  maxLimitStreak: 8,
  limitCooldownMinMs: 2 * 60_000,
  limitCooldownMaxMs: 10 * 60_000,
  // Se o WARP estiver em modo DoH (conectado mas sem túnel), põe em modo túnel na troca.
  // No modo proxy HTTP do WARP (WarpProxy on port N) o modo é preservado: a sonda entra
  // pelo proxy e o Infinity/Resenha dependem dele para sair pelo WARP.
  ensureTunnelMode: true,
  serviceFiles: [],
  limitsFiles: [],
  patterns: [],
};

// Textos reais de limite (opencode zen free) + travões de espera do SpikerCode.
const LIMIT_PATTERNS = [
  /provider\.free-limit/i,
  /FreeUsageLimitError/i,
  /free usage limit/i,
  /free limit reached/i,
  /free usage (?:limit )?exceeded/i,
  /used today['’]?s free (?:messages|usage)/i,
  /free (?:messages|quota|usage|limit)\b[^\n]{0,60}\b(?:limit|reached|exhausted|exceeded)/i,
  /usage limit reached/i,
  /rate limit reached/i,
  /limite (?:de uso )?gratuit/i,
  /mensagens gratuitas[^\n]{0,40}(?:hoje|limite|esgotad)/i,
  /provedor (?:em espera at[eé]|atingiu um limite)/i,
];

function loadConfig() {
  let user = {};
  try {
    user = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    if (!user || typeof user !== 'object' || Array.isArray(user)) throw new Error('o arquivo precisa ser um objeto JSON');
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('[autowarp] config inválida em ' + CONFIG_FILE + ': ' + e.message);
    user = {};
  }
  const userPatterns = Array.isArray(user.patterns) ? user.patterns : [];
  const cfg = { ...DEFAULTS, ...user };
  cfg.patterns = [...LIMIT_PATTERNS, ...userPatterns.map(p => p instanceof RegExp ? p : new RegExp(String(p), 'i'))];
  return cfg;
}

function isLimitError(cfg, error) {
  if (!error || typeof error !== 'object') return false;
  if (error.type === 'provider.free-limit') return true;
  const text = [error.type, error.message, error.response?.body].filter(Boolean).join('\n');
  return cfg.patterns.some(re => re.test(text));
}

function retryAfterMsOf(error) {
  if (!error || typeof error !== 'object') return 0;
  const direct = [error.retryAfterMs, error.data?.retryAfterMs, error.metadata?.retryAfterMs];
  for (const value of direct) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n;
  }
  if (typeof error.response?.body === 'string') {
    try {
      const n = Number(JSON.parse(error.response.body)?.retryAfterMs);
      if (Number.isFinite(n) && n > 0) return n;
    } catch {}
  }
  return 0;
}

// ---------- utilidades ----------
const ensureStateDir = () => fs.mkdirSync(STATE_DIR, { recursive: true });
let mirrorConsole = false;

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  if (mirrorConsole) console.log(line);
  try {
    ensureStateDir();
    try {
      if (fs.statSync(LOG_FILE).size > 2 * 1024 * 1024) {
        fs.rmSync(LOG_FILE + '.1', { force: true });
        fs.renameSync(LOG_FILE, LOG_FILE + '.1');
      }
    } catch {}
    fs.appendFileSync(LOG_FILE, line + '\r\n');
  } catch {}
}

let stopping = false;
function stopRequested() {
  if (stopping) return true;
  try { if (fs.existsSync(STOP_FILE)) { stopping = true; return true; } } catch {}
  return false;
}

function interruptibleSleep(ms) {
  return new Promise(resolve => {
    const deadline = Date.now() + ms;
    const timer = setInterval(() => {
      writeHeartbeat();
      if (Date.now() >= deadline || stopRequested()) { clearInterval(timer); resolve(); }
    }, 150);
  });
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const fmtDateTime = ms => ms ? new Date(ms).toLocaleString('pt-BR') : '-';
const fmtAgo = ms => { if (!ms) return 'nunca'; const s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 90 ? `há ${s}s` : `há ${Math.round(s / 60)}min`; };
const shortTitle = s => (s.title || s.id || '?').slice(0, 48);

function basic(password) {
  return 'Basic ' + Buffer.from('opencode:' + password).toString('base64');
}

function readPid() {
  try { const n = Number(fs.readFileSync(PID_FILE, 'utf8').trim()); return Number.isInteger(n) && n > 0 ? n : null; } catch { return null; }
}
function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function readHeartbeat() {
  try {
    const hb = JSON.parse(fs.readFileSync(HEARTBEAT_FILE, 'utf8'));
    return hb && Number.isInteger(hb.pid) ? hb : { pid: 0, at: 0 };
  } catch { return { pid: 0, at: 0 }; }
}
let lastHeartbeatAt = 0;
function writeHeartbeat(force = false) {
  const now = Date.now();
  if (!force && now - lastHeartbeatAt < 1000) return;
  lastHeartbeatAt = now;
  try {
    ensureStateDir();
    const tmp = HEARTBEAT_FILE + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ pid: process.pid, at: now }));
    fs.renameSync(tmp, HEARTBEAT_FILE);
  } catch {}
}

// O PID em daemon.pid pode ser reciclado pelo Windows depois que o daemon morre
// (ex.: taskkill/queda de energia). Conferir so process.kill(pid, 0) faz o daemon
// novo desistir de subir e o stop matar um processo alheio; por isso a linha de
// comando do PID e conferida antes de tratar o processo como AutoWARP.
const cmdLineCache = new Map();
function processCommandLine(pid) {
  if (cmdLineCache.has(pid)) return cmdLineCache.get(pid);
  let cmd = '';
  try {
    if (process.platform === 'win32') {
      const r = spawnSync('powershell.exe', [
        '-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}" -ErrorAction SilentlyContinue).CommandLine`
      ], { encoding: 'utf8', timeout: 5000, windowsHide: true });
      cmd = String(r.stdout || '').trim();
    } else {
      const r = spawnSync('ps', ['-p', String(Number(pid)), '-o', 'args='], { encoding: 'utf8', timeout: 5000 });
      cmd = String(r.stdout || '').trim();
    }
  } catch {}
  cmdLineCache.set(pid, cmd);
  return cmd;
}
function isDaemonProcess(pid) {
  if (!Number.isInteger(pid) || pid <= 0 || !isAlive(pid)) return false;
  const cmd = processCommandLine(pid);
  if (cmd) return /autowarp\.mjs/i.test(cmd) && /__daemon/i.test(cmd);
  // Sem permissao para ler a linha de comando: aceita pelo heartbeat recente do daemon.
  const hb = readHeartbeat();
  return hb.pid === pid && Date.now() - hb.at < 10 * 60_000;
}
function clearDaemonFiles(pid) {
  try { if (!pid || readPid() === pid) fs.rmSync(PID_FILE, { force: true }); } catch {}
  try { const hb = readHeartbeat(); if (!pid || hb.pid === pid) fs.rmSync(HEARTBEAT_FILE, { force: true }); } catch {}
}

function readState() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (s && s.version === 1) { s.handled ||= {}; s.streaks ||= {}; s.cooldowns ||= {}; s.lastEvents ||= []; s.stats ||= {}; s.services ||= []; return s; }
  } catch {}
  return { version: 1, handled: {}, streaks: {}, cooldowns: {}, lastEvents: [], stats: { detected: 0, rotations: 0, continuations: 0, failures: 0 }, heartbeat: 0, services: [] };
}
function writeState(s) {
  ensureStateDir();
  const tmp = STATE_FILE + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, STATE_FILE);
}

// ---------- HTTP contra o serviço OpenCode ----------
async function api(svc, method, route, body, timeoutMs = 10000) {
  const headers = { Authorization: basic(svc.password) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(svc.origin + route, {
    method, headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { ok: res.ok, status: res.status, json, text };
}

function normalizeOrigin(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    if (u.hostname === '0.0.0.0') u.hostname = '127.0.0.1';
    return u.origin;
  } catch { return ''; }
}

// ---------- descoberta de serviços ----------
function listServiceCandidates(cfg) {
  const files = new Set();
  const addDir = (dir, pattern = /^service.*\.json$/i) => {
    try { for (const name of fs.readdirSync(dir)) if (pattern.test(name)) files.add(path.join(dir, name)); } catch {}
  };
  if (cfg.discovery !== 'listed') {
    // Isolado: so o perfil do Resenha Code. Nunca varre o state/config global de outro app.
    const app = 'ai.resenha.desktop';
    addDir(path.join(APPDATA, app, 'xdg', 'state', 'opencode'));
    addDir(path.join(APPDATA, app, 'xdg', 'config', 'opencode'));
    // Quando o serviço vivo foi iniciado fora do XDG do app (ex.: CLI avulso), o estado
    // fica em ~/.local/state/opencode. Aceita só o arquivo do Resenha Code — nunca
    // service.json de outro app (OpenCode Infinite/Rune) que divide a mesma pasta.
    const localState = path.join(HOME, '.local', 'state', 'opencode');
    addDir(localState, /^service-spikercode\.json$/i);
  }
  for (const f of cfg.serviceFiles || []) if (f) files.add(path.resolve(f));
  if (process.env.AUTOWARP_SERVICE_FILES) for (const f of process.env.AUTOWARP_SERVICE_FILES.split(';')) if (f.trim()) files.add(path.resolve(f.trim()));
  return [...files];
}

function candidateFromFile(file) {
  let j;
  try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  if (!j || typeof j.password !== 'string' || !j.password) return null;
  let origin = '';
  if (typeof j.url === 'string' && j.url) origin = normalizeOrigin(j.url);
  else if (Number.isInteger(j.port) && j.port > 0 && j.port < 65536) origin = 'http://127.0.0.1:' + j.port;
  if (!origin) return null;
  return { origin, password: j.password, file };
}

function serviceLabel(file, origin) {
  const rel = path.relative(HOME, file).replace(/\\/g, '/');
  const app = rel.match(/^AppData\/Roaming\/([^/]+)\//);
  if (app) return app[1].replace(/^ai\./, '').replace(/\.desktop$/, '');
  if (rel.startsWith('.config/opencode')) return 'opencode (config)';
  if (rel.startsWith('.local/state/opencode')) return 'opencode (state)';
  return rel || origin;
}

async function probeInfo(origin, password) {
  try {
    const res = await fetch(origin + '/api/info', { headers: { Authorization: basic(password) }, signal: AbortSignal.timeout(1800) });
    if (!res.ok) return null;
    const j = await res.json();
    // O /api/info da família OpenCode traz paths + capabilities; outros apps na mesma porta não.
    if (!j || typeof j !== 'object' || typeof j.version !== 'string' || !j.paths || typeof j.paths !== 'object') return null;
    return j;
  } catch { return null; }
}

async function discover(cfg) {
  const byOrigin = new Map();
  const cands = [];
  const seen = new Set();
  for (const file of listServiceCandidates(cfg)) {
    const c = candidateFromFile(file);
    if (!c) continue;
    // Vários arquivos podem apontar para a mesma porta (um antigo com senha velha, outro
    // vivo): sonda todos e fica com o que de fato autentica no /api/info.
    const dedupe = c.origin + '\u0000' + c.password;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    cands.push(c);
  }
  const probes = await Promise.all(cands.map(async c => ({ c, info: await probeInfo(c.origin, c.password) })));
  for (const { c, info } of probes) {
    if (!info || byOrigin.has(c.origin)) continue;
    byOrigin.set(c.origin, { origin: c.origin, password: c.password, file: c.file, label: serviceLabel(c.file, c.origin), version: info.version, pid: info.pid });
  }
  return byOrigin;
}

// ---------- WARP ----------
function warpPaths(cfg) {
  if (cfg.warpCli) return { cli: cfg.warpCli, prefix: cfg.warpArgs || [] };
  if (process.platform !== 'win32') return { cli: 'warp-cli', prefix: [] };
  const roots = [process.env.ProgramW6432, process.env.ProgramFiles, 'C:\\Program Files', 'C:\\Program Files (x86)'].filter(Boolean);
  for (const root of roots) {
    const file = path.join(root, 'Cloudflare', 'Cloudflare WARP', 'warp-cli.exe');
    if (fs.existsSync(file)) return { cli: file, prefix: [] };
  }
  return { cli: '', prefix: [] };
}

function warpRun(cfg, args, timeout = 15000) {
  const w = warpPaths(cfg);
  if (!w.cli) return Promise.reject(new Error('warp-cli.exe não encontrado (Cloudflare WARP instalado?)'));
  return new Promise((resolve, reject) => {
    execFile(w.cli, [...w.prefix, '--no-ansi', ...args], { windowsHide: true, timeout, maxBuffer: 256 * 1024 }, (error, stdout, stderr) => {
      if (error) return reject(new Error(String(stderr || stdout || error.message).trim().slice(0, 300)));
      resolve(String(stdout || '').trim());
    });
  });
}

async function warpConnected(cfg) {
  try { return /Status update:\s*Connected\b/i.test(await warpRun(cfg, ['status'])); } catch { return false; }
}

// Modo proxy local do Cloudflare WARP (o mesmo que o Infinity usa): o warp-cli anuncia a
// porta no `settings` ("Mode: WarpProxy on port N") e escuta HTTP CONNECT em 127.0.0.1:N.
// Nesse modo o tráfego direto não passa pelo túnel: a sonda de IP precisa entrar pelo proxy.
const WARP_PROXY_PATTERN = /Mode:\s*WarpProxy on port (\d+)\s*$/mi;
let proxyPortCache = { cli: '', at: 0, port: 0 };

async function warpProxyPort(cfg) {
  const cli = warpPaths(cfg).cli;
  if (proxyPortCache.cli === cli && proxyPortCache.at && Date.now() - proxyPortCache.at < 5000) return proxyPortCache.port;
  let port = 0;
  try {
    const match = WARP_PROXY_PATTERN.exec(await warpRun(cfg, ['settings']));
    const n = match ? Number(match[1]) : 0;
    if (n >= 1024 && n <= 65535) port = n;
  } catch {}
  proxyPortCache = { cli, at: Date.now(), port };
  return port;
}

function traceViaProxy(port, url, timeoutMs) {
  return new Promise((resolve, reject) => {
    let target;
    try { target = new URL(url); } catch (error) { reject(error); return; }
    const host = target.hostname;
    const secure = target.protocol === 'https:';
    const targetPort = Number(target.port) || (secure ? 443 : 80);
    const authority = host + ':' + targetPort;
    const sockets = [];
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      for (const socket of sockets) { try { socket.destroy(); } catch {} }
      if (error) reject(error); else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error('tempo esgotado ao consultar o IP pelo proxy do WARP')), timeoutMs);
    const req = http.request({ host: '127.0.0.1', port, method: 'CONNECT', path: authority, headers: { Host: authority } });
    req.on('error', error => finish(error));
    req.on('connect', (res, socket) => {
      sockets.push(socket);
      if (res.statusCode !== 200) { finish(new Error('proxy do WARP recusou CONNECT (HTTP ' + res.statusCode + ')')); return; }
      const stream = secure ? tls.connect({ socket, servername: host }) : socket;
      if (secure) sockets.push(stream);
      stream.on('error', error => finish(error));
      const begin = () => stream.write('GET ' + ((target.pathname || '/') + (target.search || '')) + ' HTTP/1.0\r\nHost: ' + host + '\r\nUser-Agent: autowarp\r\nAccept: */*\r\n\r\n');
      if (secure) stream.once('secureConnect', begin); else begin();
      let raw = '';
      stream.on('data', chunk => { raw += chunk.toString('utf8'); });
      stream.on('end', () => {
        const split = raw.indexOf('\r\n\r\n');
        if (split < 0) { finish(new Error('resposta vazia do proxy do WARP')); return; }
        const status = Number(raw.slice(0, raw.indexOf('\r\n')).split(' ')[1]);
        if (status !== 200) { finish(new Error('verificação de IP pelo proxy retornou HTTP ' + status)); return; }
        finish(null, raw.slice(split + 4));
      });
    });
    req.end();
  });
}

function parseTraceFields(text) {
  const fields = {};
  for (const line of String(text || '').trim().split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0) fields[line.slice(0, i)] = line.slice(i + 1);
  }
  return fields;
}

async function waitWarp(cfg, want, ms) {
  const deadline = Date.now() + ms;
  for (;;) {
    if ((await warpConnected(cfg)) === want) return;
    if (Date.now() > deadline || stopRequested()) throw new Error(want ? 'o WARP não conectou a tempo' : 'o WARP não desconectou a tempo');
    await interruptibleSleep(500);
  }
}

async function traceEgress(cfg, timeoutMs = 8000) {
  const warpOn = fields => ['on', 'plus'].includes(String(fields?.warp || '').toLowerCase());
  let direct = null;
  let directError = null;
  try {
    const res = await fetch(cfg.ipProbeUrl, { signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
    if (!res.ok) throw new Error('verificação de IP retornou HTTP ' + res.status);
    direct = parseTraceFields(await res.text());
    if (!direct.ip) throw new Error('resposta da verificação de IP sem campo ip');
  } catch (error) { directError = error; direct = null; }
  if (direct && warpOn(direct)) return { ip: direct.ip, warp: true };
  // Sem WARP no tráfego direto: se o cliente estiver em modo proxy HTTP, sonda pelo proxy.
  const port = await warpProxyPort(cfg);
  if (port) {
    try {
      const fields = parseTraceFields(await traceViaProxy(port, cfg.ipProbeUrl, timeoutMs));
      if (!fields.ip) throw new Error('resposta da verificação de IP sem campo ip');
      return { ip: fields.ip, warp: warpOn(fields) };
    } catch (error) {
      if (direct) return { ip: direct.ip, warp: false };
      throw error;
    }
  }
  if (direct) return { ip: direct.ip, warp: false };
  throw directError || new Error('verificação de IP sem resposta');
}

// Reconecta o túnel até o IP de saída mudar de verdade. Nunca desconecta para valer sem reconectar.
async function rotateWarp(cfg) {
  let base = '';
  let before = null;
  try { before = await traceEgress(cfg); base = before.ip; } catch (e) { log('aviso: não li o IP atual antes da troca (' + e.message + ')'); }

  let connected = await warpConnected(cfg);
  const proxyPort = await warpProxyPort(cfg);
  // Cliente conectado mas tráfego saindo direto = modo DoH (sem túnel): o IP do WARP não afeta o CLI.
  // No modo proxy HTTP (WarpProxy on port N) o modo fica como está: o proxy é o caminho do WARP.
  if (connected && before && !before.warp && cfg.ensureTunnelMode && !proxyPort) {
    try {
      await warpRun(cfg, ['mode', 'warp']);
      log('WARP estava conectado sem túnel (modo proxy/DoH); mudei para o modo túnel');
      try { await warpRun(cfg, ['disconnect']); await waitWarp(cfg, false, 15000); } catch {}
      await warpRun(cfg, ['connect']); await waitWarp(cfg, true, 45000);
      connected = true;
    } catch (e) {
      log('aviso: não consegui pôr o WARP em modo túnel: ' + e.message);
    }
  }
  if (!connected) { await warpRun(cfg, ['connect']); await waitWarp(cfg, true, 45000); }

  let cur = null;
  for (let i = 0; i < 5; i++) {
    if (stopRequested()) throw new Error('parado');
    try { const e = await traceEgress(cfg); if (e.warp) { cur = e; break; } } catch {}
    await interruptibleSleep(800);
  }
  if (!cur) throw new Error('o tráfego não está saindo pelo WARP depois de conectar');
  if (!base || cur.ip !== base) return { ip: cur.ip, attempts: 0 };

  let last = cur.ip;
  for (let attempt = 1; attempt <= cfg.maxRotateAttempts; attempt++) {
    if (stopRequested()) throw new Error('parado');
    await warpRun(cfg, ['disconnect']);
    await waitWarp(cfg, false, 15000);
    await warpRun(cfg, ['connect']);
    await waitWarp(cfg, true, 45000);

    let egress = null, lastErr = null;
    for (let i = 0; i < 5; i++) {
      try { const e = await traceEgress(cfg); if (e.warp) { egress = e; break; } lastErr = new Error('tráfego ainda fora do WARP'); } catch (e) { lastErr = e; }
      await interruptibleSleep(800);
    }
    if (!egress) { log(`WARP: verificação sem resposta na tentativa ${attempt} (${lastErr?.message || 'sem detalhe'})`); await interruptibleSleep(1500); continue; }
    if (egress.ip !== base) return { ip: egress.ip, attempts: attempt };
    last = egress.ip;
    await interruptibleSleep(1000 + attempt * 200);
  }
  throw new Error(`o WARP reconectou ${cfg.maxRotateAttempts} vezes e voltou sempre o mesmo IP (${last})`);
}

// ---------- travas de limite de provedor (SpikerCode/forks) ----------
function limitFiles(cfg) {
  const files = new Set();
  const add = f => { if (f) files.add(path.resolve(f)); };
  for (const f of cfg.limitsFiles || []) add(f);
  add(process.env.SPIKERCODE_LIMITS_FILE);
  if (process.env.AUTOWARP_LIMITS_FILES) process.env.AUTOWARP_LIMITS_FILES.split(';').forEach(add);
  if (cfg.discovery !== 'listed') {
    try {
      for (const app of fs.readdirSync(APPDATA).filter(name => name === 'ai.resenha.desktop')) {
        add(path.join(APPDATA, app, 'state', 'provider-limits.json'));
        add(path.join(APPDATA, app, 'xdg', 'state', 'provider-limits.json'));
      }
    } catch {}
  }
  return [...files].filter(f => { try { return fs.statSync(f).isFile(); } catch { return false; } });
}

function clearProviderLimits(cfg, providerID) {
  if (!providerID) return 0;
  let cleared = 0;
  const now = Date.now();
  for (const file of limitFiles(cfg)) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!raw || raw.version !== 1 || !Array.isArray(raw.providers)) continue;
      const keep = raw.providers.filter(p => p && (p.providerID !== providerID || !(p.until > now)));
      if (keep.length === raw.providers.length) continue;
      fs.copyFileSync(file, file + '.autowarp-bak');
      const tmp = file + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ ...raw, providers: keep }, null, 2));
      fs.renameSync(tmp, file);
      const removed = raw.providers.length - keep.length;
      cleared += removed;
      log(`trava de espera removida em ${file} (provedor ${providerID}, ${removed} registro(s))`);
    } catch (e) { log('aviso: não consegui limpar ' + file + ': ' + e.message); }
  }
  return cleared;
}

// ---------- daemon ----------
const queuedKeys = new Set();
let lastRotation = null;

async function latestMessages(svc, sessionId, limit) {
  const res = await api(svc, 'GET', `/api/session/${sessionId}/message?order=desc&limit=${limit}`, undefined, 7000);
  const arr = res.json?.data || res.json || [];
  return Array.isArray(arr) ? arr : [];
}

async function waitIdle(svc, sessionId, ms) {
  const deadline = Date.now() + ms;
  for (;;) {
    try {
      const res = await api(svc, 'GET', `/api/session/${sessionId}`, undefined, 5000);
      const s = res.json?.data || res.json;
      const t = s?.time || {};
      if (!((t.busy || 0) > (t.idle || 0))) return;
    } catch {}
    if (Date.now() > deadline || stopRequested()) return;
    await interruptibleSleep(700);
  }
}

function recordEvent(state, ev, ip, outcome) {
  state.lastEvents.push({ at: Date.now(), service: ev.svc.label, session: ev.sessionId, title: shortTitle(ev), error: ev.error?.type || 'limite', ip: ip || '', outcome });
  if (state.lastEvents.length > 20) state.lastEvents = state.lastEvents.slice(-20);
}

async function scanServices(cfg, services, state, startedAt, queue) {
  const now = Date.now();
  const recentMs = cfg.recentMinutes * 60_000;
  for (const svc of services.values()) {
    let list;
    try { list = await api(svc, 'GET', '/api/session?limit=40', undefined, 7000); }
    catch (e) {
      if (!svc.warnedAt || now - svc.warnedAt > 60000) { log(`serviço ${svc.label} [${svc.origin}] sem resposta: ${e.message}`); svc.warnedAt = now; }
      continue;
    }
    if (!list.ok || !list.json) continue;
    const sessions = Array.isArray(list.json) ? list.json : list.json.data || [];
    for (const s of sessions) {
      if (!s || typeof s.id !== 'string') continue;
      const updated = s.time?.updated || s.time?.created || 0;
      if (now - updated > recentMs) continue;

      let msgs;
      try { msgs = await latestMessages(svc, s.id, 8); } catch { continue; }
      if (!msgs.length) continue;

      const key = svc.origin + '|' + s.id;
      const lastEv = state.handled[key] || 0;

      // sessão voltou a andar depois de uma continuação → zera o backoff e a pausa
      if ((state.streaks[key] || state.cooldowns?.[key]) && msgs.some(m => m.type === 'idle' && m.outcome === 'succeeded' && (m.time?.created || 0) > lastEv)) {
        delete state.streaks[key];
        if (state.cooldowns) delete state.cooldowns[key];
      }

      // pausa após muitas continuações que voltaram ao mesmo limite: não reenfileira nem
      // conta evento enquanto a espera não termina.
      const cooldown = state.cooldowns?.[key];
      if (cooldown) {
        if ((cooldown.until || 0) > now) continue;
        delete state.cooldowns[key];
        delete state.streaks[key];
        log(`pausa de limite encerrada em ${svc.label} · ${shortTitle(s)}; retomando`);
      }

      const errMsgs = msgs.filter(m => m.error && (m.time?.created || 0) > 0);
      if (!errMsgs.length) continue;
      const latest = errMsgs.reduce((a, b) => (b.time.created || 0) > (a.time.created || 0) ? b : a);
      const evTime = latest.time.created || 0;
      if (evTime <= lastEv) continue;

      if (!isLimitError(cfg, latest.error)) { state.handled[key] = evTime; continue; }

      if (evTime < startedAt - cfg.startGraceMinutes * 60_000) {
        state.handled[key] = evTime;
        log(`limite antigo ignorado (${fmtDateTime(evTime)}) em ${svc.label} · ${shortTitle(s)}`);
        continue;
      }

      const qk = key + '@' + evTime;
      if (queuedKeys.has(qk)) continue;
      queuedKeys.add(qk);
      state.stats.detected = (state.stats.detected || 0) + 1;
      log(`limite detectado: ${svc.label} · ${shortTitle(s)} · ${latest.error.type || 'erro'} · ${String(latest.error.message || '').slice(0, 90)}`);
      queue.push({ key, qk, svc, sessionId: s.id, title: s.title || '', error: latest.error, time: evTime, model: latest.model || s.model || {} });
    }
  }
}

function clearFreeLimitState(tag) {
  try {
    const result = freeLimitReset.clearFreeLimit();
    if (result.cleared > 0) log(`${tag}: estado free-limit limpo no drafts.sqlite (${result.cleared} registro(s))`);
    else if (result.error) log(`${tag}: aviso ao limpar free-limit: ${result.error}`);
    return result;
  } catch (e) {
    log(`${tag}: aviso ao limpar free-limit: ${e.message}`);
    return { cleared: 0, error: e.message };
  }
}

async function handleEvent(cfg, state, ev) {
  const tag = `${ev.svc.label} · ${shortTitle(ev)}`;
  const streakKey = ev.key;
  const providerID = ev.model?.providerID || null;
  let done = false;
  try {
    // 1) o usuário já mandou algo depois do erro? então não há o que continuar
    const pre = await latestMessages(ev.svc, ev.sessionId, 8);
    if (pre.some(m => (m.time?.created || 0) > ev.time && m.type === 'user')) {
      log(`${tag}: já existe mensagem nova depois do erro; nada a fazer`);
      recordEvent(state, ev, '', 'ignorado (usuário continuou)');
      done = true;
      return;
    }

    // 2) muitas continuações seguidas e o limite sempre volta: pausa em vez de insistir
    // a cada 60 s e empilhar mensagens de continuação na conversa.
    const streak = state.streaks[streakKey] || 0;
    const maxStreak = Math.max(1, Number(cfg.maxLimitStreak) || 8);
    if (streak >= maxStreak) {
      const retryAfterMs = retryAfterMsOf(ev.error);
      const minMs = Math.max(1000, Number(cfg.limitCooldownMinMs) || 120000);
      const maxMs = Math.max(minMs, Number(cfg.limitCooldownMaxMs) || 600000);
      const cooldownMs = Math.min(maxMs, Math.max(minMs, retryAfterMs || minMs));
      const until = Date.now() + cooldownMs;
      state.cooldowns ||= {};
      state.cooldowns[streakKey] = { at: Date.now(), until, retryAfterMs, attempts: streak };
      const untilLabel = new Date(until).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      log(`${tag}: limite voltou ${streak}x seguidas; pausando ${Math.round(cooldownMs / 1000)}s até ${untilLabel}`);
      recordEvent(state, ev, '', `pausa (${streak} tentativas; retoma ${untilLabel})`);
      return;
    }

    // 3) solta a trava de espera do provedor (se o fork tiver uma) e limpa o estado
    // persistido do painel de limite grátis, para a UI destravar depois da rotação.
    clearProviderLimits(cfg, providerID);
    clearFreeLimitState(tag);

    // 4) backoff quando o mesmo limite volta depois das nossas continuações
    if (streak > 0) {
      const wait = Math.min(90000, 3000 * 2 ** Math.min(streak, 5));
      log(`${tag}: limite voltou (${streak} continuação(ões) anteriores); aguardando ${Math.round(wait / 1000)}s`);
      await interruptibleSleep(wait);
      if (stopRequested()) return;
    }

    // 5) IP novo via WARP (ou reaproveita a troca feita há poucos segundos por outra sessão)
    let ip = '';
    if (lastRotation && Date.now() - lastRotation.at < cfg.rotateCooldownMs) {
      ip = lastRotation.ip;
      log(`${tag}: usando o IP novo recém-trocado (${ip})`);
    } else {
      for (;;) {
        if (stopRequested()) return;
        try {
          const r = await rotateWarp(cfg);
          ip = r.ip;
          lastRotation = { at: Date.now(), ip };
          state.stats.rotations = (state.stats.rotations || 0) + 1;
          log(`${tag}: WARP reconectado com IP novo ${ip} (${r.attempts} reconexão(ões) até mudar)`);
          break;
        } catch (e) {
          state.stats.failures = (state.stats.failures || 0) + 1;
          log(`${tag}: troca de IP falhou: ${e.message}; tento de novo em ${Math.round(cfg.rotateFailWaitMs / 1000)}s`);
          await interruptibleSleep(cfg.rotateFailWaitMs);
        }
      }
    }
    if (stopRequested()) return;

    // 6) a sessão continua no erro? (o usuário pode ter mandado algo durante a troca)
    const after = await latestMessages(ev.svc, ev.sessionId, 8).catch(() => []);
    if (after.some(m => (m.time?.created || 0) > ev.time && m.type === 'user')) {
      log(`${tag}: usuário continuou durante a troca; continuação não enviada`);
      recordEvent(state, ev, ip, 'ignorado (usuário continuou)');
      done = true;
      return;
    }

    // 7) envia a continuação, insistindo em erro passageiro
    let loggedFail = 0;
    for (;;) {
      if (stopRequested()) return;
      await waitIdle(ev.svc, ev.sessionId, 20000);
      clearProviderLimits(cfg, providerID);
      try {
        const res = await api(ev.svc, 'POST', `/api/session/${ev.sessionId}/prompt`, { text: cfg.continuation }, 20000);
        if (res.ok) {
          clearFreeLimitState(tag);
          state.stats.continuations = (state.stats.continuations || 0) + 1;
          state.streaks[streakKey] = streak + 1;
          log(`${tag}: continuação enviada com o IP ${ip}`);
          recordEvent(state, ev, ip, 'continuação enviada');
          done = true;
          break;
        }
        if (Date.now() - loggedFail > 30000) { log(`${tag}: envio recusado (HTTP ${res.status} ${String(res.text || '').slice(0, 140)}); tento de novo`); loggedFail = Date.now(); }
      } catch (e) {
        if (Date.now() - loggedFail > 30000) { log(`${tag}: envio falhou (${e.message}); tento de novo`); loggedFail = Date.now(); }
      }
      await interruptibleSleep(5000);
    }
  } catch (e) {
    log(`${tag}: erro inesperado ao tratar o limite: ${e.message}`);
  } finally {
    if (done) state.handled[ev.key] = ev.time;
    queuedKeys.delete(ev.qk);
  }
}

async function daemonMain(foreground) {
  ensureStateDir();
  mirrorConsole = foreground;
  try { fs.rmSync(STOP_FILE, { force: true }); } catch {}
  const prior = readPid();
  if (prior && prior !== process.pid && isDaemonProcess(prior)) { log(`AutoWARP já está rodando (pid ${prior}); saindo`); return; }
  if (prior && prior !== process.pid) log(`pid antigo ${prior} em daemon.pid não é o AutoWARP; assumindo o controle`);
  fs.writeFileSync(PID_FILE, String(process.pid));
  writeHeartbeat();
  process.on('unhandledRejection', e => log('rejeição não tratada: ' + (e?.stack || e?.message || e)));
  process.on('SIGINT', () => { stopping = true; });
  process.on('SIGTERM', () => { stopping = true; });

  const cfg = loadConfig();
  const state = readState();
  const startedAt = Date.now();
  let lastDiscover = 0;
  let services = new Map();
  const queue = [];
  log(`AutoWARP ${VERSION} iniciado (pid ${process.pid})`);

  try {
    while (!stopRequested()) {
      const now = Date.now();
      if (now - lastDiscover > cfg.discoveryTtlMs) {
        try {
          const next = await discover(cfg);
          for (const s of next.values()) {
            if (!services.has(s.origin)) log(`serviço vigiado: ${s.label} v${s.version} em ${s.origin} (${path.relative(HOME, s.file)})`);
          }
          for (const o of services.keys()) if (!next.has(o)) log(`serviço saiu: ${o}`);
          services = next;
          state.services = [...services.values()].map(s => ({ label: s.label, origin: s.origin, version: s.version }));
          lastDiscover = now;
        } catch (e) { log('erro na descoberta de serviços: ' + e.message); }
      }

      try { await scanServices(cfg, services, state, startedAt, queue); } catch (e) { log('erro na varredura: ' + e.message); }

      while (queue.length && !stopRequested()) await handleEvent(cfg, state, queue.shift());

      state.heartbeat = Date.now();
      writeHeartbeat();
      // poda: eventos de sessões que sumiram há mais de 30 dias
      const cutoff = Date.now() - 30 * 86400_000;
      for (const [k, v] of Object.entries(state.handled)) if (!(v > cutoff)) delete state.handled[k];
      for (const [k, v] of Object.entries(state.cooldowns || {})) if (!(v?.until > cutoff)) delete state.cooldowns[k];
      try { writeState(state); } catch (e) { log('aviso: não gravei state.json: ' + e.message); }
      await interruptibleSleep(cfg.pollMs);
    }
  } finally {
    log('AutoWARP encerrado');
    clearDaemonFiles(process.pid);
    try { fs.rmSync(STOP_FILE, { force: true }); } catch {}
  }
}

// ---------- comandos ----------
function printLogTail(n) {
  try {
    const lines = fs.readFileSync(LOG_FILE, 'utf8').split(/\r?\n/).filter(Boolean);
    for (const line of lines.slice(-n)) console.log(line);
    if (!lines.length) console.log('(log vazio)');
  } catch { console.log('(sem log)'); }
}

async function statusReport() {
  const cfg = loadConfig();
  const pid = readPid();
  const alive = !!(pid && isDaemonProcess(pid));
  const st = readState();
  console.log(`AutoWARP: ${alive ? 'ATIVO' : 'parado'}${alive ? ` — pid ${pid} — heartbeat ${fmtAgo(st.heartbeat)}` : ''}`);
  if (alive && st.services?.length) console.log('Vigiando: ' + st.services.map(s => `${s.label} v${s.version} [${s.origin}]`).join('; '));
  else if (alive) console.log('Vigiando: (nenhum serviço encontrado ainda)');
  const w = warpPaths(cfg);
  if(!w.cli) console.log('WARP: warp-cli.exe não encontrado' + (cfg.warpCli ? ` (${cfg.warpCli})` : ''));
  else { try { const first = (await warpRun(cfg, ['status'])).split(/\r?\n/)[0] || ''; console.log('WARP: ' + first); } catch (e) { console.log('WARP: indisponível — ' + e.message); } }
  const s = st.stats || {};
  console.log(`Eventos: ${s.detected || 0} detectado(s), ${s.rotations || 0} troca(s) de IP, ${s.continuations || 0} continuação(ões), ${s.failures || 0} falha(s)`);
  const evs = (st.lastEvents || []).slice(-6);
  if (evs.length) {
    console.log('Últimos eventos:');
    for (const e of evs) console.log(`  ${new Date(e.at).toLocaleString('pt-BR')} · ${e.outcome} · ${e.service} · ${e.title}${e.ip ? ' · IP ' + e.ip : ''} · ${e.error}`);
  }
  const waits = Object.entries(st.cooldowns || {}).filter(([, c]) => c && c.until > Date.now());
  if (waits.length) {
    console.log('Em espera:');
    for (const [key, c] of waits) {
      const session = key.split('|')[1] || key;
      console.log(`  ${session.slice(0, 22)}… · retoma ${new Date(c.until).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · ${c.attempts || '?'} tentativa(s)`);
    }
  }
  if (!alive) console.log('Ative com: autowarp start');
}

async function cmdStart() {
  ensureStateDir();
  const pid = readPid();
  if (pid && isDaemonProcess(pid)) { console.log(`AutoWARP já está ativo (pid ${pid}).`); await statusReport(); return 0; }
  if (pid) clearDaemonFiles(pid);
  try { fs.rmSync(STOP_FILE, { force: true }); } catch {}
  const child = spawn(process.execPath, [SCRIPT, '__daemon'], { detached: true, stdio: 'ignore', windowsHide: true, env: process.env });
  child.unref();
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    await sleep(200);
    const p = readPid();
    if (p && p === child.pid && isAlive(p)) { console.log(`AutoWARP ativado (pid ${p}).`); await statusReport(); console.log('Para desligar: autowarp stop'); return 0; }
  }
  console.error('AutoWARP não iniciou. Últimas linhas do log:');
  printLogTail(15);
  return 1;
}

async function cmdStop() {
  const pid = readPid();
  if (!pid || !isDaemonProcess(pid)) {
    if (pid) { console.log(`pid ${pid} em daemon.pid não é o AutoWARP; arquivo antigo removido.`); clearDaemonFiles(pid); }
    console.log('AutoWARP não está rodando.');
    return 0;
  }
  try { ensureStateDir(); fs.writeFileSync(STOP_FILE, String(Date.now())); } catch {}
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline && isAlive(pid)) await sleep(200);
  if (isAlive(pid) && isDaemonProcess(pid)) { try { process.kill(pid); } catch {} await sleep(400); }
  clearDaemonFiles(pid);
  try { fs.rmSync(STOP_FILE, { force: true }); } catch {}
  console.log(isAlive(pid) ? `Não consegui encerrar o processo ${pid}.` : 'AutoWARP desligado.');
  return isAlive(pid) ? 1 : 0;
}

async function cmdScan() {
  const cfg = loadConfig();
  const services = await discover(cfg);
  if (!services.size) { console.log('Nenhum serviço ativo da família OpenCode encontrado.'); return 1; }
  for (const svc of services.values()) {
    console.log(`\n${svc.label} v${svc.version} — ${svc.origin} (pid ${svc.pid}; credencial em ${path.relative(HOME, svc.file)})`);
    let list;
    try { list = await api(svc, 'GET', '/api/session?limit=20', undefined, 7000); } catch (e) { console.log('  sem resposta: ' + e.message); continue; }
    const sessions = Array.isArray(list.json) ? list.json : list.json?.data || [];
    let found = 0;
    for (const s of sessions.slice(0, 10)) {
      let msgs = [];
      try { msgs = await latestMessages(svc, s.id, 6); } catch {}
      for (const m of msgs) {
        if (m.error && isLimitError(cfg, m.error)) {
          found++;
          console.log(`  limite: ${shortTitle(s)} — ${m.error.type}: ${String(m.error.message || '').slice(0, 90)} (${fmtDateTime(m.time?.created)})`);
          break;
        }
      }
    }
    if (!found) console.log('  nenhum limite nas últimas sessões');
  }
  console.log('\nWARP: ' + (warpPaths(cfg).cli || 'warp-cli.exe não encontrado'));
  console.log(`Config: ${CONFIG_FILE}${fs.existsSync(CONFIG_FILE) ? '' : ' (padrões)'} · Estado/log: ${STATE_DIR}`);
  return 0;
}

function usage() {
  return [
    'AutoWARP ' + VERSION + ' — troca de IP do WARP + continuação automática quando o limite gratuito bate',
    '',
    'Uso: autowarp <comando>',
    '  start      liga o vigia em segundo plano (padrão)',
    '  stop       desliga',
    '  restart    desliga e liga',
    '  status     estado do vigia, serviços vigiados, WARP e últimos eventos',
    '  scan       só examina: serviços ativos e limites recentes, sem agir',
    '  log [n]    mostra as últimas n linhas do log (padrão 40)',
    '  run        roda o vigia em primeiro plano (debug; Ctrl+C encerra)',
    '',
    'Config opcional: ' + CONFIG_FILE,
    'Estado e log:    ' + STATE_DIR,
  ].join('\n');
}

async function main() {
  const [cmd = 'start', ...args] = process.argv.slice(2);
  switch (cmd) {
    case 'start': return cmdStart();
    case 'stop': return cmdStop();
    case 'restart': await cmdStop(); return cmdStart();
    case 'status': await statusReport(); return 0;
    case 'scan': return cmdScan();
    case 'log': printLogTail(Number(args[0]) > 0 ? Number(args[0]) : 40); return 0;
    case 'run': await daemonMain(true); return 0;
    case '__daemon': await daemonMain(false); return 0;
    case 'version': case '--version': case '-v': console.log(VERSION); return 0;
    case 'help': case '--help': case '-h': console.log(usage()); return 0;
    default: console.error('Comando desconhecido: ' + cmd + '\n'); console.log(usage()); return 2;
  }
}

const entryFile = process.argv[1] ? path.resolve(process.argv[1]) : '';
const selfFile = path.resolve(SCRIPT);
const isEntry = process.platform === 'win32' ? entryFile.toLowerCase() === selfFile.toLowerCase() : entryFile === selfFile;
if (isEntry) main().then(code => { process.exitCode = code ?? 0; }).catch(e => { console.error('autowarp: ' + (e?.stack || e)); process.exitCode = 1; });

export { traceEgress, traceViaProxy, warpProxyPort, rotateWarp, parseTraceFields };
