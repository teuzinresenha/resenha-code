// Escolha do artefato de release por plataforma. Contrato dos assets publicados:
//   Windows: ResenhaCode-Setup.exe (+ .sha256)
//   Linux:   ResenhaCode-Linux-x86_64.AppImage ou ResenhaCode-Linux-arm64.AppImage (+ .sha256)
// A escolha é pura sobre o JSON do release para poder ser testada sem Electron.
const WINDOWS_SETUP = 'ResenhaCode-Setup.exe';

function linuxArch(arch) {
  return arch === 'arm64' ? 'arm64' : 'x86_64';
}

function appImageName(arch) {
  return 'ResenhaCode-Linux-' + linuxArch(arch) + '.AppImage';
}

function usable(asset) {
  return !!asset && typeof asset.name === 'string' && typeof asset.browser_download_url === 'string' && asset.browser_download_url.length > 0;
}

function pickAsset(release, platform = process.platform, arch = process.arch) {
  const assets = Array.isArray(release?.assets) ? release.assets.filter(usable) : [];
  const find = name => assets.find(asset => asset.name === name) || null;
  let name = '';
  if (platform === 'win32') name = WINDOWS_SETUP;
  else if (platform === 'linux') name = appImageName(arch);
  else return null;
  const asset = find(name);
  if (!asset) return null;
  return { asset, shaAsset: find(name + '.sha256'), name };
}

module.exports = { pickAsset, linuxArch, appImageName, WINDOWS_SETUP };
