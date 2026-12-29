# Créditos e componentes de terceiros

O Resenha Code é um projeto independente construído sobre trabalho aberto de outras pessoas.
Obrigado a todos os autores e comunidades abaixo.

## Base

- **OpenCode 2.5.2 / OpenCode Desktop** — motor de agente, CLI, Electron e base visual.
  Licença MIT. Copyright (c) 2025 opencode. O texto original da licença está preservado em `LICENSE`.

## Componentes incluídos no instalador

- **AutoWARP** (`ckfranckk/autowarp`) — daemon de auto-rotação de IP e continuação automática.
  Licença MIT, incluída em `runtime/autowarp.mjs` e `runtime/autowarp.LICENSE`.
- **whisper.cpp** (`ggml-org/whisper.cpp`, release `b5907`) — transcrição local de voz.
  Licença MIT. Binários e DLLs ficam em `runtime/whisper`.
- **Modelo Whisper large-v3-turbo q5_0** (OpenAI / ggml) — pesos do modelo de ditado offline.
  Distribuído no instalador em `runtime/whisper/models`.
- **Cloudflare WARP** — cliente oficial opcional, baixado pelo instalador quando não está presente.
  O Resenha Code não redistribui o WARP; o instalador usa o MSI oficial da Cloudflare.
- **Biblioteca de skills** — conjunto de skills de terceiros e próprias, empacotado no instalador
  em `runtime/defaults/skills`. Cada skill mantém sua própria autoria e licença quando aplicável.
- **CRACKER SKW v3 (MCP v3.0.0)** (`runtime/skw-cracker`, com fonte em `runtime/skw-cracker/src`) —
  servidor MCP de identificação de proteções e engenharia reversa incorporado ao runtime.
- **Thox UI 2.3 e os pacotes de design & motion** — referências visuais e de animação usadas na
  biblioteca de skills.

## Fontes

- **Inter** — Rasmus Andersson / The Inter Project Authors. SIL Open Font License 1.1.
  (`overlay/renderer/fonts/Inter.ttf`)
- **Silkscreen** — Jason Kottke. SIL Open Font License 1.1.
  (`overlay/renderer/fonts/Silkscreen-*.woff2`)

## Código do Resenha Code

- Interface própria, tema em vidro, aba de Personalização, painel de Contexto com composição de
  consumo, runtime de rede/ditado/computer-use, instalador C# e documentação:
  **Teuzin** e colaboradores, licença MIT.

Se você é autor de algum componente listado aqui e quer ajustar a atribuição ou o link, abra uma
issue no repositório.
