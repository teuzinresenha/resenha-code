import path from 'node:path';
import {createRequire} from 'node:module';
import {app,shell,session} from 'electron';
const require=createRequire(import.meta.url);
const root=process.env.RESENHA_INSTALL_ROOT||(process.platform==='linux'?path.resolve(process.resourcesPath,'..'):path.resolve(process.resourcesPath,'../..'));
const network=require(path.join(root,'runtime','network.cjs'));
const prepared=await network.prepare({install:root});
for(const [key,value]of Object.entries(prepared.env))process.env[key]=value;
for(const key of ['HTTP_PROXY','HTTPS_PROXY','http_proxy','https_proxy','ALL_PROXY','all_proxy'])if(/^http:\/\/127\.0\.0\.1:17890\/?$/.test(process.env[key]||''))delete process.env[key];
for(const key of ['OPENCODE_CONFIG','OPENCODE_CONFIG_CONTENT','OPENCODE_DESKTOP_TEST_ROOT','OPENCODE_SERVER_URL'])delete process.env[key];
globalThis.resenhaPaths=prepared.paths;
// O bundle compilado do desktop ainda consulta globalThis.archivePaths para fixar o
// XDG_STATE_HOME do servico local; sem o alias ele apaga o XDG do perfil e o CLI grava o
// service-spikercode.json na home, fora do perfil do Resenha.
globalThis.archivePaths=prepared.paths;
// Proxy do app (Tor em http://127.0.0.1:9052): a sessao do Electron (fetch
// do main) sai pelo mesmo proxy do CLI. So o processo do Resenha e afetado; o resto do
// Windows segue direto. socks5h:// do Tor antigo vira socks5:// para o Chromium.
try{
  const proxy=String(process.env.ALL_PROXY||process.env.HTTPS_PROXY||process.env.HTTP_PROXY||'').replace(/^socks5h:\/\//,'socks5://');
  if(/^(?:socks5|http|https):\/\/[^\s]+$/i.test(proxy)){
    app.whenReady().then(()=>{try{session.defaultSession.setProxy({proxyRules:proxy,bypassRules:'<local>;127.0.0.1;localhost'});}catch{}}).catch(()=>{});
  }
}catch{}
if(process.env.RESENHA_SMOKE_TEST==='1'){
  app.setAsDefaultProtocolClient=()=>false;
  app.setLoginItemSettings=()=>{};
  app.setJumpList=()=>{};
  shell.writeShortcutLink=()=>true;
  app.on('browser-window-created',(_event,window)=>{window.show=()=>{};window.showInactive=()=>{};window.hide();});
}
