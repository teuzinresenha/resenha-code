// Perfil Proxifier do Resenha Code: regra so para os processos do Resenha
// (ResenhaCode.exe + opencode-cli.exe) via SOCKS5 do Tor local. Nada do resto do PC
// passa pelo proxy. O arquivo .ppx e gerado em texto; se o Proxifier estiver instalado,
// o main abre o app ja com o perfil carregado.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

function findProxifier() {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const candidates = [
    process.env.RESENHA_PROXIFIER_EXE || '',
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Proxifier', 'Proxifier.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Proxifier', 'Proxifier.exe'),
    path.join(local, 'Proxifier', 'Proxifier.exe'),
    '/usr/bin/proxifier'
  ].filter(Boolean);
  return candidates.find(candidate => {
    try { return fs.existsSync(candidate); } catch { return false; }
  }) || '';
}

function xmlEscape(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Estrutura de perfil do Proxifier (Windows, formato v102): um proxy SOCKS5 e uma regra
// por executavel, acima de qualquer regra generica. DNS resolvido no proxy.
function buildProfileXml({ executables = [], socksPort = 9050 } = {}) {
  const apps = executables
    .filter(Boolean)
    .map(exe => '        <Application>' + xmlEscape(exe) + '</Application>')
    .join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<ProxifierProfile version="102" platform="Windows" product_id="0" product_minver="400">',
    '  <Options>',
    '    <General>',
    '      <AutoSaveEnabled>0</AutoSaveEnabled>',
    '    </General>',
    '    <Resolve>',
    '      <ResolveViaProxy>1</ResolveViaProxy>',
    '    </Resolve>',
    '  </Options>',
    '  <ProxyList>',
    '    <Proxy id="100" type="SOCKS5">',
    '      <Address>127.0.0.1</Address>',
    '      <Port>' + Number(socksPort || 9050) + '</Port>',
    '      <OptionForwardDNS>1</OptionForwardDNS>',
    '    </Proxy>',
    '  </ProxyList>',
    '  <RuleList>',
    '    <Rule enabled="true">',
    '      <Name>Resenha Code via Tor</Name>',
    '      <Applications>',
    apps,
    '      </Applications>',
    '      <Action type="Proxy">100</Action>',
    '    </Rule>',
    '  </RuleList>',
    '</ProxifierProfile>',
    ''
  ].join('\n');
}

function generateProfile({ profileDir, executables = [], socksPort = 9050 } = {}) {
  if (!profileDir) throw Error('Pasta de perfil para gerar o .ppx nao informada.');
  const file = path.join(profileDir, 'proxifier-resenha.ppx');
  fs.mkdirSync(profileDir, { recursive: true });
  const xml = buildProfileXml({ executables, socksPort });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, xml, 'utf8');
  fs.renameSync(tmp, file);
  return { file, executables, socksPort, proxifier: findProxifier() };
}

module.exports = { findProxifier, buildProfileXml, generateProfile };
