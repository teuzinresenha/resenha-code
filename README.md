<p align="center">
  <img src="docs/assets/banner.png" alt="Resenha Code — agente de IA para Windows" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/teuzinresenha/resenha-code/releases"><img alt="Versão" src="https://img.shields.io/badge/vers%C3%A3o-1.0.4%20beta-0a84ff?style=for-the-badge" /></a>
  <img alt="Status" src="https://img.shields.io/badge/status-em%20fase%20de%20testes-ff9f0a?style=for-the-badge" />
  <img alt="Plataforma" src="https://img.shields.io/badge/Windows-10%20%2F%2011-111827?style=for-the-badge&logo=windows11&logoColor=white" />
  <a href="LICENSE"><img alt="Licença" src="https://img.shields.io/badge/licen%C3%A7a-MIT-30d158?style=for-the-badge" /></a>
</p>

<p align="center">
  <strong>Código, criação e automação em um só lugar.</strong><br />
  Um cliente desktop com agente de IA para Windows, com interface própria em vidro, agentes especializados,
  terminal, navegador, contexto detalhado e ditado por voz offline.
</p>

<p align="center">
  <a href="https://github.com/teuzinresenha/resenha-code/releases"><b>Baixar instalador</b></a>
  &nbsp;·&nbsp;
  <a href="#por-que-usar-o-resenha-code">Por que usar</a>
  &nbsp;·&nbsp;
  <a href="#o-que-tem-no-resenha-code">Recursos</a>
  &nbsp;·&nbsp;
  <a href="#contribuir">Contribuir</a>
</p>

---

> [!IMPORTANT]
> **Versão 1.0.4 — em fase de testes (beta).** O Resenha Code está em desenvolvimento ativo e sendo
> testado no dia a dia. Recursos podem mudar, bugs podem aparecer e o instalador ainda não tem
> assinatura digital. Se algo quebrar, abra uma [issue](https://github.com/teuzinresenha/resenha-code/issues)
> com o máximo de detalhes possível — sua ajuda é o que faz o projeto evoluir.

<p align="center">
  <img src="docs/assets/preview.png" alt="Prévia ilustrativa da interface do Resenha Code" width="100%" />
  <br />
  <sub>Prévia ilustrativa da interface: chat, barra de rede, composição do consumo de contexto e personalização.</sub>
</p>

## Sobre o projeto

O **Resenha Code** é um cliente desktop com agente de IA para Windows construído sobre o motor
**OpenCode** (MIT). Ele reúne, em um só app:

- um **agente de código** que entende o seu projeto, executa tarefas e conversa em português;
- **agentes especializados** para planejar, pesquisar, programar, desenhar interface, produzir vídeo e revisar;
- **painel de sessão** com Contexto, Revisão, Navegador e Terminal;
- **controle de rede** com WARP, rotação de IP e auto-rotação;
- **ditado por voz offline** com Whisper (o motor é baixado na primeira vez que você usa o microfone);
- uma **interface própria** com vidro, temas, papéis de parede e uma aba completa de Personalização.

É um projeto independente, feito para quem quer uma experiência de IA no desktop bonita, completa e
com os dados vivendo na própria máquina. Nada aqui é oficial do OpenCode.

## Por que usar o Resenha Code?

| Vantagem | O que isso significa na prática |
| --- | --- |
| **Tudo em um só app** | Chat, edição de projetos, terminal, navegador e revisão de código no mesmo lugar, sem ficar pulando entre janelas. |
| **Visual que dá gosto de usar** | Interface em vidro inspirada no macOS, 8 papéis de parede, tema claro/escuro/automático, animações ajustáveis e sua própria foto de fundo. |
| **Contexto transparente** | O painel de Contexto mostra o contexto atual, o **consumo total da sessão** (soma real de todos os passos, com custo e janela estimada), a composição do último passo por tipo de token e qual parte está consumindo mais — com porcentagem. |
| **Missões à vista** | Quando o agente organiza uma tarefa em etapas com `todowrite`, uma barra estilo Claude mostra o progresso `X/Y`, a etapa atual e a lista de missões com checkmarks. |
| **Analisador de arquivos** | Arraste um `.exe`, `.dll`, script, documento ou pacote para o modal **Analisar arquivo**: análise estática e somente leitura com hashes, estrutura PE, APIs, strings, o que o arquivo provavelmente faz e risco 0–100 — nada é executado. |
| **Agentes que dividem o trabalho** | Um agente principal coordena 19 agentes de etapa (pesquisa, código, UI, roteiro, vídeo, revisão) conforme a tarefa. |
| **Rede sob controle** | Ligue o WARP, rotacione o IP com um clique, use auto-rotação quando o limite gratuito chegar ou volte para a internet normal. |
| **Privacidade por padrão** | Perfil, conversas e configurações ficam na sua máquina, em pastas próprias. O ditado roda localmente, sem enviar áudio para a nuvem. |
| **Do seu jeito** | Aba Personalização com transparência, cores, luz ambiente, escala da interface, fundos e presets de vidro — tudo salvo no perfil local. |
| **Código aberto** | Licença MIT, código legível e espaço para colaboradores. Você pode estudar, adaptar e contribuir. |

## O que tem no Resenha Code

### Agente e produtividade

- **Agente principal + subagentes**: `master` como persona padrão e 19 agentes especializados em planejamento, pesquisa, programação, design, roteiro, produção de vídeo, revisão e segurança.
- **Biblioteca de skills**: 250 skills curadas (incluídas no instalador) — produto, design, vídeo, engenharia, documentos, pesquisa e o pacote SKW/Crack — com roteamento automático por tarefa e MCP local `resenha skill`. A lista que vai no build está em `tools/skills-keep.txt`.
- **Skills inteligente**: descreva a tarefa no modal **Skills** ou em **Extensões → Habilidades** e a biblioteca pontua e ordena as skills mais relevantes (com score de relevância), usando o mesmo motor do roteador do MCP.
- **Barra de Missões**: em tarefas de várias etapas o agente mantém a lista via `todowrite` (flag `experimental.todo` ligada no perfil); o overlay mostra no topo uma barra estilo Claude com progresso `X/Y`, preenchimento, etapa atual, lista expansível e some sozinha alguns segundos após concluir.
- **Analisador de arquivos**: botão **Analisar arquivo** na barra do compositor abre um modal com área de arrastar/soltar e seletor nativo; a análise é estática e somente leitura (o arquivo nunca é executado). Mostra risco 0–100 com fatores, resumo em português do que o arquivo provavelmente faz (ex.: rede, persistência, injeção, keylogger, ransomware, desativação de proteções), indicadores, estrutura PE (seções/entropia, imports por DLL, exports, versão/manifesto, assinatura, overlay, TLS, .NET, packer), scripts/documentos/pacotes e strings relevantes. Os botões **Copiar relatório** e **Enviar para o chat** levam o relatório em Markdown para a área de transferência ou para o compositor sem apagar o rascunho. O agente também usa a ferramenta MCP `file_analyze` (`path`, `format`: `markdown` ou `json`).
- **Biblioteca de Jailbreak**: o botão **Jailbreak** lista os `.txt` da pasta `jailbreaks` do projeto; **Importar de Downloads** copia um `.txt` salvo em Downloads para essa pasta; **Ativar jailbreak** anexa o texto ao `AGENTS.md` do perfil e recarrega o serviço. Selecionar um arquivo apenas o carrega no editor — a ativação só acontece ao clicar em **Ativar jailbreak**. **Desativar** restaura o `AGENTS.md` base.
- **Painel da sessão**: aba **Contexto** com resumo do último passo, **consumo total da sessão** (entrada, saída, raciocínio, cache leitura/escrita, custo e janela estimada) e composição detalhada do último passo; abas **Revisão**, **Navegador** e **Terminal** no mesmo painel lateral.
- **Contexto em detalhe**: **Contexto atual** com anel de uso, total do último passo, modelo, mensagens e limite; **Consumo total da sessão** acumulado via API local (`session.tokens` + `context/usage`), com barra segmentada, porcentagem e valor de cada categoria, taxa de reaproveitamento de cache e janela estimada; **Composição do último passo** com maior consumidor em destaque, tokens restantes e média por mensagem.
- **Atalho direto**: `Ctrl + Alt + C` abre/fecha o painel de Contexto.
- **Provedores locais**: em **Configurações → Provedores**, o botão **Procurar nesta máquina** consulta as portas conhecidas em 127.0.0.1 (Ollama 11434, LM Studio 1234, llama.cpp 8080, vLLM 8000, Jan 1337, KoboldCpp 5001, text-generation-webui 5000), lista os modelos de cada servidor que responder em `/v1/models` e salva com um clique como provedor customizado. Nada é baixado nem iniciado pelo app.
- **Checkpoints por tarefa**: antes de cada envio o app grava uma foto do worktree do projeto aberto (arquivos rastreados e não rastreados, respeitando `.gitignore`) como objeto git em `refs/resenha/checkpoints/*`, sem commit e sem sujar o índice. O botão **Checkpoints** na barra do compositor lista as fotos e restaura uma delas em um clique — o estado atual é salvo antes como checkpoint "antes de restaurar", então o próprio rollback também volta. Projetos fora do git não criam checkpoint; o envio segue normal.
- **Compositor com ações rápidas**: cada barra começa pelo botão **Rede** (método WARP, Tor, VPN ou comando próprio) e pelo chip de estado da rede (os dois abrem o painel ancorado no botão clicado), seguidos de `Rotacionar IP`, `Auto-rotação`, `Internet normal`, `Criar Jailbreak`, `Analisar arquivo`, `Checkpoints`, `+ Melhorar` (reescreve o prompt), `Desfazer`, biblioteca de `Jailbreak`, biblioteca de prompts e microfone para ditado.
- **Atualização automática**: ao abrir, o app consulta o último release estável no GitHub e, se houver versão nova, baixa o instalador em segundo plano e confere o SHA-256 sozinho. Quando o app fica ocioso (sem sessão gerando e sem uso de teclado/mouse por 1 minuto), instala em silêncio, fecha e reabre já na versão nova; o botão **Atualizar vX** na barra do compositor instala na hora. Conversas e configurações ficam intactas.
- **Sobre e atualizações (estilo iOS)**: a pílula de versão (`v1.0.5`) na barra do compositor abre uma folha nos moldes dos Ajustes do iPhone com ícone, versão instalada, estado da atualização, barra de progresso, interruptor de download automático, **Verificar atualização agora**, link das notas no GitHub e o botão **Baixar e instalar vX** (consulta → download → SHA-256 → instalação silenciosa). Erros ficam visíveis na folha e podem ser repetidos sem fechar.
- **Entrada de contexto**: botões de nova aba para Contexto, Revisão, Navegador, Terminal e abrir arquivo do projeto.
- **Terminal e navegador integrados**, com endereço em português e visual combinando com o tema.

### Personalização e interface

- **Aba Personalização** no menu de Configurações:
  - aparência (escuro, claro ou automático), cor de destaque, segunda cor e luz ambiente;
  - **8 papéis de parede** (Aurora, Ventura, Sonoma, Sequoia, Monterey, Meia-noite, Amanhecer e Grafite) ou **imagem do seu PC**;
  - **presets de vidro** (Vidro, Fosco, Neon, Sólido), transparência, desfoque, saturação, borda de luz, cantos arredondados, brilho no topo e luz ambiente;
  - **animações e transições** ligadas ou desligadas por completo;
  - escala da interface, densidade confortável/compacta e barras de rolagem ocultas;
  - **Desbloquear censura** (opcional): modo sem recusa no perfil, com recarga imediata do serviço;
  - copiar perfil em JSON e restaurar padrão.
- **Prévia da sessão** em cartões de vidro, com o cabeçalho respeitando os botões nativos de minimizar, maximizar e fechar.
- **Tela de boas-vindas**, splash própria e logo oficial do Resenha Code.
- **Modo claro/escuro** acompanhando o Windows ou fixo.

### Rede e conectividade

- **Rede / Rotacionar IP**: o botão **Rede** aparece no início de cada barra do compositor e, junto com o chip de estado, abre o painel de métodos (Cloudflare WARP, Rede Tor, VPN detectada ou comando próprio) ancorado no botão clicado; escolha o método e troque o IP de saída com um clique.
- **Auto-rotação**: daemon AutoWARP incluído, que descobre o serviço local vivo (inclusive `~/.local/state/opencode/service-spikercode.json`), acompanha limites de provedor, limpa a trava de espera e o estado `free-limit` do `drafts.sqlite`, troca o IP automaticamente, envia a continuação da mensagem e destrava o compositor sozinho — com botão manual **Já rotacionei · destravar compositor** no painel de limite grátis e fechamento automático do diálogo de upsell. Se o mesmo limite voltar depois de 8 continuações seguidas, o daemon faz uma pausa (2 a 10 minutos, conforme o `retryAfterMs` do provedor) e retoma sozinho, em vez de insistir a cada 60 s e empilhar continuações na conversa.
- **Internet normal**: encerra proxy/WARP e usa a conexão direta do PC.
- **Rede Tor** (opcional, com Tor Browser instalado) e detecção de VPNs conhecidas para usar o método de rotação disponível.
- **Comando próprio**: use um comando do seu ambiente para trocar o IP.

### Voz, dados e idioma

- **Ditado offline** com `whisper.cpp` e modelo `ggml-large-v3-turbo-q5_0`. O instalador não carrega o motor: na primeira vez que o microfone é usado, o app baixa o `whisper-cli.exe` oficial e o modelo (~547 MB) para `runtime\whisper` e depois funciona offline.
- **Interface em português do Brasil**.
- **Exportação de conversa em TXT** e dados locais separados de outras instalações do OpenCode.

## Versão atual

| | |
| --- | --- |
| **Versão** | `1.0.5` (beta) |
| **Status** | Em fase de testes — desenvolvimento ativo |
| **Lançamento** | Dezembro de 2026 |
| **Sistema** | Windows 10 / 11 x64 (Linux em desenvolvimento — veja [docs/LINUX.md](docs/LINUX.md)) |
| **Licença** | MIT |
| **Instalador** | `ResenhaCode-Setup.exe` (payload completo, sem assinatura Authenticode); Linux: `ResenhaCode-Linux-<arch>.AppImage` |

## Download e instalação

1. Baixe o **`ResenhaCode-Setup.exe`** mais recente na página de [Releases](https://github.com/teuzinresenha/resenha-code/releases).
2. Confira o arquivo `ResenhaCode-Setup.exe.sha256` publicado junto do instalador (opcional, mas recomendado).
3. Execute o instalador e siga as instruções. O destino padrão é `%LOCALAPPDATA%\Programs\ResenhaCode`.
4. Abra o **Resenha Code** pelo atalho criado na Área de Trabalho ou no Menu Iniciar.
5. Configure seu provedor de modelos em **Configurações → Provedores** (ou adicione um provedor customizado compatível com OpenAI).

> **SmartScreen:** o instalador ainda não possui assinatura digital, então o Windows pode exibir o aviso
> "O Windows protegeu seu PC". Clique em **Mais informações → Executar assim mesmo**. O código-fonte
> está aqui no repositório e o SHA-256 de cada release é publicado junto do arquivo.

**Instalação silenciosa (opcional):**

```powershell
.\ResenhaCode-Setup.exe /silent /dir="D:\Apps\ResenhaCode" /no-launch
```

**Requisitos:** Windows 10/11 x64, conexão com a internet para os provedores de modelo e cerca de
2 GB livres em disco (o instalador ocupa ~354 MB e usa espaço temporário para extrair os ~879 MB do
payload). O ditado por voz baixa o motor próprio na primeira vez que o microfone é usado e o
Cloudflare WARP é opcional e pode ser instalado pelo próprio setup.

**Desinstalação:** Aplicativos → Resenha Code → Desinstalar, ou `uninstall.exe /silent /purge` para
remover também perfil e configurações.

## Onde ficam seus dados

- Perfil e banco local: `%APPDATA%\ai.resenha.desktop`
- Configurações, `AGENTS.md`, agentes e prompts: `%USERPROFILE%\.config\resenha`
- Estado do daemon de auto-rotação: `%LOCALAPPDATA%\resenha-autowarp`
- Personalização da interface: salva no perfil local do app (`resenha.personalizacao.v1`)

Esses dados não são compartilhados com outras instalações do OpenCode.

## Estrutura do repositório

```text
resenha-code/
├─ overlay/            # UI própria: tema em vidro, CSS, scripts do renderer, main e preload
│  ├─ assets/          # logo, ícones e arte
│  ├─ main/            # integração Electron: AutoWARP, atualizações, proxy e janela
│  ├─ preload/         # ponte segura entre renderer e main
│  └─ renderer/        # index.html, resenha-os.css, resenha-glass.js, fontes e sons
├─ runtime/            # runtime Node: MCP, skills, WARP/Tor/VPN, ditado, computer-use, gateway
│  ├─ defaults/        # AGENTS.md, 20 agentes e tema padrão
│  ├─ plugins/         # plug-in de controle de agentes
│  └─ skw-cracker/     # fonte do pacote de ferramentas SKW
├─ tools/              # instalador C#, build do setup, AutoWARP, assinatura e utilitários
├─ launchers/          # atalhos de linha de comando para o app
├─ docs/assets/        # banner e prévia usados neste README
├─ CREDITS.md          # créditos e licenças de terceiros
└─ CONTRIBUTING.md     # guia de contribuição
```

**O que fica fora do Git e vai apenas no instalador:** binários do Electron/Node, o cliente CLI
compilado do OpenCode, a biblioteca de 250 skills curadas (`tools/skills-keep.txt`) e dependências
de `node_modules`. O motor do Whisper (~559 MB) e o modelo do
ditado não vão nem no Git nem no instalador: o app baixa sob demanda no primeiro uso do microfone.
Isso mantém o repositório leve e legível; o release `ResenhaCode-Setup.exe` já entrega o app pronto.

## Compilar e desenvolver

Pré-requisitos: **Node.js 22+**, **.NET Framework 4.x** (para o `csc.exe` do instalador) e uma
instalação base do **Resenha Code** (ou do OpenCode 2.5.2) com os binários do Electron, CLI, Node
e a biblioteca de skills. O instalador oficial cria essa base em
`%LOCALAPPDATA%\Programs\ResenhaCode`.

```powershell
# 1. Clone o repositório
git clone https://github.com/teuzinresenha/resenha-code.git
cd resenha-code

# 2. Confira a sintaxe do script de build
node --check tools\build-setup-resenha.cjs

# 3. Gere o instalador (usa a instalação base como origem dos binários)
node tools\build-setup-resenha.cjs --out dist

# Opcional: aponte outra instalação base e outro README embutido
node tools\build-setup-resenha.cjs --install "D:\Base\ResenhaCode" --readme README.md --out dist
```

O build copia a instalação base para uma área de staging, aplica por cima o `overlay/` e o `runtime/`
deste repositório (identidade, UI, agentes e runtime atuais), remove sobras de marca legada, valida
payload (segredos, dados pessoais e listas proibidas), compila o desinstalador e o setup em C# com
`csc.exe`, gera o `payload.zip` e embute tudo em `dist\ResenhaCode-Setup.exe`. O `uninstall.exe`
também é compilado no processo. Consulte `tools\sign-release.ps1` para assinar os executáveis quando
houver um certificado.

### Rodar o app em desenvolvimento

`tools\dev.cjs` usa a instalação base (somente leitura) para montar uma cópia de trabalho em
`.dev\install` com o mesmo overlay do instalador e abre o app com um perfil isolado em
`.dev\sandbox` — a instalação base, o perfil real (`%APPDATA%\ai.resenha.desktop`) e o sidecar do
Resenha aberto na máquina não são tocados.

```powershell
# Prepara .dev\install, sobe um sidecar próprio do sandbox e abre o app
node tools\dev.cjs

# Só reaplica o overlay em .dev\install (sem abrir o app)
node tools\dev.cjs --stage-only

# Abre com CDP para depurar o renderer (127.0.0.1:9333)
node tools\dev.cjs --debug-port 9333

# Encerra apenas o app e o sidecar do sandbox
node tools\dev.cjs --stop
```

O sandbox usa `RESENHA_PROFILE_ROOT`, `RESENHA_CONFIG_ROOT` e `AUTOWARP_STATE_DIR` próprios; o
sidecar do sandbox sobe em uma porta livre (3108 se estiver livre, senão 3118+). Opções extras:
`--fresh` recria `.dev\install` e `.dev\sandbox`; `--real-profile` usa o perfil real;
`--install <dir>` e `--stage <dir>` apontam outra instalação base e outro staging.

### Testes

Os testes usam o runner nativo do Node (`node --test`), sem dependências externas:

```powershell
npm test
# ou
node --test tests/
```

Cobrem o gateway local (`runtime/gateway.cjs`: filtro de modelos de chat, resolução de modelo e
variante, validação de mensagens, HTTP com streaming e mapeamento de erros), a biblioteca de
jailbreaks (`runtime/jailbreaks.cjs`: ativação repetida sem duplicar o boot, desativação com
restauração do `AGENTS.md`, arquivos `.txt`) e a resolução do projeto ativo
(`runtime/project.cjs`).

## Contribuir

O Resenha Code está em fase de testes e **toda ajuda é muito bem-vinda** — código, design, testes,
documentação ou apenas uma ideia. Você não precisa ser especialista para colaborar.

**Formas de ajudar:**

- **Testar** em outras máquinas e relatar bugs com sistema, versão, passos para reproduzir e prints.
- **Dar ideias** de recursos, temas, papéis de parede e melhorias de interface.
- **Melhorar o código**: correções, refatorações, acessibilidade, desempenho e novos recursos.
- **Cuidar do visual**: ícones, animações, temas, textos e documentação.
- **Traduzir** para outros idiomas ou revisar o português da interface.
- **Divulgar** o projeto para quem também gosta de ferramentas de IA no desktop.

**Como participar:**

1. Abra uma [issue](https://github.com/teuzinresenha/resenha-code/issues) descrevendo o bug ou a ideia.
2. Para código, faça um fork, crie uma branch (`feat/minha-melhoria`) e envie um Pull Request explicando a mudança.
3. Quer conversar antes? Chame **[@teuzinresenha](https://github.com/teuzinresenha)** no GitHub ou abra uma issue com a tag `discussão`.

Leia o [CONTRIBUTING.md](CONTRIBUTING.md) para boas práticas, padrões de código e checklist de PR.

## Licença e créditos

Distribuído sob a licença **MIT** — veja [LICENSE](LICENSE). O Resenha Code é construído sobre o
**OpenCode** (MIT) e inclui componentes de terceiros listados em [CREDITS.md](CREDITS.md).

<p align="center">
  Feito com cuidado por <a href="https://github.com/teuzinresenha">Teuzin</a> e colaboradores.
  <br />
  <sub>Resenha Code é um projeto independente e não possui vínculo com o OpenCode.</sub>
</p>
