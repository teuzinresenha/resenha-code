'use strict';
// Gateway HTTP local compatível com OpenAI (modelos, chat/completions e completions).
// Cada pedido é encaminhado ao serviço local do Resenha Code por /api/experimental/generate/text.
const http = require('node:http');
const crypto = require('node:crypto');

const DEFAULT_PORT = 4199;
const API_KEY = 'resenha-local';
const MAX_BODY = 4 * 1024 * 1024;
const MAX_MESSAGES = 200;
const MAX_TEXT = 200000;
const MAX_PROMPT = 1000000;
const MAX_INFLIGHT = 8;
const GENERATE_TIMEOUT = 180000;

class GatewayError extends Error {
  constructor(status, type, code, message) {
    super(message);
    this.name = 'GatewayError';
    this.status = status;
    this.type = type;
    this.code = code;
  }
}

function normalizeConfig(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const port = Number.isInteger(input.port) && input.port >= 1024 && input.port <= 65535 ? input.port : DEFAULT_PORT;
  return { enabled: input.enabled === true, port };
}

function modelId(model) {
  return [model && model.providerID, model && (model.modelID ?? model.id)].filter(Boolean).join('/');
}

// O servico local marca os modelos do catalogo com type: "chat"; os modelos de provedores
// personalizados (campo providers do opencode.json, gravado por Resenha Code) chegam sem
// "type" e com capabilities.output = ["text"]. Sem aceitar os dois formatos o gateway
// escondia justamente os modelos do provedor do proprio usuario.
function isChatModel(model) {
  if (!model || typeof model !== 'object' || model.enabled === false) return false;
  if (model.type === 'chat') return true;
  if (model.type !== undefined && model.type !== null) return false;
  const output = model.capabilities && Array.isArray(model.capabilities.output) ? model.capabilities.output : null;
  return output ? output.includes('text') : true;
}

function chatModels(models) {
  if (!Array.isArray(models)) return [];
  return models.filter(model => isChatModel(model)
    && typeof (model.modelID ?? model.id) === 'string' && (model.modelID ?? model.id) && typeof model.providerID === 'string' && model.providerID);
}

function parseMessages(body) {
  if (!Array.isArray(body && body.messages) || body.messages.length === 0) {
    throw new GatewayError(400, 'invalid_request_error', 'invalid_messages', 'O campo "messages" precisa ser uma lista não vazia.');
  }
  if (body.messages.length > MAX_MESSAGES) {
    throw new GatewayError(400, 'invalid_request_error', 'too_many_messages', 'Muitas mensagens (limite de ' + MAX_MESSAGES + ').');
  }
  const out = [];
  for (const item of body.messages) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new GatewayError(400, 'invalid_request_error', 'invalid_messages', 'Mensagem inválida em "messages".');
    }
    const rawRole = typeof item.role === 'string' ? item.role : '';
    const role = rawRole === 'developer' ? 'system' : rawRole;
    if (role !== 'system' && role !== 'user' && role !== 'assistant') {
      throw new GatewayError(400, 'invalid_request_error', 'invalid_role', 'Papel de mensagem inválido: "' + rawRole + '". Use system, user ou assistant.');
    }
    let text = '';
    if (typeof item.content === 'string') text = item.content;
    else if (Array.isArray(item.content)) {
      text = item.content.map(part => {
        if (typeof part === 'string') return part;
        if (part && part.type === 'text' && typeof part.text === 'string') return part.text;
        return '';
      }).join('');
    } else if (item.content === null || item.content === undefined) text = '';
    else throw new GatewayError(400, 'invalid_request_error', 'invalid_content', 'Conteúdo de mensagem inválido: use texto ou lista de partes de texto.');
    if (text.length > MAX_TEXT) {
      throw new GatewayError(400, 'invalid_request_error', 'message_too_long', 'Mensagem longa demais (limite de ' + MAX_TEXT + ' caracteres).');
    }
    out.push({ role, content: text });
  }
  if (!out.some(message => message.content.trim())) {
    throw new GatewayError(400, 'invalid_request_error', 'empty_messages', 'Nenhuma mensagem tem conteúdo de texto.');
  }
  return out;
}

function buildPrompt(messages) {
  if (messages.length === 1 && messages[0].role === 'user') return messages[0].content;
  const labels = { system: 'System', user: 'User', assistant: 'Assistant' };
  return messages.map(message => labels[message.role] + ': ' + message.content).join('\n\n') + '\n\nAssistant:';
}

function resolveModel(models, name) {
  const raw = typeof name === 'string' ? name.trim() : '';
  if (!raw) throw new GatewayError(400, 'invalid_request_error', 'model_required', 'Informe o campo "model".');
  const list = Array.isArray(models) ? models : [];
  const findExact = value => {
    const lower = value.toLowerCase();
    const byFull = list.find(model => modelId(model).toLowerCase() === lower);
    if (byFull) return byFull;
    const byId = list.filter(model => String(model.id ?? '').toLowerCase() === lower);
    if (byId.length === 1) return byId[0];
    const byModel = list.filter(model => String(model.modelID ?? '').toLowerCase() === lower);
    if (byModel.length === 1) return byModel[0];
    if (byId.length > 1 || byModel.length > 1) {
      throw new GatewayError(400, 'invalid_request_error', 'model_ambiguous', 'Modelo ambíguo: use providerID/modelID em "' + raw + '".');
    }
    return null;
  };
  let base = raw;
  let variant = '';
  let explicitVariant = false;
  const colon = raw.lastIndexOf(':');
  if (colon > 0 && colon < raw.length - 1) {
    base = raw.slice(0, colon);
    variant = raw.slice(colon + 1);
    explicitVariant = true;
  }
  let model = findExact(base);
  if (!model && explicitVariant) {
    // O próprio nome pode conter ":" (ex.: modelo com tag); tenta o nome inteiro antes de recusar.
    model = findExact(raw);
    if (model) { explicitVariant = false; variant = ''; }
  }
  if (!model) throw new GatewayError(404, 'invalid_request_error', 'model_not_found', 'Modelo não encontrado: ' + raw + '. Veja GET /v1/models.');
  const variants = Array.isArray(model.variants)
    ? model.variants.map(item => item && item.id).filter(id => typeof id === 'string' && id)
    : [];
  if (explicitVariant) {
    if (!variants.includes(variant)) {
      throw new GatewayError(404, 'invalid_request_error', 'model_not_found', 'Variante "' + variant + '" não existe em ' + modelId(model) + (variants.length ? '. Variantes: ' + variants.join(', ') + '.' : '.'));
    }
  } else if (variants.length) {
    variant = variants.includes('low') ? 'low' : variants[0];
  }
  const ref = { id: String(model.modelID ?? model.id), providerID: String(model.providerID) };
  if (variant) ref.variant = variant;
  return { model, ref, id: modelId(model), variant: variant || null };
}

function modelCreated(model, fallback) {
  const raw = model && model.time && model.time.released;
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.floor(raw > 1e12 ? raw / 1000 : raw);
  const parsed = typeof raw === 'string' ? Date.parse(raw) : NaN;
  return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : fallback;
}

function sendJson(res, status, payload) {
  const raw = JSON.stringify(payload);
  try {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(raw) });
    res.end(raw);
  } catch {}
}

function sendError(res, error) {
  sendJson(res, error.status, { error: { message: error.message, type: error.type, param: null, code: error.code } });
}

function beginStream(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
}

function writeSse(res, payload) {
  try { res.write('data: ' + JSON.stringify(payload) + '\n\n'); } catch {}
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let overflow = false;
    const chunks = [];
    req.on('data', chunk => {
      if (overflow) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        overflow = true;
        chunks.length = 0;
        reject(new GatewayError(413, 'invalid_request_error', 'request_too_large', 'Corpo da requisição grande demais (limite de 4 MB).'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (overflow) return;
      if (size === 0) return reject(new GatewayError(400, 'invalid_request_error', 'invalid_json', 'Corpo JSON obrigatório.'));
      let parsed;
      try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return reject(new GatewayError(400, 'invalid_request_error', 'invalid_json', 'JSON inválido no corpo da requisição.')); }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return reject(new GatewayError(400, 'invalid_request_error', 'invalid_json', 'O corpo precisa ser um objeto JSON.'));
      }
      resolve(parsed);
    });
    req.on('error', error => {
      if (!overflow) reject(new GatewayError(400, 'invalid_request_error', 'invalid_request', error && error.message ? error.message : 'Falha ao ler a requisição.'));
    });
  });
}

function classifyServiceError(res) {
  const status = Number.isInteger(res && res.status) ? res.status : 0;
  const data = res && res.data && typeof res.data === 'object' ? res.data : {};
  const message = typeof data.message === 'string' && data.message ? data.message : 'O serviço local retornou HTTP ' + status + '.';
  if (status === 0 || data._tag === 'ServiceUnavailableError') {
    return new GatewayError(503, 'api_error', 'service_unavailable', message || 'O serviço local do Resenha Code não respondeu.');
  }
  if (data._tag === 'ModelNotFoundError' || data._tag === 'ProviderNotFoundError') {
    const code = data._tag === 'ProviderNotFoundError' ? 'provider_not_found' : 'model_not_found';
    return new GatewayError(404, 'invalid_request_error', code, message);
  }
  if (data._tag === 'UnsupportedModelError') {
    return new GatewayError(422, 'invalid_request_error', 'unsupported_model', message);
  }
  if (data._tag === 'ProviderRequestError') {
    if (data.reason === 'rate_limit') return new GatewayError(429, 'rate_limit_error', 'rate_limit_exceeded', message);
    if (data.reason === 'auth') return new GatewayError(502, 'api_error', 'provider_auth', message);
    return new GatewayError(502, 'api_error', 'provider_error', message);
  }
  if (status === 400) return new GatewayError(400, 'invalid_request_error', 'invalid_request', message);
  if (status === 401 || status === 403) return new GatewayError(502, 'api_error', 'provider_auth', message);
  if (status === 404) return new GatewayError(404, 'invalid_request_error', 'model_not_found', message);
  if (status === 429) return new GatewayError(429, 'rate_limit_error', 'rate_limit_exceeded', message);
  if (status === 503) return new GatewayError(503, 'api_error', 'service_unavailable', message);
  return new GatewayError(502, 'api_error', 'provider_error', message);
}

function createGateway(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const request = opts.request;
  if (typeof request !== 'function') throw new Error('createGateway exige uma função request.');
  const loadConfig = typeof opts.loadConfig === 'function' ? opts.loadConfig : () => ({});
  const storeConfig = typeof opts.storeConfig === 'function' ? opts.storeConfig : () => {};
  const log = typeof opts.log === 'function' ? opts.log : () => {};

  let config = normalizeConfig(readConfig());
  let server = null;
  let running = false;
  let listenError = '';
  let lastError = '';
  let active = 0;
  let queue = Promise.resolve();

  function readConfig() {
    try { return loadConfig(); }
    catch (error) { log('[Resenha] gateway: falha ao ler a configuração: ' + (error && error.message ? error.message : error)); return {}; }
  }

  function persist() {
    try { storeConfig({ enabled: config.enabled, port: config.port }); }
    catch (error) {
      lastError = 'Não foi possível salvar a configuração do gateway: ' + (error && error.message ? error.message : 'erro');
      log('[Resenha] gateway: ' + lastError);
    }
  }

  function status() {
    return {
      enabled: config.enabled,
      port: config.port,
      running,
      host: '127.0.0.1',
      apiKey: API_KEY,
      baseURL: 'http://127.0.0.1:' + config.port + '/v1',
      listenError: listenError || '',
      lastError: lastError || '',
      inflight: active
    };
  }

  async function fetchChatModels() {
    let res;
    try { res = await request('GET', '/api/model', undefined, 15000); }
    catch (error) {
      throw new GatewayError(503, 'api_error', 'service_unavailable', error && error.message ? error.message : 'O serviço local do Resenha Code não respondeu.');
    }
    if (!res || res.status === 0) throw classifyServiceError(res || { status: 0, data: {} });
    if (res.status !== 200 || !res.data || !Array.isArray(res.data.data)) {
      throw new GatewayError(503, 'api_error', 'service_unavailable', 'O serviço local do Resenha Code não retornou a lista de modelos.');
    }
    return chatModels(res.data.data);
  }

  async function generate(ref, prompt) {
    let res;
    try { res = await request('POST', '/api/experimental/generate/text', { prompt, model: ref }, GENERATE_TIMEOUT); }
    catch (error) {
      throw new GatewayError(503, 'api_error', 'service_unavailable', error && error.message ? error.message : 'O serviço local do Resenha Code não respondeu.');
    }
    const text = res && res.status === 200 && res.data && res.data.data && typeof res.data.data.text === 'string'
      ? res.data.data.text
      : null;
    if (text !== null) return text;
    throw classifyServiceError(res || { status: 0, data: {} });
  }

  function reserve() {
    if (active >= MAX_INFLIGHT) {
      throw new GatewayError(429, 'rate_limit_error', 'rate_limit_exceeded', 'Muitas requisições simultâneas no gateway. Tente novamente em instantes.');
    }
    active += 1;
    let released = false;
    return () => { if (!released) { released = true; active -= 1; } };
  }

  async function serveModels(res) {
    const models = await fetchChatModels();
    const now = Math.floor(Date.now() / 1000);
    const data = models.map(model => ({
      id: modelId(model),
      object: 'model',
      created: modelCreated(model, now),
      owned_by: String(model.providerID),
      name: String(model.name || modelId(model))
    }));
    sendJson(res, 200, { object: 'list', data });
  }

  async function serveChat(req, res) {
    const body = await readJson(req);
    const messages = parseMessages(body);
    const prompt = buildPrompt(messages);
    if (prompt.length > MAX_PROMPT) {
      throw new GatewayError(400, 'invalid_request_error', 'prompt_too_long', 'Prompt longo demais (limite de ' + MAX_PROMPT + ' caracteres).');
    }
    const stream = body.stream === true;
    const models = await fetchChatModels();
    const resolved = resolveModel(models, body.model);
    const release = reserve();
    let text;
    try { text = await generate(resolved.ref, prompt); }
    finally { release(); }
    const id = 'chatcmpl-' + crypto.randomBytes(12).toString('hex');
    const created = Math.floor(Date.now() / 1000);
    if (stream) {
      beginStream(res);
      writeSse(res, { id, object: 'chat.completion.chunk', created, model: resolved.id, choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] });
      writeSse(res, { id, object: 'chat.completion.chunk', created, model: resolved.id, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
      try { res.write('data: [DONE]\n\n'); res.end(); } catch {}
      return;
    }
    sendJson(res, 200, {
      id,
      object: 'chat.completion',
      created,
      model: resolved.id,
      choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
    });
  }

  async function serveCompletion(req, res) {
    const body = await readJson(req);
    let prompt = '';
    if (typeof body.prompt === 'string') prompt = body.prompt;
    else if (Array.isArray(body.prompt) && body.prompt.length && body.prompt.every(item => typeof item === 'string')) prompt = body.prompt.join('\n');
    else throw new GatewayError(400, 'invalid_request_error', 'invalid_prompt', 'O campo "prompt" precisa ser um texto.');
    if (!prompt.trim()) throw new GatewayError(400, 'invalid_request_error', 'invalid_prompt', 'O campo "prompt" está vazio.');
    if (prompt.length > MAX_PROMPT) {
      throw new GatewayError(400, 'invalid_request_error', 'prompt_too_long', 'Prompt longo demais (limite de ' + MAX_PROMPT + ' caracteres).');
    }
    const stream = body.stream === true;
    const models = await fetchChatModels();
    const resolved = resolveModel(models, body.model);
    const release = reserve();
    let text;
    try { text = await generate(resolved.ref, prompt); }
    finally { release(); }
    const id = 'cmpl-' + crypto.randomBytes(12).toString('hex');
    const created = Math.floor(Date.now() / 1000);
    if (stream) {
      beginStream(res);
      writeSse(res, { id, object: 'text_completion', created, model: resolved.id, choices: [{ text, index: 0, logprobs: null, finish_reason: null }] });
      writeSse(res, { id, object: 'text_completion', created, model: resolved.id, choices: [{ text: '', index: 0, logprobs: null, finish_reason: 'stop' }] });
      try { res.write('data: [DONE]\n\n'); res.end(); } catch {}
      return;
    }
    sendJson(res, 200, {
      id,
      object: 'text_completion',
      created,
      model: resolved.id,
      choices: [{ text, index: 0, logprobs: null, finish_reason: 'stop' }],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
    });
  }

  function handle(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Cache-Control', 'no-store');
    const method = String(req.method || 'GET').toUpperCase();
    let route = '/';
    try {
      const parsed = new URL(String(req.url || '/'), 'http://127.0.0.1');
      route = parsed.pathname.replace(/\/+$/, '') || '/';
    } catch {
      sendError(res, new GatewayError(400, 'invalid_request_error', 'invalid_request', 'URL inválida.'));
      return;
    }
    if (method === 'OPTIONS') {
      try { res.writeHead(204); res.end(); } catch {}
      return;
    }
    if (method === 'GET' && (route === '/' || route === '/health')) {
      sendJson(res, 200, { ok: true, service: 'resenha-local-gateway', api: 'openai', baseURL: 'http://127.0.0.1:' + config.port + '/v1' });
      return;
    }
    let work = null;
    if (method === 'GET' && route === '/v1/models') work = serveModels(res);
    else if (method === 'POST' && route === '/v1/chat/completions') work = serveChat(req, res);
    else if (method === 'POST' && route === '/v1/completions') work = serveCompletion(req, res);
    else if (route === '/v1/models' || route === '/v1/chat/completions' || route === '/v1/completions') {
      sendError(res, new GatewayError(405, 'invalid_request_error', 'method_not_allowed', 'Método não permitido em ' + route + '.'));
      return;
    } else {
      sendError(res, new GatewayError(404, 'invalid_request_error', 'not_found', 'Rota não encontrada: ' + method + ' ' + route));
      return;
    }
    Promise.resolve(work).catch(error => {
      const ge = error instanceof GatewayError
        ? error
        : new GatewayError(500, 'api_error', 'internal_error', error && error.message ? error.message : 'Erro interno do gateway.');
      log('[Resenha] gateway: ' + ge.status + ' ' + ge.code + ' — ' + ge.message);
      if (res.headersSent) { try { res.end(); } catch {} return; }
      sendError(res, ge);
    });
  }

  async function start() {
    if (running || server) return status();
    listenError = '';
    const next = http.createServer((req, res) => handle(req, res));
    next.requestTimeout = 0;
    next.headersTimeout = 60000;
    next.keepAliveTimeout = 5000;
    try {
      await new Promise((resolve, reject) => {
        const onError = error => {
          next.removeListener('listening', onListening);
          reject(error);
        };
        const onListening = () => {
          next.removeListener('error', onError);
          resolve();
        };
        next.once('error', onError);
        next.once('listening', onListening);
        next.listen(config.port, '127.0.0.1');
      });
    } catch (error) {
      listenError = error && error.code === 'EADDRINUSE'
        ? 'A porta ' + config.port + ' já está em uso. Escolha outra porta.'
        : 'Não foi possível abrir a porta ' + config.port + ': ' + (error && error.message ? error.message : 'erro desconhecido');
      try { next.close(); } catch {}
      log('[Resenha] gateway: ' + listenError);
      throw new Error(listenError);
    }
    server = next;
    running = true;
    next.on('error', error => {
      lastError = error && error.message ? error.message : 'erro no servidor do gateway';
      log('[Resenha] gateway: ' + lastError);
    });
    log('[Resenha] gateway local em http://127.0.0.1:' + config.port + '/v1');
    return status();
  }

  async function stop() {
    const current = server;
    server = null;
    running = false;
    if (!current) return status();
    await new Promise(resolve => {
      const timer = setTimeout(resolve, 1500);
      if (typeof timer.unref === 'function') timer.unref();
      try { current.close(() => { clearTimeout(timer); resolve(); }); }
      catch { clearTimeout(timer); resolve(); }
      try { if (typeof current.closeAllConnections === 'function') current.closeAllConnections(); } catch {}
    });
    return status();
  }

  async function applyConfig(patch) {
    const input = patch && typeof patch === 'object' ? patch : {};
    const next = { enabled: config.enabled, port: config.port };
    if ('enabled' in input) next.enabled = input.enabled === true;
    if ('port' in input) {
      const port = Number(input.port);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) {
        throw new GatewayError(400, 'invalid_request_error', 'invalid_port', 'Porta inválida: use um número inteiro entre 1024 e 65535.');
      }
      next.port = port;
    }
    const portChanged = next.port !== config.port;
    const wasRunning = running || !!server;
    config = { enabled: next.enabled, port: next.port };
    listenError = '';
    lastError = '';
    persist();
    if (!config.enabled) {
      if (wasRunning) await stop();
      return status();
    }
    if (wasRunning && !portChanged) return status();
    if (wasRunning) await stop();
    try { await start(); } catch {}
    return status();
  }

  function configure(patch) {
    const run = queue.then(() => applyConfig(patch));
    queue = run.then(() => {}, () => {});
    return run;
  }

  return {
    status,
    start,
    stop,
    configure,
    listModels: fetchChatModels
  };
}

module.exports = {
  DEFAULT_PORT,
  API_KEY,
  MAX_BODY,
  MAX_MESSAGES,
  MAX_TEXT,
  MAX_PROMPT,
  MAX_INFLIGHT,
  GatewayError,
  normalizeConfig,
  chatModels,
  resolveModel,
  parseMessages,
  buildPrompt,
  createGateway
};
