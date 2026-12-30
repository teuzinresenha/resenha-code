'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const {
  GatewayError,
  normalizeConfig,
  chatModels,
  resolveModel,
  parseMessages,
  buildPrompt,
  createGateway
} = require('../runtime/gateway.cjs');

const MODELS = [
  {
    id: 'deepseek-v4.1-flash-free',
    modelID: 'deepseek-v4.1-flash-free',
    providerID: 'opencode',
    type: 'chat',
    name: 'DeepSeek',
    variants: [{ id: 'low' }, { id: 'high' }]
  },
  {
    id: 'mock-gpt',
    modelID: 'mock-gpt',
    providerID: 'custom-mock',
    name: 'mock-gpt',
    capabilities: { output: ['text'] },
    variants: [{ id: 'medium' }]
  },
  { id: 'embed', modelID: 'embed', providerID: 'opencode', type: 'embedding' },
  { id: 'off', modelID: 'off', providerID: 'opencode', type: 'chat', enabled: false },
  { id: 'audio', modelID: 'audio', providerID: 'opencode', capabilities: { output: ['audio'] } },
  { id: 'noprov', modelID: 'noprov', providerID: '' }
];

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

test('normalizeConfig usa padrao 4199 e so aceita porta valida', () => {
  assert.deepEqual(normalizeConfig({}), { enabled: false, port: 4199 });
  assert.deepEqual(normalizeConfig({ enabled: true, port: 5000 }), { enabled: true, port: 5000 });
  assert.deepEqual(normalizeConfig({ enabled: 'sim', port: 80 }), { enabled: false, port: 4199 });
  assert.deepEqual(normalizeConfig({ enabled: true, port: 70000 }), { enabled: true, port: 4199 });
  assert.deepEqual(normalizeConfig(null), { enabled: false, port: 4199 });
});

test('chatModels aceita modelos do provedor customizado e descarta os demais', () => {
  const list = chatModels(MODELS);
  assert.deepEqual(list.map(m => m.providerID + '/' + m.modelID), [
    'opencode/deepseek-v4.1-flash-free',
    'custom-mock/mock-gpt'
  ]);
  assert.deepEqual(chatModels(null), []);
});

test('resolveModel resolve nome curto, id completo, variante e erros', () => {
  const list = chatModels(MODELS);

  const short = resolveModel(list, 'mock-gpt');
  assert.equal(short.id, 'custom-mock/mock-gpt');
  assert.deepEqual(short.ref, { id: 'mock-gpt', providerID: 'custom-mock', variant: 'medium' });

  const full = resolveModel(list, 'opencode/deepseek-v4.1-flash-free');
  assert.deepEqual(full.ref, { id: 'deepseek-v4.1-flash-free', providerID: 'opencode', variant: 'low' });

  const explicit = resolveModel(list, 'opencode/deepseek-v4.1-flash-free:high');
  assert.equal(explicit.variant, 'high');
  assert.equal(explicit.ref.variant, 'high');

  assert.throws(() => resolveModel(list, ''), error => error instanceof GatewayError && error.code === 'model_required');
  assert.throws(() => resolveModel(list, 'nao/existe'), error => error instanceof GatewayError && error.status === 404 && error.code === 'model_not_found');
  assert.throws(() => resolveModel(list, 'opencode/deepseek-v4.1-flash-free:max'), error => error instanceof GatewayError && error.status === 404 && error.code === 'model_not_found');
  const ambiguous = [
    { modelID: 'igual', providerID: 'a' },
    { modelID: 'igual', providerID: 'b' }
  ];
  assert.throws(() => resolveModel(ambiguous, 'igual'), error => error instanceof GatewayError && error.code === 'model_ambiguous');
});

test('parseMessages valida papeis, conteudo e limites', () => {
  assert.deepEqual(parseMessages({ messages: [{ role: 'developer', content: 'regras' }, { role: 'user', content: [{ type: 'text', text: 'oi' }, '!'] }] }), [
    { role: 'system', content: 'regras' },
    { role: 'user', content: 'oi!' }
  ]);
  assert.throws(() => parseMessages({}), error => error.code === 'invalid_messages');
  assert.throws(() => parseMessages({ messages: [] }), error => error.code === 'invalid_messages');
  assert.throws(() => parseMessages({ messages: [{ role: 'tool', content: 'x' }] }), error => error.code === 'invalid_role');
  assert.throws(() => parseMessages({ messages: [{ role: 'user', content: 42 }] }), error => error.code === 'invalid_content');
  assert.throws(() => parseMessages({ messages: [{ role: 'user', content: '   ' }] }), error => error.code === 'empty_messages');
});

test('buildPrompt mantem prompt unico e rotula conversa multi-turno', () => {
  assert.equal(buildPrompt([{ role: 'user', content: 'oi' }]), 'oi');
  assert.equal(
    buildPrompt([{ role: 'system', content: 's' }, { role: 'user', content: 'u' }, { role: 'assistant', content: 'a' }, { role: 'user', content: 'u2' }]),
    'System: s\n\nUser: u\n\nAssistant: a\n\nUser: u2\n\nAssistant:'
  );
});

test('gateway HTTP: modelos, chat, streaming, completions e erros', async t => {
  const port = await freePort();
  const calls = [];
  let failNext = null;
  const request = async (method, route, body) => {
    calls.push({ method, route, body });
    if (failNext && failNext.route === route) {
      const response = failNext.response;
      failNext = null;
      return response;
    }
    if (route === '/api/model') return { status: 200, data: { data: MODELS } };
    const last = body && typeof body.prompt === 'string' ? body.prompt : '';
    return { status: 200, data: { data: { text: 'eco:' + last.slice(-12) + '|' + body.model.providerID + '/' + body.model.id + ':' + (body.model.variant || '') } } };
  };
  let stored = null;
  const gateway = createGateway({
    request,
    loadConfig: () => ({ enabled: false, port }),
    storeConfig: value => { stored = value; },
    log: () => {}
  });
  const status = await gateway.configure({ enabled: true, port });
  assert.equal(status.running, true);
  assert.deepEqual(stored, { enabled: true, port });
  const base = 'http://127.0.0.1:' + port;
  t.after(async () => { await gateway.configure({ enabled: false }); });

  const health = await (await fetch(base + '/health')).json();
  assert.equal(health.ok, true);

  const models = await (await fetch(base + '/v1/models')).json();
  assert.deepEqual(models.data.map(m => m.id), ['opencode/deepseek-v4.1-flash-free', 'custom-mock/mock-gpt']);

  const chatRes = await fetch(base + '/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'mock-gpt', messages: [{ role: 'user', content: 'oi' }] })
  });
  assert.equal(chatRes.status, 200);
  const chat = await chatRes.json();
  assert.equal(chat.object, 'chat.completion');
  assert.equal(chat.model, 'custom-mock/mock-gpt');
  assert.equal(chat.choices[0].message.content, 'eco:oi|custom-mock/mock-gpt:medium');
  const genCall = calls.find(call => call.route === '/api/experimental/generate/text');
  assert.deepEqual(genCall.body, { prompt: 'oi', model: { id: 'mock-gpt', providerID: 'custom-mock', variant: 'medium' } });

  const streamRes = await fetch(base + '/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'opencode/deepseek-v4.1-flash-free:high', stream: true, messages: [{ role: 'system', content: 's' }, { role: 'user', content: 'u' }] })
  });
  assert.equal(streamRes.status, 200);
  assert.match(streamRes.headers.get('content-type'), /text\/event-stream/);
  const sse = await streamRes.text();
  const lines = sse.split('\n').filter(line => line.startsWith('data:'));
  assert.equal(lines.length, 3);
  assert.equal(lines[2], 'data: [DONE]');
  const first = JSON.parse(lines[0].slice(5));
  assert.equal(first.model, 'opencode/deepseek-v4.1-flash-free');
  assert.match(first.choices[0].delta.content, /opencode\/deepseek-v4\.1-flash-free:high/);

  const completion = await (await fetch(base + '/v1/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'mock-gpt', prompt: 'fim' })
  })).json();
  assert.equal(completion.object, 'text_completion');
  assert.equal(completion.choices[0].text, 'eco:fim|custom-mock/mock-gpt:medium');

  const errorOf = async (path, init) => {
    const res = await fetch(base + path, init);
    const body = await res.json();
    return { status: res.status, code: body.error && body.error.code };
  };
  assert.deepEqual(await errorOf('/nope'), { status: 404, code: 'not_found' });
  assert.deepEqual(await errorOf('/v1/chat/completions'), { status: 405, code: 'method_not_allowed' });
  assert.deepEqual(await errorOf('/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' }), { status: 400, code: 'invalid_json' });
  assert.deepEqual(await errorOf('/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'mock-gpt', messages: [{ role: 'tool', content: 'x' }] }) }), { status: 400, code: 'invalid_role' });
  assert.deepEqual(await errorOf('/v1/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'mock-gpt', prompt: '  ' }) }), { status: 400, code: 'invalid_prompt' });
  assert.deepEqual(await errorOf('/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'nao/existe', messages: [{ role: 'user', content: 'oi' }] }) }), { status: 404, code: 'model_not_found' });

  failNext = { route: '/api/experimental/generate/text', response: { status: 429, data: { _tag: 'ProviderRequestError', reason: 'rate_limit', message: 'limite grátis atingido' } } };
  assert.deepEqual(await errorOf('/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'mock-gpt', messages: [{ role: 'user', content: 'oi' }] }) }), { status: 429, code: 'rate_limit_exceeded' });

  failNext = { route: '/api/model', response: { status: 0, data: {} } };
  assert.deepEqual(await errorOf('/v1/models'), { status: 503, code: 'service_unavailable' });

  const stopped = await gateway.configure({ enabled: false });
  assert.equal(stopped.running, false);
  await assert.rejects(fetch(base + '/health'));
});
