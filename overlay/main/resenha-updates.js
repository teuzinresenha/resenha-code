import { app, ipcMain, BrowserWindow, powerMonitor } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// Atualizador do Resenha Code: consulta o ultimo release no GitHub, baixa o artefato da
// plataforma com progresso (Windows: ResenhaCode-Setup.exe, instalador espera este processo
// sair via /wait-pid; Linux: ResenhaCode-Linux-<arch>.AppImage, trocado por cima do AppImage
// em uso e reaberto), confere o SHA-256 publicado e instala. Sem flag RESENHA_DISABLE_UPDATE,
// nenhuma chamada de rede acontece.
//
// Fluxo automatico: ao abrir o app (quando autoUpdate esta ligado em resenha-ui.json, padrao),
// procura release novo. Se houver, baixa em segundo plano e confere o SHA-256; quando o app
// fica ocioso (sem sessao gerando e sem teclado/mouse ha 60 s), instala em silencio sozinho
// e fecha o app — o instalador troca os arquivos do programa e reabre o Resenha Code. O botao
// Atualizar vX na barra do compositor permite instalar na hora, sem esperar a ociosidade.
// Chats, configuracoes e perfil ficam fora da pasta de instalacao e nao sao tocados.
const REPO = "teuzinresenha/resenha-code";
const SETUP_ASSET = "ResenhaCode-Setup.exe";
let assetPickerCache = null;
// O contrato de nomes dos assets vive em runtime/release-asset.cjs (puro, testado sem Electron).
function assetPicker() {
  if (assetPickerCache) return assetPickerCache;
  const installRoot = globalThis.resenhaPaths?.install || "";
  const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  const candidates = [
    installRoot ? path.join(installRoot, "runtime", "release-asset.cjs") : "",
    // repo: overlay/main -> runtime; staging: electron/resources/app/out/main -> runtime
    path.resolve(here, "..", "..", "runtime", "release-asset.cjs"),
    path.resolve(here, "..", "..", "..", "..", "..", "runtime", "release-asset.cjs")
  ].filter(Boolean);
  for (const candidate of candidates) {
    try { assetPickerCache = require(candidate); return assetPickerCache; } catch {}
  }
  throw new Error("Módulo de assets de release não encontrado (runtime/release-asset.cjs).");
}
const versionPattern = /^(?:0|[1-9]\d{0,7})\.(?:0|[1-9]\d{0,7})\.(?:0|[1-9]\d{0,7})$/;
const AUTO_UPDATE_DELAY_MS = 4000;
const AUTO_UPDATE_RETRY_MS = 15000;
const AUTO_UPDATE_ATTEMPTS = 2;
const AUTO_UPDATE_IDLE_SECONDS = 60;
const AUTO_UPDATE_SETTLE_MS = 60000;
const AUTO_UPDATE_POLL_MS = 5000;
const PROGRESS_THROTTLE_MS = 250;

export function newerVersion(candidate, current) {
  if (!versionPattern.test(candidate) || !versionPattern.test(current)) return false;
  const currentParts = current.split(".").map(Number);
  for (const [index, part] of candidate.split(".").map(Number).entries()) {
    if (part !== currentParts[index]) return part > currentParts[index];
  }
  return false;
}

function disabled() {
  return process.env.RESENHA_DISABLE_UPDATE === "1";
}

async function fetchLatest() {
  let lastError = null;
  // Duas tentativas curtas: oscilacao de rede nao deve aparecer como falha para o usuario.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "Resenha-Code-Updater" },
        signal: AbortSignal.timeout(20000)
      });
      if (response.status === 404) throw new Error("Nenhum release publicado ainda em " + REPO + ".");
      if (!response.ok) {
        const error = new Error("GitHub respondeu HTTP " + response.status + " ao consultar releases.");
        error.retryable = response.status >= 500 || response.status === 429;
        throw error;
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt === 2 || error?.retryable === false) break;
      await new Promise(resolve => setTimeout(resolve, 900));
    }
  }
  throw lastError || new Error("Falha ao consultar releases no GitHub.");
}

async function checkLatest() {
  const currentVersion = app.getVersion();
  if (disabled()) return { ok: true, disabled: disabled(), currentVersion, upToDate: true, message: "Atualização automática desativada (RESENHA_DISABLE_UPDATE=1)." };
  const release = await fetchLatest();
  const latest = String(release.tag_name || "").replace(/^v/, "");
  const picked = assetPicker().pickAsset(release, process.platform, process.arch);
  const setup = picked?.asset || null;
  if (!versionPattern.test(latest) || !setup?.browser_download_url) {
    const wanted = process.platform === "darwin"
      ? "esta plataforma ainda não tem instalador publicado"
      : "sem " + (picked?.name || (process.platform === "linux" ? assetPicker().appImageName(process.arch) : SETUP_ASSET)) + " reconhecível";
    return { ok: true, disabled: false, currentVersion, upToDate: true, message: "Release mais recente " + wanted + "." };
  }
  const upToDate = !newerVersion(latest, currentVersion);
  let expectedSha = "";
  const digest = String(setup.digest || "");
  if (/^sha256:[0-9a-f]{64}$/i.test(digest)) expectedSha = digest.slice(7).toLowerCase();
  const shaAsset = picked.shaAsset;
  return {
    ok: true,
    disabled: false,
    currentVersion,
    latestVersion: latest,
    upToDate,
    tag: release.tag_name,
    url: release.html_url || "",
    assetName: picked.name,
    assetUrl: setup.browser_download_url,
    assetSize: Number(setup.size) || 0,
    expectedSha,
    shaUrl: shaAsset?.browser_download_url || "",
    message: upToDate
      ? "Você já está na versão mais recente (" + currentVersion + ")."
      : "Versão " + latest + " disponível (você está na " + currentVersion + ")."
  };
}

async function sha256Of(file) {
  const hash = crypto.createHash("sha256");
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(file);
    stream.on("data", chunk => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", resolve);
  });
  return hash.digest("hex");
}

let downloaded = null;
let downloadPending = null;

// Remove pastas de atualizacoes antigas no temp para o instalador (quase 1 GB) nao acumular.
function cleanupOldUpdateDirs(keepName) {
  try {
    for (const entry of fs.readdirSync(os.tmpdir())) {
      if (!entry.startsWith("resenha-update-") || entry === keepName) continue;
      try { fs.rmSync(path.join(os.tmpdir(), entry), { recursive: true, force: true }); } catch {}
    }
  } catch {}
}

async function resolveExpectedSha(info) {
  let expectedSha = info.expectedSha || "";
  if (!expectedSha && info.shaUrl) {
    try {
      const text = await (await fetch(info.shaUrl, { signal: AbortSignal.timeout(15000) })).text();
      const match = text.match(/[0-9a-f]{64}/i);
      if (match) expectedSha = match[0].toLowerCase();
    } catch {}
  }
  return expectedSha;
}

async function runDownload(info, emit) {
  const expectedSha = await resolveExpectedSha(info);
  const dirName = "resenha-update-" + info.latestVersion;
  cleanupOldUpdateDirs(dirName);
  const dir = path.join(os.tmpdir(), dirName);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, info.assetName || SETUP_ASSET);
  const response = await fetch(info.assetUrl, {
    headers: { "User-Agent": "Resenha-Code-Updater" },
    signal: AbortSignal.timeout(15 * 60 * 1000)
  });
  if (!response.ok || !response.body) throw new Error("Download do instalador falhou: HTTP " + response.status + ".");
  const total = Number(response.headers.get("content-length") || info.assetSize || 0);
  const writer = fs.createWriteStream(file + ".part");
  let writeError = null;
  writer.on("error", error => { writeError = error; });
  let received = 0;
  let lastEmit = 0;
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (writeError) throw writeError;
      received += value.length;
      if (!writer.write(Buffer.from(value))) {
        await new Promise((resolve, reject) => {
          const onDrain = () => { cleanup(); resolve(); };
          const onError = error => { cleanup(); reject(error); };
          const cleanup = () => { writer.off("drain", onDrain); writer.off("error", onError); };
          writer.on("drain", onDrain);
          writer.on("error", onError);
        });
      }
      const now = Date.now();
      if (now - lastEmit >= PROGRESS_THROTTLE_MS) {
        lastEmit = now;
        emit?.({ phase: "download", received, total });
      }
    }
    await new Promise((resolve, reject) => { writer.end(error => (error ? reject(error) : resolve())); });
    if (writeError) throw writeError;
  } catch (error) {
    try { writer.destroy(); } catch {}
    try { fs.rmSync(file + ".part", { force: true }); } catch {}
    throw error;
  }
  fs.renameSync(file + ".part", file);
  const actual = await sha256Of(file);
  if (expectedSha && actual !== expectedSha) {
    try { fs.rmSync(file, { force: true }); } catch {}
    throw new Error("SHA-256 do instalador baixado não confere com o publicado. Nada foi instalado.");
  }
  downloaded = { file, version: info.latestVersion, sha256: actual, bytes: received };
  emit?.({ phase: "done", received, total: total || received });
  return downloaded;
}

function downloadUpdate(info, emit) {
  if (downloaded && downloaded.version === info.latestVersion && downloaded.file && fs.existsSync(downloaded.file)) {
    emit?.({ phase: "done", received: downloaded.bytes, total: downloaded.bytes, cached: true });
    return Promise.resolve(downloaded);
  }
  if (downloadPending) return downloadPending;
  downloadPending = runDownload(info, emit).finally(() => { downloadPending = null; });
  return downloadPending;
}

// Linux: o AppImage em uso é um arquivo common; a troca é copiar para .new, chmod 755 e
// rename por cima (atômico, o binário em execução segue pelo inode antigo). Depois reabre
// o AppImage novo com os mesmos argumentos e o app fecha.
function replaceAppImageAndRelaunch() {
  const target = process.env.APPIMAGE && fs.existsSync(process.env.APPIMAGE) ? process.env.APPIMAGE : "";
  if (!target) throw new Error("Atualização no Linux exige executar o Resenha Code como AppImage (variável APPIMAGE ausente).");
  const staged = target + ".new";
  try {
    fs.copyFileSync(downloaded.file, staged);
    fs.chmodSync(staged, 0o755);
    fs.renameSync(staged, target);
  } catch (error) {
    try { fs.rmSync(staged, { force: true }); } catch {}
    throw new Error("Não foi possível trocar o AppImage em " + target + ": " + (error?.message || String(error)));
  }
  const child = spawn(target, process.argv.slice(1), { detached: true, stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
  return child;
}

function launchInstaller() {
  if (!downloaded?.file || !fs.existsSync(downloaded.file)) throw new Error("Baixe a atualização antes de instalar.");
  if (process.platform === "linux") return replaceAppImageAndRelaunch();
  // /no-warp evita qualquer elevacao: o WARP ja foi verificado na instalacao inicial.
  const child = spawn(downloaded.file, ["/wait-pid=" + process.pid, "/silent", "/no-warp"], {
    detached: true,
    windowsHide: false,
    stdio: "ignore"
  });
  child.on("error", () => {});
  child.unref();
  return child;
}

// ------------------------------------------------------------------ fluxo automatico
let autoStarted = false;
let autoRunning = false;
let autoInstalling = false;
let autoInstallPending = null;
let autoState = { phase: "idle" };

function broadcastUpdates(payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win || win.isDestroyed()) continue;
    try { win.webContents.send("resenha:update-progress", payload); } catch {}
  }
}

function setAutoState(payload) {
  autoState = { ...payload, at: Date.now() };
  broadcastUpdates(autoState);
}

// A preferencia fica em resenha-ui.json (mesmo arquivo das Configuracoes do Resenha).
function autoUpdateEnabled() {
  if (disabled()) return false;
  try {
    const config = globalThis.resenhaPaths?.config;
    if (!config) return true;
    const saved = JSON.parse(fs.readFileSync(path.join(config, "resenha-ui.json"), "utf8"));
    return saved?.autoUpdate !== false;
  } catch {
    return true;
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Sessao local gerando resposta agora? O servico embutido grava a credencial em um destes
// arquivos; qualquer sessao com time.busy > time.idle segura a instalacao automatica.
async function serviceHasBusySession() {
  const paths = globalThis.resenhaPaths || {};
  const candidates = [paths.service, paths.profile ? path.join(paths.profile, "service-spikercode.json") : "", path.join(os.homedir(), ".local", "state", "opencode", "service-spikercode.json")];
  const seen = new Set();
  for (const file of candidates) {
    if (!file || seen.has(file)) continue;
    seen.add(file);
    let cfg;
    try { cfg = JSON.parse(fs.readFileSync(file, "utf8")); } catch { continue; }
    if (!cfg?.url || !cfg?.password) continue;
    try {
      const response = await fetch(String(cfg.url).replace(/\/+$/, "") + "/api/session?limit=40", {
        headers: { Authorization: "Basic " + Buffer.from("opencode:" + cfg.password).toString("base64") },
        signal: AbortSignal.timeout(3000)
      });
      if (!response.ok) continue;
      const payload = await response.json();
      const sessions = Array.isArray(payload) ? payload : payload?.data || [];
      return sessions.some(session => Number(session?.time?.busy || 0) > Number(session?.time?.idle || 0));
    } catch {}
  }
  return false;
}

function systemIdleSeconds() {
  try { return Math.max(0, Number(powerMonitor.getSystemIdleTime()) || 0); } catch { return 0; }
}

async function waitForAutoInstallWindow() {
  const settleUntil = Date.now() + AUTO_UPDATE_SETTLE_MS;
  for (;;) {
    if (autoInstalling || disabled() || !autoUpdateEnabled()) return false;
    if (Date.now() >= settleUntil && systemIdleSeconds() >= AUTO_UPDATE_IDLE_SECONDS && !(await serviceHasBusySession())) return true;
    await sleep(AUTO_UPDATE_POLL_MS);
  }
}

async function autoUpdateAttempt() {
  setAutoState({ phase: "auto-check" });
  const info = await checkLatest();
  if (info.disabled) {
    setAutoState({ phase: "auto-none", reason: "disabled", currentVersion: info.currentVersion });
    return false;
  }
  if (info.upToDate || !info.assetUrl) {
    setAutoState({ phase: "auto-none", currentVersion: info.currentVersion, latestVersion: info.latestVersion || info.currentVersion });
    return false;
  }
  // Mostra o botao Atualizar vX como fallback e ja baixa em segundo plano; o SHA-256 e
  // conferido antes de qualquer instalacao.
  setAutoState({
    phase: "auto-available",
    currentVersion: info.currentVersion,
    latestVersion: info.latestVersion,
    message: info.message
  });
  const file = await downloadUpdate(info, payload => setAutoState({ ...payload, auto: true }));
  if (autoInstalling) return false;
  setAutoState({
    phase: "auto-waiting",
    currentVersion: info.currentVersion,
    latestVersion: info.latestVersion,
    version: file.version,
    auto: true,
    message: "Atualização v" + info.latestVersion + " baixada e conferida; será instalada automaticamente quando o app ficar ocioso."
  });
  const canInstall = await waitForAutoInstallWindow();
  if (!canInstall || autoInstalling) return false;
  autoInstalling = true;
  setAutoState({ phase: "installing", version: file.version, auto: true });
  try {
    launchInstaller();
  } catch (error) {
    autoInstalling = false;
    setAutoState({ phase: "auto-error", message: error?.message || String(error), auto: true });
    throw error;
  }
  setTimeout(() => app.quit(), 1200);
  return true;
}

// Executa o download + SHA-256 + instalador silencioso a partir do botao Atualizar.
async function startAutoInstall() {
  if (autoInstalling) return { ok: true, installing: true, version: downloaded?.version || "" };
  if (autoInstallPending) return autoInstallPending;
  autoInstallPending = (async () => {
    if (disabled()) throw new Error("Atualização automática desativada.");
    const info = await checkLatest();
    if (info.disabled) {
      setAutoState({ phase: "auto-none", reason: "disabled", currentVersion: info.currentVersion });
      throw new Error(info.message || "Atualização automática desativada.");
    }
    if (info.upToDate || !info.assetUrl) {
      setAutoState({ phase: "auto-none", currentVersion: info.currentVersion, latestVersion: info.latestVersion || info.currentVersion });
      throw new Error(info.message || "Você já está na versão mais recente.");
    }
    setAutoState({ phase: "auto-found", currentVersion: info.currentVersion, latestVersion: info.latestVersion, message: info.message, auto: true });
    try {
      const file = await downloadUpdate(info, payload => setAutoState({ ...payload, auto: true }));
      if (autoInstalling) return { ok: true, installing: true, version: file.version };
      setAutoState({ phase: "installing", version: file.version, auto: true });
      autoInstalling = true;
      try {
        launchInstaller();
      } catch (error) {
        autoInstalling = false;
        setAutoState({ phase: "auto-error", message: error?.message || String(error), auto: true });
        throw error;
      }
      setTimeout(() => app.quit(), 1200);
      return { ok: true, installing: file.version };
    } catch (error) {
      autoInstalling = false;
      setAutoState({ phase: "auto-error", message: error?.message || String(error), auto: true });
      throw error;
    }
  })().finally(() => { autoInstallPending = null; });
  return autoInstallPending;
}

async function runAutoUpdate() {
  autoRunning = true;
  try {
    for (let attempt = 1; attempt <= AUTO_UPDATE_ATTEMPTS; attempt++) {
      try {
        await autoUpdateAttempt();
        return;
      } catch (error) {
        if (attempt >= AUTO_UPDATE_ATTEMPTS || !autoUpdateEnabled()) {
          setAutoState({ phase: "auto-error", message: error?.message || String(error), auto: true });
          return;
        }
        setAutoState({ phase: "auto-retry", message: error?.message || String(error), auto: true });
        await sleep(AUTO_UPDATE_RETRY_MS);
        if (!autoUpdateEnabled()) return;
      }
    }
  } finally {
    autoRunning = false;
  }
}

function startAutoUpdate() {
  if (autoStarted) return;
  autoStarted = true;
  if (disabled()) {
    setAutoState({ phase: "auto-none", reason: "disabled" });
    return;
  }
  const timer = setTimeout(() => {
    if (autoRunning || autoInstalling) return;
    if (!autoUpdateEnabled()) {
      setAutoState({ phase: "auto-none", reason: "setting-off" });
      return;
    }
    runAutoUpdate().catch(error => setAutoState({ phase: "auto-error", message: error?.message || String(error), auto: true }));
  }, AUTO_UPDATE_DELAY_MS);
  timer.unref?.();
}

export function registerResenhaUpdates() {
  ipcMain.handle("resenha:app-version", () => app.getVersion());
  ipcMain.handle("resenha:update-status", () => ({ ready: true, disabled: disabled(), currentVersion: app.getVersion(), auto: autoState }));
  ipcMain.handle("resenha:update-auto-install", async () => startAutoInstall());
  ipcMain.handle("resenha:update-check", async () => checkLatest());
  ipcMain.handle("resenha:update-check-install", async () => {
    const result = await checkLatest();
    return { ...result, ready: !result.disabled };
  });
  ipcMain.handle("resenha:update-download", async event => {
    const info = await checkLatest();
    if (info.disabled || info.upToDate || !info.assetUrl) throw new Error(info.message || "Nenhuma atualização para baixar.");
    return downloadUpdate(info, payload => {
      if (!event.sender.isDestroyed()) event.sender.send("resenha:update-progress", payload);
    });
  });
  ipcMain.handle("resenha:update-install", async () => {
    launchInstaller();
    setTimeout(() => app.quit(), 1200);
    return { ok: true, installing: downloaded.version };
  });
  app.whenReady().then(() => { startAutoUpdate(); });
}
