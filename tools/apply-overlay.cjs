// Aplica o overlay/ e o runtime/ do repositorio sobre uma copia da instalacao base do
// Resenha Code (staging). Usado pelo build do instalador e pelo ambiente de desenvolvimento
// (tools/dev.cjs), para que os dois caminhos apliquem exatamente a mesma identidade.
const fs = require('node:fs');
const path = require('node:path');

// Prefixo de marca legada fica codificado para nao aparecer no codigo publico.
const legacy_brand = Buffer.from('YXJjaGl2ZQ==', 'base64').toString('utf8');
const legacy_cap = legacy_brand.charAt(0).toUpperCase() + legacy_brand.slice(1);
const legacy_upper = legacy_brand.toUpperCase();
const legacy_prefix_re = new RegExp('^' + legacy_brand + '-', 'i');

const REQUIRED = [
  'electron/resources/app/out/main/resenha-custom.js',
  'electron/resources/app/out/main/resenha-env.js',
  'electron/resources/app/out/main/resenha-updates.js',
  'electron/resources/app/out/preload/index.cjs',
  'electron/resources/app/out/renderer/index.html',
  'electron/resources/app/out/renderer/resenha-about.js',
  'electron/resources/app/out/renderer/resenha-about.css',
  'runtime/resenha-mcp.cjs',
  'runtime/resenha-skills.cjs',
  'runtime/plugins/resenha-agents-control.js',
  'runtime/defaults/themes/resenha.json'
];

// Remove arquivos e pastas de marca legada da copia de staging, copia o overlay por cima,
// religa os imports do main e confere que nada obrigatorio ficou faltando.
function applyBrandOverlay(stage, options = {}) {
  const project = options.project || path.resolve(__dirname, '..');
  const log = options.log || (() => {});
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
    if (!fs.existsSync(dir)) return;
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
  if (leftover) throw new Error('main/index.js ainda referencia marca antiga: ' + leftover.length + ' ocorrencia(s)');

  for (const rel of REQUIRED) {
    if (!fs.existsSync(path.join(stage, rel))) throw new Error('overlay de identidade incompleto: ' + rel);
  }
  log('identidade aplicada:', copied, 'arquivo(s) atualizados,', removed, 'legado(s) removidos');
  return { copied, removed };
}

module.exports = { applyBrandOverlay, legacyBrand: legacy_brand, REQUIRED };
