'use strict';
// Regras do analisador de arquivos: capacidades, APIs, strings, scripts, documentos e risco.
// Tudo estatico e heuristico: o alvo nunca e executado.

const SEV_LABELS = ['info', 'baixo', 'médio', 'alto', 'crítico'];
const MAX_PER_CATEGORY = 120;

const CAP_DEFS = {
  network: { title: 'Rede e comunicação', severity: 2, risk: 2, order: 10, summary: 'Usa a rede para se comunicar, baixar ou enviar dados.' },
  persistence: { title: 'Persistência e inicialização automática', severity: 3, risk: 14, order: 20, summary: 'Cria mecanismos para rodar sozinho (Registro Run/RunOnce, serviço, tarefa agendada ou pasta Startup).' },
  exec: { title: 'Execução de comandos e processos', severity: 2, risk: 3, order: 30, summary: 'Pode iniciar outros programas ou comandos do sistema.' },
  injection: { title: 'Injeção em outros processos', severity: 4, risk: 24, order: 40, summary: 'Lê ou escreve memória de outros processos e cria threads remotas (injeção de código).' },
  input: { title: 'Leitura de teclado, clipboard ou janelas', severity: 1, risk: 0, order: 45, summary: 'Usa APIs de teclado, área de transferência ou leitura de janelas.' },
  credential: { title: 'Acesso a credenciais e segredos', severity: 2, risk: 4, order: 50, summary: 'Pode extrair senhas, tokens ou dados protegidos pelo sistema/navegadores.' },
  crypto: { title: 'Criptografia de dados', severity: 2, risk: 2, order: 60, summary: 'Usa criptografia (proteger tráfego/arquivos ou cifrar dados).' },
  ransomware: { title: 'Comportamento de ransomware', severity: 4, risk: 28, order: 70, summary: 'Combina criptografia com varredura de arquivos e mensagens de resgate.' },
  defense_tamper: { title: 'Desativação de proteções', severity: 2, risk: 4, order: 80, summary: 'Tenta desligar antivírus, firewall, logs, sombras de volume ou AMSI/ETW.' },
  service: { title: 'Serviços do Windows', severity: 2, risk: 6, order: 90, summary: 'Instala ou controla serviços do Windows.' },
  privileges: { title: 'Privilégios administrativos', severity: 2, risk: 4, order: 100, summary: 'Manipula tokens e privilégios (elevação ou impersonação).' },
  evasion: { title: 'Evasão de análise (anti-debug/anti-VM)', severity: 2, risk: 4, order: 110, summary: 'Detecta depurador, sandbox ou máquina virtual, ou atrasa/desvia a execução.' },
  dynamic: { title: 'Resolução dinâmica de APIs/DLLs', severity: 1, risk: 1, order: 120, summary: 'Carrega DLLs e resolve funções em tempo de execução (dificulta ver imports).' },
  memory: { title: 'Memória executável dinâmica', severity: 2, risk: 2, order: 130, summary: 'Aloca ou marca memória como executável (shellcode/loader).' },
  files: { title: 'Manipulação de arquivos', severity: 0, risk: 0, order: 140, summary: 'Lê, cria, copia ou apaga arquivos e pastas.' },
  registry: { title: 'Manipulação do Registro', severity: 1, risk: 0, order: 150, summary: 'Lê ou grava chaves do Registro do Windows.' },
  process: { title: 'Descoberta de processos e janelas', severity: 0, risk: 0, order: 160, summary: 'Enumera processos, módulos, threads ou janelas.' },
  systeminfo: { title: 'Coleta de informações do sistema', severity: 0, risk: 0, order: 170, summary: 'Coleta nome do computador, usuário, discos, idioma e versão do Windows.' },
};

// Nomes de API normalizados (sem sufixo A/W) -> capacidade.
const API_CAPS = {};
function mapApis(cap, list) { for (const name of list.split(/\s+/)) if (name) API_CAPS[name] = cap; }

mapApis('network', `wsastartup wsaConnect socket connect send recv sendto recvfrom bind listen accept getaddrinfo gethostbyname gethostbyaddr inet_addr inet_ntoa inet_nto htons ntohs wsasend wsarecv wsasendto wsarecvfrom dnsquery_ dnsqueryex internetopen internetopenurl internetconnect internetreadfile internetwritefile httpsendrequest httpopenrequest httpqueryinfo internetcrackurl internetgetconnectedstate urldownloadtofile urldownloadtocachefile winhttpopen winhttpconnect winhttpsendrequest winhttpopenrequest winhttpreceiveresponse winhttpreaddata winhttpquerydataavailable winhttpwritedata ftpputfile ftpgetfile getadaptersinfo getadaptersaddresses`);
mapApis('dynamic', `loadlibrary loadlibraryex getprocaddress freelibrary getmodulehandle getmodulehandleex ldrdllnotification`);
mapApis('exec', `createprocess createprocessasuser createprocesswithtoken createprocesswithlogon winexec shellexecute shellexecuteex system _popen popen _wsystem`);
mapApis('injection', `openprocess virtualallocex virtualprotectex writeprocessmemory readprocessmemory createremotethread createremotethreadex ntcreatethread ntcreatethreadex zwcreatethreadex rtlcreateuserthread queueuserapc ntqueueapcthread setthreadcontext getthreadcontext ntunmapviewofsection ntmapviewofsection ntcreatesection ntwritevirtualmemory ntreadvirtualmemory ntprotectvirtualmemory ntallocatevirtualmemory ntsuspendprocess ntresumeprocess suspendthread resumethread`);
mapApis('input', `setwindowshookex callnexthookex getasynckeystate getkeystate mapvirtualkey mapvirtualkeyex getkeyboardstate getkeynametext getrawinputdata getclipboarddata setclipboarddata openclipboard enumclipboardformats getwindowtext enumwindows enumdesktopwindows getforegroundwindow getactivewindow blockinput getcursorpos registerrawinputdevices`);
mapApis('credential', `credenumerate credread cryptunprotectdata lsaopenpolicy minidumpwritedump`);
mapApis('crypto', `cryptacquirecontext cryptgenrandom cryptencrypt cryptdecrypt cryptderivekey cryptcreatehash crypthashdata cryptgenkey cryptimportkey cryptexportkey cryptprotectdata bcryptencrypt bcryptdecrypt bcryptgeneratesymmetrickey bcryptopenalgorithmprovider bcryptgenrandom bcryptderivekey ncryptopenstorageprovider ncryptencrypt ncryptdecrypt`);
mapApis('files', `createfile writefile readfile deletefile movefileex movefile copyfile copyfileex setfileattributes findfirstfile findfirstfileex findnextfile findclose createdirectory removedirectory gettemppath gettempfilename getwindowsdirectory getsystemdirectory shgetfolderpath shgetknownfolderpath getmodulefilename getmodulefilenameex setcurrentdirectory getfileattributes getfileattributesex getfileinformationbyhandle createfilemapping mapviewoffile setendoffile getlogicaldrives`);
mapApis('registry', `regsetvalueex regcreatekeyex regopenkeyex regopenkey regqueryvalueex regdeletevalue regdeletekey regdeletekeyex regenumkeyex regenumvalue regclosekey regcreatekey regsetkeyvalue reggetvalue regqueryinfokey regloadkey regsavekey`);
mapApis('service', `createservice openscmanager startservice controlservice changeserviceconfig deleteservice startservicectrldispatcher registerservicectrlhandlerex queryservicestatus enumservicesstatusex`);
mapApis('process', `createtoolhelp32snapshot process32first process32firstw process32next process32nextw module32first module32firstw module32next module32nextw thread32first thread32next enumprocesses enumprocessmodules getprocessimagefilename queryfullprocessimagename getwindowthreadprocessid iswindowvisible getclassname`);
mapApis('systeminfo', `getcomputername getusername gethostname getvolumeinformation getvolumenameforvolumemountpoint globalmemorystatusex getsysteminfo getnativesysteminfo getversion getversionex verifyversioninfo getlocaltime gettimezoneinformation getlocaleinfo getuserdefaultlangid getacp getoemcp getdiskfreespaceex getlogicaldrivestrings`);
mapApis('privileges', `openprocesstoken lookupprivilegevalue adjusttokenprivileges impersonateloggedonuser duplicatetokenex settokeninformation impersonatenamedpipeclient reverttoself`);
mapApis('evasion', `isdebuggerpresent checkremotedebuggerpresent ntqueryinformationprocess zwqueryinformationprocess outputdebugstring gettickcount gettickcount64 queryperformancecounter sleep sleepex findwindow findwindowex ntquerysysteminformation zwquerysysteminformation ntsetinformationthread zwsetinformationthread ntqueryobject ntqueryinformationthread rtlgetversion setunhandledexceptionfilter addvectoredexceptionhandler getlastinputinfo dbgbreakpoint dbguiremotebreakin ntyieldexecution`);
mapApis('defense_tamper', `amsiscanbuffer amsiinitialize amsistart amsiopensession etweventwrite`);
mapApis('memory', `virtualalloc virtualprotect virtualfree virtualquery rtlmovememory`);

const API_KEY_SET = new Set(Object.keys(API_CAPS));

function apiCapFor(name) {
  const low = String(name || '').toLowerCase().replace(/^_+/, '');
  if (!low) return '';
  if (API_CAPS[low]) return API_CAPS[low];
  if (low.length > 3 && (low.endsWith('a') || low.endsWith('w'))) {
    const base = low.slice(0, -1);
    if (API_CAPS[base]) return API_CAPS[base];
  }
  return '';
}

function pushCapped(arr, seen, value, max = MAX_PER_CATEGORY) {
  const v = String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!v || seen.has(v) || arr.length >= max) return false;
  seen.add(v); arr.push(v); return true;
}

const TLD_RE = /\.(?:com|net|org|info|biz|io|co|ru|cn|su|ua|by|kz|ro|xyz|top|site|online|club|shop|store|tech|space|website|fun|icu|live|pro|app|dev|cloud|link|me|tv|cc|ws|tk|ml|ga|cf|gq|pw|br|pt|es|fr|de|it|nl|uk|pl|tr|jp|kr|in|id|ar|mx|cl|ca|au|ch|se|no|fi|dk|cz|gr|hu|ir|pk|bd|vn|th|ph|onion|local|lan|internal|work|network|host|press|wiki|biz|name|mobi|asia|eu|us|gov|edu|mil|int)$/i;
const READ_LIMIT_HINT = 96 * 1024 * 1024;

const CMD_PATTERNS = [
  /\bpowershell(?:\.exe)?\b/i, /\bpwsh(?:\.exe)?\b/i, /\bcmd(?:\.exe)?\s*\/[ck]/i, /\bwscript(?:\.exe)?\b/i,
  /\bcscript(?:\.exe)?\b/i, /\bmshta(?:\.exe)?\b/i, /\brundll32(?:\.exe)?\b/i, /\bregsvr32(?:\.exe)?\b/i,
  /\bcertutil(?:\.exe)?\b/i, /\bbitsadmin(?:\.exe)?\b/i, /\bschtasks(?:\.exe)?\b/i, /\bvssadmin(?:\.exe)?\b/i,
  /\bbcdedit(?:\.exe)?\b/i, /\bwevtutil(?:\.exe)?\b/i, /\bwmic(?:\.exe)?\b/i, /\bnetsh(?:\.exe)?\b/i,
  /\breg(?:\.exe)?\s+(?:add|delete|query|save|restore)\b/i, /\bnet(?:\.exe)?\s+(?:user|localgroup|start|stop|share|use)\b/i,
  /\bsc(?:\.exe)?\s+(?:create|start|stop|delete|config|query)\b/i, /\battrib(?:\.exe)?\b/i, /\bicacls(?:\.exe)?\b/i,
  /\btakeown(?:\.exe)?\b/i, /\btaskkill(?:\.exe)?\b/i, /\bcurl(?:\.exe)?\b/i, /\bwget(?:\.exe)?\b/i,
  /\bmsiexec(?:\.exe)?\b/i, /\bInvoke-(?:WebRequest|Expression|Command)\b/i, /\bFromBase64String\b/i,
  /\bDownloadString\b/i, /\bDownloadFile\b/i, /\bNet\.WebClient\b/i, /-EncodedCommand\b/i, /-WindowStyle\s+Hidden\b/i,
  /\bshadowcopy\s+delete\b/i, /\bprocdump\b/i, /\bmimikatz\b/i, /\bnc(?:\.exe)?\s+-[a-z]*e\b/i
];

const EVASION_RE = /\b(vmware|virtualbox|vboxservice|vboxguest|vboxsf|vboxmouse|vboxdrv|qemu|xentoools|xenbus|hyper-v|sandboxie|sbiedll|cuckoo|wireshark|fiddler|procmon|procexp|process ?hacker|ollydbg|x64dbg|x32dbg|windbg|ida ?pro|ghidra|cheat ?engine|regmon|filemon|any\.run|hybrid-analysis|virus ?total|pestudio|detect it easy|tcpview|autoruns|dumpit|joebox|threat ?analyzer|httpdebugger|apimonitor|pafish)\b/i;
const EVASION_STRONG_RE = /\b(sandboxie|sbiedll|cuckoo|wireshark|x64dbg|x32dbg|ollydbg|procmon|processhacker|vmware|virtualbox|vboxservice|qemu|any\.run|joebox|pafish|dumpit)\b/i;

// Prefiltros baratos: rodam antes das listas de regex por string (desempenho em binarios grandes).
const CMD_HINT_RE = /\b(?:powershell|pwsh|cmd(?:\.exe)?|wscript|cscript|mshta|rundll32|regsvr32|certutil|bitsadmin|schtasks|vssadmin|bcdedit|wevtutil|wmic|netsh|reg|net|sc|attrib|icacls|takeown|taskkill|curl|wget|msiexec|invoke-|frombase64string|downloadstring|downloadfile|net\.webclient|encodedcommand|windowstyle|shadowcopy|procdump|mimikatz|nc)\b|-WindowStyle\s+Hidden|hxxps?:\/\//i;
const DEFENSE_HINT_RE = /vssadmin|wmic|wevtutil|bcdedit|netsh|set-mp|add-mp|disablerealtime|windefend|wdnis|msmpsvc|wscsvc|securityhealth|amsi|etweventwrite|nttraceevent|shadowcopy/i;
const CRED_HINT_RE = /chrome|edge|brave|opera|firefox|login data|local state|logins\.json|key[34]\.db|cookies\.sqlite|wallet\.dat|telegram|tdata|discord|filezilla|recentservers|winscp|mimikatz|sam\\sam|security\\policy/i;

const DEFENSE_PATTERNS = [
  /\bvssadmin(?:\.exe)?\s+delete\s+shadows/i, /\bwmic(?:\.exe)?\s+shadowcopy\s+delete/i,
  /\bwevtutil(?:\.exe)?\s+cl\b/i, /\bbcdedit(?:\.exe)?\s+\/set\b/i,
  /\bnetsh(?:\.exe)?\s+advfirewall\s+set\b/i, /\bSet-MpPreference\b[^\n]{0,120}-(?:Disable|Exclusion)/i,
  /\bAdd-MpPreference\b[^\n]{0,120}-Exclusion/i, /DisableRealtimeMonitoring/i,
  /\bsc(?:\.exe)?\s+(?:stop|delete)\s+(?:WinDefend|WdNisSvc|Sense|MsMpSvc|wscsvc|SecurityHealthService)\b/i,
  /\bAmsiScanBuffer\b|\bamsiInitFailed\b|\bAMSI_RESULT\b/i, /\bEtwEventWrite\b|\bNtTraceEvent\b/i
];

const CREDENTIAL_PATTERNS = [
  /\\Google\\Chrome\\User Data\b/i, /\\Microsoft\\Edge\\User Data\b/i, /\\BraveSoftware\b/i, /\\Opera Software\b/i,
  /\\Mozilla\\Firefox\\Profiles\b/i, /\bLogin Data\b/i, /\bLocal State\b/i, /\blogins\.json\b/i, /\bkey[34]\.db\b/i,
  /\bcookies\.sqlite\b/i, /\bwallet\.dat\b/i, /\\Telegram Desktop\\tdata\\/i,
  /\\Discord\\Local Storage\b/i, /\bFileZilla\b/i, /\brecentservers\.xml\b/i, /\bWinSCP\.ini\b/i,
  /\bmimikatz\b/i, /\bSAM\\SAM\b/i, /\bSECURITY\\Policy\b/i
];

const CRYPTO_TERMS_RE = /\b(ransom|ransomware|decrypt(?:ion)?|encrypt(?:ed|ion)?|bitcoin|btc|monero|xmr|wallet|private key|recover (?:your )?files|your files (?:are|have been)|\.locked|\.encrypted|payment|tor browser)\b/i;

const SCRIPT_LINE_RULES = [
  { re: /\bFromBase64String\b|\-EncodedCommand\b|\-enc\s+[A-Za-z0-9+/=]{16,}/i, cap: 'exec', sev: 3, rule: 'PowerShell com comando codificado em Base64', risk: 6 },
  { re: /Invoke-Expression|\bIEX\s*\(|\|\s*iex\b|\bInvoke-Command\b/i, cap: 'exec', sev: 3, rule: 'Execução dinâmica de string (Invoke-Expression/IEX)', risk: 6 },
  { re: /DownloadString|DownloadFile|Net\.WebClient|Invoke-WebRequest|Start-BitsTransfer|XMLHTTP|WinHttpRequest|Msxml2/i, cap: 'network', sev: 3, rule: 'Download de conteúdo pela rede', risk: 6 },
  { re: /Set-ExecutionPolicy\s+(?:Bypass|Unrestricted)|ExecutionPolicy\s+Bypass/i, cap: 'exec', sev: 2, rule: 'Bypass da política de execução', risk: 3 },
  { re: /-WindowStyle\s+Hidden|-w\s+hidden|WindowStyle\s*=\s*0|Run\s+.*,\s*0\s*,?\s*(?:False)?$/i, cap: 'evasion', sev: 2, rule: 'Execução oculta (janela escondida)', risk: 3 },
  { re: /\bCreateObject\s*\(\s*["'](WScript\.Shell|Shell\.Application|Scripting\.FileSystemObject|MSXML2\.XMLHTTP|WinHttp\.WinHttpRequest|ADODB\.Stream)["']/i, cap: 'exec', sev: 2, rule: 'Objeto COM ativo de shell/rede/arquivo', risk: 3 },
  { re: /\bActiveXObject\s*\(/i, cap: 'exec', sev: 2, rule: 'ActiveXObject (HTA/JScript com controle ActiveX)', risk: 3 },
  { re: /\bcmd(?:\.exe)?\s*\/[ck]|%COMSPEC%|\bStart-Process\b/i, cap: 'exec', sev: 2, rule: 'Abre shell de comando', risk: 2 },
  { re: /\breg(?:\.exe)?\s+add\b|\bNew-ItemProperty\b.*Registry|\bHKCU:\\|\bHKLM:\\/i, cap: 'registry', sev: 2, rule: 'Altera o Registro do Windows', risk: 2 },
  { re: /CurrentVersion\\(?:Run|RunOnce|Policies|Winlogon)|\\Start Menu\\Programs\\Startup/i, cap: 'persistence', sev: 4, rule: 'Persistência via Registro/Startup', risk: 10 },
  { re: /\bschtasks(?:\.exe)?\b|\bRegister-ScheduledTask\b|\bNew-ScheduledTask\b/i, cap: 'persistence', sev: 4, rule: 'Cria tarefa agendada', risk: 10 },
  { re: /\bsc(?:\.exe)?\s+create\b|\bNew-Service\b/i, cap: 'persistence', sev: 4, rule: 'Instala serviço do Windows', risk: 10 },
  { re: /\bvssadmin(?:\.exe)?\s+delete\s+shadows|\bwmic(?:\.exe)?\s+shadowcopy\s+delete|\bwbadmin\b.*delete/i, cap: 'defense_tamper', sev: 4, rule: 'Apaga sombras de volume (impede restauração)', risk: 14 },
  { re: /\bbcdedit(?:\.exe)?\s+\/set\b|\bwevtutil(?:\.exe)?\s+cl\b|\bnetsh(?:\.exe)?\s+advfirewall\s+set\b/i, cap: 'defense_tamper', sev: 4, rule: 'Altera boot, logs ou firewall', risk: 12 },
  { re: /\bSet-MpPreference\b|\bAdd-MpPreference\b|\bDisableRealtimeMonitoring\b|\bStop-Service\s+(?:WinDefend|wscsvc|Sense)/i, cap: 'defense_tamper', sev: 4, rule: 'Desativa/ignora o antivírus', risk: 12 },
  { re: /\bcertutil(?:\.exe)?\b.*-(?:urlcache|decode)|bitsadmin(?:\.exe)?\b.*\/transfer/i, cap: 'network', sev: 3, rule: 'Download via certutil/bitsadmin', risk: 6 },
  { re: /\bInvoke-Mimikatz\b|\bsekurlsa\b|\blsass\b|\bSAM\\SAM\b|\bNTDS\.dit\b/i, cap: 'credential', sev: 4, rule: 'Coleta de credenciais (LSASS/SAM/Mimikatz)', risk: 12 },
  { re: /Get-Process\b.*-Id\s+\$?PID|OpenProcess|WriteProcessMemory|CreateRemoteThread|VirtualAllocEx/i, cap: 'injection', sev: 4, rule: 'Manipulação de memória de outro processo', risk: 12 },
  { re: /\bGetAsyncKeyState\b|\bSetWindowsHookEx\b|\bGetClipboardData\b|\bGetWindowText\b/i, cap: 'credential', sev: 4, rule: 'Gancho de teclado/clipboard/janelas', risk: 10 },
  { re: /\bCryptEncrypt\b|\bCryptDecrypt\b|\bCryptUnprotectData\b|\bBCryptEncrypt\b|\bFromBase64String\b.*\.exe/i, cap: 'crypto', sev: 2, rule: 'Chamadas de criptografia/DPAPI', risk: 2 },
  { re: /\bdel\s+\/[fqs]\b|\bRemove-Item\b.*-Recurse|\brmdir\s+\/s\b|\bformat\s+[a-z]:/i, cap: 'files', sev: 2, rule: 'Apaga arquivos/pastas em massa', risk: 4 },
  { re: /\bshutdown\s+\/[rs]\b|\bRestart-Computer\b|\bStop-Computer\b/i, cap: 'evasion', sev: 2, rule: 'Reinicia/desliga o computador', risk: 3 },
  { re: /\bIsDebuggerPresent\b|\bCheckRemoteDebuggerPresent\b|\bNtQueryInformationProcess\b/i, cap: 'evasion', sev: 3, rule: 'Verificação anti-debug', risk: 4 }
];

function createCollector() {
  const c = {
    urls: [], domains: [], ips: [], registry: [], paths: [], commands: [], emails: [],
    evasion: [], encoding: [], crypto: [], credentials: [], defense: [], apisMentioned: [],
    stats: { ascii: 0, utf16: 0, total: 0, truncated: false },
    evasionTerms: new Set(), _seen: {}, _ev: new Set()
  };
  for (const k of ['urls', 'domains', 'ips', 'registry', 'paths', 'commands', 'emails', 'evasion', 'encoding', 'crypto', 'credentials', 'defense', 'apisMentioned']) c._seen[k] = new Set();
  c.add = function add(raw, offset, enc) {
    if (raw == null) return;
    let text = String(raw).replace(/\0/g, '').trim();
    if (text.length < 4) return;
    if (text.length > 400) text = text.slice(0, 400);
    c.stats.total += 1;
    if (enc === 'ascii') c.stats.ascii += 1; else if (enc === 'utf16') c.stats.utf16 += 1;

    // URLs / IPs / domínios / e-mails (com prefiltros baratos)
    if (text.includes('://') || text.includes('hxxp') || text.includes('HXXP')) {
      const urlMatches = text.match(/\b(?:https?|ftp|ftps|wss?|tcp|udp|socks5?):\/\/[^\s"'<>\\{}|^`\x00-\x1f]{4,300}/gi);
      if (urlMatches) for (const u of urlMatches) { pushCapped(c.urls, c._seen.urls, u); if (/hxxp/i.test(u)) pushCapped(c.commands, c._seen.commands, u); }
      if (/\bhxxps?:\/\//i.test(text)) pushCapped(c.urls, c._seen.urls, text);
    }
    if (text.includes('.')) {
      if (/\d\.\d/.test(text)) {
        const ipMatches = text.match(/(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?![\d.])/g);
        if (ipMatches) for (const ip of ipMatches) {
          const parts = ip.split(':')[0].split('.').map(Number);
          if (parts.every(n => n <= 255) && !(parts[0] === 0 && parts[1] === 0)) pushCapped(c.ips, c._seen.ips, ip);
        }
      }
      if (text.length >= 5 && !/^[A-Za-z]:\\/.test(text)) {
        const dom = text.match(/\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24})\b/gi);
        if (dom) for (const d of dom) { if (TLD_RE.test(d) && !/^\d+(?:\.\d+)+$/.test(d)) pushCapped(c.domains, c._seen.domains, d.toLowerCase()); }
      }
    }
    if (text.includes('@')) {
      const emails = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}/g);
      if (emails) for (const e of emails) pushCapped(c.emails, c._seen.emails, e);
    }

    const hasSlash = text.includes('\\') || text.includes('/');
    // Registro
    if (hasSlash && /HKEY_|HKLM|HKCU|HKCR|HKCC|HKU|SOFTWARE|SYSTEM|CurrentControlSet|Policies|Classes/i.test(text)) {
      const reg = text.match(/\b(?:HKEY_(?:LOCAL_MACHINE|CURRENT_USER|CLASSES_ROOT|USERS|CURRENT_CONFIG)|HKLM|HKCU|HKCR|HKU|HKCC)[\\\/][^\s"'<>|]{2,220}/gi);
      if (reg) for (const r of reg) pushCapped(c.registry, c._seen.registry, r);
      else if (/\b(?:SOFTWARE|SYSTEM)[\\\/](?:Microsoft|CurrentControlSet|Policies|Classes|Wow6432Node)[^\s"'<>|]{2,160}/i.test(text)) {
        pushCapped(c.registry, c._seen.registry, text);
      }
    }

    // Caminhos
    if (hasSlash) {
      const winPaths = text.match(/\b[A-Za-z]:\\(?:[^\\\/"'<>|*?\r\n]{1,80}\\){0,8}[^\\\/"'<>|*?\r\n]{1,100}/g);
      if (winPaths) for (const p of winPaths) pushCapped(c.paths, c._seen.paths, p, 80);
      if (text.includes('%')) {
        const envVars = text.match(/%[A-Za-z_][A-Za-z0-9_]{2,30}%/g);
        if (envVars) for (const v of envVars) pushCapped(c.paths, c._seen.paths, v, 80);
      }
      if (text.startsWith('\\\\')) {
        const unc = text.match(/\\\\[A-Za-z0-9_.-]{2,60}\\[^\s"'<>|]{1,140}/g);
        if (unc) for (const u of unc) pushCapped(c.paths, c._seen.paths, u, 80);
      }
    }

    // Comandos / shells
    if (CMD_HINT_RE.test(text)) {
      for (const re of CMD_PATTERNS) { if (re.test(text)) { pushCapped(c.commands, c._seen.commands, text); break; } }
    }

    // Termos de evasão (anti-VM/anti-análise)
    if (/\b(?:vmware|virtualbox|vbox|qemu|xen|hyper-v|sandbox|sbiedll|cuckoo|wireshark|fiddler|procmon|procexp|process ?hacker|ollydbg|x64dbg|x32dbg|windbg|ida ?pro|ghidra|cheat ?engine|regmon|filemon|any\.run|hybrid-analysis|virus ?total|pestudio|detect it easy|tcpview|autoruns|dumpit|joebox|threat ?analyzer|httpdebugger|apimonitor|pafish)/i.test(text)) {
      const ev = text.match(EVASION_RE);
      if (ev) {
        const strong = EVASION_STRONG_RE.test(text);
        for (const term of ev) c.evasionTerms.add(term.toLowerCase());
        pushCapped(c.evasion, c._seen.evasion, text, 40);
        if (strong && c._ev.size < 2) { c._ev.add(text); }
      }
    }

    // Segurança / defesa
    if (DEFENSE_HINT_RE.test(text)) {
      for (const re of DEFENSE_PATTERNS) { if (re.test(text)) { pushCapped(c.defense, c._seen.defense, text, 40); break; } }
    }

    // Credenciais
    if (CRED_HINT_RE.test(text)) {
      for (const re of CREDENTIAL_PATTERNS) { if (re.test(text)) { pushCapped(c.credentials, c._seen.credentials, text, 40); break; } }
    }

    // Cripto/resgate
    if (CRYPTO_TERMS_RE.test(text)) pushCapped(c.crypto, c._seen.crypto, text, 60);

    // Base64 longo / hex longo
    if (text.length >= 120) {
      const compact = text.replace(/\s+/g, '');
      if (compact.length >= 120 && /^[A-Za-z0-9+/]+={0,2}$/.test(compact) && compact.length <= 400) {
        pushCapped(c.encoding, c._seen.encoding, compact.slice(0, 90) + '… (' + compact.length + ' chars)', 30);
      } else if (compact.length >= 200 && /^[0-9a-fA-F]+$/.test(compact)) {
        pushCapped(c.encoding, c._seen.encoding, compact.slice(0, 90) + '… (' + compact.length + ' chars)', 30);
      }
    }

    // APIs citadas em texto
    if (c.apisMentioned.length < 80 && text.length >= 4) {
      c._apiChecks = (c._apiChecks || 0) + 1;
      if (c._apiChecks <= 60000 && /[A-Za-z_]{4,}/.test(text)) {
        const words = text.match(/[A-Za-z_][A-Za-z0-9_]{3,40}/g);
        if (words) for (const w of words) {
          if (c.apisMentioned.length >= 80) break;
          const cap = apiCapFor(w);
          if (cap) pushCapped(c.apisMentioned, c._seen.apisMentioned, w, 80);
        }
      }
    }
  };
  return c;
}

// Capacidades que só viram achado quando uma combinação/string confirma (evitam ruído de APIs comuns).
const LATENT_CAPS = new Set(['injection', 'credential', 'privileges', 'evasion', 'defense_tamper', 'ransomware', 'memory', 'persistence']);

function createCapStore() {
  const caps = new Map();
  const raw = new Map();
  const ensure = id => {
    const def = CAP_DEFS[id];
    if (!def) return null;
    if (!caps.has(id)) {
      const c = { id, title: def.title, summary: def.summary, order: def.order, risk: def.risk, severity: def.severity, boost: 0, apis: new Set(), strings: new Set(), notes: new Set() };
      const rawSet = raw.get(id);
      if (rawSet) for (const a of rawSet) { if (c.apis.size < 60) c.apis.add(a); }
      caps.set(id, c);
    }
    return caps.get(id);
  };
  return {
    caps, raw, ensure,
    addApi(capId, api) {
      if (!CAP_DEFS[capId]) return;
      let set = raw.get(capId);
      if (!set) { set = new Set(); raw.set(capId, set); }
      if (set.size < 400) set.add(api);
      if (!LATENT_CAPS.has(capId)) { const c = ensure(capId); if (c && c.apis.size < 60) c.apis.add(api); }
    },
    addString(capId, text) { const c = ensure(capId); if (c && c.strings.size < 14) c.strings.add(String(text).slice(0, 220)); },
    note(capId, note) { const c = ensure(capId); if (c && c.notes.size < 12) c.notes.add(note); },
    escalate(capId, sev, note, boost = 0) {
      const c = ensure(capId); if (!c) return;
      if (sev > c.severity) c.severity = Math.min(4, sev);
      if (boost > 0) c.boost = Math.min(14, c.boost + boost);
      if (note) this.note(capId, note);
    },
    has(capId) { return caps.has(capId); },
    get(capId) { return caps.get(capId); },
    rawApis(capId) { const s = raw.get(capId); return s ? Array.from(s) : []; },
    allRawApis() { const out = []; for (const s of raw.values()) for (const a of s) out.push(a); return out; }
  };
}

function applyImportCaps(store, imports) {
  const seen = new Set();
  for (const imp of imports) {
    for (const fn of imp.functions) {
      const cap = apiCapFor(fn);
      if (!cap) continue;
      store.addApi(cap, fn);
      seen.add(cap + ':' + fn.toLowerCase());
    }
  }
  return seen;
}

function apiList(store) {
  return store.allRawApis().map(a => String(a).toLowerCase());
}

function applyStringRules(store, col) {
  // Rede por strings (URLs, domínios, IPs)
  if (col.urls.length || col.domains.length || col.ips.length) {
    const c = store.get('network') || null;
    const apiSeen = !!c && c.apis.size > 0;
    store.addString('network', col.urls[0] || col.domains[0] || col.ips[0]);
    for (const u of col.urls.slice(0, 4)) store.addString('network', u);
    for (const d of col.domains.slice(0, 3)) store.addString('network', d);
    for (const ip of col.ips.slice(0, 3)) store.addString('network', ip);
    const net = store.get('network');
    if (net && !apiSeen) { net.risk = 1; net.severity = 1; store.note('network', 'Endereços/URLs encontrados apenas em texto (sem APIs de rede importadas).'); }
  }
  // Registro: chaves de inicialização automática só viram persistência junto com API de escrita no Registro
  const regWriters = store.rawApis('registry').filter(a => /^(regsetvalueex|regcreatekeyex|regsetkeyvalue|regcreatekey)$/i.test(a));
  const execRun = store.rawApis('exec').some(a => /^(createprocess|createprocessasuser|shellexecute|shellexecuteex|winexec)$/i.test(a));
  for (const r of col.registry) {
    if (/\\(?:Run|RunOnce|RunServices|RunServicesOnce)\b|\\CurrentVersion\\Run\b|\\Explorer\\Shell Folders\b|\\Winlogon\\(?:Shell|Userinit|Notify)\b|\\Image File Execution Options\b|\\AppInit_DLLs\b|\\Start Menu\\Programs\\Startup\b/i.test(r) && regWriters.length) {
      store.addString('persistence', r);
      store.escalate('persistence', 4, 'Chave de inicialização automática no Registro: ' + r, 4);
    } else {
      store.addString('registry', r);
    }
  }
  // Caminhos de credenciais
  for (const s of col.credentials) {
    store.addString('credential', s);
    store.escalate('credential', 4, 'Referência a armazenamento de credenciais/navegador: ' + s.slice(0, 120), 2);
  }
  // Desativação de proteções: só vira capacidade com evidência forte, ou AMSI/ETW combinado com outra capacidade suspeita
  const strongDefenseRe = /\bvssadmin(?:\.exe)?\s+delete\s+shadows|\bwmic(?:\.exe)?\s+shadowcopy\s+delete|\bwbadmin\b.*delete|\bwevtutil(?:\.exe)?\s+cl\b|\bbcdedit(?:\.exe)?\s+\/set\b|\bnetsh(?:\.exe)?\s+advfirewall\s+set\b|\bset-mppreference\b|\badd-mppreference\b|\bdisablerealtimemonitoring\b|\bsc(?:\.exe)?\s+(?:stop|delete)\s+(?:windefend|wdnissvc|sense|msmpsvc|wscsvc|securityhealthservice)\b|\bamsiinitfailed\b|\bstop-service\s+(?:windefend|wscsvc|sense)\b/i;
  const strongDefense = col.defense.filter(s => strongDefenseRe.test(s));
  const weakDefense = col.defense.filter(s => !strongDefenseRe.test(s));
  if (strongDefense.length) {
    for (const s of strongDefense.slice(0, 4)) store.addString('defense_tamper', s);
    store.escalate('defense_tamper', 4, 'Desativação de proteções: ' + strongDefense[0].slice(0, 140) + (strongDefense.length > 1 ? ' (+' + (strongDefense.length - 1) + ')' : ''), 4);
  } else if (weakDefense.length && (store.has('injection') || store.has('credential') || store.has('persistence') || store.has('evasion') || store.has('ransomware'))) {
    for (const s of weakDefense.slice(0, 4)) store.addString('defense_tamper', s);
    store.escalate('defense_tamper', 3, 'Referência a AMSI/ETW junto com outras capacidades suspeitas.', 2);
  }
  // Evasão por strings (precisa de 2+ termos ou 1 termo forte; risco base, sem exagerar)
  const strongEv = col._ev.size > 0;
  if (col.evasion.length && (col.evasionTerms.size >= 2 || strongEv)) {
    for (const s of col.evasion.slice(0, 5)) store.addString('evasion', s);
    store.escalate('evasion', 2, 'Referências a máquinas virtuais/ferramentas de análise (' + Array.from(col.evasionTerms).slice(0, 6).join(', ') + ')', 0);
  }
  // Cripto / resgate: ransomware só com texto de extorsão ou termos fortes (ancora + 2 termos)
  const cryptoText = col.crypto.join('\n');
  const ransomStrong = /your files (?:are|have been|were)|files? (?:are|have been) encrypted|decrypt (?:your|all) files|recover (?:your )?files|readme.*(?:decrypt|restore|recover)|(?:all|your) (?:your )?files (?:were|have been) encrypted/i.test(cryptoText);
  const ransomTerms = new Set();
  for (const s of col.crypto) for (const m of s.toLowerCase().match(/\b(bitcoin|btc|monero|xmr|ransom(?:ware)?|decrypt|encrypted|private key|payment|tor browser|\.locked|\.encrypted|recover files)\b/g) || []) ransomTerms.add(m);
  if (col.crypto.length) for (const s of col.crypto.slice(0, 5)) store.addString('crypto', s);
  const ransomAnchor = /\b(bitcoin|btc|monero|xmr|ransom(?:ware)?)\b/i.test(cryptoText) || /\.locked\b|\.encrypted\b/i.test(cryptoText);
  if (ransomStrong || (ransomAnchor && ransomTerms.size >= 2)) {
    for (const s of col.crypto.slice(0, 5)) store.addString('ransomware', s);
    store.escalate('ransomware', 4, ransomStrong ? 'Texto típico de extorsão/criptografia de arquivos encontrado nas strings.' : 'Termos de resgate/cripto (' + Array.from(ransomTerms).join(', ') + ')', 6);
  }
  // Comandos / shells
  for (const cmd of col.commands) {
    const low = cmd.toLowerCase();
    if (/powershell|pwsh|cmd(?:\.exe)?\s*\/[ck]|wscript|cscript|mshta|rundll32|regsvr32|msiexec/.test(low)) {
      store.addString('exec', cmd);
      const off = /-enc(?:odedcommand)?\b|frombase64string|invoke-expression|\biex\b|downloadstring|downloadfile|-w(?:indowstyle)?\s+hidden|-nop\b|-bypass\b|net\.webclient/.test(low);
      if (off) store.escalate('exec', 3, 'Shell com execução codificada/oculta ou download em memória: ' + cmd.slice(0, 140), 4);
    }
    if (/schtasks|register-scheduledtask|new-scheduledtask|start menu\\programs\\startup/.test(low)) {
      if (execRun || regWriters.length || store.has('persistence')) { store.addString('persistence', cmd); store.escalate('persistence', 4, 'Criação de tarefa agendada/atalho de inicialização: ' + cmd.slice(0, 140), 0); }
    }
    if (/\bsc(?:\.exe)?\s+create\b|new-service\b/.test(low)) { store.addString('service', cmd); store.addString('persistence', cmd); store.escalate('service', 3, '', 0); }
    if (/certutil|bitsadmin|\bcurl\b|\bwget\b/.test(low)) { store.addString('network', cmd); }
    if (/vssadmin|wevtutil|bcdedit|netsh(?:\.exe)?\s+advfirewall|set-mppreference|add-mppreference|shadowcopy\s+delete/.test(low)) store.escalate('defense_tamper', 3, 'Comando de desativação de proteções: ' + cmd.slice(0, 140), 2);
    if (/\breg(?:\.exe)?\s+add\b|new-itemproperty/.test(low)) store.addString('registry', cmd);
    if (/mimikatz|lsass|ntds\.dit|sam\\sam/.test(low)) { store.addString('credential', cmd); store.escalate('credential', 4, '', 4); }
    if (/frombase64string|invoke-expression|\biex\b|downloadstring|downloadfile|webclient/.test(low)) store.escalate('exec', 3, 'Execução/download ofuscado em linha de comando: ' + cmd.slice(0, 140), 4);
  }
  // Strings de evasão também contam como nota se só 1 termo forte
  if (strongEv && !store.has('evasion')) {
    for (const s of col.evasion.slice(0, 4)) store.addString('evasion', s);
    store.escalate('evasion', 2, '', 0);
  }
}

function applyCombos(store, indicators) {
  const list = store.allRawApis().map(a => String(a).toLowerCase());
  const any = re => list.some(a => re.test(a));
  const addInd = (severity, title, detail) => { if (indicators.length < 60 && !indicators.some(i => i.title === title)) indicators.push({ severity, severityLabel: SEV_LABELS[severity] || 'info', title, detail }); };
  const addApisToCap = (capId, names, max = 12) => { const c = store.get(capId); if (c) for (const n of names.slice(0, max)) if (c.apis.size < 60) c.apis.add(n); };

  // Injeção de código
  const openProc = any(/^openprocess$/), writeMem = any(/^writeprocessmemory$/);
  const threadStart = any(/^(createremotethread|createremotethreadex|ntcreatethreadex|rtlcreateuserthread|queueuserapc)$/);
  const ctxHijack = any(/^(setthreadcontext|ntsetcontextthread|suspendthread|resumethread)$/);
  const vAllocEx = any(/^virtualallocex$/), unmap = any(/^ntunmapviewofsection$/);
  if (openProc && writeMem && (threadStart || ctxHijack)) {
    store.escalate('injection', 4, 'OpenProcess + WriteProcessMemory + criação/sequestro de thread: injeção clássica de código.', 6);
    addInd(4, 'Cadeia clássica de injeção de código', 'OpenProcess + WriteProcessMemory + criação de thread remota/contexto (CreateRemoteThread, NtCreateThreadEx, QueueUserAPC ou SetThreadContext).');
  } else if (vAllocEx && writeMem) {
    store.escalate('injection', 4, 'VirtualAllocEx + WriteProcessMemory: grava dados/código dentro de outro processo.', 2);
    addInd(4, 'Escrita em memória de outro processo', 'VirtualAllocEx + WriteProcessMemory permitem gravar código/dados dentro de outro processo.');
  }
  if (unmap && writeMem && ctxHijack) {
    store.escalate('injection', 4, 'NtUnmapViewOfSection + WriteProcessMemory + contexto de thread: possível process hollowing.', 6);
    addInd(4, 'Possível process hollowing', 'NtUnmapViewOfSection + WriteProcessMemory + SetThreadContext/ResumeThread (substituição da imagem de um processo).');
  } else if (any(/^(ntmapviewofsection|ntcreatesection)$/) && any(/^(writeprocessmemory|ntwritevirtualmemory)$/) && threadStart) {
    store.escalate('injection', 4, 'Mapeamento de seção em outro processo + escrita + thread remota (injeção via seção).', 4);
  }

  // Captura de entrada / keylogger
  const keyApi = any(/^(getasynckeystate|setwindowshookex|registerrawinputdevices|getrawinputdata)$/);
  const hookApi = any(/^setwindowshookex$/);
  const scanUi = any(/^(getwindowtext|getclipboarddata|getkeyboardstate|mapvirtualkey|getkeynametext|enumwindows|enumdesktopwindows)$/);
  if ((keyApi && scanUi) || (hookApi && any(/^(getasynckeystate|getkeynametext|mapvirtualkey)$/))) {
    store.escalate('credential', 4, 'Combinação típica de keylogger: gancho/teclado + leitura de janelas/área de transferência.', 10);
    addInd(4, 'Possível keylogger', 'Captura de teclado (GetAsyncKeyState/SetWindowsHookEx/GetRawInputData) junto com leitura de janelas/área de transferência.');
    addApisToCap('credential', store.rawApis('input'));
  }

  // Credenciais / segredos (APIs de alto sinal vs. APIs comuns em software legítimo)
  const credStrings = store.has('credential') && store.get('credential').strings.size > 0;
  const credStrong = Array.from(new Set(list.filter(a => /^(credenumerate|credread|lsaopenpolicy)$/.test(a))));
  const credModerate = Array.from(new Set(list.filter(a => /^(cryptunprotectdata|minidumpwritedump)$/.test(a))));
  if (credStrong.length) {
    const lvl = credStrings || store.has('injection') ? 4 : 3;
    store.escalate('credential', lvl, 'APIs de credenciais/segredos: ' + credStrong.join(', '), lvl === 4 ? 6 : 3);
    addInd(lvl, 'Acesso a credenciais do sistema', 'Usa ' + credStrong.join(', ') + ' — pode ler senhas/tokens armazenados no sistema.');
  }
  if (credModerate.length) {
    const meaningful = credModerate.filter(a => a !== 'minidumpwritedump' || openProc || credStrings);
    if (meaningful.length) {
      const lvl = credStrings || store.has('injection') ? 4 : 2;
      for (const a of meaningful) store.addApi('credential', a);
      store.escalate('credential', lvl, 'APIs de proteção de dados/credenciais: ' + meaningful.join(', ') + (lvl >= 4 ? ' (combinadas com indícios de coleta).' : ' — uso legítimo comum (DPAPI), suspeito se combinado com coleta de navegador/LSASS.'), lvl >= 4 ? 4 : 0);
      if (lvl >= 4) addInd(4, 'Acesso a segredos/credenciais', 'Usa ' + meaningful.join(', ') + ' junto com indícios de coleta de credenciais.');
    }
  }

  // Rede + execução
  const downloadApi = any(/^(urldownloadtofile|urldownloadtocachefile|internetreadfile|winhttpreaddata|winhttpsendrequest|httpsendrequest)$/);
  const execApi = any(/^(createprocess|createprocessasuser|shellexecute|shellexecuteex|winexec)$/);
  if (downloadApi && execApi) {
    store.escalate('network', 3, 'Combina download (WinINet/WinHTTP/URLDownloadToFile) com execução de processos.', 4);
    addInd(3, 'Pode baixar e executar cargas', 'APIs de download junto com CreateProcess/ShellExecute/WinExec — típico de droppers/atualizadores.');
  }

  // Persistência
  const regWrite = any(/^(regsetvalueex|regcreatekeyex|regsetkeyvalue)$/);
  const svcCreate = any(/^(createservice|openscmanager|changeserviceconfig)$/);
  if (store.has('persistence')) {
    if (regWrite) addInd(3, 'Persistência via Registro', 'RegSetValueEx/RegCreateKeyEx permitem gravar chaves Run/RunOnce ou políticas de inicialização.');
    if (svcCreate) addInd(3, 'Persistência via serviço', 'CreateService/OpenSCManager permitem instalar ou alterar serviços do Windows.');
  }

  // Criptografia + arquivos: só vira ransomware com texto de resgate; senão, cifragem suspeita se houver persistência/defesa alterada
  const massFiles = any(/^(findfirstfile|findfirstfileex|findnextfile)$/) && any(/^(deletefile|movefileex|movefile|writefile)$/);
  if (store.has('crypto') && massFiles) {
    if (store.has('ransomware')) {
      store.escalate('ransomware', 4, 'Criptografia + varredura/alteração de arquivos somadas a termos de resgate.', 8);
      addInd(4, 'Potencial rotina de cifragem de arquivos', 'APIs de criptografia junto com enumeração e escrita/exclusão de arquivos e textos de resgate (comportamento de ransomware).');
    } else if (store.has('defense_tamper') || store.has('persistence')) {
      store.escalate('crypto', 3, 'Criptografia + varredura/escrita de arquivos combinada com persistência ou desativação de proteções.', 3);
      addInd(3, 'Cifragem de arquivos com persistência/defesa alterada', 'APIs de criptografia junto com enumeração, escrita e exclusão/movimentação de arquivos, além de persistência ou desativação de proteções — padrão de ransomware.');
    }
  }

  // Privilégios / tokens
  const privStrong = Array.from(new Set(list.filter(a => /^(adjusttokenprivileges|impersonateloggedonuser|duplicatetokenex|settokeninformation|impersonatenamedpipeclient)$/.test(a))));
  if (privStrong.length) {
    const severe = store.has('credential') || store.has('injection');
    store.escalate('privileges', severe ? 3 : 2, 'Manipula privilégios/tokens: ' + privStrong.join(', '), severe ? 2 : 0);
    addInd(severe ? 3 : 2, 'Manipulação de privilégios/tokens', 'Habilita privilégios ou representa outro usuário (' + privStrong.join(', ') + ') — pode ser legítimo (ex.: depurador/gerenciador de tarefas) ou tentativa de elevação.');
  }

  // Evasão / anti-debug
  const antiApis = Array.from(new Set(list.filter(a => /^(isdebuggerpresent|checkremotedebuggerpresent|ntqueryinformationprocess|zwqueryinformationprocess|ntsetinformationthread|zwsetinformationthread|ntqueryobject|ntqueryinformationthread|outputdebugstring|ntquerysysteminformation|zwquerysysteminformation|dbgbreakpoint|dbguiremotebreakin|ntyieldexecution)$/.test(a))));
  if (antiApis.length) {
    const suspicious = store.has('injection') || store.has('credential') || store.has('persistence') || store.has('defense_tamper') || store.has('ransomware');
    const severe = suspicious && antiApis.length >= 3;
    store.escalate('evasion', severe ? 3 : 2, 'APIs de verificação anti-debug: ' + antiApis.slice(0, 8).join(', '), severe ? 3 : 0);
    addInd(severe ? 3 : 2, 'Verificações anti-debug', 'Importa ' + antiApis.length + ' API(s) de anti-debug: ' + antiApis.slice(0, 6).join(', ') + ' (comum em proteções legítimas e em malware).');
  }

  // Memória executável (loader/shellcode): comum em runtimes/JIT; só vira capacidade junto com sinais fortes
  if (any(/^virtualalloc$/) && any(/^virtualprotect$/) && any(/^(getprocaddress|loadlibrary|loadlibraryex)$/)) {
    const strongCtx = store.has('injection') || store.has('persistence') || store.has('defense_tamper') || store.has('ransomware');
    if (strongCtx) {
      for (const a of ['VirtualAlloc', 'VirtualProtect', 'GetProcAddress']) store.addApi('memory', a);
      store.escalate('memory', 3, 'Aloca/ajusta memória executável e resolve funções dinamicamente junto com outras capacidades suspeitas (possível loader/shellcode).', 3);
    }
  }

  // AMSI só conta quando importado junto com capacidade claramente maliciosa (ETW é comum em apps legítimos)
  const amsiApis = Array.from(new Set(list.filter(a => /^(amsiscanbuffer|amsiinitialize|amsiopensession)$/.test(a))));
  if (amsiApis.length && (store.has('injection') || store.has('persistence') || store.has('ransomware'))) {
    store.escalate('defense_tamper', 3, 'Importa APIs de AMSI (' + amsiApis.join(', ') + ') junto com outras capacidades suspeitas.', 2);
  }

  // Resolução dinâmica de APIs (só vira indicador quando há outro sinal forte)
  const dyn = any(/^(loadlibrary|loadlibraryex|getprocaddress|ldrdllnotification)$/);
  if (dyn && (store.has('injection') || store.has('credential') || store.has('persistence') || store.has('defense_tamper') || store.has('evasion'))) {
    addInd(2, 'Resolve funções em tempo de execução', 'LoadLibrary/GetProcAddress escondem os imports reais do binário (comum em loaders e malware).');
  }
}

function applyScriptCaps(store, script, indicators) {
  for (const hit of script.suspicious) {
    store.addString(hit.cap, hit.text);
    store.escalate(hit.cap, hit.sev, hit.rule + ' (linha ' + hit.line + ')', hit.risk || 0);
    if ((hit.risk || 0) >= 6 || hit.sev >= 3) {
      const title = hit.rule;
      if (indicators.length < 60 && !indicators.some(i => i.title === title)) indicators.push({ severity: hit.sev, severityLabel: SEV_LABELS[hit.sev] || 'info', title, detail: 'Linha ' + hit.line + ': ' + hit.text.slice(0, 180) });
    }
  }
}

const SCRIPT_EXT = {
  '.ps1': 'PowerShell', '.psm1': 'PowerShell', '.psd1': 'PowerShell', '.bat': 'Batch', '.cmd': 'Batch',
  '.vbs': 'VBScript', '.vbe': 'VBScript', '.js': 'JScript', '.jse': 'JScript', '.wsf': 'Windows Script File',
  '.hta': 'HTML Application (HTA)', '.py': 'Python', '.sh': 'Shell script', '.bash': 'Shell script',
  '.reg': 'Registro do Windows (.reg)', '.inf': 'INF de instalação', '.scr': 'Script', '.php': 'PHP',
  '.asp': 'ASP', '.aspx': 'ASP.NET', '.jsp': 'JSP', '.rb': 'Ruby', '.pl': 'Perl'
};

function decodeText(buf) {
  if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE) return buf.subarray(2).toString('utf16le');
  if (buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return buf.subarray(3).toString('utf8');
  return buf.toString('utf8');
}

function analyzeScript(buf, ext, collector, store, indicators) {
  const MAX = 4 * 1024 * 1024;
  const view = buf.length > MAX ? buf.subarray(0, MAX) : buf;
  const text = decodeText(view).replace(/\r\n?/g, '\n');
  const language = SCRIPT_EXT[ext] || 'Texto/Script';
  const lines = text.split('\n');
  const suspicious = [];
  const seenRules = new Set();
  const limitLines = Math.min(lines.length, 20000);
  for (let i = 0; i < limitLines; i++) {
    const line = lines[i];
    if (!line) continue;
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.length <= 400) collector.add(trimmed, i, 'ascii');
    else collector.add(trimmed.slice(0, 400), i, 'ascii');
    for (const rule of SCRIPT_LINE_RULES) {
      if (rule.re.test(trimmed)) {
        if (suspicious.length < 80) {
          const key = rule.rule + '|' + trimmed.slice(0, 80);
          if (!seenRules.has(key)) { seenRules.add(key); suspicious.push({ line: i + 1, text: trimmed.slice(0, 220), rule: rule.rule, cap: rule.cap, sev: rule.sev, risk: rule.risk || 0 }); }
        }
      }
    }
  }
  const script = { language, lines: lines.length, chars: text.length, truncated: buf.length > MAX, suspicious };
  applyScriptCaps(store, script, indicators);
  return script;
}

function inspectZip(buf, ext) {
  const entries = [];
  let pos = buf.length - 22;
  const minPos = Math.max(0, buf.length - 22 - 0xFFFF);
  let eocd = -1;
  for (let i = pos; i >= minPos; i--) { if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; } }
  const fmt = ({ '.apk': 'APK (Android)', '.jar': 'JAR (Java)', '.war': 'WAR (Java)', '.docx': 'Documento Word (OOXML)', '.xlsx': 'Planilha Excel (OOXML)', '.pptx': 'Apresentação PowerPoint (OOXML)', '.vsix': 'Pacote VSIX', '.nupkg': 'Pacote NuGet' })[ext] || 'Arquivo ZIP';
  const info = { format: fmt, entries, count: 0, truncated: false, flags: {} };
  if (eocd < 0) { info.truncated = buf.length >= READ_LIMIT_HINT; return info; }
  let total = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  let off = buf.readUInt32LE(eocd + 16);
  info.count = total;
  if (off === 0xFFFFFFFF || total === 0xFFFF) { info.truncated = true; info.count = total; return info; }
  const max = 200;
  let n = 0;
  while (off + 46 <= buf.length && n < max && n < total) {
    if (buf.readUInt32LE(off) !== 0x02014b50) break;
    const comp = buf.readUInt32LE(off + 20);
    const uncomp = buf.readUInt32LE(off + 24);
    const nameLen = buf.readUInt16LE(off + 28), extraLen = buf.readUInt16LE(off + 30), commentLen = buf.readUInt16LE(off + 32);
    const name = buf.toString('utf8', off + 46, Math.min(off + 46 + nameLen, buf.length));
    entries.push({ name: name.slice(0, 220), uncompressedSize: uncomp, compressedSize: comp });
    if (/vbaProject\.bin/i.test(name)) info.flags.macros = true;
    if (/^classes\d*\.dex$/i.test(name)) info.flags.dex = true;
    if (name === 'AndroidManifest.xml') info.flags.manifest = true;
    if (/\.(exe|scr|dll|bat|cmd|ps1|vbs|js|hta|jar)$/i.test(name)) (info.flags.executables = info.flags.executables || []).push(name.slice(0, 120));
    off += 46 + nameLen + extraLen + commentLen;
    n += 1;
  }
  if (info.flags.macros) info.flags.macros = true;
  return info;
}

function inspectPdf(buf) {
  const text = buf.subarray(0, Math.min(buf.length, 8 * 1024 * 1024)).toString('latin1');
  return {
    format: 'Documento PDF',
    flags: {
      javascript: /\/JavaScript\b|\/JS\b/.test(text),
      openAction: /\/OpenAction\b|\/AA\b/.test(text),
      launch: /\/Launch\b/.test(text),
      embedded: /\/EmbeddedFile\b/.test(text),
      uri: /\/URI\b|\/SubmitForm\b/.test(text),
      encrypted: /\/Encrypt\b/.test(text)
    }
  };
}

function inspectOle(buf, ext) {
  const text = buf.subarray(0, Math.min(buf.length, 16 * 1024 * 1024)).toString('latin1');
  const macros = /_VBA_PROJECT|VBAProject|Macros/i.test(text) && !/\.msi$/i.test(ext);
  const fmt = ext === '.msi' ? 'Instalador MSI (OLE)' : ext === '.doc' || ext === '.dot' ? 'Documento Word (OLE)' : ext === '.xls' || ext === '.xlt' ? 'Planilha Excel (OLE)' : ext === '.ppt' || ext === '.pps' ? 'Apresentação PowerPoint (OLE)' : 'Documento OLE (Compound File)';
  return { format: fmt, flags: { macros, embedded: /Package|ObjectPool/i.test(text) } };
}

module.exports = {
  SEV_LABELS, CAP_DEFS, API_CAPS, SCRIPT_EXT,
  apiCapFor, createCollector, createCapStore, applyImportCaps, applyStringRules, applyCombos,
  analyzeScript, applyScriptCaps, inspectZip, inspectPdf, inspectOle, pushCapped, MAX_PER_CATEGORY
};
