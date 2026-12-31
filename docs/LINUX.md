# Resenha Code no Linux — estado e plano

O port não é reescrita: o código já separa quase tudo por `process.platform`. O que falta
é o empacotamento e as peças que hoje só existem em PowerShell/Windows.

## O que já está pronto no repositório

| Área | Arquivo | Estado |
|---|---|---|
| Perfil XDG e layout AppImage | `runtime/paths.cjs` (linhas 29–66) | Perfil em `~/.local/share/ai.resenha.desktop`, config em `~/.config/resenha`, CLI em `resources/opencode-cli`, node em `runtime/node` |
| Raiz de instalação no Linux | `overlay/main/resenha-env.js` (linha 5) | `resolve(resourcesPath, '..')` → raiz do AppDir |
| Atualizador por plataforma | `runtime/release-asset.cjs` + `overlay/main/resenha-updates.js` | Escolhe `ResenhaCode-Linux-<arch>.AppImage` (x86_64/arm64), confere o `.sha256` publicado e troca o AppImage em uso (`APPIMAGE`) com `rename` atômico, depois reabre |
| Guards de recurso exclusivo do Windows | `runtime/warp.cjs`, `vpn.cjs`, `tor.cjs`, `speech.cjs`, `computer-use.cjs`, `screen-stream.cjs` | Respondem erro claro fora do `win32` em vez de quebrar |
| Script de empacotamento | `tools/linux/build-appimage.sh` | Monta o AppDir a partir do staging do build Windows + Electron Linux + `opencode-cli` Linux + node Linux e chama `appimagetool` |
| Testes | `tests/release-asset.test.cjs` | Contrato de nomes dos assets por plataforma/arquitetura |

Contrato dos assets na release:

- Windows: `ResenhaCode-Setup.exe` + `ResenhaCode-Setup.exe.sha256`
- Linux: `ResenhaCode-Linux-x86_64.AppImage` ou `ResenhaCode-Linux-arm64.AppImage` + `<arquivo>.sha256`

O atualizador confere `digest` do asset (quando o GitHub publica) ou baixa o `.sha256`;
divergência aborta antes de tocar em qualquer arquivo.

## O que falta (ordem de execução)

1. **Build do app no Linux.** Precisa de `electron-v<versão>-linux-x64.zip` da mesma série
   do Electron usado no Windows, o `opencode-cli` Linux (mesma versão do `.exe`), um `node`
   Linux v22+ e o staging do build (`node tools/build-setup-resenha.cjs --stage-only`).
   Comandos, numa máquina Linux:

   ```bash
   # 1) staging a partir de uma instalação Windows válida (stage tem electron/ e runtime/)
   node tools/build-setup-resenha.cjs --stage-only

   # 2) AppImage (requer appimagetool no PATH)
   tools/linux/build-appimage.sh \
     ./stage \
     ./electron-v37-linux-x64 \
     ./opencode-cli-linux \
     ./node-linux-x64 \
     ./dist
   ```

   O script gera `dist/ResenhaCode-Linux-x86_64.AppImage` e o `.sha256` com o nome que
   `runtime/release-asset.cjs` espera.

2. **Validar o AppImage**: `chmod +x dist/ResenhaCode-Linux-x86_64.AppImage && ./dist/ResenhaCode-Linux-x86_64.AppImage`.
   Se o `chrome-sandbox` reclamar de permissão setuid no seu sistema, rode com `--no-sandbox`
   só para teste — o AppImage oficial deve sair com o sandbox ajustado.

3. **Módulos nativos no `runtime/skw-cracker/node_modules`**: qualquer `.node` compilado
   para win32 precisa ser reinstalado no Linux (`npm rebuild` dentro de
   `runtime/skw-cracker` com o node Linux). Isso não é feito pelo build Windows.

4. **Ditado (`runtime/speech.cjs`)**: o download automático do whisper.cpp só existe para
   Windows (linha ~706). No Linux o usuário precisa colocar `whisper-cli` (build Linux do
   whisper.cpp) e `ggml-large-v3-turbo-q5_0.bin` em `runtime/whisper/`; o código já passa
   `LD_LIBRARY_PATH` ao lado do binário (linha ~376). Automatizar o download Linux é o
   próximo passo para paridade total.

5. **Computer-use e screen-stream**: dependem de `user32`/`gdi32` via PowerShell
   (`runtime/computer-use.ps1`, `runtime/screen-stream.ps1`). No Linux precisam de backend
   X11 (`xdotool`/`import`) ou portal Wayland (`org.freedesktop.portal.RemoteDesktop`,
   PipeWire para captura). Hoje respondem erro claro de plataforma.

6. **WARP/VPN/Tor**: `tor.cjs` e `warp.cjs` só procuram executáveis `.exe` e usam
   `taskkill`; no Linux o `tor` do sistema existe em `/usr/bin/tor` e o `warp-cli` em
   `/usr/bin/warp-cli`. Ajustar os caminhos e a detecção de processo (`pgrep`) é trabalho
   pequeno, mas precisa ser feito e testado numa máquina Linux.

7. **Launchers e atalhos**: `launchers/*.{cmd,vbs,bat}` e `tools/setup/*.cs` são Windows-only.
   No Linux o `.desktop` do AppImage substitui esses arquivos; não há instalador C#.

8. **Pacote `.deb`**: depois do AppImage validado, gerar com `electron-builder --linux deb`
   ou `dpkg-deb` a partir do mesmo AppDir. Não incluído ainda.

## O que foi verificado nesta máquina (Windows)

- `node --test tests/release-asset.test.cjs` — contrato de assets por plataforma (passa).
- `node --check` em `overlay/main/resenha-updates.js` — sintaxe ok.
- `tools/linux/build-appimage.sh` **não foi executado** (requer Linux + Electron Linux +
  `appimagetool`); o script valida os argumentos e falha com mensagem clara se faltar peça.
