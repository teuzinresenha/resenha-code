const net = require('node:net');
const { initialize, resolvePaths, environment } = require('./paths.cjs');
const createSettings = require('./agents-settings.cjs');
const warpLib = require('./warp.cjs');
const torLib = require('./tor.cjs');
const vpnLib = require('./vpn.cjs');

const proxyKeys = ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY', 'all_proxy'];
const LOOPBACK = ['127.0.0.1', 'localhost', '::1'];
const WARP_PROXY_PORT = 40000;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let warpController = null;
let torController = null;
let vpnController = null;
let configDir = '';
let torState = { ready: false, error: '' };
let warpProxyState = { ready: false, error: '', port: 0 };
let ipOptions = { ipMethod: 'warp', ipCommand: '', ipRestore: '', torPath: '', effort: 'auto' };

// Le a escolha de rede salva pelo overlay (resenha-ui.json no config do Resenha).
function readIpOptions() {
  if (!configDir) return ipOptions;
  try {
    const saved = createSettings(configDir).read();
    ipOptions = {
      ipMethod: saved.ipMethod,
      ipCommand: saved.ipCommand,
      ipRestore: saved.ipRestore,
      torPath: saved.torPath,
      effort: saved.effort,
      autoUpdate: saved.autoUpdate
    };
  } catch {}
  return ipOptions;
}

function warp() {
  if (!warpController) warpController = warpLib.createController({ ipOptions: { ...ipOptions } });
  return warpController;
}

function tor() {
  if (!torController) torController = torLib.createTorController({ settings: () => readIpOptions() });
  return torController;
}

// Sobe o Tor (ou adota um Tor externo ja em execucao com a mesma senha de controle) e
// registra a falha para o status/prepare mostrarem a causa em vez de um proxy morto.
async function startTor() {
  const controller = tor();
  try {
    await controller.start();
    torState = { ready: true, error: '' };
  } catch (error) {
    torState = { ready: false, error: error?.message || String(error) };
    throw error;
  }
  return controller;
}

function vpn() {
  if (!vpnController) vpnController = vpnLib.createVpnController({ warp: warp(), findWarpExe: () => warpLib.findWarpCli() });
  return vpnController;
}

// O motor do Resenha (Bun) precisa do proxy HTTP em HTTP_PROXY/HTTPS_PROXY/ALL_PROXY;
// socks5h:// e recusado pelo Bun (UnsupportedProxyProtocol). O Tor expoe HTTP CONNECT
// em 127.0.0.1:9052 (HTTPTunnelPort) e o WARP em modo proxy expoe HTTP CONNECT em
// 127.0.0.1:<porta>; os dois metodos usam esse endereco.
function setProxyEnv(env, proxy) {
  for (const name of proxyKeys) env[name] = proxy;
  // O servico local (127.0.0.1:3088), o MCP e o sidecar nunca podem sair pelo proxy.
  for (const name of ['NO_PROXY', 'no_proxy']) {
    const current = String(env[name] || '').split(',').map(s => s.trim()).filter(Boolean);
    const merged = [...new Set([...current, ...LOOPBACK])];
    env[name] = merged.join(',');
  }
  return env;
}

function active(options) {
  const merged = options && typeof options === 'object' ? { ...readIpOptions(), ...options } : readIpOptions();
  if (merged.ipMethod === 'tor') return tor();
  if (merged.ipMethod === 'auto') return vpn();
  return warp();
}

function configure(profile, options = {}) {
  configDir = options.config || configDir;
  if (options.ipOptions) Object.assign(ipOptions, options.ipOptions);
  warpController = warpLib.createController({ profile, ipOptions: () => readIpOptions() });
  torController = torLib.createTorController({ profile, settings: () => readIpOptions() });
  vpnController = vpnLib.createVpnController({ warp: warpController, findWarpExe: () => warpLib.findWarpCli() });
  torState = { ready: false, error: '' };
  warpProxyState = { ready: false, error: '', port: 0 };
  return warpController;
}

function removeLegacyProxy(env) {
  for (const name of proxyKeys) {
    if (/^http:\/\/127\.0\.0\.1:17890\/?$/.test(env[name] || '')) delete env[name];
  }
  return env;
}

// O cliente Cloudflare WARP em modo proxy anuncia a porta no `warp-cli settings`
// ("Mode: WarpProxy on port <porta>"), igual ao Free do Infinity. O `warp-cli proxy port`
// fixa a porta quando o cliente ainda nao esta nela; `mode proxy` troca o modo em si.
const WARP_PROXY_PATTERN = /Mode:\s*WarpProxy on port (\d+)\s*$/mi;

function parseWarpProxyPort(text) {
  const match = WARP_PROXY_PATTERN.exec(String(text || ''));
  if (!match) return 0;
  const port = Number(match[1]);
  return port >= 1024 && port <= 65535 ? port : 0;
}

function portOpen(port, host = '127.0.0.1', timeoutMs = 1500) {
  return new Promise(resolve => {
    const socket = net.connect(port, host);
    const timer = setTimeout(() => { try { socket.destroy(); } catch {} resolve(false); }, timeoutMs);
    socket.once('connect', () => { clearTimeout(timer); try { socket.destroy(); } catch {} resolve(true); });
    socket.once('error', () => { clearTimeout(timer); resolve(false); });
  });
}

async function warpConnectedNow() {
  try { return /Status update:\s*Connected\b/i.test(await warpLib.run(['status'])); } catch { return false; }
}

async function waitWarpConnected(want, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if ((await warpConnectedNow()) === want) return true;
    if (Date.now() >= deadline) return false;
    await delay(350);
  }
}

async function waitPortOpen(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await portOpen(port)) return true;
    if (Date.now() >= deadline) return false;
    await delay(250);
  }
}

// Garante o WARP em modo proxy HTTP local e devolve a porta que o motor deve usar em
// HTTP_PROXY. A conexao do WARP passa a existir so para quem entra pelo proxy; a sonda
// e a rotacao do warp.cjs tambem entram por ele.
async function ensureWarpProxyMode(deps = {}) {
  const run = deps.run || (args => warpLib.run(args));
  const connected = deps.connected || warpConnectedNow;
  const waitConnected = deps.waitConnected || waitWarpConnected;
  const waitPort = deps.waitPort || waitPortOpen;
  let settings = await run(['settings']);
  let port = parseWarpProxyPort(settings);
  let switched = false;
  let protocolChanged = false;
  // O modo proxy do WARP so conecta com MASQUE. Com WireGuard o warp-cli aceita o connect
  // e derruba a conexao em silencio ("Proxy mode only supports MASQUE"); troca antes.
  const protocol = (/WARP tunnel protocol:\s*(\S+)/i.exec(String(settings || '')) || [])[1];
  if (protocol && protocol.toLowerCase() !== 'masque') {
    await run(['tunnel', 'protocol', 'set', 'MASQUE']);
    protocolChanged = true;
    settings = await run(['settings']);
    port = parseWarpProxyPort(settings) || port;
  }
  if (!port) {
    await run(['mode', 'proxy']);
    switched = true;
    port = parseWarpProxyPort(await run(['settings']));
  }
  if (!port) {
    await run(['proxy', 'port', String(WARP_PROXY_PORT)]);
    port = parseWarpProxyPort(await run(['settings'])) || WARP_PROXY_PORT;
  }
  if (protocolChanged && (await connected())) {
    // A troca de protocolo so vale numa conexao nova.
    try { await run(['disconnect']); } catch {}
    await waitConnected(false, 6000);
  }
  if (!(await connected())) {
    try { await run(['connect']); } catch {}
    if (!(await waitConnected(true, 8000))) throw Error('O proxy local do Cloudflare WARP não conectou.');
  }
  if (!(await waitPort(port, switched ? 5000 : 7000))) {
    // Troca de modo com a conexao antiga de pe: reinicia para o proxy subir.
    try { await run(['disconnect']); } catch {}
    await waitConnected(false, 6000);
    try { await run(['connect']); } catch {}
    if (!(await waitConnected(true, 12000))) throw Error('O proxy local do Cloudflare WARP não conectou.');
    if (!(await waitPort(port, 8000))) throw Error('O proxy HTTP do Cloudflare WARP não abriu a porta ' + port + '.');
  }
  return port;
}

async function prepare(options = {}) {
  const paths = initialize(resolvePaths(options));
  configure(paths.profile, { config: paths.config });
  const env = removeLegacyProxy(environment(paths));
  const opts = readIpOptions();
  if (opts.ipMethod === 'tor') {
    // HTTP CONNECT local do Tor (HTTPTunnelPort): o fetch do Bun nao aceita socks5h://.
    // O Tor sobe (ou e adotado) antes de apontar o motor para 127.0.0.1:9052; se falhar,
    // o motor nasce direto em vez de preso a uma porta que ninguem escuta.
    try {
      await startTor();
      setProxyEnv(env, 'http://127.0.0.1:' + tor().ports.http);
    } catch (error) {
      torState = { ready: false, error: error?.message || String(error) };
    }
  } else if (opts.ipMethod === 'warp') {
    // WARP em modo proxy HTTP local: o motor (Bun) sai pelo proxy HTTP do WARP, o mesmo
    // caminho que o Infinity usa. Se o WARP nao estiver instalado/em proxy, o motor nasce
    // direto e o erro fica no estado para o status mostrar.
    try {
      // Atalho: com o proxy do WARP ja escutando na porta padrao, o motor sobe direto
      // por ele sem esperar as chamadas do warp-cli (que levam segundos por comando).
      let port = (await portOpen(WARP_PROXY_PORT, '127.0.0.1', 600)) ? WARP_PROXY_PORT : 0;
      if (!port) port = await ensureWarpProxyMode();
      setProxyEnv(env, 'http://127.0.0.1:' + port);
      warpProxyState = { ready: true, error: '', port };
    } catch (error) {
      warpProxyState = { ready: false, error: error?.message || String(error), port: 0 };
    }
  }
  return { paths, env, tor: { ready: torState.ready, error: torState.error }, warpProxy: { ...warpProxyState } };
}

async function status(overrides) {
  const merged = { ...readIpOptions(), ...(overrides && typeof overrides === 'object' ? overrides : {}) };
  const result = await active(merged).status();
  if (merged.ipMethod === 'tor' && torState.error && !torState.ready && !result.Connected) {
    return { ...result, Reason: 'start-failed', Message: torState.error };
  }
  if (merged.ipMethod === 'warp' && warpProxyState.error && !warpProxyState.ready && !result.Connected) {
    return { ...result, Reason: 'start-failed', Message: warpProxyState.error };
  }
  return result;
}

function rotate(overrides) {
  return active({ ...readIpOptions(), ...(overrides || {}) }).rotate();
}

function useSystem(overrides) {
  return active(overrides).useSystem();
}

module.exports = {
  prepare,
  removeLegacyProxy,
  configure,
  readIpOptions,
  setProxyEnv,
  parseWarpProxyPort,
  ensureWarpProxyMode,
  tor,
  startTor,
  status,
  rotate,
  useSystem
};
