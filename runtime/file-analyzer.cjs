'use strict';
// Analisador de arquivos do Resenha Code: leitura estatica (somente leitura, nada e executado).
// Orquestra deteccao de tipo, hashes, strings, parser PE e regras de comportamento.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const rules = require('./analyzer-rules.cjs');
const { parsePe, entropy } = require('./analyzer-pe.cjs');

const READ_LIMIT = 96 * 1024 * 1024;
const STRING_SCAN_LIMIT = 56 * 1024 * 1024;
const STRING_TAIL_LIMIT = 8 * 1024 * 1024;
const SEV_KEYS = ['info', 'low', 'medium', 'high', 'critical'];
const SEV_LABELS = { 0: 'info', 1: 'baixo', 2: 'médio', 3: 'alto', 4: 'crítico' };

function formatBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return v + ' B';
  if (v < 1024 * 1024) return (v / 1024).toFixed(v < 10240 ? 1 : 0) + ' KB';
  if (v < 1024 * 1024 * 1024) return (v / (1024 * 1024)).toFixed(v < 10 * 1024 * 1024 ? 2 : 1) + ' MB';
  return (v / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const md5 = crypto.createHash('md5'), sha1 = crypto.createHash('sha1'), sha256 = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath, { highWaterMark: 1024 * 1024 });
    stream.on('data', chunk => { md5.update(chunk); sha1.update(chunk); sha256.update(chunk); });
    stream.on('error', reject);
    stream.on('end', () => resolve({ md5: md5.digest('hex'), sha1: sha1.digest('hex'), sha256: sha256.digest('hex') }));
  });
}

function readPrefix(filePath, size) {
  const want = Math.min(size, READ_LIMIT);
  if (want <= 0) return Buffer.alloc(0);
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(want);
    let done = 0;
    while (done < want) {
      const n = fs.readSync(fd, buf, done, want - done, done);
      if (n <= 0) break;
      done += n;
    }
    return done === want ? buf : buf.subarray(0, done);
  } finally { fs.closeSync(fd); }
}

function scanAscii(buf, start, end, col) {
  let runStart = -1;
  for (let i = start; i < end; i++) {
    const b = buf[i];
    if (b >= 0x20 && b <= 0x7e) { if (runStart < 0) runStart = i; }
    else {
      if (runStart >= 0 && i - runStart >= 5) col.add(buf.toString('latin1', runStart, i), runStart, 'ascii');
      runStart = -1;
    }
  }
  if (runStart >= 0 && end - runStart >= 5) col.add(buf.toString('latin1', runStart, end), runStart, 'ascii');
}

function scanUtf16(buf, start, end, col) {
  let i = start;
  while (i + 7 < end) {
    if (buf[i] >= 0x20 && buf[i] <= 0x7e && buf[i + 1] === 0) {
      let k = i;
      while (k + 1 < end && buf[k] >= 0x20 && buf[k] <= 0x7e && buf[k + 1] === 0) k += 2;
      if ((k - i) / 2 >= 4) col.add(buf.toString('latin1', i, k).replace(/\0/g, ''), i, 'utf16');
      i = k > i ? k : i + 1;
    } else i++;
  }
}

function scanStrings(buf, col) {
  const ranges = [];
  if (buf.length <= STRING_SCAN_LIMIT) ranges.push({ start: 0, end: buf.length });
  else {
    ranges.push({ start: 0, end: STRING_SCAN_LIMIT });
    if (buf.length > STRING_SCAN_LIMIT + STRING_TAIL_LIMIT) ranges.push({ start: buf.length - STRING_TAIL_LIMIT, end: buf.length });
    col.stats.truncated = true;
  }
  for (const r of ranges) { scanAscii(buf, r.start, r.end, col); scanUtf16(buf, r.start, r.end, col); }
}

function feedTextLines(buf, col) {
  const MAX = 4 * 1024 * 1024;
  const view = buf.length > MAX ? buf.subarray(0, MAX) : buf;
  let text = view.toString('utf8');
  if (view.length >= 2 && view[0] === 0xFF && view[1] === 0xFE) text = view.subarray(2).toString('utf16le');
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < Math.min(lines.length, 20000); i++) {
    const line = lines[i].trim();
    if (line) col.add(line.slice(0, 400), i, 'ascii');
  }
}

function looksLikeText(buf, size) {
  if (!size) return false;
  if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE) return true;
  const n = Math.min(buf.length, 8192);
  if (!n) return false;
  let zeros = 0, printable = 0;
  for (let i = 0; i < n; i++) {
    const b = buf[i];
    if (b === 0) zeros++;
    if (b === 9 || b === 10 || b === 13 || (b >= 32 && b < 127) || b >= 160) printable++;
  }
  if (zeros > 0) return false;
  return printable / n >= 0.85;
}

const ELF_MACHINES = { 0x03: 'x86', 0x3e: 'x86-64', 0x28: 'ARM', 0xb7: 'ARM64', 0xf3: 'RISC-V', 0x14: 'PowerPC', 0x16: 'S390', 0x08: 'MIPS' };
const IMAGE_LABELS = { '.png': 'Imagem PNG', '.jpg': 'Imagem JPEG', '.jpeg': 'Imagem JPEG', '.gif': 'Imagem GIF', '.webp': 'Imagem WebP', '.bmp': 'Imagem BMP', '.ico': 'Ícone ICO', '.svg': 'Imagem vetorial SVG', '.mp4': 'Vídeo MP4', '.mkv': 'Vídeo MKV', '.avi': 'Vídeo AVI', '.mp3': 'Áudio MP3', '.wav': 'Áudio WAV', '.ogg': 'Áudio OGG', '.flac': 'Áudio FLAC', '.woff': 'Fonte WOFF', '.woff2': 'Fonte WOFF2', '.ttf': 'Fonte TrueType', '.otf': 'Fonte OpenType', '.txt': 'Arquivo de texto', '.md': 'Documento Markdown', '.json': 'Arquivo JSON', '.xml': 'Arquivo XML', '.html': 'Documento HTML', '.htm': 'Documento HTML', '.css': 'Folha de estilo CSS', '.csv': 'Arquivo CSV', '.log': 'Arquivo de log', '.ini': 'Arquivo de configuração INI', '.cfg': 'Arquivo de configuração', '.yaml': 'Arquivo YAML', '.yml': 'Arquivo YAML' };

function detectKind(buf, ext, size) {
  if (!size) return { kind: 'empty', typeLabel: 'Arquivo vazio' };
  const b = buf;
  if (b.length >= 2 && b[0] === 0x4D && b[1] === 0x5A) return { kind: 'mz', typeLabel: 'Executável (MZ)' };
  if (b.length >= 4 && b[0] === 0x7F && b[1] === 0x45 && b[2] === 0x4C && b[3] === 0x46) {
    const bits = b[4] === 2 ? '64' : '32';
    const le = b[5] !== 2;
    const u16 = o => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
    const eType = b.length >= 18 ? u16(16) : 0;
    const mach = b.length >= 20 ? u16(18) : 0;
    const kindTxt = eType === 2 ? 'executável' : eType === 3 ? 'biblioteca/PIE' : eType === 1 ? 'objeto relocável' : '';
    return { kind: 'elf', typeLabel: `Binário ELF ${bits} bits (${ELF_MACHINES[mach] || 'arch 0x' + mach.toString(16)}${kindTxt ? ', ' + kindTxt : ''})` };
  }
  if (b.length >= 4 && ((b[0] === 0xCF && b[1] === 0xFA && b[2] === 0xED && b[3] === 0xFE) || (b[0] === 0xCE && b[1] === 0xFA && b[2] === 0xED && b[3] === 0xFE) || (b[0] === 0xFE && b[1] === 0xED && b[2] === 0xFA && b[3] === 0xCF) || (b[0] === 0xFE && b[1] === 0xED && b[2] === 0xFA && b[3] === 0xCE))) return { kind: 'macho', typeLabel: 'Executável Mach-O (macOS)' };
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4B && (b[2] === 3 || b[2] === 5 || b[2] === 7) && (b[3] === 4 || b[3] === 6 || b[3] === 8)) {
    const zipLabels = { '.apk': ['archive', 'Aplicativo Android (APK)'], '.jar': ['archive', 'Pacote Java (JAR)'], '.war': ['archive', 'Pacote Java (WAR)'], '.docx': ['document', 'Documento Word (OOXML)'], '.docm': ['document', 'Documento Word com macros (OOXML)'], '.xlsx': ['document', 'Planilha Excel (OOXML)'], '.xlsm': ['document', 'Planilha Excel com macros (OOXML)'], '.pptx': ['document', 'Apresentação PowerPoint (OOXML)'], '.pptm': ['document', 'Apresentação PowerPoint com macros (OOXML)'], '.vsix': ['archive', 'Pacote de extensão VSIX'], '.nupkg': ['archive', 'Pacote NuGet'] };
    const hit = zipLabels[ext];
    if (hit) return { kind: hit[0], typeLabel: hit[1], zip: true };
    return { kind: 'archive', typeLabel: 'Arquivo ZIP', zip: true };
  }
  if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return { kind: 'pdf', typeLabel: 'Documento PDF' };
  if (b.length >= 8 && b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0 && b[4] === 0xA1 && b[5] === 0xB1 && b[6] === 0x1A && b[7] === 0xE1) {
    const oleLabels = { '.msi': 'Instalador MSI (OLE)', '.doc': 'Documento Word (OLE)', '.dot': 'Modelo Word (OLE)', '.xls': 'Planilha Excel (OLE)', '.xlt': 'Modelo Excel (OLE)', '.ppt': 'Apresentação PowerPoint (OLE)', '.pps': 'Apresentação PowerPoint (OLE)', '.msg': 'Mensagem do Outlook (OLE)' };
    return { kind: 'ole', typeLabel: oleLabels[ext] || 'Documento OLE (Compound File)' };
  }
  if (b.length >= 8 && b[0] === 0x4C && b[1] === 0 && b[2] === 0 && b[3] === 0 && b[4] === 1 && b[5] === 0x14 && b[6] === 2 && b[7] === 0) return { kind: 'lnk', typeLabel: 'Atalho do Windows (LNK)' };
  if (b.length >= 5 && b.toString('latin1', 0, 5) === '{\\rtf') return { kind: 'document', typeLabel: 'Documento RTF' };
  if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return { kind: 'image', typeLabel: 'Imagem PNG' };
  if (b.length >= 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return { kind: 'image', typeLabel: 'Imagem JPEG' };
  if (b.length >= 6 && b.toString('latin1', 0, 4) === 'GIF8') return { kind: 'image', typeLabel: 'Imagem GIF' };
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return { kind: 'image', typeLabel: 'Imagem WebP' };
  if (b.length >= 4 && b[0] === 0x52 && b[1] === 0x61 && b[2] === 0x72 && b[3] === 0x21) return { kind: 'archive', typeLabel: 'Arquivo RAR' };
  if (b.length >= 6 && b[0] === 0x37 && b[1] === 0x7A && b[2] === 0xBC && b[3] === 0xAF && b[4] === 0x27 && b[5] === 0x1C) return { kind: 'archive', typeLabel: 'Arquivo 7-Zip' };
  if (b.length >= 4 && b[0] === 0x4D && b[1] === 0x53 && b[2] === 0x43 && b[3] === 0x46) return { kind: 'archive', typeLabel: 'Pacote CAB (Windows)' };
  if (b.length >= 16 && b.toString('latin1', 0, 15) === 'SQLite format 3') return { kind: 'binary', typeLabel: 'Banco de dados SQLite' };
  if (looksLikeText(buf, size)) {
    if (rules.SCRIPT_EXT[ext]) return { kind: 'script', typeLabel: 'Script ' + rules.SCRIPT_EXT[ext] };
    if (buf.length >= 2 && buf[0] === 0x23 && buf[1] === 0x21) return { kind: 'script', typeLabel: 'Script com shebang' };
    return { kind: 'text', typeLabel: IMAGE_LABELS[ext] || 'Arquivo de texto' };
  }
  if (IMAGE_LABELS[ext]) return { kind: 'binary', typeLabel: IMAGE_LABELS[ext] };
  return { kind: 'binary', typeLabel: 'Dados binários' + (ext ? ' (' + ext + ')' : '') };
}

function finishPe(pe) {
  return {
    format: pe.format, bits: pe.bits, arch: pe.arch, machine: '0x' + Number(pe.machine || 0).toString(16), machineLabel: pe.machineLabel,
    dll: pe.dll, dotnet: pe.dotnet, dotnetFlags: pe.dotnetFlags, subsystem: pe.subsystem, subsystemLabel: pe.subsystemLabel,
    entryPoint: '0x' + Number(pe.entryPoint || 0).toString(16), imageBase: pe.imageBase, linker: pe.linker,
    timestamp: pe.timestampInfo.iso, timestampNote: pe.timestampInfo.note, osVersion: pe.osVersion, imageVersion: pe.imageVersion, subsystemVersion: pe.subsystemVersion,
    sizeOfImage: pe.sizeOfImage, sizeOfHeaders: pe.sizeOfHeaders, fileAlignment: pe.fileAlignment, sectionAlignment: pe.sectionAlignment, checksum: '0x' + Number(pe.checksum || 0).toString(16),
    characteristics: pe.characteristicsList,
    dllCharacteristics: { aslr: pe.aslr, dep: pe.dep, highEntropyVa: pe.highEntropyVa, forceIntegrity: pe.forceIntegrity, noSeh: pe.noSeh, cfg: pe.cfg, terminalServerAware: pe.terminalServerAware, wdmDriver: pe.wdmDriver, appContainer: pe.appContainer },
    sections: pe.sections,
    imports: pe.imports, importCount: pe.importCount,
    exports: pe.exports, exportCount: pe.exportCount, exportDll: pe.exportDll,
    resources: pe.resources, security: pe.security, overlay: pe.overlay,
    tlsCallbacks: pe.tlsCallbacks, pdb: pe.pdb, richHeader: pe.richHeader, debugDir: pe.debugDir,
    packerHints: pe.packerHints, packedLikely: pe.packedLikely
  };
}

async function analyzeFile(filePath, options = {}) {
  const abs = path.resolve(String(filePath || ''));
  let stat;
  try { stat = fs.statSync(abs); } catch { throw new Error('Arquivo não encontrado: ' + abs); }
  if (!stat.isFile()) throw new Error('O caminho não é um arquivo: ' + abs);
  const size = stat.size;
  const ext = path.extname(abs).toLowerCase();
  const name = path.basename(abs);
  const hashes = await hashFile(abs);
  const buf = size > 0 ? readPrefix(abs, size) : Buffer.alloc(0);
  const truncatedRead = size > buf.length;
  const notes = ['Análise somente leitura: o arquivo não foi executado nem alterado.'];
  if (truncatedRead) notes.push(`Arquivo grande (${formatBytes(size)}): estrutura e strings analisadas nos primeiros ${formatBytes(READ_LIMIT)}; os hashes cobrem o arquivo inteiro.`);

  const collector = rules.createCollector();
  const store = rules.createCapStore();
  const indicators = [];
  const riskExtra = [];
  const addRisk = (label, points) => { if (points > 0) riskExtra.push({ label, points }); };
  const addInd = (severity, title, detail) => { if (!indicators.some(i => i.title === title)) indicators.push({ severity, severityLabel: SEV_LABELS[severity] || 'info', title, detail }); };

  let kindInfo = detectKind(buf, ext, size);
  let pe = null, script = null, archive = null, document = null;

  // PE
  if (kindInfo.kind === 'mz') {
    const parsed = parsePe(buf, size);
    if (parsed && parsed.format) {
      pe = finishPe(parsed);
      const baseTxt = pe.dll ? 'Biblioteca DLL' : (ext === '.sys' || pe.subsystem === 1 ? 'Driver' : 'Executável');
      kindInfo = { kind: 'pe', typeLabel: `${baseTxt} PE ${pe.arch} (${pe.subsystemLabel})${pe.dotnet ? ' · .NET' : ''}` };
      rules.applyImportCaps(store, pe.imports);
      if (pe.tlsCallbacks > 0) { addInd(2, 'TLS callbacks antes do entry point', `${pe.tlsCallbacks} callback(s) TLS registrados — código que roda antes do ponto de entrada normal (comum em runtimes; também usado por protetores/malware).`); }
      if (pe.dotnet) notes.push('.NET/CLR detectado' + (pe.dotnetFlags.length ? ' (' + pe.dotnetFlags.join(', ') + ')' : '') + '.');
      if (pe.security?.present) notes.push('Assinatura Authenticode presente (' + formatBytes(pe.security.size) + ')' + (pe.security.certificates.length ? ' — certificado: ' + pe.security.certificates.slice(0, 2).join(' / ') : '') + '. Validade/confiança da cadeia não verificada.');
      else notes.push('Sem assinatura Authenticode.');
      if (pe.packerHints.length) {
        const packed = pe.packedLikely || pe.packerHints.some(h => /alta entropia|RWX|empacotado/i.test(h));
        addInd(packed ? 2 : 1, pe.packedLikely ? 'Indícios de empacotador/protetor' : 'Heurísticas de estrutura suspeita', pe.packerHints.join(' · '));
        if (packed) addRisk('Empacotamento/alta entropia', 4);
      }
      if (pe.overlay && pe.overlay.size >= 65536 && pe.overlay.entropy >= 7.2) { addInd(2, 'Overlay grande e de alta entropia', `${formatBytes(pe.overlay.size)} após a última seção (entropia ${pe.overlay.entropy}) — possível carga embutida/criptografada.`); addRisk('Overlay suspeito', 3); }
      else if (pe.overlay && pe.overlay.size > 65536) addInd(1, 'Dados em overlay', `${formatBytes(pe.overlay.size)} após a última seção; comum em instaladores e dados anexados.`);
      const ml = pe.resources?.manifest?.executionLevel;
      if (ml === 'requireAdministrator' || ml === 'highestAvailable') addInd(1, 'Manifesto pede privilégios de administrador', `requestedExecutionLevel = ${ml}${pe.resources.manifest.uiAccess ? ' (uiAccess=true)' : ''}${pe.resources.manifest.autoElevate ? ' · autoElevate=true' : ''}.`);
      else if (pe.resources?.manifest?.autoElevate) addInd(2, 'Manifesto com autoElevate', 'Executável marca autoElevate=true (pode contornar o UAC em contexto específico).');
    } else {
      kindInfo = { kind: 'dos', typeLabel: 'Executável DOS (MZ) — não é PE' };
      addInd(1, 'Executável DOS (não PE)', 'Assinatura MZ sem cabeçalho PE válido (comum em stubs, arquivos antigos ou dados com extensão falsa).');
    }
  }

  // Conteúdo textual / script / strings
  if (kindInfo.kind === 'script') {
    script = rules.analyzeScript(buf, ext, collector, store, indicators);
  } else if (kindInfo.kind === 'text') {
    feedTextLines(buf, collector);
    scanStrings(buf, collector);
  } else if (kindInfo.kind !== 'empty') {
    scanStrings(buf, collector);
  }

  // ZIP / OOXML / APK
  if (kindInfo.zip) {
    const z = rules.inspectZip(buf, ext);
    if (kindInfo.kind === 'document') document = z; else archive = z;
    if (z.flags.macros) {
      addInd(3, 'Documento com macros VBA', 'Contém vbaProject.bin — macros podem executar comandos ao abrir.');
      store.addString('exec', 'Macro VBA embutida (vbaProject.bin)');
      store.escalate('exec', 3, 'Documento com macros VBA.', 2);
      addRisk('Macros VBA embutidas', 8);
    }
    if (z.flags.executables?.length) { addInd(2, 'Pacote contém executáveis/scripts', z.flags.executables.slice(0, 8).join(', ')); addRisk('Executáveis dentro do pacote', 3); }
    if (z.flags.dex && /Android/i.test(kindInfo.typeLabel)) notes.push('Pacote APK com ' + (z.count || '?') + ' entradas; classes.dex presente: ' + (z.flags.dex ? 'sim' : 'não') + '.');
  }

  // PDF
  if (kindInfo.kind === 'pdf') {
    const pdf = rules.inspectPdf(buf); document = pdf;
    if (pdf.flags.javascript) { addInd(3, 'PDF com JavaScript', 'Contém código JavaScript embutido (/JavaScript ou /JS).'); store.escalate('exec', 2, 'PDF com JavaScript embutido.', 0); addRisk('JavaScript no PDF', 4); }
    if (pdf.flags.launch) { addInd(4, 'PDF com ação /Launch', 'Pode abrir/executar um programa externo ao ser aberto.'); store.escalate('exec', 3, 'PDF com ação /Launch.', 2); addRisk('Ação /Launch no PDF', 8); }
    if (pdf.flags.embedded) { addInd(2, 'PDF com arquivos embutidos', 'Contém anexos embutidos (/EmbeddedFile).'); addRisk('Anexos embutidos no PDF', 3); }
    if (pdf.flags.uri) addInd(0, 'PDF com links/URIs', 'Contém URLs ou formulários (/URI, /SubmitForm).');
    if (pdf.flags.encrypted) notes.push('PDF criptografado (/Encrypt).');
  }

  // OLE (doc/xls/msi)
  if (kindInfo.kind === 'ole') {
    const ole = rules.inspectOle(buf, ext); document = ole;
    if (ole.flags.macros) {
      addInd(3, 'Documento com macros VBA', 'Referências a projeto VBA/macros encontradas no documento OLE.');
      store.addString('exec', 'Macro VBA embutida');
      store.escalate('exec', 3, 'Documento OLE com macros VBA.', 2);
      addRisk('Macros VBA embutidas', 8);
    }
  }

  // Atalho LNK
  if (kindInfo.kind === 'lnk') addInd(1, 'Atalho do Windows (.lnk)', 'Um atalho pode iniciar qualquer executável com argumentos; confira o destino e os parâmetros nas strings.');

  // Regras de strings + combinações
  rules.applyStringRules(store, collector);
  rules.applyCombos(store, indicators);

  // Categorias finais
  let caps = Array.from(store.caps.values()).map(c => ({
    id: c.id, title: c.title, summary: c.summary, severity: c.severity, severityLabel: SEV_LABELS[c.severity] || 'info', severityKey: SEV_KEYS[c.severity] || 'info',
    notes: Array.from(c.notes), apis: Array.from(c.apis).sort((a, b) => a.localeCompare(b)), strings: Array.from(c.strings), risk: (Number(c.risk) || 0) + (Number(c.boost) || 0)
  })).filter(c => c.apis.length || c.strings.length || c.notes.length);
  caps.sort((a, b) => b.severity - a.severity || b.risk - a.risk || (rules.CAP_DEFS[a.id]?.order || 0) - (rules.CAP_DEFS[b.id]?.order || 0));

  // Risco
  const factors = [];
  for (const c of caps) { if (c.risk > 0) factors.push({ label: c.title, points: c.risk }); }
  for (const r of riskExtra) factors.push(r);
  const rawScore = factors.reduce((sum, f) => sum + f.points, 0);
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  let level = 'info', riskLabel = 'Informativo';
  if (score >= 60) { level = 'critical'; riskLabel = 'Crítico'; }
  else if (score >= 30) { level = 'high'; riskLabel = 'Alto'; }
  else if (score >= 12) { level = 'medium'; riskLabel = 'Médio'; }
  else if (score >= 3) { level = 'low'; riskLabel = 'Baixo'; }
  else if (score > 0) { level = 'low'; riskLabel = 'Baixo'; }
  else { level = 'info'; riskLabel = 'Informativo'; }
  factors.sort((a, b) => b.points - a.points);

  indicators.sort((a, b) => b.severity - a.severity);

  const report = {
    ok: true,
    generatedAt: new Date().toISOString(),
    file: { path: abs, name, dir: path.dirname(abs), ext, size, sizeText: formatBytes(size), mtime: stat.mtimeMs, mtimeIso: stat.mtime.toISOString(), readTruncated: truncatedRead },
    hashes,
    kind: kindInfo.kind,
    typeLabel: kindInfo.typeLabel,
    risk: { level, label: riskLabel, score, factors },
    caps,
    indicators,
    pe,
    script,
    archive,
    document,
    strings: {
      urls: collector.urls, domains: collector.domains, ips: collector.ips, registry: collector.registry, paths: collector.paths,
      commands: collector.commands, emails: collector.emails, evasion: collector.evasion, encoding: collector.encoding,
      crypto: collector.crypto, credentials: collector.credentials, defense: collector.defense, apisMentioned: collector.apisMentioned,
      stats: { ascii: collector.stats.ascii, utf16: collector.stats.utf16, total: collector.stats.total, truncated: collector.stats.truncated || truncatedRead }
    },
    notes
  };
  report.summary = buildSummary(report);
  return report;
}

function buildSummary(report) {
  const v = report.pe?.resources?.version || {};
  const product = v.productName || v.fileDescription || v.originalFilename || '';
  let head = report.typeLabel;
  if (product) head += ' — ' + product + (v.fileVersion ? ' ' + v.fileVersion : '') + (v.companyName ? ' (' + v.companyName + ')' : '');
  let tail = '';
  const relevant = report.caps.filter(c => c.severity >= 1);
  const list = (relevant.length ? relevant : report.caps).slice(0, 5);
  if (list.length) tail = 'Pelo que importa e pelas strings, pode: ' + list.map(c => c.title.toLowerCase()).join('; ') + '.';
  else if (report.indicators.length) tail = report.indicators[0].title + '.';
  else tail = 'Não foram encontradas APIs ou strings que indiquem comportamento perigoso.';
  return head + '. ' + tail;
}

// ---------------------------------------------------------------- Relatorio em texto (Markdown)
function formatReportText(report, options = {}) {
  const lines = [];
  const push = (...xs) => lines.push(...xs);
  const strLimit = options.compact ? 10 : 24;
  const fnLimit = options.compact ? 24 : 80;
  push('# Análise do arquivo: ' + report.file.name, '');
  push(`- **Caminho:** \`${report.file.path}\``);
  push(`- **Tipo:** ${report.typeLabel}`);
  push(`- **Tamanho:** ${report.file.sizeText} (${report.file.size} bytes)`);
  push(`- **Modificado em:** ${report.file.mtimeIso}`);
  push(`- **MD5:** \`${report.hashes.md5}\``);
  push(`- **SHA-1:** \`${report.hashes.sha1}\``);
  push(`- **SHA-256:** \`${report.hashes.sha256}\``);
  push(`- **Risco:** **${report.risk.label}** (${report.risk.score}/100)` + (report.risk.factors.length ? ' — ' + report.risk.factors.map(f => `${f.label} (+${f.points})`).join(', ') : ''));
  push('', '## Resumo', '', report.summary, '');

  if (report.caps.length) {
    push('## O que ele faz (comportamento provável)', '');
    for (const c of report.caps) {
      push(`### ${c.title} — ${c.severityLabel}`, '', c.summary);
      if (c.apis.length) push(`- APIs: ${c.apis.slice(0, fnLimit).map(a => '`' + a + '`').join(', ')}${c.apis.length > fnLimit ? ` (+${c.apis.length - fnLimit})` : ''}`);
      if (c.strings.length) push(`- Strings: ${c.strings.slice(0, 6).map(s => '`' + s.replace(/`/g, "'").slice(0, 160) + '`').join(' · ')}`);
      if (c.notes.length) for (const n of c.notes) push(`- ${n}`);
      push('');
    }
  }
  if (report.indicators.length) {
    push('## Indicadores', '');
    for (const i of report.indicators) push(`- **[${i.severityLabel}] ${i.title}:** ${i.detail}`);
    push('');
  }
  if (report.pe) {
    const pe = report.pe;
    push('## Estrutura PE', '');
    push(`- **Formato:** ${pe.format} (${pe.arch}) · máquina ${pe.machine} (${pe.machineLabel})${pe.dll ? ' · DLL' : ''}${pe.dotnet ? ' · .NET (' + (pe.dotnetFlags.join(', ') || 'CLR') + ')' : ''}`);
    push(`- **Subsistema:** ${pe.subsystemLabel} · entry point \`${pe.entryPoint}\` · image base \`${pe.imageBase}\``);
    push(`- **Compilado em:** ${pe.timestamp || 'desconhecido'}${pe.timestampNote ? ' (' + pe.timestampNote + ')' : ''} · linker ${pe.linker}`);
    push(`- **Proteções:** ASLR=${pe.dllCharacteristics.aslr ? 'sim' : 'não'}, DEP=${pe.dllCharacteristics.dep ? 'sim' : 'não'}, CFG=${pe.dllCharacteristics.cfg ? 'sim' : 'não'}, HighEntropyVA=${pe.dllCharacteristics.highEntropyVa ? 'sim' : 'não'}`);
    push(`- **Imports:** ${pe.importCount} função(ões) em ${pe.imports.length} DLL(s)${pe.exportCount ? ` · Exports: ${pe.exportCount}` : ''}`);
    const ver = pe.resources?.version || {};
    const verKeys = Object.keys(ver);
    if (verKeys.length) push('- **Versão (recursos):** ' + verKeys.map(k => `${k}=${ver[k]}`).join(' · '));
    if (pe.resources?.manifest?.executionLevel) push(`- **Manifesto:** executionLevel=${pe.resources.manifest.executionLevel}${pe.resources.manifest.uiAccess ? ' · uiAccess=true' : ''}${pe.resources.manifest.autoElevate ? ' · autoElevate=true' : ''}`);
    if (pe.security?.present) push(`- **Assinatura:** presente (${pe.security.size} bytes)${pe.security.certificates.length ? ' — ' + pe.security.certificates.join(' / ') : ''} (validade não verificada)`);
    else push('- **Assinatura:** ausente (sem Authenticode)');
    if (pe.overlay?.present) push(`- **Overlay:** ${pe.overlay.size} bytes após a última seção (entropia ${pe.overlay.entropy})`);
    if (pe.tlsCallbacks) push(`- **TLS callbacks:** ${pe.tlsCallbacks}`);
    if (pe.pdb) push(`- **PDB:** \`${pe.pdb}\``);
    if (pe.packerHints?.length) push('- **Heurísticas:** ' + pe.packerHints.join(' · '));
    push('');
    if (pe.sections.length) {
      push('### Seções', '', '| Nome | Entropia | Virtual | Raw | Flags |', '|---|---:|---:|---:|---|');
      for (const s of pe.sections.slice(0, 40)) push(`| ${s.name.replace(/\|/g, '\\|')} | ${s.entropy} | 0x${(s.virtualAddress || 0).toString(16)} | ${s.rawSize} | ${s.flags} ${s.flagsList.join(', ')} |`);
      push('');
    }
    if (pe.imports.length) {
      push('### Importações por DLL', '');
      for (const imp of pe.imports) {
        const fns = imp.functions.slice(0, fnLimit).map(f => '`' + f + '`').join(', ');
        push(`- **${imp.dll}** (${imp.functions.length}): ${fns}${imp.functions.length > fnLimit ? ` … (+${imp.functions.length - fnLimit})` : ''}`);
      }
      push('');
    }
    if (pe.exports.length) {
      push('### Exportações', '');
      push(pe.exports.slice(0, 60).map(e => '`' + e.name + '`').join(', ') + (pe.exportCount > pe.exports.length ? ` … (+${pe.exportCount - pe.exports.length})` : ''));
      push('');
    }
  }
  if (report.script) {
    push('## Script', '', `- **Linguagem:** ${report.script.language} · ${report.script.lines} linha(s) · ${report.script.chars} caractere(s)`);
    if (report.script.suspicious.length) {
      push('', '### Linhas suspeitas', '');
      for (const s of report.script.suspicious.slice(0, 30)) push(`- Linha ${s.line} — ${s.rule}: \`${s.text.replace(/`/g, "'")}\``);
    }
    push('');
  }
  if (report.document) {
    push('## Documento', '', `- **Formato:** ${report.document.format}`);
    const f = report.document.flags || {};
    const on = Object.keys(f).filter(k => f[k] === true || (Array.isArray(f[k]) && f[k].length));
    if (on.length) push('- **Sinalizações:** ' + on.map(k => k + '=' + (Array.isArray(f[k]) ? f[k].slice(0, 6).join(', ') : 'sim')).join(' · '));
    push('');
  }
  if (report.archive) {
    push('## Pacote', '', `- **Formato:** ${report.archive.format} · ${report.archive.count} entrada(s)`);
    if (report.archive.flags?.macros) push('- Contém macros VBA (vbaProject.bin)');
    if (report.archive.flags?.executables?.length) push('- Executáveis/scripts: ' + report.archive.flags.executables.slice(0, 12).join(', '));
    if (report.archive.entries?.length) push('- Entradas: ' + report.archive.entries.slice(0, 40).map(e => e.name).join(', ') + (report.archive.count > report.archive.entries.length ? ' …' : ''));
    push('');
  }
  const st = report.strings || {};
  const groups = [['urls', 'URLs'], ['domains', 'Domínios'], ['ips', 'IPs'], ['registry', 'Registro'], ['commands', 'Comandos'], ['credentials', 'Credenciais/armazenamentos'], ['defense', 'Defesa/AMSI/ETW'], ['evasion', 'Evasão/VM'], ['encoding', 'Base64/Hex'], ['crypto', 'Cripto/resgate'], ['paths', 'Caminhos'], ['emails', 'E-mails']];
  const anyStrings = groups.some(([k]) => (st[k] || []).length);
  if (anyStrings) {
    push('## Strings relevantes', '');
    for (const [k, label] of groups) {
      const arr = st[k] || [];
      if (!arr.length) continue;
      push(`- **${label} (${arr.length}):** ` + arr.slice(0, strLimit).map(s => '`' + String(s).replace(/`/g, "'").slice(0, 180) + '`').join(' · ') + (arr.length > strLimit ? ' …' : ''));
    }
    push('');
  }
  if (report.notes.length) { push('## Observações', ''); for (const n of report.notes) push('- ' + n); push(''); }
  return lines.join('\n').trim() + '\n';
}

module.exports = { analyzeFile, formatReportText, formatBytes, detectKind, scanStrings };
