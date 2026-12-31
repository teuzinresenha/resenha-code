#!/usr/bin/env bash
# Monta o AppImage Linux do Resenha Code a partir do staging do build Windows (stage com
# electron/ e runtime/), do Electron Linux da mesma série e dos binários Linux do motor.
#
# Uso:
#   tools/linux/build-appimage.sh STAGE_DIR ELECTRON_LINUX_DIR OPENCODE_CLI_LINUX NODE_LINUX OUT_DIR
#
# STAGE_DIR          stage de tools/build-setup-resenha.cjs (tem electron/ e runtime/)
# ELECTRON_LINUX_DIR pasta extraída de electron-vXX-linux-x64.zip (tem o binário `electron`)
# OPENCODE_CLI_LINUX binário linux do opencode-cli (da release do mesmo motor)
# NODE_LINUX         binário node v22+ para linux (copiado como runtime/node)
# OUT_DIR            destino (gera ResenhaCode-Linux-<arch>.AppImage e .sha256)
#
# Requer: appimagetool no PATH (ou APPIMAGETOOL=/caminho/appimagetool). Roda só em Linux.
set -euo pipefail

if [ "$#" -ne 5 ]; then
  echo "uso: $0 STAGE_DIR ELECTRON_LINUX_DIR OPENCODE_CLI_LINUX NODE_LINUX OUT_DIR" >&2
  exit 2
fi

stage="$1"
electron_linux="$2"
cli_linux="$3"
node_linux="$4"
out_dir="$5"
root="$(cd "$(dirname "$0")/../.." && pwd)"
appimagetool="${APPIMAGETOOL:-appimagetool}"

for path in "$stage/electron/resources/app" "$stage/runtime" "$electron_linux" "$cli_linux" "$node_linux"; do
  if [ ! -e "$path" ]; then echo "faltando: $path" >&2; exit 1; fi
done
command -v "$appimagetool" >/dev/null 2>&1 || { echo "appimagetool não encontrado no PATH (defina APPIMAGETOOL)" >&2; exit 1; }
if [ ! -f "$electron_linux/electron" ]; then echo "ELECTRON_LINUX_DIR sem o binário 'electron'" >&2; exit 1; fi

arch="$(uname -m)"
case "$arch" in
  x86_64) appimage_arch="x86_64" ;;
  aarch64|arm64) appimage_arch="arm64" ;;
  *) echo "arquitetura não suportada: $arch" >&2; exit 1 ;;
esac

work="$(mktemp -d "${TMPDIR:-/tmp}/resenha-appdir-XXXXXX")"
trap 'rm -rf "$work"' EXIT
appdir="$work/ResenhaCode.AppDir"
mkdir -p "$appdir"

# 1. Base: Electron Linux; o binário passa a se chamar resenha-code (AppRun executa esse nome).
cp -a "$electron_linux"/. "$appdir"/
rm -f "$appdir/resources/default_app.asar"
mv "$appdir/electron" "$appdir/resenha-code"

# 2. App do desktop (resources/app) vinda do staging do build Windows.
rm -rf "$appdir/resources/app"
cp -a "$stage/electron/resources/app" "$appdir/resources/app"

# 3. Motor CLI e runtime no layout Linux que runtime/paths.cjs espera:
#    <install>/resources/opencode-cli e <install>/runtime (install = pasta do AppDir).
install -m 0755 "$cli_linux" "$appdir/resources/opencode-cli"
mkdir -p "$appdir/runtime"
cp -a "$stage/runtime"/. "$appdir/runtime"/
rm -f "$appdir/resources/opencode-cli.exe" "$appdir/resources/opencode-cli.version"
rm -f "$appdir/runtime/node.exe"
install -m 0755 "$node_linux" "$appdir/runtime/node"
# Binários Windows que não servem ao Linux saem do payload.
find "$appdir/runtime" -maxdepth 1 -type f -name '*.exe' -delete
rm -rf "$appdir/runtime/whisper"

# 4. Metadados do AppImage.
cat > "$appdir/AppRun" <<'APPRUN'
#!/bin/sh
HERE="$(dirname "$(readlink -f "$0")")"
exec "$HERE/resenha-code" "$@"
APPRUN
chmod 0755 "$appdir/AppRun"
cat > "$appdir/resenha-code.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=Resenha Code
Comment=Agente de IA para programar, escrever e pesquisar
Exec=resenha-code %U
Icon=resenha-code
Terminal=false
Categories=Development;Utility;
StartupWMClass=ResenhaCode
DESKTOP
cp "$root/overlay/renderer/resenha-icon.png" "$appdir/resenha-code.png"
ln -sf resenha-code.png "$appdir/.DirIcon"

# 5. Empacota e publica o .sha256 com o nome que o atualizador procura
#    (runtime/release-asset.cjs: ResenhaCode-Linux-<arch>.AppImage).
mkdir -p "$out_dir"
target="$out_dir/ResenhaCode-Linux-$appimage_arch.AppImage"
ARCH="$appimage_arch" "$appimagetool" --no-appstream "$appdir" "$target"
( cd "$out_dir" && sha256sum "$(basename "$target")" > "$(basename "$target").sha256" )
echo "gerado: $target"
echo "sha256: $out_dir/$(basename "$target").sha256"
