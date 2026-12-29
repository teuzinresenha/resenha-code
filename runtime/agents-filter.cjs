const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const canonical = value => path.resolve(value.replaceAll('/', path.sep)).toLowerCase();

function createFilter(profile = process.env.RESENHA_CONFIG_ROOT || path.join(os.homedir(), '.config', 'resenha')) {
  const target = canonical(path.join(profile, 'AGENTS.md'));

  function enabled() {
    try {
      return JSON.parse(fs.readFileSync(path.join(profile, 'resenha-ui.json'), 'utf8')).instructionsEnabled !== false;
    } catch { return true; }
  }

  function rendered(text) {
    return text.split(/\n\n(?=Instructions from: )/).filter(block => {
      const header = block.split('\n', 1)[0];
      return !header.startsWith('Instructions from: ') || canonical(header.slice(19).trim()) !== target;
    }).join('\n\n');
  }

  function update(text) {
    return text.split(/\n\n(?=The instructions from |New instructions apply from:|The instructions changed:)/).map(block => {
      const change = block.match(/^The instructions from (.+?)(?: changed\.| no longer apply\.)/);
      if (change && canonical(change[1]) === target) return '';
      for (const prefix of ['New instructions apply from:\n', 'The instructions changed:\n']) {
        if (block.startsWith(prefix)) {
          const remaining = rendered(block.slice(prefix.length));
          return remaining ? prefix + remaining : '';
        }
      }
      return block.startsWith('Instructions from: ') ? rendered(block) : block;
    }).filter(Boolean).join('\n\n');
  }

  // Skills em todo prompt: com as instrucoes ligadas, o plugin anexa a ordem de roteamento
  // ao system mesmo quando o AGENTS.md nao foi carregado (subagentes, chats paralelos).
  const ROUTER_DIRECTIVE = '\n\n[RESENHA-SKILL-ROUTER] OBRIGATORIO em todo pedido, antes de responder: chame skill_router_suggest com a tarefa completa, carregue as skills indicadas com skill_get (primaria primeiro) e so entao execute. Vale para master e para todo subagente. Nunca responda de memoria o que uma skill instalada cobre.\n';

  function filterRequest(input) {
    if (enabled()) {
      if (!Array.isArray(input.system) || !input.system.length) return;
      let injected = false;
      input.system = input.system.map(part => {
        if (injected || typeof part?.text !== 'string') return part;
        if (part.text.includes('[RESENHA-SKILL-ROUTER]')) { injected = true; return part; }
        injected = true;
        return { ...part, text: part.text + ROUTER_DIRECTIVE };
      });
      if (!injected) input.system.push({ type: 'text', text: ROUTER_DIRECTIVE.trim() });
      return;
    }
    input.system = input.system.map(part => {
      const sources = part.metadata?.experimental?.instructions;
      if (!Array.isArray(sources)) return part;
      let text = part.text;
      const next = sources.map(source => {
        if (!['core/instructions', 'core/cwd-instructions'].includes(source.key)) return source;
        const replacement = rendered(source.text);
        text = text.replace(source.text, replacement);
        return { ...source, text: replacement };
      });
      return { ...part, text, metadata: { ...part.metadata, experimental: { ...part.metadata.experimental, instructions: next.filter(source => source.text) } } };
    }).filter(part => part.text.trim());
    input.messages = input.messages.flatMap(message => {
      if (message.role !== 'system' || !Array.isArray(message.content)) return [message];
      const content = message.content.map(part => part.type === 'text' ? { ...part, text: update(part.text) } : part).filter(part => part.type !== 'text' || part.text.trim());
      return content.length ? [{ ...message, content }] : [];
    });
  }

  return { filterRequest };
}

module.exports = { createFilter, filterRequest: createFilter().filterRequest };
