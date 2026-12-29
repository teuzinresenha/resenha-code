const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const jailbreaks = require('./jailbreaks.cjs');

const VERSION = '2.15.1';
// Agentes de etapa do produto: selecionaveis no compositor (mode all) e ainda delegaveis
// pelo master como subagentes. O master continua o default_agent.
const STAGE_AGENTS = ['analisador', 'roteirista', 'pesquisador', 'diretor-criativo', 'storyboard', 'prompt-visual', 'gerador-imagens', 'animador', 'locutor', 'trilha-sonora', 'editor-video', 'legendas', 'renderizador', 'publicador', 'programador', 'designer-ui', 'redator', 'revisor', 'seguranca-re'];
const APP_ID = 'ai.resenha.desktop';
const CONFIG_DIRNAME = 'resenha';
const DEFAULT_PORT = 3108;
// Nome do arquivo de estado exigido pelo motor CLI compilado (contrato do binario).
const SERVICE_FILE = Buffer.from('c2VydmljZS1zcGlrZXJjb2RlLmpzb24=', 'base64').toString();
// MCP unico do Resenha Code: agrega as ferramentas nativas e o pacote SKW por proxy.
// Os nomes antigos ficam so na lista de limpeza para migrar configuracoes existentes.
const MCP_NAME = 'resenha skill';
const SKW_MCP_NAME = 'SKW-CRACKER-V3';
// Identificadores de builds anteriores, usados so na limpeza de configuracao.
const legacyName = encoded => Buffer.from(encoded, 'base64').toString();
const LEGACY_MCP_NAMES = [legacyName('c3Bpa2VyLWNoZWF0'), legacyName('YXJ0aXZlLXNraWxscw=='), 'resenha-skills', 'SKW-CRACKER-V2', SKW_MCP_NAME, 'skw-crack-v3-mcp'];
const LEGACY_MCP_COMMAND_RE = new RegExp(legacyName('c3Bpa2VyaW5qZWN0b3J8c3Bpa2VyLWluamVjdG9y'), 'i');
const LEGACY_THEME_FILES = ['resenhacode.json', legacyName('c3Bpa2VyY29kZS5qc29u'), legacyName('YXJ0aXZlLmpzb24=')];
const LEGACY_PLUGIN_FILES = [legacyName('YXJ0aXZlLWFnZW50cy1jb250cm9sLmpz'), 'resenhacode-agents-control.js', legacyName('c3Bpa2VyLWFnZW50cy1jb250cm9sLmpz')];

function resolvePaths(options = {}) {
  const home = options.home || os.homedir();
  const isWindows = process.platform === 'win32';
  const appData = options.appData || process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  // No Linux o layout e XDG: perfil em ~/.local/share/ai.resenha.desktop, config em ~/.config/resenha.
  const defaultProfile = isWindows
    ? path.join(appData, APP_ID)
    : path.join(process.env.XDG_DATA_HOME || path.join(home, '.local', 'share'), APP_ID);
  const profile = options.profile || process.env.RESENHA_PROFILE_ROOT || defaultProfile;
  const install = options.install || path.resolve(__dirname, '..');
  const configHome = isWindows ? path.join(home, '.config') : (process.env.XDG_CONFIG_HOME || path.join(home, '.config'));
  const config = options.config || process.env.RESENHA_CONFIG_ROOT || path.join(configHome, CONFIG_DIRNAME);
  const xdg = path.join(profile, 'xdg');
  const data = path.join(xdg, 'data');
  const localDb = path.join(data, 'opencode', 'opencode-local.db');
  const regularDb = path.join(data, 'opencode', 'opencode.db');
  const seedConfig = options.seedConfig || process.env.RESENHA_SEED_CONFIG || path.join(configHome, 'opencode');
  return {
    home,
    profile,
    install,
    config,
    seedConfig,
    xdg,
    data,
    cache: path.join(xdg, 'cache'),
    state: path.join(xdg, 'state'),
    proxies: path.join(config, 'Proxys'),
    bridgeState: path.join(profile, 'state'),
    // O motor CLI grava e le o proprio estado em XDG_STATE_HOME\opencode.
    service: path.join(xdg, 'state', 'opencode', SERVICE_FILE),
    legacyConfig: path.join(xdg, 'config', 'opencode'),
    database: fs.existsSync(localDb) ? localDb : regularDb,
    // No AppImage Linux o CLI fica em resources/opencode-cli e o node em runtime/node.
    cli: isWindows ? path.join(install, 'electron', 'resources', 'opencode-cli.exe') : path.join(install, 'resources', 'opencode-cli'),
    node: path.join(install, 'runtime', isWindows ? 'node.exe' : 'node'),
    mcpServer: path.join(install, 'runtime', 'resenha-mcp.cjs'),
    skwMcp: path.join(install, 'runtime', 'skw-cracker', 'dist', 'index.js'),
    skillsSource: path.join(install, 'runtime', 'defaults', 'skills')
  };
}

function copyMissing(source, target) {
  if (!fs.existsSync(source)) return;
  if (!fs.existsSync(target)) {
    fs.cpSync(source, target, { recursive: true, errorOnExist: true, force: false });
    return;
  }
  if (fs.statSync(source).isDirectory() && fs.statSync(target).isDirectory()) {
    for (const entry of fs.readdirSync(source)) copyMissing(path.join(source, entry), path.join(target, entry));
  }
}

// Um arquivo so precisa ser reescrito quando muda. Checar tamanho e mtime vem antes de
// ler o conteudo: a biblioteca de skills tem 11.820 arquivos e o startup nao pode reler
// tudo a cada abertura. O destino recem-copiado fica com mtime >= origem e e pulado; um
// build/update novo grava a origem com mtime mais recente e forca a comparacao.
function sameFileContent(from, to) {
  try {
    const a = fs.statSync(from);
    const b = fs.statSync(to);
    if (a.size !== b.size) return false;
    if (b.mtimeMs >= a.mtimeMs) return true;
    return fs.readFileSync(from).compare(fs.readFileSync(to)) === 0;
  } catch { return false; }
}

// Copia a arvore sobrescrevendo arquivos existentes (usado para os defaults do Resenha Code).
function copyOverwrite(source, target) {
  if (!fs.existsSync(source)) return;
  if (!fs.statSync(source).isDirectory()) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (!fs.existsSync(target) || !sameFileContent(source, target)) fs.copyFileSync(source, target);
    return;
  }
  if (!fs.existsSync(target)) {
    fs.cpSync(source, target, { recursive: true });
    return;
  }
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) copyOverwrite(from, to);
    else if (!fs.existsSync(to) || !sameFileContent(from, to)) fs.copyFileSync(from, to);
  }
}

// Um unico MCP local no opencode.json: resenha skill (nativo + SKW por proxy).
// Registros separados de builds antigos (SKW-CRACKER-V2/V3, spiker-*, artive-*) sao removidos.
function embedMcpServer(paths) {
  if (!fs.existsSync(paths.mcpServer)) return;
  for (const name of ['opencode.json', 'opencode.jsonc']) {
    const file = path.join(paths.config, name);
    if (!fs.existsSync(file)) continue;
    let data;
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }
    if (!data || typeof data !== 'object') continue;
    const before = JSON.stringify(data);
    if (!data.mcp || typeof data.mcp !== 'object' || Array.isArray(data.mcp)) data.mcp = {};
    for (const [key, server] of Object.entries(data.mcp)) {
      const command = Array.isArray(server?.command) ? server.command.join(' ') : '';
      const isSkwProxy = /skw-cracker[\\/]dist[\\/]index\.js/i.test(command);
      if (LEGACY_MCP_NAMES.includes(key) || key === MCP_NAME || isSkwProxy || LEGACY_MCP_COMMAND_RE.test(command)) delete data.mcp[key];
    }
    data.mcp[MCP_NAME] = {
      type: 'local',
      command: [paths.node, paths.mcpServer, '--mcp', 'all'],
      enabled: true
    };
    if (JSON.stringify(data) !== before) fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  }
}

// Recursos experimentais do motor usados pelo app: todowrite (barra de Missoes do overlay).
function configureExperimental(paths) {
  const file = path.join(paths.config, 'opencode.json');
  if (!fs.existsSync(file)) return;
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  const before = JSON.stringify(data);
  if (!data.experimental || typeof data.experimental !== 'object' || Array.isArray(data.experimental)) data.experimental = {};
  if (data.experimental.todo !== true) data.experimental.todo = true;
  if (JSON.stringify(data) !== before) {
    fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2) + '\n');
    fs.renameSync(file + '.tmp', file);
  }
}

// Fixa o agente master como padrao do perfil e desabilita build/plan no motor. Os agentes
// de etapa ficam mode subagent: nao aparecem no seletor do compositor (so master aparece) e
// sao delegados pelo master via ferramenta subagent ou chats paralelos pela API local.
function configureAgents(paths) {
  for (const name of ['opencode.json', 'opencode.jsonc']) {
    const file = path.join(paths.config, name);
    if (!fs.existsSync(file)) continue;
    let data;
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
    const before = JSON.stringify(data);
    if (!data.default_agent || data.default_agent === 'build' || data.default_agent === 'plan') data.default_agent = 'master';
    if (!data.agents || typeof data.agents !== 'object' || Array.isArray(data.agents)) data.agents = {};
    for (const id of ['build', 'plan']) {
      const current = data.agents[id];
      data.agents[id] = current && typeof current === 'object' && !Array.isArray(current) ? { ...current, disabled: true } : { disabled: true };
    }
    // Seletor com um unico item: master primary (padrao). Agentes de etapa do produto
    // ficam subagent (delegaveis, fora do seletor); agentes proprios do operador mantem o
    // mode que ele definiu.
    for (const [id, current] of Object.entries(data.agents)) {
      if (id === 'build' || id === 'plan') continue;
      const entry = current && typeof current === 'object' && !Array.isArray(current) ? { ...current } : {};
      if (id === 'master') entry.mode = 'primary';
      else if (STAGE_AGENTS.includes(id)) entry.mode = 'subagent';
      data.agents[id] = entry;
    }
    if (JSON.stringify(data) !== before) fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  }
}

// Arquivos dos agentes de etapa do produto descem para mode subagent na copia do perfil:
// ficam fora do seletor do compositor e seguem delegaveis pelo master. Agente proprio do
// operador nao e reescrito; master sobe para primary quando o frontmatter declara subagent.
function normalizeAgentModes(paths) {
  const dir = path.join(paths.config, 'agents');
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.md')) continue;
    const id = name.slice(0, -3);
    const stage = STAGE_AGENTS.includes(id);
    if (!stage && id !== 'master') continue;
    const file = path.join(dir, name);
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    const next = stage
      ? text.replace(/^mode:\s*(?:subagent|primary|all)\s*$/m, 'mode: subagent')
      : text.replace(/^mode:\s*subagent\s*$/m, 'mode: primary');
    if (next !== text) fs.writeFileSync(file, next, 'utf8');
  }
}

// Esforco escolhido na barra (resenha-ui.json: effort auto|low|medium|high|max) vira o
// variant do agente master no opencode.json. Modelos sem variantes ignoram variant no
// motor; o seletor nativo de variante do compositor continua sendo a fonte por modelo.
function applyEffort(configDir, effort) {
  const file = path.join(configDir, 'opencode.json');
  if (!fs.existsSync(file)) return false;
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return false; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  if (!data.agents || typeof data.agents !== 'object' || Array.isArray(data.agents)) data.agents = {};
  const master = data.agents.master && typeof data.agents.master === 'object' && !Array.isArray(data.agents.master) ? { ...data.agents.master } : {};
  const before = JSON.stringify(master.variant ?? null);
  if (effort && effort !== 'auto') master.variant = effort;
  else delete master.variant;
  if (JSON.stringify(master.variant ?? null) === before) return false;
  data.agents.master = master;
  fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(file + '.tmp', file);
  return true;
}

function initialize(paths) {
  for (const dir of [paths.profile, paths.config, paths.data, paths.state, paths.cache, paths.bridgeState]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // Semeia a partir da configuracao canonica existente do OpenCode. Nunca sobrescreve.
  // Configs com provedores/APIs (config.json, opencode.json, opencode.jsonc) nao sao herdadas:
  // o Resenha Code nasce sem nenhum provedor conectado; o usuario conecta o dele.
  // Skills nao entram no seed: as padrao ficam so na instalacao (runtime/defaults/skills) e
  // sao lidas pelo MCP resenha skill; copia-las para a config inflava o system prompt do CLI.
  for (const name of ['cli.json', 'tui.json', 'agents']) {
    copyMissing(path.join(paths.seedConfig, name), path.join(paths.config, name));
  }

  // Conteudo empacotado do Resenha Code: AGENTS.md, skills, agentes e tema. Sem prompts.
  const defaults = path.join(paths.install, 'runtime', 'defaults');
  const agentsTarget = path.join(paths.config, 'AGENTS.md');
  const agentsDefault = path.join(defaults, 'AGENTS.md');
  // Boots antigos migram uma vez para o boot v11: MCP unico resenha skill (inclui a
  // ferramenta file_analyze), seletor do compositor so com master (agentes de etapa mode
  // subagent, delegados pelo master), orquestracao em chats paralelos com revisao cruzada,
  // skills obrigatorias para todos os agentes, configuracoes nas telas nativas
  // (Preferencias/Aparencia), painel Rede com Tor por proxy HTTP e VPN detectada
  // (WARP/Mullvad/IVPN/Proton/Kaspersky), barra de Missoes via todowrite (experimental.todo)
  // e o analisador de arquivos (botao Analisar arquivo + file_analyze).
  // O bloco de jailbreak ativo e preservado.
  let agentsText = '';
  if (fs.existsSync(agentsTarget)) { try { agentsText = fs.readFileSync(agentsTarget, 'utf8'); } catch {} }
  const oldBoot = !!agentsText && !agentsText.includes('RESENHA-BOOT:11');
  if (!agentsText || oldBoot) {
    let next = fs.existsSync(agentsDefault) ? fs.readFileSync(agentsDefault, 'utf8') : '';
    if (oldBoot) {
      const active = jailbreaks.parseActive(agentsText);
      if (active) next = jailbreaks.buildAgents(next, active);
      const backup = agentsTarget + '.resenha-boot-backup';
      if (fs.existsSync(agentsTarget) && !fs.existsSync(backup)) fs.copyFileSync(agentsTarget, backup);
    }
    if (next && (!fs.existsSync(agentsTarget) || fs.readFileSync(agentsTarget, 'utf8') !== next)) fs.writeFileSync(agentsTarget, next, 'utf8');
  }
  // AGENTS v7 ja existente e do operador: o MCP unico ja cobre o pacote SKW.
  if (fs.existsSync(agentsTarget)) {
    const currentAgents = fs.readFileSync(agentsTarget, 'utf8');
    if (currentAgents.includes('SKW-CRACKER-V2')) fs.writeFileSync(agentsTarget, currentAgents.split('SKW-CRACKER-V2').join(MCP_NAME), 'utf8');
  }
  let savedEffort = '';
  try {
    const savedUi = JSON.parse(fs.readFileSync(path.join(paths.config, 'resenha-ui.json'), 'utf8'));
    if (savedUi && typeof savedUi === 'object') savedEffort = savedUi.effort;
  } catch {}
  copyOverwrite(path.join(defaults, 'agents'), path.join(paths.config, 'agents'));
  normalizeAgentModes(paths);
  copyOverwrite(path.join(defaults, 'themes'), path.join(paths.config, 'themes'));
  for (const legacy of LEGACY_THEME_FILES) {
    fs.rmSync(path.join(paths.config, 'themes', legacy), { force: true });
  }
  // Skills padrao ficam so em runtime/defaults/skills e sao lidas pelo MCP resenha skill.
  // Copias integrais gravadas em config/skills por builds ate 2.10.0 sao podadas (o CLI
  // varre config/skills e injetava as 2.406 skills no system prompt, estourando o
  // contexto); skills proprias ou editadas pelo usuario ficam intactas e mantem o indice.
  const configSkillsDir = path.join(paths.config, 'skills');
  const configSkillsIndex = path.join(paths.config, 'skills-index.json');
  try {
    const skillsLib = require('./resenha-skills.cjs');
    skillsLib.pruneDefaultSkills(path.join(defaults, 'skills'), configSkillsDir);
    let remaining = 0;
    if (fs.existsSync(configSkillsDir)) {
      remaining = fs.readdirSync(configSkillsDir, { withFileTypes: true }).filter(entry => entry.isDirectory() && fs.existsSync(path.join(configSkillsDir, entry.name, 'SKILL.md'))).length;
      if (!remaining && fs.readdirSync(configSkillsDir).length === 0) fs.rmdirSync(configSkillsDir);
    }
    if (remaining > 0 && fs.existsSync(configSkillsDir)) {
      let configIndexStale = !fs.existsSync(configSkillsIndex);
      if (!configIndexStale) {
        try { configIndexStale = fs.statSync(configSkillsIndex).mtimeMs < fs.statSync(configSkillsDir).mtimeMs; } catch { configIndexStale = true; }
      }
      if (configIndexStale) skillsLib.writeSkillsIndex(configSkillsIndex, configSkillsDir);
    } else {
      fs.rmSync(configSkillsIndex, { force: true });
    }
  } catch {}
  for (const legacy of LEGACY_PLUGIN_FILES) {
    fs.rmSync(path.join(paths.config, 'plugins', legacy), { force: true });
  }

  const cliSettings = path.join(paths.config, 'cli.json');
  if (!fs.existsSync(cliSettings)) {
    fs.writeFileSync(cliSettings, JSON.stringify({ theme: { name: 'resenha', mode: 'dark' } }, null, 2));
  } else {
    try {
      const settings = JSON.parse(fs.readFileSync(cliSettings, 'utf8'));
      if (settings?.theme?.name !== 'resenha') {
        settings.theme = { ...(settings.theme || {}), name: 'resenha', mode: settings.theme?.mode || 'dark' };
        fs.writeFileSync(cliSettings, JSON.stringify(settings, null, 2));
      }
    } catch {}
  }

  // Maquina limpa, sem seed do OpenCode: cria o config base para que embedMcpServer e
  // configureAgents tenham onde gravar. Sem isso o app sobe com build/plan visiveis e sem
  // os MCPs de skills.
  const baseConfig = path.join(paths.config, 'opencode.json');
  if (!fs.existsSync(baseConfig) && !fs.existsSync(path.join(paths.config, 'opencode.jsonc'))) {
    fs.writeFileSync(baseConfig, JSON.stringify({}, null, 2) + '\n');
  }
  // Habilita o todowrite (barra de Missoes) e aponta o MCP local unico: resenha skill
  // (node + runtime/resenha-mcp.cjs), que agrega as ferramentas nativas e o pacote SKW.
  // Remove registros legados de builds anteriores.
  configureExperimental(paths);
  embedMcpServer(paths);
  configureAgents(paths);
  if (savedEffort) { try { applyEffort(paths.config, savedEffort); } catch {} }

  const plugin = path.join(paths.config, 'plugins', 'resenha-agents-control.js');
  const template = fs.readFileSync(path.join(paths.install, 'runtime', 'plugins', 'resenha-agents-control.js'), 'utf8');
  const url = require('node:url').pathToFileURL(path.join(paths.install, 'runtime', 'agents-filter.cjs')).href;
  const content = template.replace('__FILTER_MODULE_URL__', url);
  fs.mkdirSync(path.dirname(plugin), { recursive: true });
  if (!fs.existsSync(plugin) || fs.readFileSync(plugin, 'utf8') !== content) {
    if (fs.existsSync(plugin)) {
      const digest = crypto.createHash('sha256').update(fs.readFileSync(plugin)).digest('hex').slice(0, 12);
      const backup = path.join(paths.config, 'migration-backups', VERSION, digest + '-agents-control.js');
      fs.mkdirSync(path.dirname(backup), { recursive: true });
      if (!fs.existsSync(backup)) fs.copyFileSync(plugin, backup);
    }
    fs.writeFileSync(plugin, content);
  }

  // O estado de autenticacao e gravado pelo proprio motor ao subir `opencode-cli serve --service`.
  // Aqui so garantimos o diretorio e removemos estados invalidos de builds antigas (sem url/pid),
  // que fariam o motor falhar com `Invalid URL`.
  fs.mkdirSync(path.dirname(paths.service), { recursive: true });
  if (fs.existsSync(paths.service)) {
    let valid = false;
    try {
      const state = JSON.parse(fs.readFileSync(paths.service, 'utf8'));
      valid = typeof state?.url === 'string' && URL.canParse(state.url) &&
        typeof state?.password === 'string' && state.password.length > 0 &&
        typeof state?.pid === 'number';
    } catch {}
    if (!valid) fs.rmSync(paths.service, { force: true });
  }
  // O binario CLI compilado ainda grava um arquivo de estado legado { password } em
  // ~/.config/resenha. Removemos essa sobra; o estado real fica em XDG_STATE_HOME\opencode.
  const legacyService = path.join(paths.config, SERVICE_FILE);
  if (fs.existsSync(legacyService)) {
    let keep = false;
    try {
      const raw = JSON.parse(fs.readFileSync(legacyService, 'utf8'));
      keep = !!raw && typeof raw.url === 'string' && URL.canParse(raw.url) && typeof raw.pid === 'number';
    } catch {}
    if (!keep) fs.rmSync(legacyService, { force: true });
  }
  return paths;
}

function environment(paths) {
  const env = {
    ...process.env,
    XDG_DATA_HOME: paths.data,
    XDG_CACHE_HOME: paths.cache,
    XDG_STATE_HOME: paths.state,
    XDG_CONFIG_HOME: path.dirname(paths.config),
    OPENCODE_CONFIG_DIR: paths.config,
    OPENCODE_DB: paths.database,
    OPENCODE_DISABLE_AUTOUPDATE: 'true',
    OPENCODE_DISABLE_EMBEDDED_WEB_UI: 'true',
    OPENCODE_TUI_CHANNEL: 'latest',
    RESENHA_INSTALL_ROOT: paths.install,
    RESENHA_PROFILE_ROOT: paths.profile,
    RESENHA_CONFIG_ROOT: paths.config
  };
  const flags = new Set(String(env.OPENCODE_FLAGS || '').split(/[,\s]+/).map(flag => flag.trim()).filter(Boolean));
  flags.add('todo');
  env.OPENCODE_FLAGS = [...flags].join(',');
  for (const name of ['OPENCODE_CONFIG', 'OPENCODE_CONFIG_CONTENT', 'OPENCODE_DESKTOP_TEST_ROOT', 'OPENCODE_SERVER_URL', 'OPENCODE_DESKTOP_USER_DATA']) {
    delete env[name];
  }
  return env;
}

module.exports = { VERSION, APP_ID, CONFIG_DIRNAME, DEFAULT_PORT, SERVICE_FILE, MCP_NAME, SKW_MCP_NAME, LEGACY_MCP_NAMES, LEGACY_THEME_FILES, LEGACY_PLUGIN_FILES, STAGE_AGENTS, resolvePaths, initialize, environment, copyMissing, copyOverwrite, embedMcpServer, configureExperimental, configureAgents, normalizeAgentModes, applyEffort };
