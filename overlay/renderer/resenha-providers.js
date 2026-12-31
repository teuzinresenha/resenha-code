(() => {
  const api = window.resenha;
  if (!api) return;
  function openProvider() {
    if (document.querySelector('.resenha-provider-dialog')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'resenha-modal resenha-provider-dialog';
    dialog.innerHTML = '<form><h2>Adicionar provedor customizado</h2><p>API compatível com OpenAI. Salva no serviço local deste computador.</p><label>Nome<input name="providerName" maxlength="100" required autocomplete="off" placeholder="Meu provedor"></label><label>Base URL<input name="baseURL" type="url" required autocomplete="off" placeholder="https://api.exemplo.com/v1"></label><label>API key<input name="apiKey" type="password" autocomplete="new-password" placeholder="Opcional para APIs locais sem autenticação"></label><button type="button" class="resenha-detect-models">Detectar modelos</button><label>Modelos<textarea name="models" placeholder="Detecte os modelos ou informe um ID por linha" aria-label="IDs dos modelos"></textarea></label><p class="resenha-provider-feedback" role="status" aria-live="polite"></p><footer><button type="button" class="resenha-cancel">Cancelar</button><button type="submit" class="resenha-primary resenha-save-provider">Salvar provedor</button></footer></form>';
    const form = dialog.querySelector('form');
    const field = name => form.elements.namedItem(name);
    const feedback = dialog.querySelector('.resenha-provider-feedback');
    const detect = dialog.querySelector('.resenha-detect-models');
    const save = dialog.querySelector('.resenha-save-provider');
    let busy = false, detectedText;
    const connection = () => ({ baseURL: field('baseURL').value.trim(), apiKey: field('apiKey').value.trim() });
    const close = () => { if (busy) return; dialog.close(); dialog.remove(); };
    dialog.querySelector('.resenha-cancel').onclick = close;
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    function lock(value) { busy = value; detect.disabled = value; save.disabled = value; dialog.querySelector('.resenha-cancel').disabled = value; }
    for (const name of ['baseURL', 'apiKey']) field(name).addEventListener('input', () => {
      if (detectedText !== undefined && field('models').value === detectedText) field('models').value = '';
      detectedText = undefined; feedback.textContent = '';
    });
    async function discover() {
      if (!field('baseURL').reportValidity()) return;
      const input = connection();
      feedback.textContent = 'Consultando /models…';
      const result = await api.detectModels(input);
      if (JSON.stringify(connection()) !== JSON.stringify(input)) throw Error('A conexão mudou durante a detecção. Detecte novamente.');
      detectedText = result.models.join('\n'); field('models').value = detectedText;
      feedback.textContent = result.models.length + ' modelo(s) encontrado(s). Revise a lista antes de salvar.';
    }
    detect.onclick = async () => {
      if (busy) return; lock(true);
      try { await discover(); } catch (error) { feedback.textContent = error.message; }
      finally { lock(false); }
    };
    form.onsubmit = async event => {
      event.preventDefault(); if (busy || !form.reportValidity()) return;
      lock(true);
      try {
        if (!field('models').value.trim()) await discover();
        const result = await api.saveProvider({ ...connection(), name: field('providerName').value.trim(), models: field('models').value.split(/\r?\n/).map(id => id.trim()).filter(Boolean) });
        feedback.textContent = result.reloadPending ? 'Provedor salvo. Reabra o Resenha Code para carregar os modelos.' : 'Provedor salvo. Os modelos já estão disponíveis no seletor.';
        form.querySelectorAll('input,textarea').forEach(input => { input.disabled = true; });
        field('apiKey').value = '';
        save.hidden = true; detect.hidden = true;
        dialog.querySelector('.resenha-cancel').textContent = 'Fechar';
      } catch (error) { feedback.textContent = error.message; }
      finally { lock(false); }
    };
    document.body.append(dialog);
    dialog.showModal();
    field('providerName').focus();
  }
  function fallbackCopy(text) {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch { return false; }
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true, () => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function flash(button, label, ms, restore) {
    const previous = restore !== undefined ? restore : button.textContent;
    const token = String(Date.now()) + Math.random();
    button.dataset.flash = token;
    button.textContent = label;
    setTimeout(() => {
      if (button.isConnected && button.dataset.flash === token) {
        button.textContent = previous;
        delete button.dataset.flash;
      }
    }, ms);
  }
  // Servidores de modelo que já estão rodando nesta máquina (Ollama, LM Studio, llama.cpp,
  // vLLM, Jan, KoboldCpp, text-generation-webui). O clique só consulta as portas conhecidas
  // em 127.0.0.1 e, se achar algum, salva como provedor customizado pelo mesmo caminho do
  // formulário acima — nada é baixado nem iniciado aqui.
  function createLocalSection() {
    const section = document.createElement('section');
    section.className = 'settings-section resenha-local-section';
    section.innerHTML = [
      '<h3 class="settings-section-title">Provedores locais</h3>',
      '<p>Procura servidores de modelo compatíveis com OpenAI já rodando neste computador (Ollama, LM Studio, llama.cpp, vLLM, Jan, KoboldCpp, text-generation-webui). Nada é baixado: só as portas locais conhecidas são consultadas.</p>',
      '<div class="resenha-local-actions"><button type="button" class="resenha-local-scan">Procurar nesta máquina</button></div>',
      '<div class="resenha-local-list" role="list"></div>',
      '<p class="resenha-local-feedback" role="status" aria-live="polite"></p>'
    ].join('');
    const scan = section.querySelector('.resenha-local-scan');
    const list = section.querySelector('.resenha-local-list');
    const feedback = section.querySelector('.resenha-local-feedback');
    let servers = [];
    let busy = false;
    function setBusy(value) {
      busy = value;
      scan.disabled = value;
      list.querySelectorAll('button').forEach(button => { button.disabled = value; });
    }
    function render() {
      list.textContent = '';
      for (const server of servers) {
        const row = document.createElement('div');
        row.className = 'resenha-local-row';
        row.setAttribute('role', 'listitem');
        const main = document.createElement('div');
        main.className = 'resenha-local-main';
        const name = document.createElement('span');
        name.className = 'resenha-local-name';
        name.textContent = server.name;
        const meta = document.createElement('span');
        meta.className = 'resenha-local-meta';
        meta.textContent = server.baseURL + ' · ' + server.modelCount + (server.modelCount === 1 ? ' modelo' : ' modelos');
        main.append(name, meta);
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'resenha-local-add';
        add.textContent = 'Adicionar';
        add.onclick = async () => {
          if (busy) return;
          setBusy(true);
          feedback.textContent = 'Salvando ' + server.name + '…';
          try {
            const result = await api.saveProvider({
              name: server.name + ' (local)',
              baseURL: server.baseURL,
              apiKey: '',
              models: server.models
            });
            feedback.textContent = server.name + ': ' + (result?.reloadPending
              ? 'provedor salvo. Reabra o Resenha Code para carregar os modelos.'
              : 'provedor salvo com ' + server.modelCount + ' modelo(s). Já disponível no seletor.');
            add.textContent = 'Salvo';
            add.disabled = true;
          } catch (error) {
            feedback.textContent = server.name + ': ' + (error?.message || String(error));
          } finally {
            setBusy(false);
            if (add.textContent !== 'Salvo') add.disabled = false;
          }
        };
        row.append(main, add);
        list.append(row);
      }
    }
    scan.onclick = async () => {
      if (busy) return;
      setBusy(true);
      feedback.textContent = 'Consultando portas locais…';
      try {
        const result = await api.localProviders();
        if (!result?.ok) throw new Error(result?.error || 'Não foi possível procurar servidores locais.');
        servers = Array.isArray(result.servers) ? result.servers : [];
        render();
        feedback.textContent = servers.length
          ? servers.length + (servers.length === 1 ? ' servidor encontrado. Adicione o que quiser.' : ' servidores encontrados. Adicione os que quiser.')
          : 'Nenhum servidor local respondeu nas portas conhecidas. Inicie o servidor (ex.: ollama serve) e procure de novo.';
      } catch (error) {
        feedback.textContent = error?.message || String(error);
        render();
      } finally {
        setBusy(false);
      }
    };
    return { section };
  }
  function createGatewaySection() {
    const section = document.createElement('section');
    section.className = 'settings-section resenha-gateway-section';
    section.innerHTML = [
      '<h3 class="settings-section-title">Gateway de API local</h3>',
      '<p class="resenha-gw-desc">Exponha todos os modelos de texto ativos do Resenha Code em uma única Base URL compatível com OpenAI (<code>/v1/chat/completions</code> e <code>/v1/models</code>) enquanto o app estiver aberto. Qualquer API key é aceita.</p>',
      '<div class="resenha-gw-panel">',
      '<div class="resenha-gw-row">',
      '<div class="resenha-gw-main"><span class="resenha-gw-name">Ativar gateway</span><span class="resenha-gw-status" data-state="stopped">Parado</span></div>',
      '<label class="resenha-gw-toggle"><input type="checkbox" class="resenha-gw-switch" aria-label="Ativar gateway de API local"><span class="resenha-gw-track" aria-hidden="true"></span></label>',
      '</div>',
      '<div class="resenha-gw-row">',
      '<div class="resenha-gw-main"><span class="resenha-gw-name">Modelos expostos</span><span class="resenha-gw-hint">Clique para ver ou copiar os IDs</span></div>',
      '<button type="button" class="resenha-gw-count" aria-expanded="false">0 modelos</button>',
      '</div>',
      '<div class="resenha-gw-models" hidden></div>',
      '<div class="resenha-gw-details" hidden>',
      '<div class="resenha-gw-row">',
      '<div class="resenha-gw-main"><span class="resenha-gw-name">Base URL</span><code class="resenha-gw-value" data-gw="base">http://127.0.0.1:4199/v1</code></div>',
      '<button type="button" class="resenha-gw-copy" data-copy="base">Copiar</button>',
      '</div>',
      '<div class="resenha-gw-row">',
      '<div class="resenha-gw-main"><span class="resenha-gw-name">API Key</span><code class="resenha-gw-value" data-gw="key">resenha-local</code></div>',
      '<button type="button" class="resenha-gw-copy" data-copy="key">Copiar</button>',
      '</div>',
      '<div class="resenha-gw-row">',
      '<div class="resenha-gw-main"><span class="resenha-gw-name">Porta</span><span class="resenha-gw-hint">1024–65535 em 127.0.0.1</span></div>',
      '<div class="resenha-gw-port-wrap"><input type="number" class="resenha-gw-port" min="1024" max="65535" step="1" aria-label="Porta do gateway"><button type="button" class="resenha-gw-apply">Aplicar</button></div>',
      '</div>',
      '</div>',
      '<p class="resenha-gw-error" role="status" aria-live="polite" hidden></p>',
      '</div>'
    ].join('');
    const find = selector => section.querySelector(selector);
    const statusEl = find('.resenha-gw-status');
    const toggle = find('.resenha-gw-switch');
    const count = find('.resenha-gw-count');
    const modelsEl = find('.resenha-gw-models');
    const details = find('.resenha-gw-details');
    const baseEl = find('.resenha-gw-value[data-gw="base"]');
    const keyEl = find('.resenha-gw-value[data-gw="key"]');
    const portInput = find('.resenha-gw-port');
    const applyBtn = find('.resenha-gw-apply');
    const errorEl = find('.resenha-gw-error');
    let state = { status: { enabled: false, running: false, port: 4199, baseURL: 'http://127.0.0.1:4199/v1', apiKey: 'resenha-local' }, models: [] };
    let busy = false;
    let openModels = false;
    let localError = '';

    function renderModels(models) {
      modelsEl.textContent = '';
      if (!models.length) {
        const empty = document.createElement('span');
        empty.className = 'resenha-gw-empty';
        empty.textContent = 'Nenhum modelo de texto ativo.';
        modelsEl.appendChild(empty);
        return;
      }
      for (const item of models) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'resenha-gw-chip';
        chip.textContent = item.id;
        chip.title = 'Clique para copiar: ' + item.id;
        chip.addEventListener('click', async () => {
          const ok = await copyText(item.id);
          flash(chip, ok ? 'Copiado ✓' : 'Falha ao copiar', 1300, item.id);
        });
        modelsEl.appendChild(chip);
      }
    }
    function render() {
      const status = state.status || {};
      const running = !!status.running;
      statusEl.dataset.state = running ? 'running' : 'stopped';
      statusEl.textContent = running ? 'Online' : 'Parado';
      toggle.checked = !!status.enabled;
      baseEl.textContent = status.baseURL || ('http://127.0.0.1:' + (status.port || 4199) + '/v1');
      keyEl.textContent = status.apiKey || 'resenha-local';
      if (document.activeElement !== portInput) portInput.value = String(status.port || 4199);
      details.hidden = !status.enabled;
      const models = Array.isArray(state.models) ? state.models : [];
      count.textContent = models.length + (models.length === 1 ? ' modelo exposto' : ' modelos expostos');
      const message = localError || status.error || '';
      errorEl.textContent = message;
      errorEl.hidden = !message;
      if (openModels) renderModels(models);
    }
    async function send(patch) {
      if (busy) return;
      busy = true;
      toggle.disabled = true;
      applyBtn.disabled = true;
      try {
        const report = await api.gatewaySet(patch);
        if (section.isConnected) {
          state = { status: (report && report.status) || {}, models: (report && report.models) || [] };
          if (!report || !report.ok) localError = (report && report.error) || 'Não foi possível aplicar a configuração.';
          render();
        }
      } catch (error) {
        if (section.isConnected) { localError = error.message || 'Falha ao falar com o app.'; render(); }
      } finally {
        busy = false;
        if (section.isConnected) { toggle.disabled = false; applyBtn.disabled = false; }
      }
    }
    async function refresh() {
      try {
        const report = await api.gatewayGet();
        if (!section.isConnected) return;
        state = { status: (report && report.status) || {}, models: (report && report.models) || [] };
        render();
      } catch (error) {
        if (section.isConnected) { localError = error.message || 'Não foi possível consultar o gateway.'; render(); }
      }
    }
    toggle.addEventListener('change', () => {
      localError = '';
      send({ enabled: toggle.checked });
    });
    applyBtn.addEventListener('click', () => {
      const port = Number(portInput.value);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) {
        localError = 'Porta inválida: use um número inteiro entre 1024 e 65535.';
        render();
        return;
      }
      localError = '';
      send({ port });
    });
    portInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); applyBtn.click(); }
    });
    for (const button of section.querySelectorAll('.resenha-gw-copy')) {
      button.addEventListener('click', async () => {
        const value = button.dataset.copy === 'key'
          ? (state.status.apiKey || 'resenha-local')
          : (state.status.baseURL || baseEl.textContent);
        const ok = await copyText(value);
        flash(button, ok ? 'Copiado' : 'Falha', 1300, 'Copiar');
      });
    }
    count.addEventListener('click', () => {
      openModels = !openModels;
      count.setAttribute('aria-expanded', openModels ? 'true' : 'false');
      modelsEl.hidden = !openModels;
      if (openModels) renderModels(Array.isArray(state.models) ? state.models : []);
    });
    render();
    return { section, refresh };
  }
  function mount() {
    for (const panel of document.querySelectorAll('.settings-providers')) {
      if (!panel.querySelector('.resenha-provider-card')) {
        const card = document.createElement('section');
        card.className = 'settings-section resenha-provider-card';
        card.innerHTML = '<h3 class="settings-section-title">Provedor customizado</h3><p>Conecte uma API compatível com OpenAI usando sua Base URL e API key.</p><button type="button" class="resenha-add-provider">Adicionar provedor customizado</button>';
        card.querySelector('button').onclick = openProvider;
        panel.prepend(card);
      }
      if (!panel.querySelector('.resenha-local-section')) {
        const local = createLocalSection();
        const card = panel.querySelector('.resenha-provider-card');
        if (card) card.insertAdjacentElement('afterend', local.section);
        else panel.prepend(local.section);
      }
      if (!panel.querySelector('.resenha-gateway-section')) {
        const gateway = createGatewaySection();
        const card = panel.querySelector('.resenha-provider-card');
        if (card) card.insertAdjacentElement('afterend', gateway.section);
        else panel.prepend(gateway.section);
        gateway.refresh();
      }
    }
  }
  let scheduled = false;
  const run = () => { if (!scheduled) return; scheduled = false; mount(); };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    // rAF da prioridade ao frame; o timer cobre janela oculta/minimizada, onde o rAF fica
    // pausado e o flag ficaria travado esperando um frame que nunca chega.
    requestAnimationFrame(run);
    setTimeout(run, 120);
  };
  new MutationObserver(schedule).observe(document.getElementById('root') || document.body, { childList: true, subtree: true });
  // Vigia leve: se o observer for pausado com a janela em segundo plano, o painel de
  // Provedores ainda recebe os cards.
  setInterval(() => {
    const pending = [...document.querySelectorAll('.settings-providers')].some(panel => !panel.querySelector('.resenha-gateway-section') || !panel.querySelector('.resenha-local-section'));
    if (pending) mount();
  }, 1500);
  mount();
})();
