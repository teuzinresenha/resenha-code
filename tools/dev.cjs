#!/usr/bin/env node
// Ambiente de desenvolvimento do Resenha Code.
//
// O repositorio guarda so o overlay (interface + integracao Electron) e o runtime; os binarios
// (Electron, CLI, Node, Whisper, skills) vem da instalacao base do Resenha Code. Este script
// monta uma copia de trabalho em .dev/install aplicando o mesmo overlay do instalador e abre o
// app apontando para ela — sem tocar na instalacao base nem no perfil real.
//
// Uso:
//   node tools/dev.cjs                 prepara .dev/install e abre o app com perfil isolado
//   node tools/dev.cjs --real-profile  usa o perfil real (%APPDATA%\ai.resenha.desktop)
//   node tools/dev.cjs --stage-only    so prepara/mescla .dev/install (sem abrir)
//   node tools/dev.cjs --fresh         apaga .dev/install e .dev/sandbox antes de comecar
//   node tools/dev.cjs --debug-port 9333  abre com CDP em 127.0.0.1:9333
//   node tools/dev.cjs --stop          encerra o app e o sidecar do sandbox
//   node tools/dev.cjs --install <dir> --stage <dir>  instalacao base e staging alternativos
//
// No sandbox o sidecar e iniciado em uma porta livre (3108 se estiver livre, senao 3118+)
// porque o app compilado fixa a porta 3108 quando sobe o servico sozinho: com o Resenha real
// aberto na mesma maquina, dois sidecars nao podem disputar a mesma porta.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const os = require('node:os');
const { spawn, spawnSync } = require('node:child_process');
const { applyBrandOverlay } = require('./apply-overlay.cjs');

const project = path.resolve(__dirname, '..');
const devRoot = path.join(project, '.dev');
const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : null; };
const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const install = path.resolve(typeof flag('--install') === 'string' ? flag('--install') : path.join(localAppData, 'Programs', 'ResenhaCode'));
const stage = path.resolve(typeof flag('--stage') === 'string' ? flag('--stage') : path.join(devRoot, 'install'));
const sandboxRoot = path.join(devRoot, 'sandbox');
const useRealProfile = !!flag('--real-profile');
const stageOnly = !!flag('--stage-only');
const fresh = !!flag('--fresh');
const stop = !!flag('--stop');
const debugPort = flag('--debug-port');

function log(...parts) { console.log('[dev]', ...parts); }
function fail(message) { console.error('[dev] ERRO:', message); process.exit(1); }
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function guardPaths() {
  // Nunca deixe --stage apontar para a propria instalacao base ou para a raiz do projeto.
  const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  if (same(stage, install)) fail('--stage nao pode ser igual a instalacao base (' + install + ').');
  if (same(stage, project) || same(stage, path.dirname(project))) fail('--stage invalido: ' + stage);
  if (!fs.existsSync(path.join(install, 'electron', 'ResenhaCode.exe'))) fail('instalacao base invalida (electron/ResenhaCode.exe ausente): ' + install + '\nInstale o Resenha Code pelo instalador oficial ou passe --install <pasta>.');
  if (!fs.existsSync(path.join(install, 'runtime', 'node.exe'))) fail('instalacao base invalida (runtime/node.exe ausente): ' + install);
}

function prepareStage() {
  if (fresh) {
    for (const dir of [stage, sandboxRoot]) {
      if (dir.toLowerCase().startsWith(devRoot.toLowerCase())) fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  fs.mkdirSync(path.dirname(stage), { recursive: true });
  if (!fs.existsSync(stage)) {
    fs.mkdirSync(stage, { recursive: true });
    log('copia inicial da instalacao base (' + install + ') — a primeira vez leva alguns minutos...');
    const r = spawnSync('robocopy.exe', [install, stage, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:2', '/W:1'], { encoding: 'utf8' });
    if (r.status >= 8) fail('robocopy falhou (codigo ' + r.status + '): ' + ((r.stderr || r.stdout || '').slice(0, 400)));
  } else {
    // Espelha so o que mudou desde a ultima vez (a base e somente leitura; o overlay e aplicado depois).
    const r = spawnSync('robocopy.exe', [install, stage, '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:2', '/W:1'], { encoding: 'utf8' });
    if (r.status >= 8) fail('robocopy falhou (codigo ' + r.status + '): ' + ((r.stderr || r.stdout || '').slice(0, 400)));
  }
  // O /MIR nao apaga o overlay porque ele e reaplicado logo abaixo; todo arquivo do overlay
  // tem nome proprio (resenha-*) ou sobrescreve um arquivo da base.
  applyBrandOverlay(stage, { project, log });
  const setupSource = path.join(project, 'tools', 'setup', 'ResenhaCodeSetup.cs');
  const version = (fs.readFileSync(setupSource, 'utf8').match(/public const string Version = "([^"]+)"/) || [])[1];
  const pkgPath = path.join(stage, 'electron', 'resources', 'app', 'package.json');
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (version && pkg.version !== version) {
      pkg.version = version;
      fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
      log('package.json do app:', '->', version);
    }
  } catch (error) { log('aviso: nao consegui ajustar a versao do package.json:', error.message); }
}

function sandboxDirs() {
  return {
    profile: path.join(sandboxRoot, 'profile'),
    config: path.join(sandboxRoot, 'config'),
    seed: path.join(sandboxRoot, 'seed'),
    autowarp: path.join(sandboxRoot, 'autowarp')
  };
}

function seedSandbox(dirs) {
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true });
  // resenha-ui.json fica no config (e o diretorio que o app le como configuracao).
  const ui = path.join(dirs.config, 'resenha-ui.json');
  if (!fs.existsSync(ui)) {
    // Perfil de teste: rede em modo automatico (nao mexe no WARP/Tor do PC) e atualizacao desligada.
    fs.writeFileSync(ui, JSON.stringify({ ipMethod: 'auto', autoUpdate: false, wallpaper: true }, null, 2) + '\n');
  }
  const autoWarp = path.join(dirs.config, 'resenha-auto-warp.json');
  if (!fs.existsSync(autoWarp)) fs.writeFileSync(autoWarp, JSON.stringify({ enabled: false }, null, 2) + '\n');
  // discovery "listed": o daemon do sandbox so vigia o servico apontado em AUTOWARP_SERVICE_FILES
  // (o sidecar do sandbox); sem isso ele tambem acha o servico real na home e mexe no Resenha real.
  const autoWarpConfig = path.join(dirs.autowarp, 'config.json');
  if (!fs.existsSync(autoWarpConfig)) fs.writeFileSync(autoWarpConfig, JSON.stringify({ discovery: 'listed' }, null, 2) + '\n');
}

// Variaveis que o proprio paths.environment() define para o motor; todo o resto com prefixo
// de outro cliente (OPENCODE_*, LARPCODE_*, AUTOWARP_*, RESENHA_*, ELECTRON_*) e contaminacao
// do shell de onde o dev foi chamado e nao pode vazar para o sidecar nem para o app.
const OWNED_ENV_KEYS = new Set([
  'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME', 'XDG_CONFIG_HOME',
  'OPENCODE_CONFIG_DIR', 'OPENCODE_DB', 'OPENCODE_DISABLE_AUTOUPDATE',
  'OPENCODE_DISABLE_EMBEDDED_WEB_UI', 'OPENCODE_TUI_CHANNEL', 'OPENCODE_FLAGS',
  'RESENHA_INSTALL_ROOT', 'RESENHA_PROFILE_ROOT', 'RESENHA_CONFIG_ROOT',
  'NO_PROXY', 'no_proxy'
]);

function scrubInherited(env) {
  for (const key of Object.keys(env)) {
    if (OWNED_ENV_KEYS.has(key)) continue;
    if (/^(OPENCODE|LARPCODE|AUTOWARP|RESENHA|ELECTRON)(_|$)/i.test(key)) delete env[key];
  }
  return env;
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error?.code === 'EPERM'; }
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

async function portFree(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(port, '127.0.0.1');
  });
}

async function pickSidecarPort() {
  if (await portFree(3108)) return 3108;
  for (let port = 3118; port < 3199; port++) if (await portFree(port)) return port;
  fail('nenhuma porta livre entre 3108 e 3198 para o sidecar do sandbox.');
}

async function probeInfo(cfg) {
  try {
    const headers = { Authorization: 'Basic ' + Buffer.from('opencode:' + cfg.password).toString('base64') };
    const response = await fetch(String(cfg.url).replace(/\/$/, '') + '/api/info', { headers, signal: AbortSignal.timeout(1500) });
    if (!response.ok) return null;
    return await response.json();
  } catch { return null; }
}

// Encerra o sidecar e o Electron do sandbox. So toca em PIDs registrados dentro do
// proprio sandbox (service-spikercode.json); o Resenha real e o sidecar real ficam intactos.
function stopSandbox() {
  const dirs = sandboxDirs();
  const serviceFile = path.join(dirs.profile, 'xdg', 'state', 'opencode', 'service-spikercode.json');
  const cfg = readJson(serviceFile);
  let killed = 0;
  if (cfg && pidAlive(Number(cfg.pid))) {
    try { process.kill(Number(cfg.pid)); killed++; log('sidecar do sandbox encerrado (pid ' + cfg.pid + ')'); }
    catch (error) { log('aviso: nao consegui encerrar o sidecar ' + cfg.pid + ':', error.message); }
  }
  // Electron do staging e qualquer sidecar iniciado dentro do sandbox (inclusive os que o
  // proprio app sobe com --port 3108 quando perde o sidecar original). O Resenha real e o
  // sidecar real nao passam por esses caminhos e ficam intactos.
  const stageQ = stage.replace(/'/g, "''");
  const sandboxQ = path.join(sandboxRoot, 'profile').replace(/'/g, "''");
  const ps = [
    "Get-CimInstance Win32_Process -Filter \"Name='ResenhaCode.exe'\" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.ToLowerInvariant().StartsWith('" + stageQ.toLowerCase() + "') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $_.ProcessId }",
    "Get-CimInstance Win32_Process -Filter \"Name='opencode-cli.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLowerInvariant().Contains('" + sandboxQ.toLowerCase() + "') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $_.ProcessId }",
    // Daemon AutoWARP do sandbox: roda o autowarp.mjs do stage (o daemon real usa a instalacao base).
    "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLowerInvariant().Contains('" + stageQ.toLowerCase() + "') -and $_.CommandLine.ToLowerInvariant().Contains('autowarp.mjs') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $_.ProcessId }"
  ].join('; ');
  const r = spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' });
  const pids = String(r.stdout || '').split(/\s+/).filter(Boolean);
  killed += pids.length;
  if (pids.length) log('Electron/sidecars do sandbox encerrados (pids ' + pids.join(', ') + ')');
  for (const file of [
    serviceFile,
    // Daemon do sandbox morto a forca deixa pid/heartbeat para tras; o PID pode ser reciclado
    // pelo Windows e o proximo boot acharia que o AutoWARP ainda esta rodando.
    path.join(dirs.autowarp, 'daemon.pid'),
    path.join(dirs.autowarp, 'heartbeat.json'),
    path.join(dirs.autowarp, 'stop.flag')
  ]) { try { fs.rmSync(file, { force: true }); } catch {} }
  return { sidecar: cfg?.pid || null, electron: pids, killed };
}

async function startSandboxSidecar(dirs) {
  const pathsLib = require(path.join(project, 'runtime', 'paths.cjs'));
  const paths = pathsLib.resolvePaths({ install: stage, profile: dirs.profile, config: dirs.config, seedConfig: dirs.seed });
  pathsLib.initialize(paths);
  // Mesmo prepare do resenha-env.js no app real: com ipMethod "warp"/"tor" o motor
  // (sidecar) precisa nascer com HTTP(S)_PROXY/ALL_PROXY no proxy local; sem isso o sidecar
  // do sandbox sai direto e a troca de IP do WARP nunca muda o IP que o provedor enxerga.
  const networkLib = require(path.join(stage, 'runtime', 'network.cjs'));
  const prepared = await networkLib.prepare({ install: stage, profile: dirs.profile, config: dirs.config, seedConfig: dirs.seed });
  const serviceFile = paths.service;
  const previous = readJson(serviceFile);
  if (previous && pidAlive(Number(previous.pid))) {
    // Sidecar de uma execucao anterior do sandbox ainda vivo: reaproveita se a porta
    // continuar respondendo, senao encerra para subir outro.
    const info = await probeInfo(previous);
    if (info && info.pid === previous.pid) {
      log('reaproveitando sidecar do sandbox em', previous.url, '(pid ' + previous.pid + ')');
      return previous;
    }
    try { process.kill(Number(previous.pid)); log('sidecar antigo do sandbox encerrado (pid ' + previous.pid + ')'); } catch {}
    await sleep(400);
  }
  try { fs.rmSync(serviceFile, { force: true }); } catch {}
  const port = await pickSidecarPort();
  const env = scrubInherited({ ...prepared.env });
  env.OPENCODE_CLIENT = 'desktop';
  env.RESENHA_SEED_CONFIG = dirs.seed;
  env.AUTOWARP_STATE_DIR = dirs.autowarp;
  env.AUTOWARP_SERVICE_FILES = serviceFile;
  env.RESENHA_DISABLE_UPDATE = '1';
  if (prepared.warpProxy?.port) log('sidecar do sandbox sai pelo proxy do WARP em http://127.0.0.1:' + prepared.warpProxy.port);
  const outLog = path.join(devRoot, 'sidecar-out.log');
  const errLog = path.join(devRoot, 'sidecar-err.log');
  const outFd = fs.openSync(outLog, 'w');
  const errFd = fs.openSync(errLog, 'w');
  const child = spawn(paths.cli, ['serve', '--service', '--port', String(port)], {
    env, detached: true, windowsHide: true, stdio: ['ignore', outFd, errFd], cwd: stage
  });
  child.unref();
  fs.closeSync(outFd);
  fs.closeSync(errFd);
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    await sleep(400);
    const cfg = readJson(serviceFile);
    if (!cfg || !cfg.url || cfg.url.indexOf(':' + port) < 0 || !pidAlive(Number(cfg.pid))) continue;
    const info = await probeInfo(cfg);
    if (info && info.pid === cfg.pid) {
      log('sidecar do sandbox pronto em', cfg.url, '(pid ' + cfg.pid + ')');
      return cfg;
    }
  }
  const tail = (file) => { try { return fs.readFileSync(file, 'utf8').slice(-800); } catch { return ''; } };
  fail('sidecar do sandbox nao subiu na porta ' + port + ' (pid ' + child.pid + ').\nsidecar-out.log:\n' + tail(outLog) + '\nsidecar-err.log:\n' + tail(errLog));
}

async function launch() {
  const exe = path.join(stage, 'electron', 'ResenhaCode.exe');
  const env = scrubInherited({ ...process.env });
  if (!useRealProfile) {
    // Uma execucao anterior do sandbox (Electron + sidecar) sai antes: o Electron tem
    // trava de instancia unica por userData e o sidecar antigo seguraria a porta.
    stopSandbox();
    const dirs = sandboxDirs();
    seedSandbox(dirs);
    await startSandboxSidecar(dirs);
    // HOME/USERPROFILE/APPDATA/LOCALAPPDATA ficam os reais: o Chromium resolve o caminho
    // appData pelo perfil do Windows e falha (Failed to get 'appData' path) se USERPROFILE
    // ou APPDATA forem trocados. O isolamento vem de RESENHA_PROFILE_ROOT (userData do
    // Electron), RESENHA_CONFIG_ROOT, RESENHA_SEED_CONFIG, AUTOWARP_STATE_DIR e do sidecar
    // ja iniciado na porta livre registrada dentro do sandbox.
    Object.assign(env, {
      RESENHA_PROFILE_ROOT: dirs.profile,
      RESENHA_CONFIG_ROOT: dirs.config,
      RESENHA_SEED_CONFIG: dirs.seed,
      AUTOWARP_STATE_DIR: dirs.autowarp,
      // O daemon AutoWARP do sandbox so pode vigiar o sidecar do sandbox; sem isso ele acha o
      // service-spikercode.json da home e passa a vigiar o Resenha real (porta 3108).
      AUTOWARP_SERVICE_FILES: path.join(dirs.profile, 'xdg', 'state', 'opencode', 'service-spikercode.json'),
      RESENHA_DISABLE_UPDATE: '1'
    });
  }
  if (typeof debugPort === 'string') {
    env.OPENCODE_DESKTOP_REMOTE_DEBUGGING_PORT = debugPort;
    env.RESENHA_DEBUG = '1';
  }
  const outLog = path.join(devRoot, 'app-out.log');
  const errLog = path.join(devRoot, 'app-err.log');
  const outFd = fs.openSync(outLog, 'w');
  const errFd = fs.openSync(errLog, 'w');
  const child = spawn(exe, [], { env, detached: true, stdio: ['ignore', outFd, errFd], cwd: stage });
  child.unref();
  fs.closeSync(outFd);
  fs.closeSync(errFd);
  log('app aberto com pid', child.pid, useRealProfile ? '(perfil real)' : '(sandbox: ' + sandboxRoot + ')');
  log('stdout:', outLog, '| stderr:', errLog);
  if (typeof debugPort === 'string') log('CDP: http://127.0.0.1:' + debugPort);
}

(async () => {
  guardPaths();
  if (stop) {
    prepareStageNoOverlay();
    const result = stopSandbox();
    log('sandbox parado:', result.killed, 'processo(s)');
    process.exit(0);
  }
  prepareStage();
  if (stageOnly) {
    log('staging pronto em', stage);
    process.exit(0);
  }
  await launch();
})().catch(error => fail(error?.stack || error?.message || String(error)));

// O --stop nao precisa reaplicar overlay nem sincronizar a base; so valida o stage.
function prepareStageNoOverlay() {
  if (!fs.existsSync(stage)) fail('staging ainda nao existe: ' + stage);
}
