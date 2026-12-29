'use strict';
// Parser PE (Portable Executable) somente leitura: cabecalhos, secoes + entropia, imports, exports,
// recursos (versao/manifesto), assinatura Authenticode, Debug/PDB, TLS callbacks, CLR/.NET e overlay.

const MACHINES = { 0x14c: 'x86 (32 bits)', 0x8664: 'x64 (AMD64)', 0xaa64: 'ARM64', 0x1c0: 'ARM', 0x1c2: 'ARM Thumb', 0x1c4: 'ARMv7', 0x200: 'IA64', 0xebc: 'EFI Byte Code', 0x5032: 'RISC-V 32', 0x5064: 'RISC-V 64', 0x5128: 'RISC-V 128' };
const SUBSYSTEMS = { 1: 'Native (driver)', 2: 'Windows GUI', 3: 'Windows Console (CUI)', 5: 'OS/2', 7: 'POSIX', 9: 'Windows CE', 10: 'EFI Application', 11: 'EFI Boot Service Driver', 12: 'EFI Runtime Driver', 13: 'EFI ROM', 14: 'Xbox', 16: 'Windows Boot' };
const RES_TYPES = { 1: 'CURSOR', 2: 'BITMAP', 3: 'ICON', 4: 'MENU', 5: 'DIALOG', 6: 'STRING', 7: 'FONTDIR', 8: 'FONT', 9: 'ACCELERATOR', 10: 'RCDATA', 11: 'MESSAGETABLE', 12: 'GROUP_CURSOR', 14: 'GROUP_ICON', 16: 'VERSION', 17: 'DLGINCLUDE', 19: 'PLUGPLAY', 20: 'VXD', 21: 'ANICURSOR', 22: 'ANIICON', 23: 'HTML', 24: 'MANIFEST' };
const KNOWN_PACKERS = [
  [/^UPX[0-9!]?$/i, 'UPX'], [/^\.UPX/i, 'UPX'], [/^UPX!/i, 'UPX'], [/^\.aspack$/i, 'ASPack'], [/^\.adata$/i, 'ASPack'],
  [/^\.themida$/i, 'Themida/WinLicense'], [/^\.winlice$/i, 'Themida/WinLicense'], [/^\.vmp[0-9]$/i, 'VMProtect'], [/^VMProtect/i, 'VMProtect'],
  [/^\.enigma[12]$/i, 'Enigma Protector'], [/^\.petite$/i, 'Petite'], [/^\.mpress[12]$/i, 'MPRESS'], [/^\.pec[12]?$/i, 'PECompact'],
  [/^\.packed$/i, 'Packed'], [/^\.nsp[0-9]$/i, 'NsPack'], [/^\.yP$/i, 'yoda Protector'], [/^\.crypt$/i, 'PE Crypt'], [/^PELock/i, 'PELock']
];

function entropy(buf, start = 0, end = buf.length) {
  const len = Math.max(0, Math.min(end, buf.length) - Math.max(0, start));
  if (len <= 0) return 0;
  const counts = new Uint32Array(256);
  const step = len > 16 * 1024 * 1024 ? Math.ceil(len / (8 * 1024 * 1024)) : 1;
  let total = 0;
  for (let i = start; i < end; i += step) { counts[buf[i]]++; total++; }
  let h = 0;
  for (let i = 0; i < 256; i++) { const c = counts[i]; if (c) { const p = c / total; h -= p * Math.log2(p); } }
  return Math.round(h * 100) / 100;
}

function formatTimestamp(ts) {
  if (!ts || ts === 0xFFFFFFFF) return { iso: null, valid: false, note: 'ausente/zerado' };
  const d = new Date(ts * 1000);
  if (Number.isNaN(d.getTime())) return { iso: null, valid: false, note: 'inválido' };
  const year = d.getUTCFullYear();
  const valid = year >= 1990 && d.getTime() <= Date.now() + 366 * 86400000;
  const iso = d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  return { iso, valid, note: valid ? '' : 'data fora do intervalo esperado (pode ter sido adulterada)' };
}

function parsePe(buf, fileSize) {
  const len = buf.length;
  if (len < 0x40 || buf[0] !== 0x4D || buf[1] !== 0x5A) return null;
  const peOff = buf.readUInt32LE(0x3C);
  if (peOff < 0x40 || peOff + 24 > len) return { dosOnly: true };
  if (buf.readUInt32LE(peOff) !== 0x00004550) return { dosOnly: true };
  const inb = (off, n = 1) => Number.isInteger(off) && off >= 0 && off + n <= len;
  const U16 = off => (inb(off, 2) ? buf.readUInt16LE(off) : null);
  const U32 = off => (inb(off, 4) ? buf.readUInt32LE(off) : null);
  const U64 = off => (inb(off, 8) ? buf.readBigUInt64LE(off) : null);
  const str = (off, max = 200) => {
    if (!inb(off, 1)) return '';
    let end = off;
    const limit = Math.min(len, off + max);
    while (end < limit && buf[end] !== 0) end++;
    let out = '';
    for (let i = off; i < end; i++) out += String.fromCharCode(buf[i]);
    return out;
  };

  const machine = U16(peOff + 4);
  const numSections = Math.min(U16(peOff + 6) || 0, 96);
  const timestamp = U32(peOff + 8) || 0;
  const optSize = U16(peOff + 20) || 0;
  const characteristics = U16(peOff + 22) || 0;
  const optStart = peOff + 24;
  const magic = U16(optStart);
  if (magic !== 0x10B && magic !== 0x20B) return { dosOnly: true, badOptionalHeader: true };
  const pe32Plus = magic === 0x20B;
  const entryPoint = U32(optStart + 16) || 0;
  const imageBase = pe32Plus ? (U64(optStart + 24) || 0n) : BigInt(U32(optStart + 28) || 0);
  const sectionAlignment = U32(optStart + 32) || 0;
  const fileAlignment = U32(optStart + 36) || 0;
  const osVersion = `${U16(optStart + 40) || 0}.${U16(optStart + 42) || 0}`;
  const imageVersion = `${U16(optStart + 44) || 0}.${U16(optStart + 46) || 0}`;
  const subsystemVersion = `${U16(optStart + 48) || 0}.${U16(optStart + 50) || 0}`;
  const sizeOfImage = U32(optStart + 56) || 0;
  const sizeOfHeaders = U32(optStart + 60) || 0;
  const checksum = U32(optStart + 64) || 0;
  const subsystem = U16(optStart + 68) || 0;
  const dllCharacteristics = U16(optStart + 70) || 0;
  const numRva = U32(optStart + (pe32Plus ? 108 : 92)) || 0;
  const dataDirStart = optStart + (pe32Plus ? 112 : 96);
  const dir = i => {
    if (i >= numRva || i >= 16) return null;
    const off = dataDirStart + i * 8;
    if (!inb(off, 8)) return null;
    const rva = U32(off), size = U32(off + 4);
    return rva && size ? { rva, size } : null;
  };

  // Secoes
  const secTable = optStart + optSize;
  const sections = [];
  for (let i = 0; i < numSections; i++) {
    const off = secTable + i * 40;
    if (!inb(off, 40)) break;
    let name = buf.subarray(off, off + 8).toString('latin1').replace(/\0.*$/, '');
    const printable = /^[\x20-\x7e]*$/.test(name);
    const virtualSize = U32(off + 8) || 0;
    const virtualAddress = U32(off + 12) || 0;
    const rawSize = U32(off + 16) || 0;
    const rawPointer = U32(off + 20) || 0;
    const secFlags = U32(off + 36) || 0;
    const executable = !!(secFlags & 0x20000000), read = !!(secFlags & 0x40000000), write = !!(secFlags & 0x80000000);
    const flagsList = [];
    if (secFlags & 0x00000020) flagsList.push('CODE');
    if (secFlags & 0x00000040) flagsList.push('DADOS');
    if (secFlags & 0x00000080) flagsList.push('BSS');
    if (executable) flagsList.push('EXECUTAR');
    if (read) flagsList.push('LER');
    if (write) flagsList.push('GRAVAR');
    if (secFlags & 0x02000000) flagsList.push('DESCARTÁVEL');
    let ent = 0;
    if (rawPointer < len && rawSize > 0) ent = entropy(buf, rawPointer, Math.min(len, rawPointer + rawSize));
    const first = rawPointer > 0 && inb(rawPointer, 4) ? buf.readUInt32LE(rawPointer) : 0;
    sections.push({
      name: name || '(sem nome)', virtualSize, virtualAddress, rawSize, rawPointer, entropy: ent,
      executable, read, write, flags: `${read ? 'R' : '-'}${write ? 'W' : '-'}${executable ? 'X' : '-'}`,
      flagsList, suspicious: (executable && write) || (!printable && !!rawSize) || (rawSize === 0 && virtualSize > 0) || (ent >= 7.2 && rawSize >= 4096) || first === 0x00000000
    });
  }
  const rvaToOff = rva => {
    if (!Number.isFinite(rva) || rva < 0) return null;
    if (rva < sizeOfHeaders) return rva < len ? rva : null;
    for (const s of sections) {
      const span = Math.max(s.virtualSize, s.rawSize);
      if (rva >= s.virtualAddress && rva < s.virtualAddress + span) {
        const delta = rva - s.virtualAddress;
        if (delta < s.rawSize) { const off = s.rawPointer + delta; return off < len ? off : null; }
        return null;
      }
    }
    return null;
  };

  const pe = {
    format: pe32Plus ? 'PE32+' : 'PE32', bits: pe32Plus ? 64 : 32, machine, machineLabel: MACHINES[machine] || ('0x' + (machine || 0).toString(16)), arch: pe32Plus ? '64 bits' : '32 bits',
    dll: !!(characteristics & 0x2000), timestamp, timestampInfo: formatTimestamp(timestamp), linker: `${U16(optStart + 2) || 0}.${U16(optStart + 4) || 0}`,
    entryPoint, imageBase: '0x' + imageBase.toString(16), imageBaseBig: imageBase, sizeOfImage, sizeOfHeaders, fileAlignment, sectionAlignment, checksum,
    subsystem, subsystemLabel: SUBSYSTEMS[subsystem] || ('desconhecido (' + subsystem + ')'),
    dllCharacteristics, aslr: !!(dllCharacteristics & 0x0040), dep: !!(dllCharacteristics & 0x0100), highEntropyVa: !!(dllCharacteristics & 0x0020),
    forceIntegrity: !!(dllCharacteristics & 0x0080), noSeh: !!(dllCharacteristics & 0x0400), cfg: !!(dllCharacteristics & 0x4000),
    terminalServerAware: !!(dllCharacteristics & 0x8000), wdmDriver: !!(dllCharacteristics & 0x2000), appContainer: !!(dllCharacteristics & 0x1000),
    osVersion, imageVersion, subsystemVersion, characteristics,
    characteristicsList: [],
    sections, imports: [], importCount: 0, exports: [], exportDll: '', exportCount: 0,
    resources: null, security: null, overlay: null, tlsCallbacks: 0, pdb: null, dotnet: false, dotnetFlags: [], clrFlags: 0,
    richHeader: false, debugDir: false, packerHints: [], packedLikely: false
  };
  if (characteristics & 0x0002) pe.characteristicsList.push('EXECUTÁVEL');
  if (characteristics & 0x2000) pe.characteristicsList.push('DLL');
  if (characteristics & 0x0100) pe.characteristicsList.push('32 bits');
  if (characteristics & 0x0020) pe.characteristicsList.push('LARGE_ADDRESS_AWARE');
  if (characteristics & 0x1000) pe.characteristicsList.push('SYSTEM');
  if (!(characteristics & 0x0001) && !(characteristics & 0x2000)) pe.characteristicsList.push('relocações presentes');

  // Rich header
  try { pe.richHeader = buf.subarray(0x40, Math.min(peOff, len)).includes(Buffer.from('Rich')); } catch {}

  // Imports
  try {
    const dirImp = dir(1);
    if (dirImp) {
      const base = rvaToOff(dirImp.rva);
      if (base != null) {
        for (let i = 0; i < 512; i++) {
          const d = base + i * 20;
          if (!inb(d, 20)) break;
          const oft = U32(d), nameRva = U32(d + 12), ft = U32(d + 16);
          if (!oft && !nameRva && !ft) break;
          const nOff = rvaToOff(nameRva);
          const dll = nOff != null ? str(nOff, 80) : '';
          if (!dll) continue;
          const functions = [];
          const thunkRva = oft || ft;
          let tOff = rvaToOff(thunkRva);
          if (tOff == null) tOff = rvaToOff(ft);
          if (tOff != null) {
            const step = pe32Plus ? 8 : 4;
            for (let j = 0; j < 900; j++) {
              const p = tOff + j * step;
              if (!inb(p, step)) break;
              if (pe32Plus) {
                const val = buf.readBigUInt64LE(p);
                if (val === 0n) break;
                if ((val & 0x8000000000000000n) !== 0n) { functions.push('#' + Number(val & 0xffffn)); continue; }
                const rva = Number(val & 0x7fffffffn);
                const o = rvaToOff(rva);
                if (o == null || o + 2 > len) { functions.push('?'); continue; }
                functions.push(str(o + 2, 120) || ('?' + rva));
              } else {
                const val = buf.readUInt32LE(p);
                if (val === 0) break;
                if (val & 0x80000000) { functions.push('#' + (val & 0xffff)); continue; }
                const o = rvaToOff(val & 0x7fffffff);
                if (o == null || o + 2 > len) { functions.push('?'); continue; }
                functions.push(str(o + 2, 120) || ('?' + (val & 0x7fffffff)));
              }
            }
          }
          if (functions.length) { pe.imports.push({ dll, functions }); pe.importCount += functions.length; }
        }
      }
    }
  } catch {}

  // Exports
  try {
    const dirExp = dir(0);
    if (dirExp) {
      const off = rvaToOff(dirExp.rva);
      if (off != null && inb(off, 40)) {
        const nameRva = U32(off + 12), baseOrd = U32(off + 16) || 0, numFuncs = Math.min(U32(off + 20) || 0, 200000), numNames = Math.min(U32(off + 24) || 0, 200000);
        const addrFuncs = U32(off + 28), addrNames = U32(off + 32), addrOrds = U32(off + 36);
        const nOff = rvaToOff(nameRva);
        pe.exportDll = nOff != null ? str(nOff, 80) : '';
        pe.exportCount = numNames;
        const namesOff = rvaToOff(addrNames), ordsOff = rvaToOff(addrOrds), funcsOff = rvaToOff(addrFuncs);
        if (namesOff != null && ordsOff != null && funcsOff != null) {
          const limit = Math.min(numNames, 160);
          for (let i = 0; i < limit; i++) {
            const nr = U32(namesOff + i * 4), ord = U16(ordsOff + i * 2);
            if (nr == null || ord == null) break;
            const no = rvaToOff(nr);
            const name = no != null ? str(no, 160) : '';
            const fr = U32(funcsOff + ord * 4);
            if (name) pe.exports.push({ name, rva: fr || 0, ordinal: baseOrd + ord });
          }
        }
      }
    }
  } catch {}

  // Recursos
  try {
    const dirRes = dir(2);
    if (dirRes) {
      const base = rvaToOff(dirRes.rva);
      if (base != null) {
        const types = new Map();
        let versionSlice = null, manifestSlice = null, visited = 0;
        const walk = (dirOff, depth, typeId, typeName) => {
          if (depth > 4 || visited > 4000 || !inb(dirOff, 16)) return;
          const nNamed = U16(dirOff + 12) || 0, nId = U16(dirOff + 14) || 0;
          const count = Math.min(nNamed + nId, 800);
          for (let i = 0; i < count; i++) {
            visited++;
            const eOff = dirOff + 16 + i * 8;
            if (!inb(eOff, 8)) break;
            const nameField = U32(eOff), offField = U32(eOff + 4);
            if (nameField == null || offField == null) break;
            let eName = '';
            if (nameField & 0x80000000) {
              const so = base + (nameField & 0x7fffffff);
              if (inb(so, 2)) {
                const n = U16(so);
                if (n <= 128 && inb(so + 2, n * 2)) eName = buf.toString('utf16le', so + 2, so + 2 + n * 2);
              }
            } else {
              const tid = nameField & 0xffff;
              eName = RES_TYPES[tid] || ('#' + tid);
            }
            const curTypeName = depth === 0 ? (typeName || eName) : typeName;
            const curTypeId = depth === 0 ? ((nameField & 0x80000000) ? null : (nameField & 0xffff)) : typeId;
            if (offField & 0x80000000) {
              walk(base + (offField & 0x7fffffff), depth + 1, curTypeId, curTypeName);
            } else {
              const dataEntry = base + offField;
              if (!inb(dataEntry, 16)) continue;
              const dataRva = U32(dataEntry), dataSize = U32(dataEntry + 4) || 0;
              const dataOff = rvaToOff(dataRva);
              const key = curTypeName || ('#' + curTypeId);
              const rec = types.get(key) || { name: key, count: 0, size: 0 };
              rec.count++; rec.size += dataSize; types.set(key, rec);
              if (dataOff != null && dataSize > 0) {
                const size = Math.min(dataSize, len - dataOff);
                if (curTypeId === 16 && !versionSlice) versionSlice = buf.subarray(dataOff, dataOff + size);
                if (curTypeId === 24 && !manifestSlice) manifestSlice = buf.subarray(dataOff, dataOff + size);
              }
            }
          }
        };
        walk(base, 0, null, '');
        const resources = { types: Array.from(types.values()).sort((a, b) => b.size - a.size), version: {}, manifest: {} };
        if (versionSlice) {
          try {
            const fixedIdx = versionSlice.indexOf(Buffer.from([0xBD, 0x04, 0xEF, 0xFE]));
            if (fixedIdx >= 0 && fixedIdx + 24 <= versionSlice.length) {
              const fvMs = versionSlice.readUInt32LE(fixedIdx + 8), fvLs = versionSlice.readUInt32LE(fixedIdx + 12);
              const pvMs = versionSlice.readUInt32LE(fixedIdx + 16), pvLs = versionSlice.readUInt32LE(fixedIdx + 20);
              const v = (ms, ls) => `${ms >>> 16}.${ms & 0xffff}.${ls >>> 16}.${ls & 0xffff}`;
              resources.version.fileVersion = v(fvMs, fvLs);
              resources.version.productVersion = v(pvMs, pvLs);
            }
            const even = versionSlice.length % 2 ? versionSlice.subarray(0, versionSlice.length - 1) : versionSlice;
            const text = even.toString('utf16le');
            const keys = ['CompanyName', 'FileDescription', 'FileVersion', 'InternalName', 'OriginalFilename', 'ProductName', 'ProductVersion', 'LegalCopyright', 'LegalTrademarks', 'Comments'];
            for (const key of keys) {
              const idx = text.indexOf(key);
              if (idx < 0) continue;
              const m = text.slice(idx + key.length).match(/^\0+([\x20-\x7E]{1,180})/);
              if (m) {
                const val = m[1].trim();
                if (val) resources.version[key.charAt(0).toLowerCase() + key.slice(1)] = val;
              }
            }
          } catch {}
        }
        if (manifestSlice) {
          try {
            let xml = manifestSlice.toString('utf8');
            if (xml.includes('\u0000') || !/<assembly/i.test(xml)) {
              const even = manifestSlice.length % 2 ? manifestSlice.subarray(0, manifestSlice.length - 1) : manifestSlice;
              if (/<\0a\0s\0s\0e\0m\0b\0l\0y/i.test(manifestSlice.toString('latin1'))) xml = even.toString('utf16le');
            }
            const tag = (xml.match(/<requestedExecutionLevel\b[^>]*>/i) || [''])[0];
            if (tag) {
              const lvl = (tag.match(/\blevel\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
              const ui = (tag.match(/\buiAccess\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
              resources.manifest.executionLevel = lvl;
              resources.manifest.uiAccess = /^true$/i.test(ui);
            }
            resources.manifest.autoElevate = /\bautoElevate\s*>\s*true\s*</i.test(xml);
            resources.manifest.dpiAware = (xml.match(/<dpiAware\b[^>]*>([^<]+)</i) || [])[1] || '';
            resources.manifest.present = true;
          } catch {}
        }
        pe.resources = resources;
      }
    }
  } catch {}

  // Assinatura Authenticode (dir 4 aponta offset de arquivo, nao RVA)
  try {
    const dirSec = dir(4);
    if (dirSec && dirSec.rva < len) {
      const start = dirSec.rva, size = Math.min(dirSec.size, len - start);
      const certs = [];
      if (inb(start, 8)) {
        const wLen = U16(start) || 0, rev = U16(start + 4) || 0, type = U16(start + 6) || 0;
        const blob = buf.subarray(start, start + Math.min(size, wLen || size));
        // CommonName OID 2.5.4.3 = 06 03 55 04 03
        const oid = Buffer.from([0x06, 0x03, 0x55, 0x04, 0x03]);
        let from = 0;
        for (let k = 0; k < 12; k++) {
          const idx = blob.indexOf(oid, from);
          if (idx < 0) break;
          from = idx + oid.length;
          let p = from;
          const tag = blob[p++];
          if (![0x0c, 0x13, 0x14, 0x16, 0x1e].includes(tag)) continue;
          let l = blob[p++];
          if (l & 0x80) { const n = l & 0x7f; if (n === 0 || n > 2) continue; l = 0; for (let b = 0; b < n; b++) l = (l << 8) | blob[p++]; }
          if (p + l > blob.length || l === 0 || l > 200) continue;
          const raw = blob.subarray(p, p + l);
          let cn = '';
          if (tag === 0x1e) { for (let b = 0; b + 1 < raw.length; b += 2) cn += String.fromCharCode(raw.readUInt16BE(b)); }
          else cn = raw.toString(tag === 0x0c ? 'utf8' : 'latin1');
          cn = cn.replace(/[\x00-\x1f]/g, '').trim();
          if (cn && !certs.includes(cn)) certs.push(cn);
        }
        pe.security = { present: true, size: size, revision: rev, certType: type, certificates: certs.slice(0, 6) };
      }
    }
  } catch {}

  // Debug directory / PDB
  try {
    const dirDbg = dir(6);
    if (dirDbg) {
      const off = rvaToOff(dirDbg.rva);
      if (off != null) {
        const entries = Math.min(Math.floor(dirDbg.size / 28), 32);
        for (let i = 0; i < entries; i++) {
          const e = off + i * 28;
          if (!inb(e, 28)) break;
          const type = U32(e + 12), ptr = U32(e + 24);
          if (type === 2 && ptr && inb(ptr, 24 + 5)) {
            const sig = buf.toString('latin1', ptr, ptr + 4);
            if (sig === 'RSDS') pe.pdb = str(ptr + 24, 260) || null;
          }
        }
        pe.debugDir = true;
      }
    }
  } catch {}

  // TLS callbacks
  try {
    const dirTls = dir(9);
    if (dirTls) {
      const off = rvaToOff(dirTls.rva);
      if (off != null) {
        const callbacksVa = pe32Plus ? U64(off + 24) : BigInt(U32(off + 12) || 0);
        if (callbacksVa && callbacksVa > imageBase) {
          const cbRva = Number(callbacksVa - imageBase);
          const cbOff = rvaToOff(cbRva);
          if (cbOff != null) {
            let n = 0;
            const step = pe32Plus ? 8 : 4;
            for (let i = 0; i < 16; i++) {
              if (!inb(cbOff + i * step, step)) break;
              const v = pe32Plus ? buf.readBigUInt64LE(cbOff + i * step) : BigInt(buf.readUInt32LE(cbOff + i * step));
              if (v === 0n) break;
              n++;
            }
            pe.tlsCallbacks = n;
          }
        }
      }
    }
  } catch {}

  // CLR (.NET)
  try {
    const dirClr = dir(14);
    if (dirClr) {
      const off = rvaToOff(dirClr.rva);
      if (off != null && inb(off + 20, 1)) {
        pe.clrFlags = U32(off + 16) || 0;
        pe.dotnet = true;
        const f = pe.clrFlags;
        if (f & 0x00000001) pe.dotnetFlags.push('ILONLY');
        if (f & 0x00000002) pe.dotnetFlags.push('32BITREQUIRED');
        if (f & 0x00000010) pe.dotnetFlags.push('NATIVE_ENTRYPOINT');
        if (f & 0x00000008) pe.dotnetFlags.push('STRONGNAMESIGNED');
        if (f & 0x00010000) pe.dotnetFlags.push('TRACKDEBUGDATA');
        if (f & 0x00020000) pe.dotnetFlags.push('32BITPREFERRED');
      }
    }
  } catch {}

  // Overlay (dados apos a ultima secao)
  try {
    let end = sizeOfHeaders;
    for (const s of sections) end = Math.max(end, s.rawPointer + s.rawSize);
    if (end > 0 && fileSize > end && fileSize - end >= 16) {
      let ent = 0;
      if (end < len) ent = entropy(buf, end, Math.min(len, end + 4 * 1024 * 1024));
      pe.overlay = { present: true, offset: end, size: fileSize - end, entropy: ent };
    }
  } catch {}

  // Heuristicas de empacotador
  try {
    const hints = [];
    for (const s of sections) {
      for (const [re, label] of KNOWN_PACKERS) if (re.test(s.name)) { hints.push('Assinatura de seção de ' + label + ': ' + s.name); break; }
    }
    if (buf.includes(Buffer.from('UPX!'))) hints.push('Assinatura UPX! encontrada no arquivo');
    const highEnt = sections.filter(s => s.rawSize >= 4096 && s.entropy >= 7.2).map(s => s.name);
    if (highEnt.length) hints.push('Seção(ões) de alta entropia (criptografia/compressão): ' + highEnt.slice(0, 6).join(', '));
    const wx = sections.filter(s => s.executable && s.write);
    if (wx.length) hints.push('Seção(ões) gravável(is) e executável(is) (RWX): ' + wx.map(s => s.name).join(', '));
    if (pe.importCount > 0 && pe.importCount < 10 && fileSize > 131072) hints.push('Poucos imports (' + pe.importCount + ') para o tamanho do arquivo — típico de binário empacotado');
    if (pe.overlay && pe.overlay.size > 65536) hints.push('Overlay de ' + pe.overlay.size + ' bytes após a última seção');
    pe.packerHints = hints;
    pe.packedLikely = hints.some(h => /UPX|ASPack|Themida|VMProtect|Enigma|Petite|MPRESS|PECompact|Packed|NsPack|crypt|PELock|empacotado/i.test(h));
  } catch {}

  return pe;
}

module.exports = { parsePe, entropy, formatTimestamp };
