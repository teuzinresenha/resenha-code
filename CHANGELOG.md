# Novidades do Resenha Code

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
