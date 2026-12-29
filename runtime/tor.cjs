// Tor do Resenha Code: sobe o tor.exe do Tor Browser (ou o firefox.exe renomeado indicado pelo
// operador), rotaciona o circuito com NEWNYM no ControlPort e confirma o IP de saida pelo SOCKS.
// Nenhum driver proprio: o tor.exe e o binario oficial do Tor Project, lancado como processo
// comum do usuario. O estado (ultimo IP e a senha de controle) fica em <profile>/tor-state.json
// e os dados do Tor em <profile>/tor-data.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const TOR_CHECK_URL = 'https://check.torproject.org/api/ip';
const BOOTSTRAP_WAIT_MS = 90000;
const ROTATE_POLL_MS = 2000;
const ROTATE_WAIT_MS = 45000;
const CONTROL_PROBE_MS = 2500;
// Porta HTTP CONNECT (HTTPTunnelPort) para o proxy do motor (Bun/CLI): o fetch do Bun
// recusa socks5h:// com "UnsupportedProxyProtocol"; HTTP CONNECT resolve o DNS no Tor
// igual ao socks5h e funciona em qualquer cliente que aceite proxy HTTP.
const DEFAULT_HTTP_PORT = 9052;

function defaultProfile() {
  if (process.platform !== 'win32') {
    const share = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
    return process.env.RESENHA_PROFILE_ROOT || path.join(share, 'ai.resenha.desktop');
  }
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return process.env.RESENHA_PROFILE_ROOT || path.join(appData, 'ai.resenha.desktop');
}

// O Tor Browser atual guarda o binario do Tor em Browser\TorBrowser\Tor\tor.exe e o navegador
// em Browser\firefox.exe. Quando o operador (ou uma config antiga) aponta para o firefox.exe do
// Browser, o binario Tor e o tor.exe irmao; se nao existir, mantem o caminho original (pode ser
// um firefox.exe renomeado que de fato e o Tor, como em versoes antigas do Tor Browser).
function derivedTorPaths(candidate) {
  const base = path.basename(candidate).toLowerCase();
  const dir = path.dirname(candidate);
  if (base === 'firefox.exe' && path.basename(dir).toLowerCase() === 'browser') {
    const torDir = path.join(dir, 'TorBrowser', 'Tor');
    return [path.join(torDir, 'tor.exe'), path.join(torDir, 'firefox.exe')];
  }
  return [];
}

function torCandidates(settings = {}) {
  const home = os.homedir();
  const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const win = process.platform === 'win32';
  const explicit = [
    typeof settings.torPath === 'string' ? settings.torPath.trim() : '',
    process.env.RESENHA_TOR_EXE || '',
    path.join(path.resolve(__dirname, '..'), 'runtime', 'tools', 'tor', win ? 'firefox.exe' : 'tor'),
    path.join(path.resolve(__dirname, '..'), 'runtime', 'tools', 'tor', win ? 'tor.exe' : 'tor')
  ].filter(Boolean);
  const candidates = [];
  for (const item of explicit) {
    candidates.push(...derivedTorPaths(item));
    candidates.push(item);
  }
  if (win) {
    const roots = [
      path.join(local, 'Tor Browser'),
      path.join(home, 'Desktop', 'Tor Browser'),
      path.join(home, 'Downloads', 'Tor Browser'),
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Tor Browser'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Tor Browser')
    ];
    for (const root of roots) {
      candidates.push(path.join(root, 'Browser', 'TorBrowser', 'Tor', 'tor.exe'));
      candidates.push(path.join(root, 'Browser', 'TorBrowser', 'Tor', 'firefox.exe'));
      candidates.push(path.join(root, 'Browser', 'firefox.exe'));
    }
  } else {
    candidates.push('/usr/bin/tor', '/usr/local/bin/tor');
  }
  return [...new Set(candidates.filter(Boolean))];
}

function findTorExe(settings = {}) {
  return torCandidates(settings).find(candidate => {
    try { return fs.existsSync(candidate) && fs.statSync(candidate).isFile(); } catch { return false; }
  }) || '';
}

function runFile(file, args, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 256000 }, (error, stdout, stderr) => {
      if (error) return reject(Error(String(stderr || stdout || error.message).trim()));
      resolve(String(stdout || '').trim());
    });
  });
}

async function defaultVerifyIp({ socksPort = 9050, request = null } = {}) {
  // curl.exe vem com o Windows 10+ e fala SOCKS5; o fetch do Node nao tem SOCKS nativo.
  const out = await runFile('curl.exe', [
    '-sS', '--max-time', '20', '--socks5-hostname', '127.0.0.1:' + socksPort, TOR_CHECK_URL
  ], 30000);
  let parsed = null;
  try { parsed = JSON.parse(out); } catch {}
  if (!parsed || typeof parsed.IP !== 'string' || !parsed.IP) throw Error('O Tor nao confirmou o IP de saida.');
  if (parsed.IsTor !== true) throw Error('A sonda saiu, mas a conexao nao esta passando pelo Tor (IsTor=false).');
  return parsed.IP;
}

function controlExchange(port, password, lines, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1');
    let buffer = '';
    let settled = false;
    const done = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.end(); } catch {}
      resolve(value);
    };
    const fail = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(error);
    };
    const timer = setTimeout(() => fail(Error('Tempo limite no ControlPort do Tor.')), timeoutMs);
    // Cada comando termina numa linha "250 OK" (GETINFO e multilinha "250-...\r\n250 OK");
    // o QUIT responde "250 closing connection". Resolve por contagem, nao por um padrao so.
    const needed = 1 + lines.length;
    const okCount = () => (buffer.match(/^250 OK\r?$/gm) || []).length;
    socket.once('error', error => { if (okCount() >= needed) done(buffer); else fail(error); });
    socket.once('connect', () => {
      socket.write('AUTHENTICATE "' + String(password || '').replace(/["\\]/g, '') + '"\r\n');
      let authed = false;
      socket.on('data', chunk => {
        buffer += chunk.toString('utf8');
        if (!authed && /^250 OK\r?$/m.test(buffer)) {
          authed = true;
          for (const line of lines) socket.write(line + '\r\n');
          socket.write('QUIT\r\n');
        }
        if (/^515 /m.test(buffer)) return fail(Error('AUTENTICATE recusado pelo ControlPort (515).'));
        if (okCount() >= needed || /closing connection/i.test(buffer)) done(buffer);
      });
      socket.once('close', () => { if (authed && okCount() >= 1) done(buffer); });
    });
  });
}

function validSavedPassword(value) {
  return typeof value === 'string' && /^[A-Za-z0-9._-]{8,128}$/.test(value) ? value : '';
}

function createTorController({
  profile = defaultProfile(),
  settings = null,
  spawnFn = spawn,
  verifyIp = null,
  controlFn = null,
  hashPasswordFn = null,
  findExe = null,
  sleep = delay,
  now = Date.now,
  socksPort = 9050,
  controlPort = 9051,
  httpPort = DEFAULT_HTTP_PORT,
  password = ''
} = {}) {
  const stateFile = path.join(profile, 'tor-state.json');
  const dataDir = path.join(profile, 'tor-data');
  const logFile = path.join(profile, 'tor.log');
  let child = null;
  let childExe = '';
  let childFailed = false;
  let adopted = false;
  let hashedPassword = '';
  let pending = null;
  let lastIp = '';
  let controlPassword = '';

  function currentSettings() {
    try {
      const value = typeof settings === 'function' ? settings() : settings;
      return value && typeof value === 'object' ? value : {};
    } catch { return {}; }
  }

  function loadState() {
    try {
      const raw = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      return {
        lastAddress: typeof raw?.lastAddress === 'string' ? raw.lastAddress : '',
        password: validSavedPassword(raw?.password)
      };
    } catch { return { lastAddress: '', password: '' }; }
  }

  const saved = loadState();
  lastIp = saved.lastAddress;
  // A senha de controle fica no estado para que um Tor orfao de uma execucao anterior (ou o
  // Tor que o proprio usuario subiu pela mesma pasta de dados) possa ser adotado no restart.
  controlPassword = validSavedPassword(password) || saved.password || '';
  const hadStoredPassword = !!(validSavedPassword(password) || saved.password);
  if (!controlPassword) controlPassword = crypto.randomBytes(12).toString('hex');

  function saveState() {
    try {
      fs.mkdirSync(profile, { recursive: true });
      const tmp = stateFile + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ lastAddress: lastIp, password: controlPassword, updatedAt: new Date(now()).toISOString() }, null, 2));
      fs.renameSync(tmp, stateFile);
    } catch {}
  }

  function exe() {
    return (typeof findExe === 'function' ? findExe(currentSettings()) : null) || findTorExe(currentSettings());
  }

  function running() {
    return adopted || !!(child && child.exitCode === null && !child.killed && !childFailed);
  }

  function verify() {
    return verifyIp ? verifyIp({ socksPort }) : defaultVerifyIp({ socksPort });
  }

  function control(lines, timeoutMs = 10000) {
    if (controlFn) return controlFn(lines);
    return controlExchange(controlPort, controlPassword, lines, timeoutMs);
  }

  function bootstrapDone(out) {
    const phase = String(out || '');
    return /PROGRESS=100/.test(phase) || /status\/bootstrap-phase=.*100%/.test(phase);
  }

  function readLogTail(lines = 6) {
    try {
      const text = fs.readFileSync(logFile, 'utf8');
      const rows = text.split(/\r?\n/).map(row => row.trim()).filter(Boolean);
      return rows.slice(-lines).join(' | ');
    } catch { return ''; }
  }

  // Tenta falar com um Tor que ja esteja rodando nas portas configuradas (ControlPort) usando
  // a senha persistida. Retorna 'ready' (bootstrap 100%), 'booting' (aceitou a senha, ainda
  // iniciando), 'auth' (respondeu 515: existe Tor com outra senha) ou '' (ninguem escutando).
  async function probeExternal() {
    if (!hadStoredPassword) return '';
    try {
      const out = await control(['GETINFO status/bootstrap-phase'], CONTROL_PROBE_MS);
      return bootstrapDone(out) ? 'ready' : 'booting';
    } catch (error) {
      if (/515|AUTENTICATE recusado/i.test(String(error?.message || ''))) return 'auth';
      return '';
    }
  }

  async function ensurePassword(torExe) {
    if (hashedPassword) return hashedPassword;
    let out = '';
    try {
      out = hashPasswordFn ? await hashPasswordFn(controlPassword) : await runFile(torExe, ['--hash-password', controlPassword], 15000);
    } catch (error) {
      throw Error('O executavel do Tor (' + torExe + ') nao gerou o hash da senha de controle: ' + (error?.message || String(error)) + '. Aponte para o tor.exe do Tor Browser (Browser\\TorBrowser\\Tor\\tor.exe).');
    }
    const line = String(out || '').split(/\r?\n/).map(s => s.trim()).find(s => s.startsWith('16:'));
    if (!line) throw Error('O executavel do Tor (' + torExe + ') nao gerou o hash da senha de controle. Aponte para o tor.exe do Tor Browser.');
    hashedPassword = line;
    return hashedPassword;
  }

  async function start() {
    if (running()) return childExe || exe();
    const torExe = exe();
    if (!torExe) {
      throw Error('Tor nao encontrado neste PC. Baixe o Tor Browser (botao nesta janela) ou indique o tor.exe (ou o firefox.exe do Tor Browser) nas Configuracoes de rede.');
    }
    const external = await probeExternal();
    if (external === 'auth') {
      throw Error('Ja existe um Tor rodando em 127.0.0.1:' + controlPort + ' com outra senha de controle. Feche o outro Tor (ou clique em Internet normal) e tente de novo.');
    }
    if (external === 'ready' || external === 'booting') {
      // Tor externo (orfao de uma execucao anterior ou iniciado pelo usuario): adota sem
      // spawnar nem matar, so espera o bootstrap se ainda estiver iniciando.
      adopted = true;
      childExe = torExe;
      const deadline = now() + BOOTSTRAP_WAIT_MS;
      let lastError = null;
      while (now() < deadline) {
        try {
          const out = await control(['GETINFO status/bootstrap-phase']);
          if (bootstrapDone(out)) return torExe;
        } catch (error) { lastError = error; }
        await sleep(1500);
      }
      adopted = false;
      throw Error('O Tor que ja estava rodando nao concluiu o bootstrap em 90 s' + (lastError ? ': ' + lastError.message : '') + '. Veja tor.log no perfil do Resenha Code.');
    }
    const hash = await ensurePassword(torExe);
    fs.mkdirSync(dataDir, { recursive: true });
    saveState();
    childExe = torExe;
    childFailed = false;
    child = spawnFn(torExe, [
      '--DataDirectory', dataDir,
      '--SocksPort', '127.0.0.1:' + socksPort,
      '--HTTPTunnelPort', '127.0.0.1:' + httpPort,
      '--ControlPort', '127.0.0.1:' + controlPort,
      '--HashedControlPassword', hash,
      '--CookieAuthentication', '0',
      // O caminho do perfil tem espacos ("ai.resenha.desktop" nao, mas o usuario pode mover
      // RESENHA_PROFILE_ROOT ou o AppData): aspas preservam o nome do arquivo no parser do Tor.
      '--Log', 'notice file "' + logFile + '"'
    ], { windowsHide: true, stdio: 'ignore' });
    child.once('error', () => { childFailed = true; });
    child.once('exit', () => { childFailed = true; });
    const deadline = now() + BOOTSTRAP_WAIT_MS;
    let lastError = null;
    while (now() < deadline) {
      if (!running()) {
        const tail = readLogTail();
        const portConflict = /address already in use|could not bind|is another tor process running|cannot listen/i.test(tail);
        if (portConflict) {
          throw Error('Ja existe outro Tor usando as portas ' + socksPort + '/' + httpPort + '/' + controlPort + '. Feche o outro Tor ou use o que ja esta rodando. Log do Tor: ' + tail);
        }
        throw Error('O tor.exe encerrou antes de bootstrapar. Veja tor.log no perfil do Resenha Code.' + (tail ? ' Ultimas linhas: ' + tail : ''));
      }
      try {
        const out = await control(['GETINFO status/bootstrap-phase']);
        if (bootstrapDone(out)) return torExe;
      } catch (error) { lastError = error; }
      await sleep(1500);
    }
    throw Error('O Tor nao concluiu o bootstrap em 90 s' + (lastError ? ': ' + lastError.message : '') + '.');
  }

  async function status() {
    const torExe = exe();
    const active = running();
    return {
      Mode: 'tor',
      Method: 'tor',
      Connected: active,
      Busy: !!pending,
      Address: lastIp || '',
      Reason: '',
      TorFound: !!torExe,
      TorPath: torExe,
      External: adopted,
      SocksPort: socksPort,
      HttpPort: httpPort,
      Message: !torExe
        ? 'Tor nao encontrado neste PC. Baixe o Tor Browser para rotacionar o IP pela rede Tor.'
        : active
          ? (adopted
            ? 'Tor externo em execucao adotado (SOCKS 127.0.0.1:' + socksPort + ', HTTP 127.0.0.1:' + httpPort + ').'
            : 'Tor em execucao (SOCKS 127.0.0.1:' + socksPort + ', HTTP 127.0.0.1:' + httpPort + ').')
          : 'Tor encontrado, mas ainda nao iniciado. Use Rotacionar IP.'
    };
  }

  async function rotate() {
    if (pending) return pending;
    pending = (async () => {
      const started = now();
      let previous = lastIp || '';
      try {
        await start();
      } catch (error) {
        return {
          Mode: 'tor', Method: 'tor', Connected: false, Busy: false,
          Address: previous, PreviousAddress: previous, Changed: false,
          Reason: 'start-failed', Attempts: 0, Strategy: 'tor-newnym',
          Message: error?.message || String(error)
        };
      }
      if (!previous) {
        try { previous = await verify(); } catch {}
      }
      try {
        await control(['SIGNAL NEWNYM']);
      } catch (error) {
        return {
          Mode: 'tor', Method: 'tor', Connected: running(), Busy: false,
          Address: previous, PreviousAddress: previous, Changed: false,
          Reason: 'control-failed', Attempts: 0, Strategy: 'tor-newnym',
          Message: 'NEWNYM recusado pelo ControlPort: ' + (error?.message || String(error))
        };
      }
      // O Tor limita NEWNYM a um por ~10 s; a sonda tenta ate o IP de saida mudar.
      await sleep(6000);
      const deadline = now() + ROTATE_WAIT_MS;
      let observed = '';
      let attempts = 0;
      while (now() < deadline) {
        attempts++;
        try { observed = await verify(); } catch {}
        if (observed && observed !== previous) break;
        await sleep(ROTATE_POLL_MS);
      }
      if (!observed || observed === previous) {
        lastIp = observed || previous;
        saveState();
        return {
          Mode: 'tor', Method: 'tor', Connected: running(), Busy: false,
          Address: lastIp, PreviousAddress: previous, Changed: false,
          Reason: observed ? 'unchanged' : 'network', Attempts: attempts, Strategy: 'tor-newnym',
          Message: observed
            ? 'O circuito nao mudou o IP de saida (' + observed + '). Tente rotacionar de novo em alguns segundos.'
            : 'O Tor subiu, mas a sonda nao confirmou o IP de saida. Veja tor.log no perfil do Resenha Code.'
        };
      }
      lastIp = observed;
      saveState();
      return {
        Mode: 'tor', Method: 'tor', Connected: true, Busy: false,
        Address: observed, PreviousAddress: previous, Changed: true,
        Reason: 'ok', Attempts: attempts, Strategy: 'tor-newnym',
        Message: 'IP novo verificado pela rede Tor (' + observed + ') em ' + Math.round((now() - started) / 1000) + ' s'
      };
    })().finally(() => { pending = null; });
    return pending;
  }

  async function useSystem() {
    const previous = lastIp;
    if (adopted) {
      // Tor externo nao foi iniciado por este controller: desliga so o proxy do Resenha.
      adopted = false;
      childExe = '';
      return {
        Mode: 'system', Method: 'tor', Connected: false, Busy: false,
        Address: '', PreviousAddress: previous, Changed: false,
        Reason: 'ok', Attempts: 0,
        Message: 'Proxy Tor desativado. O Tor que ja estava rodando no PC foi mantido.'
      };
    }
    if (running() && child) {
      try { child.kill(); } catch {}
      const deadline = now() + 5000;
      while (now() < deadline && running()) await sleep(250);
      child = null;
    }
    return {
      Mode: 'system', Method: 'tor', Connected: false, Busy: false,
      Address: '', PreviousAddress: previous, Changed: false,
      Reason: 'ok', Attempts: 0,
      Message: 'Tor encerrado. Internet normal do computador (sem proxy Tor).'
    };
  }

  return {
    status, rotate, useSystem, start, running, findExe: exe,
    get external() { return adopted; },
    ports: { socks: socksPort, control: controlPort, http: httpPort }
  };
}

module.exports = {
  createTorController,
  findTorExe,
  torCandidates,
  defaultVerifyIp,
  controlExchange,
  TOR_CHECK_URL,
  DEFAULT_HTTP_PORT
};
