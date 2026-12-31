// Servidores de modelo locais com API compatível com OpenAI. A porta e a rota /models
// são o contrato comum; nada aqui baixa modelo nem inicia servidor: só consulta quem já
// está de pé em 127.0.0.1 e devolve a lista de modelos pronta para o provedor customizado.
const SERVERS = [
  { id: 'ollama', name: 'Ollama', baseURL: 'http://127.0.0.1:11434/v1' },
  { id: 'lmstudio', name: 'LM Studio', baseURL: 'http://127.0.0.1:1234/v1' },
  { id: 'llamacpp', name: 'llama.cpp (llama-server)', baseURL: 'http://127.0.0.1:8080/v1' },
  { id: 'vllm', name: 'vLLM', baseURL: 'http://127.0.0.1:8000/v1' },
  { id: 'jan', name: 'Jan', baseURL: 'http://127.0.0.1:1337/v1' },
  { id: 'koboldcpp', name: 'KoboldCpp', baseURL: 'http://127.0.0.1:5001/v1' },
  { id: 'textgen', name: 'text-generation-webui', baseURL: 'http://127.0.0.1:5000/v1' }
];
const MAX_BODY = 2 * 1024 * 1024;
const MAX_MODELS = 5000;

function loopback(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(parsed.hostname);
  } catch { return false; }
}

async function probe(server, request, timeoutMs) {
  const endpoint = server.baseURL.replace(/\/+$/, '') + '/models';
  let response;
  try {
    response = await request(endpoint, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch { return null; }
  if (!response.ok) return null;
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > MAX_BODY) return null;
      chunks.push(chunk);
    }
  } catch { return null; }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return null; }
  if (!Array.isArray(body?.data)) return null;
  const models = [...new Set(body.data
    .map(item => item && typeof item.id === 'string' ? item.id.trim() : '')
    .filter(id => id && id.length <= 512 && !/[#\x00-\x1f]/.test(id)))].slice(0, MAX_MODELS);
  if (!models.length) return null;
  return {
    id: server.id,
    name: server.name,
    baseURL: server.baseURL,
    models,
    modelCount: models.length
  };
}

// Consulta todos os servidores em paralelo; o timeout é por servidor, não total.
// Um servidor que não responde é ausência, não erro.
async function detectLocalProviders(options = {}) {
  const request = typeof options.request === 'function' ? options.request : fetch;
  const timeoutMs = Number(options.timeoutMs) > 0 ? Math.min(Number(options.timeoutMs), 10000) : 900;
  const servers = Array.isArray(options.servers) ? options.servers : SERVERS;
  const usable = servers.filter(server => server && typeof server.id === 'string' && loopback(server.baseURL));
  const results = await Promise.all(usable.map(server => probe(server, request, timeoutMs)));
  return results.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

function listLocalServers() {
  return SERVERS.map(server => ({ ...server }));
}

module.exports = { detectLocalProviders, listLocalServers };
