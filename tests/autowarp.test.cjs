'use strict';
// Identidade do daemon AutoWARP: PID reciclado pelo Windows em daemon.pid nao pode
// fazer a UI/CLI achar que o daemon esta ativo nem fazer o stop matar processo alheio.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'runtime', 'autowarp.mjs');

const FAKE_WARP_CLI = `'use strict';
const fs = require('node:fs');
const stateFile = process.env.FAKE_WARP_STATE;
const args = process.argv.slice(2).filter(a => a !== '--no-ansi');
const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
const cmd = args[0];
if (cmd === 'status') console.log(st.connected ? 'Status update: Connected\\nNetwork: healthy' : 'Status update: Disconnected');
else if (cmd === 'settings') console.log('Mode: WarpProxy on port ' + st.proxyPort);
else if (cmd === 'disconnect') { st.connected = false; fs.writeFileSync(stateFile, JSON.stringify(st)); }
else if (cmd === 'connect') {
  if (!st.connected) { st.connected = true; st.counter = (st.counter || 0) + 1; st.ip = '2.2.2.' + (2 + st.counter); fs.writeFileSync(stateFile, JSON.stringify(st)); }
}
`;

function tempState() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autowarp-test-'));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ discovery: 'listed', pollMs: 200, discoveryTtlMs: 500 }));
  return dir;
}

function envFor(dir) {
  return {
    ...process.env,
    AUTOWARP_STATE_DIR: dir,
    AUTOWARP_SERVICE_FILES: path.join(dir, 'service-inexistente.json'),
  };
}

function runCli(dir, args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { env: envFor(dir), encoding: 'utf8', timeout: 30000, windowsHide: true });
}

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

test('status e stop ignoram PID reciclado em daemon.pid', () => {
  const dir = tempState();
  try {
    // O proprio processo de teste esta vivo e nao e o AutoWARP: simula o PID reciclado.
    fs.writeFileSync(path.join(dir, 'daemon.pid'), String(process.pid));
    const status = runCli(dir, ['status']);
    assert.equal(status.status, 0, status.stderr);
    assert.match(status.stdout, /AutoWARP: parado/);

    const stop = runCli(dir, ['stop']);
    assert.equal(stop.status, 0, stop.stderr);
    assert.match(stop.stdout, /não é o AutoWARP/);
    assert.equal(fs.existsSync(path.join(dir, 'daemon.pid')), false, 'daemon.pid antigo deve ser removido');
    assert.equal(alive(process.pid), true, 'o stop nao pode matar o processo dono do PID reciclado');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('daemon sobe, grava heartbeat e stop encerra e limpa os arquivos', async () => {
  const dir = tempState();
  let child;
  try {
    child = spawn(process.execPath, [SCRIPT, '__daemon'], { env: envFor(dir), stdio: 'ignore', windowsHide: true });
    const pidFile = path.join(dir, 'daemon.pid');
    const heartbeatFile = path.join(dir, 'heartbeat.json');
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (fs.existsSync(pidFile) && fs.existsSync(heartbeatFile) && fs.readFileSync(pidFile, 'utf8').trim() === String(child.pid)) break;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    assert.equal(fs.readFileSync(pidFile, 'utf8').trim(), String(child.pid));
    const hb = JSON.parse(fs.readFileSync(heartbeatFile, 'utf8'));
    assert.equal(hb.pid, child.pid);
    assert.ok(Date.now() - hb.at < 15000);

    const status = runCli(dir, ['status']);
    assert.match(status.stdout, /AutoWARP: ATIVO/);

    const stop = runCli(dir, ['stop']);
    assert.equal(stop.status, 0, stop.stderr);
    assert.match(stop.stdout, /AutoWARP desligado/);
    const gone = Date.now() + 5000;
    while (Date.now() < gone && alive(child.pid)) await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(alive(child.pid), false);
    assert.equal(fs.existsSync(pidFile), false);
    assert.equal(fs.existsSync(heartbeatFile), false);
  } finally {
    if (child && alive(child.pid)) { try { child.kill(); } catch {} }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('detecta limite, rotaciona o WARP e envia a continuacao na sessao', async () => {
  const dir = tempState();
  const sessionId = 'ses_test_autowarp_1';
  const started = Date.now();
  const messages = [
    { id: 'msg_err', type: 'assistant', time: { created: started }, error: { type: 'provider.free-limit', message: 'Free usage limit reached. Connect a provider or subscribe.' } }
  ];
  const prompts = [];
  let updated = started;
  const readBody = req => new Promise(resolve => { let raw = ''; req.on('data', c => { raw += c; }); req.on('end', () => { try { resolve(JSON.parse(raw || '{}')); } catch { resolve({}); } }); });
  const json = (res, status, value) => { const body = JSON.stringify(value); res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }); res.end(body); };

  const api = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.headers.authorization !== 'Basic ' + Buffer.from('opencode:segredo').toString('base64')) return json(res, 401, { error: 'auth' });
    if (req.method === 'GET' && url.pathname === '/api/info') return json(res, 200, { version: '2.5.2', paths: { data: dir } });
    if (req.method === 'GET' && url.pathname === '/api/session') return json(res, 200, { data: [{ id: sessionId, title: 'Sessao Teste', time: { created: started, updated } }] });
    if (req.method === 'GET' && url.pathname === '/api/session/' + sessionId) return json(res, 200, { time: { created: started, updated, busy: 0, idle: updated } });
    if (req.method === 'GET' && url.pathname === '/api/session/' + sessionId + '/message') {
      return json(res, 200, { data: [...messages].sort((a, b) => b.time.created - a.time.created).slice(0, 8) });
    }
    if (req.method === 'POST' && url.pathname === '/api/session/' + sessionId + '/prompt') {
      const body = await readBody(req);
      prompts.push(body);
      const at = Math.max(Date.now(), started + 50 + prompts.length);
      updated = at;
      messages.push({ id: 'msg_user_' + prompts.length, type: 'user', time: { created: at }, content: [{ type: 'text', text: String(body.text || '') }] });
      messages.push({ id: 'msg_ok_' + prompts.length, type: 'assistant', time: { created: at + 1, completed: at + 2 }, content: [{ type: 'text', text: 'ok' }] });
      messages.push({ id: 'msg_idle_' + prompts.length, type: 'idle', time: { created: at + 3 }, outcome: 'succeeded' });
      return json(res, 200, { data: { id: 'msg_user_' + prompts.length } });
    }
    return json(res, 404, { error: 'not found' });
  });
  await new Promise(resolve => api.listen(0, '127.0.0.1', resolve));
  const apiPort = api.address().port;

  const stateFile = path.join(dir, 'fake-warp-state.json');
  fs.writeFileSync(stateFile, JSON.stringify({ connected: true, ip: '2.2.2.2', counter: 0, proxyPort: 0 }));
  const currentIp = () => JSON.parse(fs.readFileSync(stateFile, 'utf8')).ip;

  // Proxy local: aceita CONNECT e responde a sonda de IP com o IP "do WARP".
  const proxy = net.createServer(socket => {
    socket.on('error', () => {});
    socket.once('data', () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      socket.once('data', () => {
        const body = 'ip=' + currentIp() + '\nwarp=on\n';
        socket.end('HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: ' + Buffer.byteLength(body) + '\r\nConnection: close\r\n\r\n' + body);
      });
    });
  });
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  const proxyPort = proxy.address().port;
  const st0 = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  st0.proxyPort = proxyPort;
  fs.writeFileSync(stateFile, JSON.stringify(st0));

  // Sonda direta: fora do WARP, para o daemon ir pelo proxy do WARP.
  const trace = http.createServer((req, res) => {
    const body = 'ip=10.0.0.1\nwarp=off\n';
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
  });
  await new Promise(resolve => trace.listen(0, '127.0.0.1', resolve));
  const tracePort = trace.address().port;

  const fakeCli = path.join(dir, 'fake-warp-cli.cjs');
  fs.writeFileSync(fakeCli, FAKE_WARP_CLI);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
    discovery: 'listed', pollMs: 150, discoveryTtlMs: 60000, recentMinutes: 60, startGraceMinutes: 15,
    ipProbeUrl: 'http://127.0.0.1:' + tracePort + '/cdn-cgi/trace',
    warpCli: process.execPath, warpArgs: [fakeCli],
    maxRotateAttempts: 3, rotateCooldownMs: 100, rotateFailWaitMs: 500,
  }));
  const serviceFile = path.join(dir, 'service.json');
  fs.writeFileSync(serviceFile, JSON.stringify({ url: 'http://127.0.0.1:' + apiPort, password: 'segredo' }));

  let child;
  try {
    child = spawn(process.execPath, [SCRIPT, '__daemon'], {
      env: {
        ...process.env,
        AUTOWARP_STATE_DIR: dir,
        AUTOWARP_SERVICE_FILES: serviceFile,
        RESENHA_PROFILE_ROOT: path.join(dir, 'profile'),
        FAKE_WARP_STATE: stateFile,
      },
      stdio: 'ignore', windowsHide: true,
    });
    const logFile = path.join(dir, 'autowarp.log');
    const statePath = path.join(dir, 'state.json');
    const deadline = Date.now() + 30000;
    let st = null;
    while (Date.now() < deadline) {
      try { st = JSON.parse(fs.readFileSync(statePath, 'utf8')); } catch {}
      if (st && (st.stats?.continuations || 0) >= 1) break;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    const logText = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
    assert.ok(st, 'state.json deve existir');
    assert.equal(st.stats.detected, 1, logText);
    assert.equal(st.stats.rotations, 1, logText);
    assert.equal(st.stats.continuations, 1, logText);
    assert.match(logText, /WARP reconectado com IP novo 2\.2\.2\.3/);
    assert.match(logText, /continuação enviada com o IP 2\.2\.2\.3/);
    assert.equal(prompts.length, 1);
    assert.match(prompts[0].text, /Continue de onde/);
    assert.equal(currentIp(), '2.2.2.3');

    const stop = runCli(dir, ['stop']);
    assert.equal(stop.status, 0, stop.stderr);
    const gone = Date.now() + 5000;
    while (Date.now() < gone && alive(child.pid)) await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(alive(child.pid), false);
  } finally {
    if (child && alive(child.pid)) { try { child.kill(); } catch {} }
    await new Promise(resolve => api.close(resolve));
    await new Promise(resolve => proxy.close(resolve));
    await new Promise(resolve => trace.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
