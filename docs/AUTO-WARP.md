# Como usar o AutoWARP (Auto-rotação)

Quando o limite grátis do modelo bate no meio de uma tarefa, o Resenha Code troca o IP pelo
Cloudflare WARP e reenvia sozinho a continuação na mesma conversa. Você não precisa clicar em nada
depois de deixar tudo ligado.

## Antes de começar

1. Instale o Resenha Code com o instalador mais recente da página de
   [Releases](https://github.com/teuzinresenha/resenha-code/releases). O instalador já baixa e
   instala o Cloudflare WARP se ele não estiver na máquina (a menos que você use `/no-warp`).
2. Abra o **Cloudflare WARP** (ícone de nuvem na bandeja do Windows) e deixe **Conectado**. Se ele
   pedir login/aceite na primeira vez, conclua uma vez.
3. Abra o **Resenha Code**.

## Ligar (é só conferir — não fique clicando)

1. Na barrinha do compositor (embaixo da caixa de texto), clique em **Rede**.
2. Marque **Cloudflare WARP**. Se você mudou o método agora, feche e abra o Resenha Code de novo
   para o motor usar o novo caminho de rede.
3. Olhe o botão **Auto-rotação** na mesma barrinha:
   - **Bolinha âmbar acesa e texto âmbar = LIGADO.** Não clique — clicar desliga.
   - Bolinha cinza = desligado; clique uma vez para ligar. Aparece o aviso
     "Auto-rotação ativada (daemon AutoWARP)...".
4. Em instalação nova o AutoWARP já vem **ligado** por padrão. Só clique se a bolinha estiver cinza.

Pronto. Pode usar o chat normalmente.

## O que acontece quando o limite grátis bate

- O daemon percebe o erro de limite na conversa, desconecta e reconecta o WARP até o IP de saída
  mudar, limpa a trava de limite grátis e envia a continuação sozinho
  ("Continue de onde você parou...").
- Se o painel nativo de limite grátis aparecer no lugar do compositor, clique em
  **Já rotacionei · destravar compositor** — ou apenas espere: com o daemon ativo o app recarrega
  sozinho depois que a continuação é enviada.
- Se o mesmo limite voltar 8 vezes seguidas, o daemon pausa de 2 a 10 minutos e retoma sozinho.
  Não é travamento.
- Deixe o Resenha Code aberto na conversa em que o limite bateu.

## Se não estiver indo

- **Instalador antigo:** quem instalou antes de 30/12/2026 está com o build antigo do AutoWARP
  (PID reciclado, daemon preso). Baixe e rode o instalador novo por cima; conversas e configurações
  são preservadas.
- **WARP desligado ou ausente:** abra o Cloudflare WARP e conecte. Sem o `warp-cli.exe` instalado o
  AutoWARP não roda. Caminho padrão: `C:\Program Files\Cloudflare\Cloudflare WARP\warp-cli.exe`.
- **Método errado:** em **Rede**, o método tem que ser **Cloudflare WARP** (não Tor, não VPN
  automática, não comando próprio). Depois de trocar, reinicie o Resenha Code.
- **Desligou sem querer:** o botão **Auto-rotação** é um interruptor. Se a bolinha está cinza,
  clique uma vez para ligar.
- **Erro de limite antigo:** o AutoWARP só age em erros novos, vistos depois que o daemon subiu
  (ignora limites com mais de 15 minutos antes do início). Mande uma mensagem nova e deixe o limite
  bater de novo.
- **Sessão parada há muito tempo:** o daemon varre sessões atualizadas nos últimos 60 minutos.

## Diagnóstico (PowerShell)

```powershell
& "$env:LOCALAPPDATA\Programs\ResenhaCode\runtime\node.exe" "$env:LOCALAPPDATA\Programs\ResenhaCode\runtime\autowarp.mjs" status
& "$env:LOCALAPPDATA\Programs\ResenhaCode\runtime\node.exe" "$env:LOCALAPPDATA\Programs\ResenhaCode\runtime\autowarp.mjs" log 20
```

- `AutoWARP: ATIVO — pid ... — heartbeat ...` = daemon rodando.
- `WARP: Status update: Connected` = WARP conectado.
- `Vigiando: ... [http://127.0.0.1:3108]` = o daemon achou o serviço do Resenha Code.
- `Eventos: ... detectado(s), ... troca(s) de IP, ... continuação(ões)` = o que ele já fez.
- Log completo: `%LOCALAPPDATA%\resenha-autowarp\autowarp.log`.

Se o `status` disser `AutoWARP: parado`, abra o Resenha Code e confira se o botão **Auto-rotação**
está com a bolinha âmbar acesa.
