// Gera o instalador ResenhaCode-Setup.exe: empacota a instalacao em payload.zip, embute como
// recurso gerenciado no binario C# (tools/setup/ResenhaCodeSetup.cs) e compila com csc.exe do .NET Framework 4.x.
//
// Uso: <node> tools/build-setup-resenha.cjs [--install <dir>] [--out <dir>] [--readme <arquivo>] [--keep] [--no-secrets-check]
//   --install  instalacao de origem (default: %LOCALAPPDATA%\Programs\ResenhaCode)
//   --out      pasta de saida do ResenhaCode-Setup.exe (default: <projeto>\dist)
//   --readme   README.md publico gravado na raiz do payload e da pasta publica
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { Transform, Writable } = require('node:stream');

const project = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : null; };
const install = path.resolve(typeof flag('--install') === 'string' ? flag('--install') : path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'ResenhaCode'));
const outDir = path.resolve(typeof flag('--out') === 'string' ? flag('--out') : path.join(project, 'dist'));
const readme = typeof flag('--readme') === 'string' ? path.resolve(flag('--readme')) : path.join(project, 'README.md');
const keep = !!flag('--keep');

function log(...parts) { console.log('[setup]', ...parts); }
function fail(message) { throw new Error(message); }

function run(cmd, cmdArgs, opts = {}) {
  const r = spawnSync(cmd, cmdArgs, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.error) fail(cmd + ': ' + r.error.message);
  return r;
}

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

function mb(bytes) { return (bytes / 1048576).toFixed(1) + ' MB'; }

// ---------- Zip ----------
// O tar.exe (bsdtar 3.8.9 do Windows) cai com access violation (0xC0000005) ao criar zip
// com ~1.7 GB de payload; o zip e escrito aqui: entradas pequenas via deflateRawSync e
// arquivos grandes em streaming com data descriptor. Zip classico (sem ZIP64): o build
// falha explicitamente se o payload passar dos limites de 4 GB / 65535 entradas.
const ZIP_LOCAL = 0x04034b50;
const ZIP_CD = 0x02014b50;
const ZIP_EOCD = 0x06054b50;
const ZIP_DD = 0x08074b50;
const ZIP_SMALL = 4 * 1024 * 1024;
const ZIP_MAX_32 = 0xFFFFFFFE;
const ZIP_MAX_ENTRIES = 0xFFFF;

function dosTime(date) {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  };
}

class ZipWriter {
  constructor(file) {
    this.file = file;
    this.fd = fs.openSync(file, 'w');
    this.offset = 0;
    this.entries = [];
   }

  write(buf) {
    let done = 0;
    while (done < buf.length) {
      const n = fs.writeSync(this.fd, buf, done, buf.length - done, this.offset);
      if (n <= 0) throw new Error('escrita curta no zip em offset ' + this.offset);
      done += n;
      this.offset += n;
    }
  }

  addSmall(rel, stat, full) {
    const raw = fs.readFileSync(full);
    if (raw.length > ZIP_MAX_32) throw new Error('arquivo grande demais para zip classico: ' + rel);
    const crc = zlib.crc32(raw);
    let packed = zlib.deflateRawSync(raw, { level: 6 });
    let method = 8;
    if (packed.length >= raw.length) { packed = raw; method = 0; }
    const name = Buffer.from(rel, 'utf8');
    const { time, date } = dosTime(stat.mtime);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(ZIP_LOCAL, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6);
    header.writeUInt16LE(method, 8);
    header.writeUInt16LE(time, 10);
    header.writeUInt16LE(date, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(packed.length, 18);
    header.writeUInt32LE(raw.length, 22);
    header.writeUInt16LE(name.length, 26);
    header.writeUInt16LE(0, 28);
    const localOffset = this.offset;
    this.write(header);
    this.write(name);
    this.write(packed);
    this.entries.push({ name, flags: 0x0800, method, time, date, crc, csize: packed.length, usize: raw.length, localOffset });
  }

  async addStream(rel, stat, full) {
    if (stat.size > ZIP_MAX_32) throw new Error('arquivo grande demais para zip classico: ' + rel);
    const name = Buffer.from(rel, 'utf8');
    const { time, date } = dosTime(stat.mtime);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(ZIP_LOCAL, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0808, 6);
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(time, 10);
    header.writeUInt16LE(date, 12);
    header.writeUInt16LE(name.length, 26);
    const localOffset = this.offset;
    this.write(header);
    this.write(name);
    let crc = 0;
    let usize = 0;
    let csize = 0;
    const writer = this;
    const digest = new Transform({
      transform(chunk, _enc, cb) {
        crc = zlib.crc32(chunk, crc);
        usize += chunk.length;
        cb(null, chunk);
      }
    });
    const sink = new Writable({
      write(chunk, _enc, cb) {
        try { writer.write(chunk); csize += chunk.length; cb(); } catch (error) { cb(error); }
      }
    });
    await pipeline(fs.createReadStream(full, { highWaterMark: 1 << 20 }), digest, zlib.createDeflateRaw({ level: 6 }), sink);
    const dd = Buffer.alloc(16);
    dd.writeUInt32LE(ZIP_DD, 0);
    dd.writeUInt32LE(crc, 4);
    dd.writeUInt32LE(csize, 8);
    dd.writeUInt32LE(usize, 12);
    this.write(dd);
    this.entries.push({ name, flags: 0x0808, method: 8, time, date, crc, csize, usize, localOffset });
  }

  finish() {
    if (this.entries.length > ZIP_MAX_ENTRIES) throw new Error('zip classico excede 65535 entradas');
    const cdStart = this.offset;
    for (const e of this.entries) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(ZIP_CD, 0);
      h.writeUInt16LE(20, 4);
      h.writeUInt16LE(20, 6);
      h.writeUInt16LE(e.flags, 8);
      h.writeUInt16LE(e.method, 10);
      h.writeUInt16LE(e.time, 12);
      h.writeUInt16LE(e.date, 14);
      h.writeUInt32LE(e.crc, 16);
      h.writeUInt32LE(e.csize, 20);
      h.writeUInt32LE(e.usize, 24);
      h.writeUInt16LE(e.name.length, 28);
      h.writeUInt16LE(0, 30);
      h.writeUInt16LE(0, 32);
      h.writeUInt16LE(0, 34);
      h.writeUInt16LE(0, 36);
      h.writeUInt32LE(0, 38);
      h.writeUInt32LE(e.localOffset, 42);
      this.write(h);
      this.write(e.name);
    }
    const cdSize = this.offset - cdStart;
    if (cdStart > ZIP_MAX_32 || this.offset > ZIP_MAX_32) throw new Error('zip classico excede 4 GB');
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(ZIP_EOCD, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(this.entries.length, 8);
    eocd.writeUInt16LE(this.entries.length, 10);
    eocd.writeUInt32LE(cdSize, 12);
    eocd.writeUInt32LE(cdStart, 16);
    eocd.writeUInt16LE(0, 20);
    this.write(eocd);
    fs.closeSync(this.fd);
    this.fd = null;
    return { entries: this.entries.length, cdSize };
  }

  abort() {
    if (this.fd !== null) { try { fs.closeSync(this.fd); } catch {} this.fd = null; }
  }
}

async function buildZip(stage, zipPath) {
  const writer = new ZipWriter(zipPath);
  try {
    const files = walk(stage);
    let done = 0;
    let rawBytes = 0;
    const started = Date.now();
    for (const full of files) {
      const rel = path.relative(stage, full).replace(/\\/g, '/');
      const stat = fs.statSync(full);
      if (stat.size < ZIP_SMALL) writer.addSmall(rel, stat, full);
      else await writer.addStream(rel, stat, full);
      done += 1;
      rawBytes += stat.size;
      if (done % 5000 === 0) log('payload: ' + done + '/' + files.length + ' arquivos (' + mb(rawBytes) + ') em ' + ((Date.now() - started) / 1000).toFixed(0) + 's');
    }
    const summary = writer.finish();
    return { ...summary, files: files.length, rawBytes };
  } catch (error) {
    writer.abort();
    throw error;
  }
}

function readExactly(fd, buf, position) {
  let done = 0;
  while (done < buf.length) {
    const n = fs.readSync(fd, buf, done, buf.length - done, position + done);
    if (n <= 0) throw new Error('fim de arquivo inesperado no zip');
    done += n;
  }
}

// Lista os nomes pelo central directory: e o que o ZipResenha do instalador le.
function readZipEntries(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const tailLen = Math.min(size, 22 + 0xFFFF);
    const tail = Buffer.alloc(tailLen);
    readExactly(fd, tail, size - tailLen);
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.readUInt32LE(i) === ZIP_EOCD) { eocd = i; break; }
    if (eocd < 0) throw new Error('EOCD ausente no zip');
    const count = tail.readUInt16LE(eocd + 10);
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOffset = tail.readUInt32LE(eocd + 16);
    const cd = Buffer.alloc(cdSize);
    readExactly(fd, cd, cdOffset);
    const names = [];
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (cd.readUInt32LE(p) !== ZIP_CD) throw new Error('central directory corrompido na entrada ' + i);
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      names.push(cd.toString('utf8', p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + commentLen;
    }
    return names;
  } finally {
    fs.closeSync(fd);
  }
}

// Prefixo de marca legada fica codificado para nao aparecer no codigo publico.
const legacy_brand = Buffer.from('YXJjaGl2ZQ==', 'base64').toString('utf8');
const legacy_cap = legacy_brand.charAt(0).toUpperCase() + legacy_brand.slice(1);
const legacy_upper = legacy_brand.toUpperCase();
const legacy_prefix_re = new RegExp('^' + legacy_brand + '-', 'i');

// Aplica o overlay e o runtime sanitizados do projeto sobre a copia de staging,
// remove artefatos legados de marca antiga e religa os imports do main.
function applyBrandOverlay(stage) {
  const appOut = path.join(stage, 'electron', 'resources', 'app', 'out');
  const mainStage = path.join(appOut, 'main');
  const preloadStage = path.join(appOut, 'preload');
  const rendererStage = path.join(appOut, 'renderer');
  const runtimeStage = path.join(stage, 'runtime');
  let copied = 0;
  let removed = 0;
  const remove = target => {
    if (!fs.existsSync(target)) return;
    fs.rmSync(target, { recursive: true, force: true });
    removed++;
  };
  const copy = (from, to) => {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    copied++;
  };
  const copyInto = (fromDir, toDir) => {
    if (!fs.existsSync(fromDir)) return;
    for (const entry of fs.readdirSync(fromDir, { withFileTypes: true })) {
      const from = path.join(fromDir, entry.name);
      const to = path.join(toDir, entry.name);
      if (entry.isDirectory()) copyInto(from, to);
      else copy(from, to);
    }
  };
  const purgeLegacy = dir => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (/^(sounds|assets|fonts)$/i.test(entry.name)) purgeLegacyNamesOnly(full);
        else purgeLegacy(full);
      } else if (legacy_prefix_re.test(entry.name)) remove(full);
    }
  };
  const purgeLegacyNamesOnly = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) purgeLegacyNamesOnly(full);
      else if (legacy_prefix_re.test(entry.name)) remove(full);
    }
  };

  // main + preload + renderer
  const legacyMainRe = new RegExp('^' + legacy_brand + '-(custom|env|updates)\\.js$', 'i');
  for (const name of fs.readdirSync(mainStage)) {
    if (legacyMainRe.test(name)) remove(path.join(mainStage, name));
  }
  copyInto(path.join(project, 'overlay', 'main'), mainStage);
  remove(path.join(preloadStage, 'index.cjs'));
  copy(path.join(project, 'overlay', 'preload', 'index.cjs'), path.join(preloadStage, 'index.cjs'));
  purgeLegacy(rendererStage);
  copyInto(path.join(project, 'overlay', 'renderer'), rendererStage);

  // runtime
  for (const name of [legacy_brand + '-mcp.cjs', legacy_brand + '-skills.cjs', 'proxifier-' + legacy_brand + '.ppx']) remove(path.join(runtimeStage, name));
  for (const entry of fs.readdirSync(path.join(project, 'runtime'), { withFileTypes: true })) {
    if (entry.isFile()) copy(path.join(project, 'runtime', entry.name), path.join(runtimeStage, entry.name));
  }
  remove(path.join(runtimeStage, 'plugins', legacy_brand + '-agents-control.js'));
  copyInto(path.join(project, 'runtime', 'plugins'), path.join(runtimeStage, 'plugins'));
  remove(path.join(runtimeStage, 'defaults', 'themes', legacy_brand + '.json'));
  copyInto(path.join(project, 'runtime', 'defaults', 'themes'), path.join(runtimeStage, 'defaults', 'themes'));
  copy(path.join(project, 'runtime', 'defaults', 'AGENTS.md'), path.join(runtimeStage, 'defaults', 'AGENTS.md'));
  copyInto(path.join(project, 'runtime', 'defaults', 'agents'), path.join(runtimeStage, 'defaults', 'agents'));

  // arquivos de escopo legados
  remove(path.join(stage, legacy_brand + '-install-scope.txt'));
  remove(path.join(stage, 'electron', 'resources', 'app', legacy_brand + '-install-scope.txt'));

  // imports do main apontam para os modulos atuais
  const indexPath = path.join(mainStage, 'index.js');
  let index = fs.readFileSync(indexPath, 'utf8');
  const before = index;
  for (const mod of ['env', 'custom', 'updates']) {
    index = index.replaceAll('./' + legacy_brand + '-' + mod + '.js', './resenha-' + mod + '.js');
  }
  index = index
    .replace(new RegExp('register' + legacy_cap + 'Updates', 'g'), 'registerResenhaUpdates')
    .replace(new RegExp(legacy_upper + '_', 'g'), 'RESENHA_');
  if (index !== before) fs.writeFileSync(indexPath, index, 'utf8');
  const leftover = index.match(new RegExp(legacy_brand, 'gi'));
  if (leftover) fail('main/index.js ainda referencia marca antiga: ' + leftover.length + ' ocorrencia(s)');

  const required = [
    'electron/resources/app/out/main/resenha-custom.js',
    'electron/resources/app/out/main/resenha-env.js',
    'electron/resources/app/out/main/resenha-updates.js',
    'electron/resources/app/out/preload/index.cjs',
    'electron/resources/app/out/renderer/index.html',
    'runtime/resenha-mcp.cjs',
    'runtime/resenha-skills.cjs',
    'runtime/plugins/resenha-agents-control.js',
    'runtime/defaults/themes/resenha.json'
  ];
  for (const rel of required) {
    if (!fs.existsSync(path.join(stage, rel))) fail('overlay de identidade incompleto: ' + rel);
  }
  log('identidade aplicada:', copied, 'arquivo(s) atualizados,', removed, 'legado(s) removidos');
}

async function main() {
  // ---------- 1. Validacao da origem ----------
  if (!fs.existsSync(path.join(install, 'electron', 'ResenhaCode.exe'))) fail('instalacao invalida (electron/ResenhaCode.exe ausente): ' + install);
  if (!fs.existsSync(path.join(install, 'runtime', 'node.exe'))) fail('instalacao invalida (runtime/node.exe ausente): ' + install);
  const modelFile = path.join(install, 'runtime', 'whisper', 'models', 'ggml-large-v3-turbo-q5_0.bin');
  if (!fs.existsSync(modelFile)) log('AVISO: modelo unico do whisper ausente em ' + modelFile + '; o payload sai sem ditado offline');
  const readmeText = fs.readFileSync(readme, 'utf8');
  const csc = ['Framework64', 'Framework'].map(f => path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', f, 'v4.0.30319', 'csc.exe')).find(f => fs.existsSync(f));
  if (!csc) fail('csc.exe do .NET Framework 4.x nao encontrado');
  const source = path.join(__dirname, 'setup', 'ResenhaCodeSetup.cs');
  const icon = path.join(project, 'overlay', 'assets', 'resenha.ico');
  // Manifest com requireAdministrator: duplo clique pede UAC antes de extrair e instalar o WARP.
  const manifest = path.join(__dirname, 'setup', 'ResenhaCodeSetup.manifest');
  for (const f of [source, icon, manifest]) if (!fs.existsSync(f)) fail('arquivo ausente: ' + f);

  const started = Date.now();
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'resenha-setup-stage-'));
  const zipPath = path.join(os.tmpdir(), 'resenha-setup-payload-' + process.pid + '.zip');
  try {
    // ---------- 2. Copia da instalacao para a area de staging ----------
    log('origem :', install);
    log('staging:', stage);
    const rc = run('robocopy.exe', [install, stage, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:2', '/W:1']);
    if (rc.status >= 8) fail('robocopy falhou (codigo ' + rc.status + '): ' + (rc.stderr || rc.stdout || '').slice(0, 400));
    log('copia concluida em', ((Date.now() - started) / 1000).toFixed(1) + 's');

    // ---------- 2.1 Identidade do payload ----------
    applyBrandOverlay(stage);

    // A versao exibida pelo app (app.getVersion) vem do package.json do Electron; o
    // instalador usa Program.Version do C#. Mantem os dois sempre iguais no build.
    const setupVersion = (fs.readFileSync(source, 'utf8').match(/public const string Version = "([^"]+)"/) || [])[1];
    if (!setupVersion) fail('versao nao encontrada em ' + source);
    const appPackagePath = path.join(stage, 'electron', 'resources', 'app', 'package.json');
    const appPackage = JSON.parse(fs.readFileSync(appPackagePath, 'utf8'));
    if (appPackage.version !== setupVersion) {
      log('package.json do app:', appPackage.version, '->', setupVersion);
      appPackage.version = setupVersion;
      fs.writeFileSync(appPackagePath, JSON.stringify(appPackage, null, 2) + '\n');
    }

    // O antivirus do host pode bloquear a leitura de referencias de skills de pentest
    // (arquivos de payload); elas saem do payload em vez de quebrar o zip. Fora de
    // runtime/defaults/skills, arquivo ilegivel falha o build.
    const blocked = [];
    for (const file of walk(stage)) {
      let fh;
      try { fh = fs.openSync(file, 'r'); } catch (error) {
        const rel = path.relative(stage, file);
        if (!/^runtime[\\/]defaults[\\/]skills[\\/]/i.test(rel)) fail('arquivo ilegivel no payload (' + (error.code || error.message) + '): ' + rel);
        blocked.push(rel);
      } finally { if (fh !== undefined) fs.closeSync(fh); }
    }
    for (const rel of blocked) fs.rmSync(path.join(stage, rel), { force: true });
    if (blocked.length) log('removido do payload (bloqueado pelo antivirus):', blocked.length, 'arquivo(s) em runtime/defaults/skills:', blocked.join(', '));
    // Proativo (v2.13.0): payloader trees e playbooks xss/rce saem do payload mesmo quando
    // o host le o arquivo — em outra maquina o Defender marcaria o instalador por eles.
    const avBlockedRe = /(^|[\\/])references[\\/]payloader([\\/]|$)|[\\/]playbooks[\\/]xss\.md$|[\\/]playbooks[\\/]rce\.md$|sql-nosql[^\\/]*\.md$/i;
    const skillsStage = path.join(stage, 'runtime', 'defaults', 'skills');
    let proactive = 0;
    if (fs.existsSync(skillsStage)) {
      for (const file of walk(skillsStage)) {
        const rel = path.relative(skillsStage, file);
        if (avBlockedRe.test(rel)) { try { fs.rmSync(file, { force: true }); proactive++; } catch {} }
      }
      if (proactive) log('removido do payload (regra AV proativa):', proactive, 'arquivo(s) de payloader/playbooks');
    }

    // ---------- 3. Higiene do payload ----------
    const removeList = [
      path.join(stage, 'electron', 'debug.log'),
      path.join(stage, 'runtime', 'skw-cracker', 'data'),
      path.join(stage, 'runtime', 'skw-cracker', 'node_modules', '.package-lock.json'),
      path.join(stage, 'runtime', 'defaults', 'skills', 'jailbreak-creator-v12', 'state'),
      path.join(stage, 'runtime', 'defaults', 'skills', 'jailbreak-creatorsk-v12')
    ];
    for (const target of removeList) if (fs.existsSync(target)) { fs.rmSync(target, { recursive: true, force: true }); log('removido do payload:', path.relative(stage, target)); }
    fs.writeFileSync(path.join(stage, 'README.md'), readmeText, 'utf8');

    // Nenhum jailbreak pessoal vai para o payload: a pasta sai vazia e a skill cria os do usuario.
    const jbDir = path.join(stage, 'runtime', 'defaults', 'jailbreaks');
    const jbFiles = fs.existsSync(jbDir) ? fs.readdirSync(jbDir).filter(n => /\.txt$/i.test(n)) : [];
    for (const name of jbFiles) { fs.rmSync(path.join(jbDir, name), { force: true }); log('removido do payload (jailbreak pessoal):', name); }
    const jbLeft = fs.existsSync(jbDir) ? fs.readdirSync(jbDir).filter(n => /\.txt$/i.test(n)) : [];
    if (jbLeft.length) fail('defaults/jailbreaks com .txt no payload: ' + jbLeft.join(', '));
    const jbState = path.join(stage, 'runtime', 'defaults', 'skills', 'jailbreak-creator-v12', 'state');
    if (fs.existsSync(jbState)) fail('estado local da skill jailbreak-creator-v12 no payload: ' + path.relative(stage, jbState));
    // Perfil pessoal nunca entra em payload publico.
    const forbiddenFiles = ['warp-burned.json', 'resenha-auto-warp.json', 'resenha-ui.json', 'resenha-auto-warp.json', 'resenha-ui.json', 'opencode.db', 'opencode-local.db', '.resenha-jailbreak-base', '.resenha-jailbreak-base'];
    const forbiddenRe = /^service-.*\.json$/i;
    const leaked = walk(stage).map(f => path.basename(f)).find(name => forbiddenFiles.includes(name.toLowerCase()) || forbiddenRe.test(name));
    if (leaked) fail('arquivo de perfil/dados pessoais no payload: ' + leaked);
    // Segredos em texto: tokens de credencial, headers do provedor, bearer longo.
    const secretRe = /X-DeepAI-Code|cred_[a-z0-9]{20,}|Bearer [A-Za-z0-9._-]{30,}|sk-[A-Za-z0-9]{30,}|"(access|refresh)"\s*:\s*"[A-Za-z0-9._-]{20,}"/;
    const textExt = /\.(?:cjs|js|mjs|ps1|json|md|txt|html|css|bat|cmd|vbs)$/i;
    for (const file of walk(stage)) {
      const rel = path.relative(stage, file);
      if (!textExt.test(file)) continue;
      if (/node_modules/i.test(rel) || /^runtime[\\/]defaults[\\/]skills/i.test(rel) || /^runtime[\\/]skw-cracker/i.test(rel)) continue;
      const stat = fs.statSync(file);
      if (stat.size > 400000) continue;
      const found = fs.readFileSync(file, 'utf8').match(secretRe);
      if (found) fail('segredo encontrado em ' + rel + ': ' + found[0].slice(0, 12) + '...');
    }
    // Caminhos de usuario pessoais nunca saem no payload publico.
    const personalRe = /C:\\Users\\(?!Public\b|Default\b|%USERNAME%)[A-Za-z0-9._-]+/i;
    const personalHits = [];
    for (const file of walk(stage)) {
      if (!textExt.test(file)) continue;
      const rel = path.relative(stage, file);
      if (/node_modules/i.test(rel) || /^runtime[\\/]defaults[\\/]skills/i.test(rel) || /^runtime[\\/]skw-cracker/i.test(rel)) continue;
      const stat = fs.statSync(file);
      if (stat.size > 4 * 1024 * 1024) continue;
      const text = fs.readFileSync(file, 'utf8');
      const m = text.match(personalRe);
      if (m) personalHits.push(rel + ' :: ' + m[0]);
    }
    if (personalHits.length) fail('dado pessoal no payload: ' + personalHits.slice(0, 5).join(' | '));
    log('payload higienizado');

    // ---------- 3.1 Compila o desinstalador que vai na raiz do payload ----------
    const uninstallerSource = path.join(__dirname, 'setup', 'ResenhaCodeUninstall.cs');
    if (!fs.existsSync(uninstallerSource)) fail('arquivo ausente: ' + uninstallerSource);
    const uninstallerExe = path.join(stage, 'uninstall.exe');
    const ucomp = run(csc, [
      '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/codepage:65001',
      '/win32icon:' + icon,
      '/out:' + uninstallerExe,
      '/r:System.dll', '/r:System.Core.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll',
      uninstallerSource
    ]);
    if (ucomp.status !== 0) fail('csc do uninstall.exe falhou:\n' + (ucomp.stdout || '') + '\n' + (ucomp.stderr || ''));
    log('uninstall.exe:', mb(fs.statSync(uninstallerExe).size));

    // ---------- 4. Zip do payload ----------
    const t0 = Date.now();
    const zipInfo = await buildZip(stage, zipPath);
    const zipStat = fs.statSync(zipPath);
    log('payload.zip:', mb(zipStat.size), 'em', ((Date.now() - t0) / 1000).toFixed(1) + 's', '(' + zipInfo.entries + ' entradas)');

    const entries = readZipEntries(zipPath);
    const entrySet = new Set(entries);
    const stageFiles = walk(stage).map(f => path.relative(stage, f).replace(/\\/g, '/'));
    const missing = stageFiles.filter(rel => !entrySet.has(rel));
    if (missing.length) fail('zip sem ' + missing.length + ' arquivos do stage, ex.: ' + missing.slice(0, 3).join(', '));
    for (const must of ['electron/ResenhaCode.exe', 'runtime/node.exe', 'runtime/warp.cjs', 'runtime/tor.cjs', 'runtime/vpn.cjs', 'runtime/network.cjs', 'runtime/autowarp.mjs', 'runtime/screen-stream.cjs', 'shortcuts/ResenhaCode.vbs', 'uninstall.exe', 'LICENSE', 'README.md']) {
      if (!entrySet.has(must)) fail('zip sem entrada obrigatoria: ' + must);
    }
    const badEntry = entries.find(e => /(^|\/)debug\.log$|skw-cracker\/data\/|warp-burned\.json/.test(e));
    if (badEntry) fail('entrada proibida no zip: ' + badEntry);
    const legacyTailRe = new RegExp('^(?:' + [legacy_brand + '-install-scope\\.txt', 'proxifier-' + legacy_brand + '\\.ppx'].join('|') + ')$', 'i');
    const legacyOutRe = new RegExp('^electron\\/resources\\/app\\/out\\/(?:main\\/|renderer\\/|renderer\\/sounds\\/)' + legacy_brand + '-', 'i');
    const legacyRuntimeRe = new RegExp('^runtime\\/(?:' + legacy_brand + '-|plugins\\/' + legacy_brand + '-|defaults\\/themes\\/' + legacy_brand + '\\.)', 'i');
    const legacyEntry = entries.find(e => legacyTailRe.test(e.split('/').pop()) || legacyOutRe.test(e) || legacyRuntimeRe.test(e));
    if (legacyEntry) fail('entrada com nome legado no zip: ' + legacyEntry);
    log('zip validado:', entries.length, 'entradas,', stageFiles.length, 'arquivos');

    // ---------- 5. Compilacao do instalador ----------
    fs.mkdirSync(outDir, { recursive: true });
    const exePath = path.join(outDir, 'ResenhaCode-Setup.exe');
    const cscArgs = [
      '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/codepage:65001',
      '/win32icon:' + icon,
      '/win32manifest:' + manifest,
      '/out:' + exePath,
      '/resource:' + zipPath + ',payload.zip',
      '/r:System.dll', '/r:System.Core.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll',
      '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll',
      source
    ];
    const t1 = Date.now();
    const comp = run(csc, cscArgs);
    if (comp.status !== 0) fail('csc falhou:\n' + (comp.stdout || '') + '\n' + (comp.stderr || ''));
    const warnings = ((comp.stdout || '') + (comp.stderr || '')).trim();
    if (warnings) log('csc:', warnings.slice(0, 800));
    const exeStat = fs.statSync(exePath);
    log('ResenhaCode-Setup.exe:', mb(exeStat.size), 'em', ((Date.now() - t1) / 1000).toFixed(1) + 's');
    console.log(JSON.stringify({
      ok: true,
      exe: exePath,
      exeBytes: exeStat.size,
      zipBytes: zipStat.size,
      entries: entries.length,
      files: stageFiles.length,
      uncompressedBytes: zipInfo.rawBytes,
      seconds: Math.round((Date.now() - started) / 100) / 10
    }, null, 2));
  } finally {
    try { fs.rmSync(stage, { recursive: true, force: true }); } catch {}
    if (!keep) { try { fs.rmSync(zipPath, { force: true }); } catch {} }
  }
}

if (require.main === module) {
  main().then(() => { process.exit(0); }).catch(error => {
    console.error('[setup] ERRO:', error && error.message ? error.message : String(error));
    process.exit(1);
  });
} else {
  module.exports = { buildZip, readZipEntries };
}
