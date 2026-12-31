'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { detectLocalProviders, listLocalServers } = require('../runtime/local-providers.cjs');

function serve(handler) {
  return new Promise(resolve => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

test('listLocalServers so expoe endpoints loopback', () => {
  const servers = listLocalServers();
  assert.ok(servers.length >= 5);
  for (const server of servers) {
    assert.match(server.baseURL, /^http:\/\/127\.0\.0\.1:\d+\/v1$/);
  }
});

test('detectLocalProviders devolve modelos de um servidor que responde e ignora o que nao existe', async () => {
  const { server, port } = await serve((req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'qwen2.5-coder:7b' }, { id: 'llama3.1:8b' }, { id: '' }, { id: null }] }));
      return;
    }
    res.writeHead(404).end();
  });
  try {
    const found = await detectLocalProviders({
      timeoutMs: 3000,
      servers: [
        { id: 'fake', name: 'Fake Local', baseURL: `http://127.0.0.1:${port}/v1` },
        { id: 'dead', name: 'Desligado', baseURL: 'http://127.0.0.1:1/v1' }
      ]
    });
    assert.equal(found.length, 1);
    assert.equal(found[0].id, 'fake');
    assert.deepEqual(found[0].models, ['qwen2.5-coder:7b', 'llama3.1:8b']);
    assert.equal(found[0].modelCount, 2);
  } finally {
    server.close();
  }
});

test('detectLocalProviders descarta resposta fora do formato OpenAI e servidor remoto', async () => {
  const { server, port } = await serve((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ models: ['nao-e-openai'] }));
  });
  try {
    const found = await detectLocalProviders({
      timeoutMs: 800,
      servers: [
        { id: 'bad', name: 'Formato errado', baseURL: `http://127.0.0.1:${port}/v1` },
        { id: 'remote', name: 'Remoto', baseURL: 'http://192.168.0.10:11434/v1' }
      ]
    });
    assert.deepEqual(found, []);
  } finally {
    server.close();
  }
});

test('detectLocalProviders respeita o timeout de um servidor que nao responde', async () => {
  const { server, port } = await serve(() => {});
  try {
    const started = Date.now();
    const found = await detectLocalProviders({
      timeoutMs: 300,
      servers: [{ id: 'hang', name: 'Pendurado', baseURL: `http://127.0.0.1:${port}/v1` }]
    });
    assert.deepEqual(found, []);
    assert.ok(Date.now() - started < 5000);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});
