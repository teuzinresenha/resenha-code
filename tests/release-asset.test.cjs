'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pickAsset, appImageName, linuxArch, WINDOWS_SETUP } = require('../runtime/release-asset.cjs');

const release = {
  tag_name: 'v1.2.0',
  assets: [
    { name: 'ResenhaCode-Setup.exe', browser_download_url: 'https://example.invalid/setup', size: 10 },
    { name: 'ResenhaCode-Setup.exe.sha256', browser_download_url: 'https://example.invalid/setup.sha' },
    { name: 'ResenhaCode-Linux-x86_64.AppImage', browser_download_url: 'https://example.invalid/x86' },
    { name: 'ResenhaCode-Linux-x86_64.AppImage.sha256', browser_download_url: 'https://example.invalid/x86.sha' },
    { name: 'ResenhaCode-Linux-arm64.AppImage', browser_download_url: 'https://example.invalid/arm' }
  ]
};

test('Windows pega o Setup.exe e o sha256 ', () => {
  const picked = pickAsset(release, 'win32', 'x64');
  assert.equal(picked.name, WINDOWS_SETUP);
  assert.equal(picked.asset.browser_download_url, 'https://example.invalid/setup');
  assert.equal(picked.shaAsset.browser_download_url, 'https://example.invalid/setup.sha');
});

test('Linux escolhe o AppImage da arquitetura e aceita sha256 ausente', () => {
  const x64 = pickAsset(release, 'linux', 'x64');
  assert.equal(x64.name, 'ResenhaCode-Linux-x86_64.AppImage');
  assert.equal(x64.shaAsset.browser_download_url, 'https://example.invalid/x86.sha');
  const arm = pickAsset(release, 'linux', 'arm64');
  assert.equal(arm.name, 'ResenhaCode-Linux-arm64.AppImage');
  assert.equal(arm.shaAsset, null);
});

test('release sem asset da plataforma devolve null em vez de cair no exe do Windows', () => {
  const onlyWindows = { assets: release.assets.slice(0, 2) };
  assert.equal(pickAsset(onlyWindows, 'linux', 'x64'), null);
  assert.equal(pickAsset({ assets: [] }, 'win32', 'x64'), null);
  assert.equal(pickAsset(release, 'darwin', 'arm64'), null);
  assert.equal(pickAsset(null, 'win32', 'x64'), null);
});

test('asset sem browser_download_url e ignorado', () => {
  const broken = { assets: [{ name: WINDOWS_SETUP, browser_download_url: '' }] };
  assert.equal(pickAsset(broken, 'win32', 'x64'), null);
});

test('nomes de AppImage por arquitetura', () => {
  assert.equal(linuxArch('x64'), 'x86_64');
  assert.equal(linuxArch('arm64'), 'arm64');
  assert.equal(linuxArch('ia32'), 'x86_64');
  assert.equal(appImageName('x64'), 'ResenhaCode-Linux-x86_64.AppImage');
});
