// Deteccao automatica de VPN do sistema + rotacao pelo metodo da VPN detectada.
// - Cloudflare WARP: warp-cli existente (runtime/warp.cjs).
// - Mullvad: CLI oficial `mullvad reconnect`.
// - IVPN: CLI oficial `ivpn disconnect` + `ivpn connect`.
// - Proton VPN: sem CLI oficial de reconexao no Windows; encerra o app e abre de novo
//   (o servico reconecta o tunel, normalmente com outro IP de saida).
// - Outra VPN/tunel desconhecido: detecta e nomeia o adaptador, mas rotacionar exige
//   o comando proprio nas Configuracoes de rede (metodo manual do painel Rede).
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const warpLib = require('./warp.cjs');

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function runFile(file, args, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 512000 }, (error, stdout, stderr) => {
      if (error) return reject(Error(String(stderr || stdout || error.message).trim()));
      resolve(String(stdout || '').trim());
    });
  });
}

function findExe(name, extraCandidates = []) {
  const candidates = [];
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || '';
    candidates.push(path.join(process.env.ProgramFiles || 'C:\\Program Files', name));
    candidates.push(path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', name));
    if (local) {
      candidates.push(path.join(local, name));
      candidates.push(path.join(local, 'Programs', name));
    }
  } else {
    candidates.push('/usr/bin/' + path.basename(name), '/usr/local/bin/' + path.basename(name));
  }
  candidates.push(...extraCandidates);
  for (const candidate of candidates) {
    try { if (candidate && fs.existsSync(candidate)) return candidate; } catch {}
  }
  return '';
}

// Proton VPN Windows: instalador atual usa %LOCALAPPDATA%\Programs\ProtonVPN\ProtonVPN.exe;
// versoes antigas ficam em Program Files\Proton\VPN\ProtonVPN.exe ou ProtonVPN\ProtonVPN.exe.
function findProtonExe() {
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    local ? path.join(local, 'Programs', 'ProtonVPN', 'ProtonVPN.exe') : '',
    local ? path.join(local, 'Programs', 'Proton', 'VPN', 'ProtonVPN.exe') : '',
    findExe(path.join('Proton', 'VPN', 'ProtonVPN.exe')),
    findExe(path.join('ProtonVPN', 'ProtonVPN.exe')),
    findExe('ProtonVPN.exe')
  ];
  for (const candidate of candidates) {
    try { if (candidate && fs.existsSync(candidate)) return candidate; } catch {}
  }
  return '';
}

async function listAdapters(powershell = null) {
  if (process.platform !== 'win32') return [];
  const run = powershell || ((args) => runFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', args], 20000));
  try {
    const out = await run(`Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue | Select-Object Name,Status,InterfaceDescription | ConvertTo-Json -Compress`);
    const parsed = JSON.parse(out || '[]');
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return list
      .filter(a => a && a.Name)
      .map(a => ({ name: String(a.Name), status: String(a.Status || ''), description: String(a.InterfaceDescription || '') }));
  } catch { return []; }
}

async function listProcesses(tasklist = null) {
  if (process.platform !== 'win32') return [];
  const run = tasklist || (() => runFile('tasklist.exe', ['/FO', 'CSV', '/NH'], 20000));
  try {
    const out = await run();
    return out.split(/\r?\n/).map(line => {
      const m = line.match(/^"([^"]+)","(\d+)"/);
      return m ? { name: m[1], pid: Number(m[2]) } : null;
    }).filter(Boolean);
  } catch { return []; }
}

const KNOWN_PROCESSES = {
  'warp-svc.exe': 'warp', 'cloudflare warp.exe': 'warp',
  'protonvpn.exe': 'proton', 'protonvpnservice.exe': 'proton', 'protonvpn.client.exe': 'proton',
  'mullvad.exe': 'mullvad', 'mullvadvpn.exe': 'mullvad',
  'ivpn-service.exe': 'ivpn', 'ivpn.exe': 'ivpn', 'ivpn-client.exe': 'ivpn',
  'ksde.exe': 'kaspersky', 'ksdeui.exe': 'kaspersky', 'kldw.exe': 'kaspersky',
  'nordvpnservice.exe': 'nord', 'nordvpn.exe': 'nord',
  'surfsharkservice.exe': 'surfshark', 'expressvpnservice.exe': 'express',
  'windscribe.exe': 'windscribe', 'tunnelbear.exe': 'tunnelbear',
  'pia-service.exe': 'pia', 'privateinternetaccess.exe': 'pia',
  'tailscale.exe': 'tailscale', 'zerotier-one_x64.exe': 'zerotier'
};

const TUNNEL_RE = /(warp|cloudflare|proton|mullvad|ivpn|nord|surfshark|express|windscribe|tunnelbear|wireguard|tun|tap|tailscale|zerotier|hotspot|hide\.?me|cyberghost|private internet|pia|kaspersky)/i;
const KASPERSKY_RE = /(kaspersky|ksde|kldw|klvpn)/i;

// Kaspersky VPN 5.x instala em "Kaspersky Lab\Kaspersky VPN <versao>" com ksdeui.exe (UI)
// e ksde.exe (servico/conexao). Nao ha CLI documentada de reconexao: detecta e aponta o caminho.
function findKasperskyExe() {
  const roots = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Kaspersky Lab'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Kaspersky Lab')
  ];
  for (const root of roots) {
    let dirs = [];
    try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory() && /kaspersky vpn/i.test(e.name)).map(e => path.join(root, e.name)); } catch { continue; }
    for (const dir of dirs) {
      for (const name of ['ksdeui.exe', 'ksde.exe']) {
        const file = path.join(dir, name);
        try { if (fs.existsSync(file)) return file; } catch {}
      }
    }
  }
  return '';
}

function classify({ adapters, processes, which }) {
  const procNames = new Set(processes.map(p => p.name.toLowerCase()));
  const exeFor = key => {
    switch (key) {
      case 'mullvad': return which('mullvad.exe') || findExe(path.join('Mullvad VPN', 'mullvad.exe'));
      case 'ivpn': return which('ivpn.exe') || findExe(path.join('IVPN', 'ivpn', 'ivpn.exe'));
      case 'proton': return which('ProtonVPN.exe') || findProtonExe();
      case 'kaspersky': return findKasperskyExe();
      default: return '';
    }
  };
  const byProcess = {};
  for (const [name, key] of Object.entries(KNOWN_PROCESSES)) {
    if (procNames.has(name)) byProcess[key] = name;
  }
  const tunnelAdapters = adapters.filter(a => a.status === 'Up' && (TUNNEL_RE.test(a.name) || TUNNEL_RE.test(a.description)));
  const kasperskyAdapter = adapters.find(a => KASPERSKY_RE.test(a.name + ' ' + a.description)) || null;
  const activeKasperskyAdapter = tunnelAdapters.find(a => KASPERSKY_RE.test(a.name + ' ' + a.description)) || null;
  const candidates = [];
  if (byProcess.warp || tunnelAdapters.some(a => /warp|cloudflare/i.test(a.name + a.description))) {
    candidates.push({ id: 'warp', name: 'Cloudflare WARP', method: 'warp-cli', detail: 'warp-cli (reconecta e troca as chaves)' });
  }
  for (const key of ['mullvad', 'ivpn', 'proton']) {
    if (byProcess[key]) {
      const exePath = exeFor(key);
      candidates.push({
        id: key,
        name: { mullvad: 'Mullvad VPN', ivpn: 'IVPN', proton: 'Proton VPN' }[key],
        method: key === 'mullvad' ? 'mullvad reconnect' : key === 'ivpn' ? 'ivpn reconnect' : 'proton restart app',
        executable: exePath,
        detail: exePath || ('processo ' + byProcess[key] + ' em execucao')
      });
    }
  }
  // Kaspersky so conta como VPN ativa quando o adaptador dele esta Up; ksdeui.exe aberto
  // (janela do app) sem tunel nao e VPN conectada.
  if (activeKasperskyAdapter) {
    const exePath = exeFor('kaspersky');
    candidates.push({
      id: 'kaspersky', name: 'Kaspersky VPN', method: 'kaspersky manual',
      executable: exePath,
      detail: 'adaptador ' + activeKasperskyAdapter.name + ' (' + activeKasperskyAdapter.description + ')' + (exePath ? '; app em ' + exePath : '') + '; sem CLI de rotacao conhecida — rotacione no app Kaspersky ou use Comando proprio',
      connected: true
    });
  }
  for (const key of Object.keys(byProcess)) {
    if (['warp', 'mullvad', 'ivpn', 'proton', 'kaspersky'].includes(key)) continue;
    candidates.push({ id: key, name: key, method: 'unknown', detail: 'processo ' + byProcess[key] + ' em execucao; rotacao pelo comando proprio', connected: true });
  }
  for (const adapter of tunnelAdapters) {
    if (!candidates.some(c => c.method !== 'unknown' && (c.name.toLowerCase().includes(adapter.name.toLowerCase().split(' ')[0])))) {
      if (!candidates.length) candidates.push({ id: 'adapter', name: adapter.name, method: 'unknown', detail: 'adaptador ' + adapter.name + ' (' + adapter.description + ')', connected: true });
    }
  }
  return { adapters, processes, tunnelAdapters, kasperskyAdapter, candidates, detected: candidates[0] || null };
}

function createVpnController({
  warp = null,
  sleep = delay,
  now = Date.now,
  powershell = null,
  tasklist = null,
  exec = null,
  whichFn = null,
  findWarpExe = null
} = {}) {
  const warpController = warp || warpLib.createController();
  const warpFinder = findWarpExe || (() => { try { return warpLib.findWarpCli ? warpLib.findWarpCli() : ''; } catch { return ''; } });
  let pending = null;
  let lastIp = '';

  async function which(name) {
    if (whichFn) return whichFn(name);
    if (process.platform !== 'win32') return '';
    try {
      const out = await runFile('where.exe', [name], 10000);
      return out.split(/\r?\n/)[0].trim();
    } catch { return ''; }
  }

  async function runCli(file, args, timeoutMs = 60000) {
    if (exec) return exec(file, args, timeoutMs);
    return runFile(file, args, timeoutMs);
  }

  async function detect() {
    const [adapters, processes] = await Promise.all([listAdapters(powershell), listProcesses(tasklist)]);
    const info = classify({ adapters, processes, which: name => '' });
    // which() e assincrono; resolve executaveis dos candidatos conhecidos aqui.
    for (const candidate of info.candidates) {
      if (candidate.id === 'mullvad' && !candidate.executable) candidate.executable = await which('mullvad.exe');
      if (candidate.id === 'ivpn' && !candidate.executable) candidate.executable = await which('ivpn.exe');
      if (candidate.id === 'proton' && !candidate.executable) candidate.executable = await which('ProtonVPN.exe');
      if (candidate.id === 'mullvad' && !candidate.executable) candidate.executable = findExe(path.join('Mullvad VPN', 'mullvad.exe')) || findExe('mullvad.exe');
      if (candidate.id === 'ivpn' && !candidate.executable) candidate.executable = findExe(path.join('IVPN', 'ivpn', 'ivpn.exe')) || findExe(path.join('IVPN', 'ivpn.exe')) || findExe('ivpn.exe');
      if (candidate.id === 'proton' && !candidate.executable) candidate.executable = findProtonExe();
      if (candidate.executable) candidate.detail = candidate.executable;
    }
    if (!info.detected && warpFinder()) {
      info.candidates.push({ id: 'warp', name: 'Cloudflare WARP', method: 'warp-cli', detail: 'warp-cli instalado', connected: false });
      info.detected = info.candidates[0];
    }
    return info;
  }

  async function status() {
    const info = await detect();
    const warpState = await warpController.status().catch(() => null);
    const detected = info.detected || null;
    const connected = detected
      ? (detected.id === 'warp' ? !!(warpState && warpState.Connected) : detected.connected !== false)
      : !!(warpState && warpState.Connected);
    if (warpState?.Address) lastIp = warpState.Address;
    const manualOnly = detected && (detected.method === 'kaspersky manual' || detected.method === 'unknown');
    return {
      Mode: 'auto', Method: detected?.id === 'warp' ? 'warp' : (detected?.id || 'auto'),
      Connected: connected, Busy: !!pending,
      Address: lastIp || warpState?.Address || '',
      Reason: '',
      Detected: detected ? detected.name : '',
      DetectedMethod: detected?.method || '',
      DetectedDetail: detected?.detail || '',
      Candidates: info.candidates.map(c => ({ id: c.id, name: c.name, method: c.method })),
      Message: detected
        ? (manualOnly
          ? 'VPN detectada: ' + detected.name + '. Rotacao automatica indisponivel para ela; rotacione no app da VPN ou use o metodo Comando proprio.'
          : 'VPN detectada: ' + detected.name + ' (' + detected.method + '). Rotacionar IP usa esse metodo.')
        : info.kasperskyAdapter
          ? 'Kaspersky VPN encontrado, mas desconectado (' + info.kasperskyAdapter.status + '). Conecte no app para detectar; ou use Tor, WARP ou Comando proprio.'
          : 'Nenhuma VPN detectada no sistema. Instale o WARP ou uma VPN conhecida (Mullvad, IVPN, Proton, Kaspersky) — ou use o metodo manual.'
    };
  }

  async function rotateCandidate(candidate) {
    if (candidate.method === 'warp-cli') return warpController.rotate();
    if (candidate.method === 'mullvad reconnect') {
      const exePath = candidate.executable || await which('mullvad.exe');
      if (!exePath) throw Error('CLI do Mullvad (mullvad.exe) nao encontrado no PATH.');
      await runCli(exePath, ['reconnect'], 90000);
    } else if (candidate.method === 'ivpn reconnect') {
      const exePath = candidate.executable || await which('ivpn.exe');
      if (!exePath) throw Error('CLI do IVPN (ivpn.exe) nao encontrado no PATH.');
      try { await runCli(exePath, ['disconnect'], 60000); } catch {}
      await sleep(1500);
      await runCli(exePath, ['connect'], 90000);
    } else if (candidate.method === 'proton restart app') {
      const exePath = candidate.executable || await which('ProtonVPN.exe') || findProtonExe();
      if (!exePath) throw Error('App do Proton VPN (ProtonVPN.exe) nao encontrado neste PC para reabrir depois do reinicio.');
      // O cliente novo do Proton usa ProtonVPN.Client.exe como processo da interface; encerra os dois.
      try { await runCli('taskkill.exe', ['/IM', 'ProtonVPN.exe', '/F'], 30000); } catch {}
      try { await runCli('taskkill.exe', ['/IM', 'ProtonVPN.Client.exe', '/F'], 30000); } catch {}
      await sleep(2000);
      const { spawn } = require('node:child_process');
      spawn(exePath, [], { detached: true, windowsHide: false, stdio: 'ignore' }).unref();
      await sleep(8000);
    } else if (candidate.method === 'kaspersky manual') {
      throw Error('VPN Kaspersky detectada, mas o aplicativo nao expoe CLI de rotacao. Desconecte e conecte no Kaspersky VPN (ou use o metodo Comando proprio).');
    } else {
      throw Error('VPN detectada (' + candidate.name + ') nao tem metodo de rotacao automatico. Use o metodo manual com o comando da sua VPN.');
    }
    const previous = lastIp;
    let observed = '';
    try { observed = await warpController.publicIp(); } catch {}
    if (observed && observed !== previous) lastIp = observed;
    return {
      Mode: 'auto', Method: candidate.id, Connected: true, Busy: false,
      Address: lastIp || observed, PreviousAddress: previous,
      Changed: !!observed && observed !== previous,
      Reason: observed && observed !== previous ? 'ok' : (observed ? 'unchanged' : 'network'),
      Attempts: 1, Strategy: candidate.method,
      Message: 'Rotacao disparada pela VPN detectada (' + candidate.name + ', ' + candidate.method + ')' +
        (observed ? '; IP atual ' + observed : '') + '.'
    };
  }

  function rotate() {
    if (pending) return pending;
    pending = (async () => {
      const info = await detect();
      const candidate = info.detected;
      if (!candidate) {
        return {
          Mode: 'auto', Method: 'auto', Connected: false, Busy: false,
          Address: lastIp, PreviousAddress: lastIp, Changed: false,
          Reason: 'no-vpn', Attempts: 0,
          Message: 'Nenhuma VPN conhecida detectada (adaptadores/processos). Abra sua VPN e tente de novo, use o WARP ou o comando proprio.'
        };
      }
      try {
        return await rotateCandidate(candidate);
      } catch (error) {
        return {
          Mode: 'auto', Method: candidate.id, Connected: false, Busy: false,
          Address: lastIp, PreviousAddress: lastIp, Changed: false,
          Reason: 'command-failed', Attempts: 1, Strategy: candidate.method,
          Message: 'A rotacao pela VPN detectada (' + candidate.name + ') falhou: ' + (error?.message || String(error))
        };
      }
    })().finally(() => { pending = null; });
    return pending;
  }

  async function useSystem() {
    // Internet normal no modo auto = delega ao metodo detectado quando ele tem CLI de parada.
    const info = await detect();
    const candidate = info.detected;
    if (candidate?.method === 'warp-cli') return warpController.useSystem();
    let acted = false;
    if (candidate?.method === 'mullvad reconnect' && candidate.executable) {
      try { await runCli(candidate.executable, ['disconnect'], 60000); acted = true; } catch {}
    } else if (candidate?.method === 'ivpn reconnect' && candidate.executable) {
      try { await runCli(candidate.executable, ['disconnect'], 60000); acted = true; } catch {}
    }
    return {
      Mode: 'system', Method: 'auto', Connected: false, Busy: false,
      Address: '', PreviousAddress: lastIp, Changed: false, Reason: 'ok', Attempts: 0,
      Message: candidate
        ? (acted
          ? 'Desconexao solicitada a VPN detectada (' + candidate.name + ').'
          : 'Desconecte a VPN no proprio app (' + candidate.name + ') — o Resenha nao tem comando de parada para ela.')
        : 'Internet normal do computador (nenhuma VPN detectada).'
    };
  }

  return { status, rotate, useSystem, detect };
}

module.exports = {
  createVpnController,
  detectVpn: () => createVpnController().detect(),
  listAdapters,
  listProcesses,
  classify,
  findExe,
  findProtonExe,
  findKasperskyExe,
  KNOWN_PROCESSES,
  TUNNEL_RE
};
