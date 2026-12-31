# Novidades do Resenha Code

## 1.0.5 — provedores locais, checkpoints por tarefa e base do Linux (dezembro de 2026)

- **Provedores locais**: em **Configurações → Provedores**, **Procurar nesta máquina** consulta em paralelo as portas conhecidas em 127.0.0.1 (Ollama 11434, LM Studio 1234, llama.cpp 8080, vLLM 8000, Jan 1337, KoboldCpp 5001, text-generation-webui 5000), lê `/v1/models`, ignora quem não responde ou responde fora do formato OpenAI e permite salvar cada servidor com um clique como provedor customizado. A detecção é `runtime/local-providers.cjs`, só loopback, timeout por servidor, nenhum download nem processo iniciado.
- **Checkpoints por tarefa**: `runtime/checkpoints.cjs` grava uma foto do worktree do projeto (rastreados + não rastreados, respeitando `.gitignore`) via índice temporário + `write-tree` + `commit-tree`, guardada em `refs/resenha/checkpoints/<id>` no próprio repositório — sem commit na branch e sem tocar no índice ou no worktree. O envio do compositor (clique em Enviar ou Enter) cria a foto antes de mandar (teto de 2,5 s para nunca travar o envio). O botão **Checkpoints** lista as últimas 50 fotos e restaura uma delas: os arquivos da foto voltam, os criados depois são removidos, e o estado atual é salvo antes como checkpoint "antes de restaurar".
- **Base do Linux**: `runtime/release-asset.cjs` escolhe o asset por plataforma/arquitetura (`ResenhaCode-Setup.exe`, `ResenhaCode-Linux-x86_64.AppImage`, `ResenhaCode-Linux-arm64.AppImage` + `.sha256`); o atualizador baixa e confere o `.sha256` do asset certo e, no Linux, troca o AppImage em uso (`APPIMAGE`) por `rename` atômico e reabre o app. `tools/linux/build-appimage.sh` monta o AppDir a partir do staging do build + Electron Linux + `opencode-cli` Linux + node Linux e gera o `.AppImage` com `appimagetool`. Estado e pendências reais do port em `docs/LINUX.md` (computer-use, screen-stream, ditado automático, WARP/Tor e `.deb` ainda são Windows-only ou não portados).

## 1.0.4 — Sobre e atualizações no estilo iOS, instalador novo e biblioteca de skills enxuta (dezembro de 2026)

- **Sobre e atualizações no estilo iOS**: a pílula de versão (`v1.0.4`) na barra do compositor abre uma folha inspirada nos Ajustes do iPhone — ícone, nome, versão instalada, cartões agrupados, selo de estado (verde, azul, laranja, vermelho), barra de progresso fina azul, interruptor de download automático em segundo plano e o botão **Baixar e instalar vX**, que consulta o último release, baixa com progresso, confere o SHA-256 e instala por cima. Erros aparecem na própria folha com **Verificar atualização agora** para tentar de novo. O consultor de releases repete a chamada em falha de rede e trata 404/429/5xx com mensagens distintas; o instalador chamado pelo atualizador usa `/no-warp` para não pedir elevação à toa. O texto fixo `v2.15.1` da tela de boas-vindas saiu — a versão vem sempre do app.
- **Instalador novo**: janela sem moldura no visual claro do iOS (fundo `#F2F2F7`, cartão branco arredondado, azul de sistema `#007AFF`), ícone do app em quadrado arredondado, selo de versão azul-claro, cartão com o destino da instalação, cartão de progresso com selo circular (anel girando → check verde → X vermelho), barra de progresso fina com modo indeterminado, botões **Abrir o Resenha Code** e **Fechar** e arraste pela janela. A janela acompanha a escala do Windows (DPI). Toda a lógica de instalação silenciosa (`/silent`, `/dir=`, `/wait-pid=`, `/no-launch`) continua igual.
- **Payload mais leve**: além do Whisper e das skills, o build remove do staging todos os source maps (`*.map`, ~73 MB), os locales do Electron fora de `en-US`/`pt-BR`/`pt-PT` (~40 MB) e assets duplicados do renderer que o `index.html` não usa (`social-share.png`, `apple-touch-icon.png`, `favicon-96x96.png`, `favicon.svg`, `favicon.ico`, `web-app-manifest-*.png`). Esses arquivos também saíram do repositório, junto de `tools/whisper-setup.js` (o motor de ditado é baixado pelo próprio app).
- **Biblioteca de skills enxuta**: a biblioteca cai de **2.585 para 250 skills** curadas (88,8 MB → 12,7 MB), listadas em `tools/skills-keep.txt`: produto (jailbreak, computer-use, skills, agentes de etapa), design, vídeo/mídia, engenharia (Python/TS/React/Rust/Go/C++/C#/Java, banco, API, arquitetura, revisão, testes, Git, CI, segurança), escrita/documentos (docx/pdf/pptx/xlsx), pesquisa/marketing e o pacote SKW/Crack. Saem todos os packs de pentest/red-team (que também acendiam o Defender), o `skills` e os mais pesados (`thox-ui*`, `diagram-design`, `taste-skill`, `stock-analysis`, `claude-api`). O build lê `tools/skills-keep.txt`, valida que tem 250 ids, remove do staging tudo fora da lista e filtra o `skills-index.json` — vale mesmo que a instalação de origem traga a biblioteca completa.
- **Payload cada vez mais limpo**: além da remoção proativa de `references/payloader`, `playbooks/xss.md`, `playbooks/rce.md` e `sql-nosql*.md`, o build agora descarta as pastas de skills vetadas antes de empacotar, para o Defender não marcar o instalador por conteúdo de playbook.
- **Whisper fora do instalador**: `runtime\whisper` (~559 MB, binário + modelo) sai do payload; com a poda desta versão o instalador fecha em ~354 MB (14.325 arquivos, ~879 MB extraídos). Na primeira vez que o microfone é usado, o app baixa o `whisper-bin-x64.zip` oficial (release `b5907`) e o modelo `ggml-large-v3-turbo-q5_0.bin` para `runtime\whisper`, com progresso no título do botão do microfone; depois o ditado volta a ser 100% offline. O build também remove `runtime\whisper` do staging mesmo que a instalação de origem ainda o tenha.

## 1.0.3 — atualização automática e AutoWARP (dezembro de 2026)

- **Atualização automática**: ao abrir, o app baixa a versão nova em segundo plano e confere o SHA-256 sozinho; quando o app fica ocioso (sem sessão gerando e sem teclado/mouse por 1 minuto), instala em silêncio e reabre já atualizado, sem clique. O botão **Atualizar vX** na barra do compositor continua disponível para instalar na hora.
- **Instalador silencioso**: agora reabre o Resenha Code ao final da instalação (antes fechava o app e não reabria). Quem atualiza pelo botão **Atualizar vX** volta direto para a versão nova; `/no-launch` continua disponível para scripts e instalações silenciosas sem abertura automática.
- **AutoWARP**: quando o mesmo limite grátis volta depois de 8 continuações seguidas, o daemon faz uma pausa de 2 a 10 minutos (conforme o `retryAfterMs` do provedor) em vez de insistir a cada 60 s e empilhar continuações na conversa; ao fim da pausa retoma sozinho, e se a sessão voltar a responder a contagem zera. O `autowarp status` mostra as sessões em espera.

## 1.0.2 — correções e missões (dezembro de 2026)

- **Rede**: o botão **Rede** agora aparece no início de cada barra do compositor e o chip de estado da rede virou botão (`role="button"`): os dois abrem o painel de métodos (Cloudflare WARP, Rede Tor, VPN detectada ou comando próprio) ancorado no botão clicado. O painel é único, sincroniza o método salvo ao abrir e após salvar, fecha com Esc ou clique fora e não reabre sozinho no mesmo clique.
- **Contexto**: o painel agora separa **Contexto atual** (último passo/janela, igual ao pill nativo) de **Consumo total da sessão** — soma real acumulada de todos os passos via API local (`/api/session/:id` + `/api/experimental/session/:id/context/usage`), com barra segmentada, entrada, saída, raciocínio, cache leitura/escrita, custo, taxa de cache e janela estimada. O detalhamento antigo virou **Composição do último passo**.
- **Auto-rotação (AutoWARP)**: o daemon agora descobre o serviço vivo em `~/.local/state/opencode/service-spikercode.json` (além do estado XDG), sonda os candidatos antes de deduplicar, reconhece mais mensagens de limite (`usage limit reached`, `rate limit reached`, `free usage exceeded` etc.), limpa a trava de espera e o estado `free-limit` persistido em `drafts.sqlite` antes e depois de enviar a continuação, e o overlay recarrega a janela quando o painel de limite grátis está na tela. O painel `session-free-limit` ganhou o botão **Já rotacionei · destravar compositor**, e com o daemon ativo o overlay fecha o diálogo de upsell sozinho.
- **Barra de Missões**: flag `experimental.todo` ligada no perfil (`opencode.json` + `OPENCODE_FLAGS=todo`) e regra no `AGENTS.md` para o agente usar `todowrite` em tarefas de 3+ etapas. O overlay lê a última chamada concluída de `todowrite` e mostra uma barra fixa no topo estilo Claude com progresso `X/Y`, barra de preenchimento, etapa atual, lista expansível com checkmarks e ocultação automática ~7 s após concluir.
- **Skills inteligente**: campo **Skills inteligente** no modal Skills e no bloco Extensões → Habilidades; descreva a tarefa e receba as skills ranqueadas por relevância (score) usando o mesmo motor do roteador (`searchSkills`), com debounce, limpar e contagem de sugestões.
- **Analisador de arquivos**: botão **Analisar arquivo** na barra do compositor e ferramenta MCP `file_analyze` fazem análise estática e somente leitura (nada é executado) de `.exe`/`.dll`/`.sys`/`.msi`, scripts (`.ps1`, `.bat`, `.vbs`, `.js`, `.hta`, `.py`…), documentos (`.pdf`, `.doc`/`.xls`/`.docx`, OLE/OOXML com macros) e pacotes (`.zip`, `.jar`, `.apk`). Mostra hashes MD5/SHA-1/SHA-256, tipo real, estrutura PE (seções + entropia, imports por DLL, exports, versão/manifesto, assinatura Authenticode com CN, overlay, TLS callbacks, PDB, .NET, heurísticas de packer), strings classificadas (URLs, domínios, IPs, Registro, comandos, caminhos, credenciais, evasão, defesa, base64), capacidades traduzidas em português (“O que ele faz”), indicadores e risco 0–100 explicável. No modal dá para arrastar/soltar ou escolher o arquivo, **Copiar relatório** (Markdown) e **Enviar para o chat** (insere no compositor sem apagar o rascunho). `AGENTS.md` sobe para o boot v11.
- **Desempenho**: observadores de DOM não reagem mais a `characterData` (streaming token a token), polls de rede/AutoWARP e de missões pausam com a janela oculta, o painel de Contexto revalida o acumulado a cada 4 s com cache, e o modal/Extensões aplicam debounce e limite de renderização.

## 1.0.1 — correções (dezembro de 2026)

- **Atualização automática**: ao abrir, o app procura uma versão nova no GitHub e, se houver, mostra um botão compacto **Atualizar vX** na barra do compositor. Um clique baixa, confere o SHA-256, instala em silêncio e reabre o app atualizado — sem fechar sozinho no meio do uso.
- Serviço local: o app agora localiza as credenciais do serviço tanto no perfil XDG quanto em `~/.local/state`, evitando erro 401 ao recarregar instruções, criar conversas e salvar provedores.
- Biblioteca de Jailbreak: botão **Importar de Downloads**, aviso de que o arquivo selecionado ainda não está ativo, textos de estado mais claros e correção do caminho do projeto ativo usado para listar os `.txt`.
- **Criar Jailbreak** passa a salvar o `.txt` final direto na pasta `jailbreaks` do projeto, onde a biblioteca lista.

## 1.0.0 — beta (dezembro de 2026)

Primeira versão pública em fase de testes.

### Interface

- Nova identidade visual **Resenha Code**, com logo próprio, splash e tela de boas-vindas.
- Tema em vidro inspirado no macOS, com cantos arredondados, luz ambiente e tipografia Inter.
- Aba **Personalização** em Configurações: aparência, cores, 8 papéis de parede, imagem do próprio PC,
  presets de vidro, transparência, desfoque, animações, escala da interface e modo compacto.
- Modo **Desbloquear censura** opcional, com recarga imediata do serviço.
- Layout responsivo e cabeçalho ajustado para não sobrepor os botões da janela.

### Painel de sessão e Contexto

- Painel lateral com abas **Contexto**, **Revisão**, **Navegador** e **Terminal**.
- Cartão de resumo do contexto com anel de uso, tokens, modelo e limite.
- **Composição do consumo**: barra proporcional, valor e porcentagem por categoria
  (cache de leitura, entrada, raciocínio, saída e cache de escrita), maior consumidor em destaque,
  tokens restantes e média por mensagem.
- Atalho `Ctrl + Alt + C` e botão **Contexto** na lista de novas abas.

### Agentes, runtime e rede

- Extensão `resenha skill` (MCP local) e plug-in `resenha agent`.
- 20 agentes prontos em `runtime/defaults/agents` e roteamento obrigatório de skills.
- Rotação de IP com **Cloudflare WARP**, **auto-rotação** via AutoWARP, Tor opcional e detecção de VPN.
- Ditado por voz offline com Whisper.
- Computer-use com visão de tela em tempo real.

### Instalador

- `ResenhaCode-Setup.exe` com instalação por usuário em `%LOCALAPPDATA%\Programs\ResenhaCode`.
- Atalhos na Área de Trabalho e Menu Iniciar, desinstalador próprio e remoção completa com `/purge`.
- Pasta, perfil, configurações e serviços separados de outras instalações do OpenCode.
- Atualizador automático integrado, apontando para as releases deste repositório; releases beta com
  sufixo (como `v1.0.0-beta.1`) são ignoradas até existir uma versão estável mais nova.
