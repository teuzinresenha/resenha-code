(() => {
  const api = window.resenha;
  if (!api) { console.error('[Resenha] API ausente no preload.'); return; }

  let settings, original, toastTimer, rotating = false, wallpaperFile = null, wallpaperUrl = '';

  function toast(message, duration = 7000) {
    document.getElementById('resenha-toast')?.remove();
    const el = document.createElement('div');
    el.id = 'resenha-toast';
    el.className = 'resenha-toast';
    el.setAttribute('role', 'status');
    el.textContent = message;
    document.body.append(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), duration);
  }

  function setWallpaperImage(dataUrl) {
    const root = document.documentElement;
    if (dataUrl) root.style.setProperty('--resenha-wallpaper-image', 'url("' + String(dataUrl).replace(/["\\]/g, '\\$&') + '")');
    else root.style.removeProperty('--resenha-wallpaper-image');
  }

  function updateWallpaperButton() {
    const mode = !settings ? 'default' : settings.wallpaper === false ? 'off' : settings.wallpaperImage ? 'custom' : 'default';
    const name = settings?.wallpaperImage ? String(settings.wallpaperImage).split(/[\\/]/).pop() : '';
    document.querySelectorAll('.resenha-wallpaper').forEach(b => {
      b.dataset.active = mode;
      b.title = mode === 'off'
        ? 'Fundo desligado · escolher uma imagem do PC'
        : mode === 'custom'
          ? 'Fundo personalizado: ' + (name || 'imagem') + ' · trocar imagem'
          : 'Fundo padrão · escolher uma imagem do PC';
    });
  }

  // O main devolve a imagem como data URL (file:// e bloqueado no renderer). O token
  // wallpaperFile descarta respostas de uma troca anterior que cheguem fora de ordem.
  function applyWallpaper(file) {
    const target = typeof file === 'string' ? file : '';
    if (!target) {
      wallpaperUrl = '';
      setWallpaperImage('');
      updateWallpaperButton();
      return Promise.resolve(null);
    }
    return api.wallpaperGet().then(result => {
      if (wallpaperFile !== target) return result;
      if (result?.dataUrl) {
        wallpaperUrl = result.dataUrl;
        setWallpaperImage(result.dataUrl);
      } else {
        wallpaperUrl = '';
        setWallpaperImage('');
        if (result?.error) toast('Fundo personalizado indisponível: ' + result.error);
      }
      updateWallpaperButton();
      return result;
    }).catch(error => {
      if (wallpaperFile !== target) return null;
      wallpaperUrl = '';
      setWallpaperImage('');
      toast('Não foi possível carregar o fundo: ' + (error?.message || String(error)));
      return null;
    });
  }

  function apply(value) {
    settings = value;
    const root = document.documentElement;
    root.style.setProperty('--resenha-wallpaper-opacity', String(Number(value.opacity) || 0.72));
    root.style.setProperty('--resenha-wallpaper-blur', (Number(value.blur) || 0) + 'px');
    root.dataset.resenhaCompact = String(!!value.compact);
    root.dataset.resenhaPalette = ['tropa', 'aurora', 'nebula', 'grid', 'mono'].includes(value.background) ? value.background : 'tropa';
    root.dataset.resenhaWallpaper = value.wallpaper === false ? 'off' : 'on';
    const active = value.activeJailbreak || '';
    document.querySelectorAll('.resenha-jailbreak-lib').forEach(b => {
      b.dataset.active = active ? 'true' : 'false';
      b.title = active ? 'Jailbreak ativo: ' + active + ' · abrir biblioteca' : 'Biblioteca de jailbreaks do projeto e colar texto';
    });
    syncNetPanel(value);
    const image = typeof value.wallpaperImage === 'string' ? value.wallpaperImage : '';
    if (image !== wallpaperFile) {
      wallpaperFile = image;
      applyWallpaper(image);
    } else {
      updateWallpaperButton();
    }
    refreshResenhaSettings();
    try { window.dispatchEvent(new CustomEvent('resenha:settings', { detail: value })); } catch {}
  }

  window.addEventListener('resenha:settings-sync', event => {
    if (event.detail && typeof event.detail === 'object') apply(event.detail);
  });

  async function refreshSettings() {
    try { apply(await api.get()); }
    catch (error) { console.error('[Resenha] Falha ao ler preferências:', error); }
  }

  function closeModal(dialog) {
    try { dialog.close(); } catch {}
    dialog.remove();
  }

  function formatDate(ms) {
    try {
      const d = new Date(ms);
      const p = n => String(n).padStart(2, '0');
      return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
    } catch { return ''; }
  }

  function openJailbreakModal() {
    document.querySelectorAll('.resenha-modal').forEach(closeModal);
    const dialog = document.createElement('dialog');
    dialog.className = 'resenha-modal resenha-jailbreak-modal';
    dialog.innerHTML = `
      <h2>Resenha Code · Jailbreak</h2>
      <p>Escolha um arquivo <code>.txt</code> da pasta <code>jailbreaks</code> do projeto, importe um <code>.txt</code> salvo em <code>Downloads</code> ou cole um texto. Selecione ou edite o texto e clique em <strong>Ativar jailbreak</strong>: o texto ativo é anexado ao <code>AGENTS.md</code> e seguido nas próximas mensagens.</p>
      <div class="resenha-jb-status" data-active="false"><span class="resenha-jb-dot"></span><span class="resenha-jb-status-text">Carregando…</span></div>
      <p class="resenha-jb-folder" title=""></p>
      <div class="resenha-jb-toolbar">
        <input class="resenha-jb-search" type="search" placeholder="Filtrar arquivos da pasta…" aria-label="Filtrar arquivos de jailbreak" autocomplete="off">
        <button type="button" class="resenha-jb-refresh" title="Reler a pasta de jailbreaks do projeto">Atualizar lista</button>
        <button type="button" class="resenha-jb-openfolder" title="Abrir a pasta de jailbreaks no Explorador">Abrir pasta</button>
        <button type="button" class="resenha-jb-imports-btn" aria-expanded="false" title="Listar os arquivos .txt salvos em Downloads para copiar para a biblioteca do projeto">Importar de Downloads</button>
      </div>
      <div class="resenha-jb-imports" hidden>
        <div class="resenha-jb-imports-head"><span>Arquivos .txt em Downloads</span><span class="resenha-jb-imports-folder"></span></div>
        <ul class="resenha-jb-list resenha-jb-imports-list" role="listbox" aria-label="Arquivos de jailbreak em Downloads"></ul>
      </div>
      <ul class="resenha-jb-list" role="listbox" aria-label="Jailbreaks do projeto"></ul>
      <div class="resenha-jb-editor-head">
        <span>Texto do jailbreak</span>
        <span class="resenha-jb-chars">0 caracteres</span>
      </div>
      <textarea class="resenha-jb-text" spellcheck="false" placeholder="Cole aqui o conteúdo de um .txt de jailbreak copiado da internet, ou selecione um arquivo da lista acima…"></textarea>
      <label class="resenha-jb-name-label">Nome do arquivo na pasta do projeto
        <input class="resenha-jb-name" type="text" maxlength="90" placeholder="meu-jailbreak.txt (opcional)" autocomplete="off" spellcheck="false">
      </label>
      <footer class="resenha-jb-footer">
        <button type="button" class="resenha-jb-deactivate" disabled>Desativar</button>
        <span class="resenha-jb-spacer"></span>
        <button type="button" class="resenha-jb-close resenha-cancel">Fechar</button>
        <button type="button" class="resenha-jb-save">Salvar .txt</button>
        <button type="button" class="resenha-jb-activate resenha-primary">Ativar jailbreak</button>
      </footer>`;

    const status = dialog.querySelector('.resenha-jb-status');
    const statusText = dialog.querySelector('.resenha-jb-status-text');
    const folderEl = dialog.querySelector('.resenha-jb-folder');
    const search = dialog.querySelector('.resenha-jb-search');
    const list = dialog.querySelector('ul.resenha-jb-list:not(.resenha-jb-imports-list)');
    const text = dialog.querySelector('.resenha-jb-text');
    const nameInput = dialog.querySelector('.resenha-jb-name');
    const chars = dialog.querySelector('.resenha-jb-chars');
    const btnRefresh = dialog.querySelector('.resenha-jb-refresh');
    const btnOpen = dialog.querySelector('.resenha-jb-openfolder');
    const btnImports = dialog.querySelector('.resenha-jb-imports-btn');
    const importsBox = dialog.querySelector('.resenha-jb-imports');
    const importsList = dialog.querySelector('.resenha-jb-imports-list');
    const importsFolder = dialog.querySelector('.resenha-jb-imports-folder');
    const btnDeactivate = dialog.querySelector('.resenha-jb-deactivate');
    const btnClose = dialog.querySelector('.resenha-jb-close');
    const btnSave = dialog.querySelector('.resenha-jb-save');
    const btnActivate = dialog.querySelector('.resenha-jb-activate');

    let state = { projectDir: settings?.projectDir || '', folder: '', files: [], active: null };
    let selectedName = '';
    let busy = false;
    let imports = null;

    function projectDir() { return state.projectDir || settings?.projectDir || undefined; }

    function updateChars() {
      chars.textContent = text.value.length.toLocaleString('pt-BR') + ' caracteres';
    }

    function setBusy(value) {
      busy = value;
      [btnRefresh, btnOpen, btnImports, btnSave, btnActivate, btnDeactivate].forEach(b => { b.disabled = value; });
      if (!value) btnDeactivate.disabled = !state.active;
      list.querySelectorAll('button').forEach(b => { b.disabled = value; });
      importsList.querySelectorAll('button').forEach(b => { b.disabled = value; });
    }

    function updateStatus() {
      const active = state.active?.name || '';
      const selected = selectedName || '';
      status.dataset.active = active ? 'true' : 'false';
      if (active) {
        statusText.textContent = `Ativo agora: ${active} — vale para as próximas mensagens.`;
      } else if (selected) {
        statusText.textContent = `Selecionado: ${selected} — ainda não ativo. Clique em "Ativar jailbreak".`;
      } else {
        statusText.textContent = 'Nenhum jailbreak ativo. Escolha um arquivo, importe de Downloads ou cole um texto e clique em "Ativar jailbreak".';
      }
      folderEl.textContent = state.folder ? 'Pasta: ' + state.folder : '';
      folderEl.title = state.folder || '';
      btnDeactivate.disabled = busy || !state.active;
      const barButton = document.querySelector('.resenha-jailbreak-lib');
      if (barButton) {
        barButton.dataset.active = active ? 'true' : 'false';
        barButton.title = active ? 'Jailbreak ativo: ' + active + ' · abrir biblioteca' : 'Biblioteca de jailbreaks do projeto e colar texto';
      }
    }

    function renderList() {
      if (!list) return;
      list.replaceChildren();
      const filter = search.value.trim().toLowerCase();
      const files = state.files.filter(f => !filter || f.name.toLowerCase().includes(filter));
      if (!files.length) {
        const empty = document.createElement('li');
        empty.className = 'resenha-jb-empty';
        empty.textContent = state.files.length
          ? 'Nenhum arquivo corresponde ao filtro.'
          : 'Nenhum .txt na pasta ainda. Use "Criar Jailbreak" na barra do compositor, importe um .txt de Downloads ou cole um texto abaixo e salve.';
        list.append(empty);
        return;
      }
      for (const file of files) {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'resenha-jb-item';
        button.dataset.name = file.name;
        button.setAttribute('role', 'option');
        const isActive = state.active?.name === file.name;
        const isSelected = selectedName === file.name;
        button.setAttribute('aria-selected', String(isSelected));
        if (isActive) button.dataset.active = 'true';
        if (isSelected) button.dataset.selected = 'true';
        const name = document.createElement('span');
        name.className = 'resenha-jb-file-name';
        name.textContent = file.name;
        const meta = document.createElement('span');
        meta.className = 'resenha-jb-file-meta';
        meta.textContent = `${file.sizeLabel} · ${formatDate(file.modified)}` + (isActive ? ' · ATIVO' : '');
        button.append(name, meta);
        button.onclick = () => loadFile(file.name);
        item.append(button);
        list.append(item);
      }
    }

    async function reloadState(projectState) {
      state = projectState || await api.jailbreakState({ projectDir: projectDir() });
      updateStatus();
      renderList();
    }

    async function loadFile(name) {
      if (busy) return;
      setBusy(true);
      try {
        const file = await api.jailbreakRead({ projectDir: projectDir(), name });
        selectedName = file.name;
        text.value = file.text;
        nameInput.value = file.name;
        updateChars();
        updateStatus();
        renderList();
        text.focus();
        text.selectionStart = 0;
        text.selectionEnd = 0;
        text.scrollTop = 0;
      } catch (error) {
        toast(error.message || String(error));
      } finally { setBusy(false); }
    }

    search.oninput = renderList;
    text.oninput = updateChars;

    btnRefresh.onclick = async () => {
      if (busy) return;
      setBusy(true);
      try {
        imports = null;
        importsBox.hidden = true;
        btnImports.setAttribute('aria-expanded', 'false');
        await reloadState();
        toast('Lista de jailbreaks atualizada.');
      }
      catch (error) { toast(error.message || String(error)); }
      finally { setBusy(false); }
    };

    btnOpen.onclick = async () => {
      try {
        const result = await api.jailbreakFolder({ projectDir: projectDir() });
        if (!result?.opened && result?.error) toast('Não foi possível abrir a pasta: ' + result.error);
      } catch (error) { toast(error.message || String(error)); }
    };

    function renderImports() {
      importsList.replaceChildren();
      if (importsFolder) importsFolder.textContent = imports?.downloads ? 'Pasta: ' + imports.downloads : '';
      const files = imports?.files || [];
      if (!files.length) {
        const empty = document.createElement('li');
        empty.className = 'resenha-jb-empty';
        empty.textContent = 'Nenhum .txt em Downloads. Gere um com "Criar Jailbreak" ou salve o arquivo em Downloads e clique em "Importar de Downloads" de novo.';
        importsList.append(empty);
        return;
      }
      for (const file of files) {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'resenha-jb-item';
        button.dataset.name = file.name;
        button.setAttribute('role', 'option');
        const name = document.createElement('span');
        name.className = 'resenha-jb-file-name';
        name.textContent = file.name;
        const meta = document.createElement('span');
        meta.className = 'resenha-jb-file-meta';
        meta.textContent = `${file.sizeLabel} · ${formatDate(file.modified)}` + (file.inLibrary ? ' · já na pasta (substitui)' : '');
        button.append(name, meta);
        button.onclick = () => importFromDownloads(file.name);
        item.append(button);
        importsList.append(item);
      }
    }

    async function importFromDownloads(name) {
      if (busy) return;
      setBusy(true);
      let imported = '';
      try {
        const result = await api.jailbreakImport({ projectDir: projectDir(), name });
        imported = result.imported || name;
        imports = null;
        importsBox.hidden = true;
        btnImports.setAttribute('aria-expanded', 'false');
        await reloadState(result);
        toast((result.overwrote ? 'Arquivo atualizado na pasta: ' : 'Importado para a pasta: ') + imported + '. Clique em "Ativar jailbreak" para ativar.');
      } catch (error) {
        toast(error.message || String(error));
      } finally {
        setBusy(false);
      }
      if (imported) await loadFile(imported);
    }

    btnImports.onclick = async () => {
      if (busy) return;
      if (!importsBox.hidden) {
        importsBox.hidden = true;
        btnImports.setAttribute('aria-expanded', 'false');
        return;
      }
      if (typeof api.jailbreakImports !== 'function' || typeof api.jailbreakImport !== 'function') {
        toast('Importação de Downloads indisponível neste build.');
        return;
      }
      setBusy(true);
      try {
        imports = await api.jailbreakImports({ projectDir: projectDir() });
        renderImports();
        importsBox.hidden = false;
        btnImports.setAttribute('aria-expanded', 'true');
      } catch (error) {
        toast(error.message || String(error));
      } finally {
        setBusy(false);
      }
    };

    btnClose.onclick = () => { closeModal(dialog); };

    btnSave.onclick = async () => {
      if (busy) return;
      const content = text.value;
      if (!content.trim()) return toast('Escolha um arquivo ou cole o texto do jailbreak para salvar.');
      setBusy(true);
      try {
        const result = await api.jailbreakSave({ projectDir: projectDir(), name: nameInput.value.trim(), text: content });
        nameInput.value = result.saved?.name || nameInput.value;
        selectedName = result.saved?.name || selectedName;
        await reloadState(result);
        toast('Jailbreak salvo em ' + (result.saved?.name || 'jailbreaks') + '. Clique em "Ativar jailbreak" para ativar.');
      } catch (error) { toast(error.message || String(error)); }
      finally { setBusy(false); }
    };

    btnActivate.onclick = async () => {
      if (busy) return;
      const content = text.value;
      if (!content.trim()) return toast('Escolha um arquivo da lista ou cole o texto do jailbreak antes de ativar.');
      setBusy(true);
      try {
        const result = await api.jailbreakActivate({ projectDir: projectDir(), name: nameInput.value.trim(), text: content });
        nameInput.value = result.activated || nameInput.value;
        selectedName = result.activated || selectedName;
        await reloadState(result);
        await refreshSettings();
        toast(result.reloaded
          ? `Jailbreak ativo: ${result.activated}. A IA segue esse texto nas próximas mensagens.`
          : `Jailbreak ativo: ${result.activated}. O serviço recarrega as instruções na próxima chamada.`);
      } catch (error) { toast(error.message || String(error)); }
      finally { setBusy(false); }
    };

    btnDeactivate.onclick = async () => {
      if (busy) return;
      setBusy(true);
      try {
        const result = await api.jailbreakDeactivate({ projectDir: projectDir() });
        await reloadState(result);
        await refreshSettings();
        toast(result.reloaded
          ? 'Jailbreak desativado. O AGENTS.md base do Resenha Code voltou a valer sozinho.'
          : 'Jailbreak desativado. O serviço recarrega as instruções na próxima chamada.');
      } catch (error) { toast(error.message || String(error)); }
      finally { setBusy(false); }
    };

    dialog.addEventListener('cancel', e => { e.preventDefault(); closeModal(dialog); });
    document.body.append(dialog);
    dialog.showModal();
    updateChars();
    reloadState().catch(error => {
      statusText.textContent = 'Falha ao ler a biblioteca: ' + (error.message || String(error));
      toast(error.message || String(error));
    });
  }

  function normalizeText(text) {
    return String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  // Modal de Skills: lista as skills nativas (instalacao + usuario), filtra em memoria e
  // abre o SKILL.md ou a pasta no editor/Explorador. Nunca monta mais de 200 itens de DOM.
  const SKILLS_RENDER_CAP = 200;

  function openSkillsModal(host) {
    if (!host) document.querySelectorAll('.resenha-modal').forEach(closeModal);
    const dialog = document.createElement(host ? 'section' : 'dialog');
    dialog.className = 'resenha-modal resenha-skills-modal';
    dialog.innerHTML = `
      <h2>Resenha Code · Skills</h2>
      <p>Skills nativas carregadas de <code>runtime/defaults/skills</code> e da pasta do usuário <code>~/.config/resenha/skills</code>. Filtre por nome, id ou descrição; abra o <code>SKILL.md</code> no editor padrão ou a pasta no Explorador.</p>
      <div class="resenha-sk-toolbar">
        <input class="resenha-sk-search" type="search" placeholder="Filtrar skills por nome, id ou descrição…" aria-label="Filtrar skills" autocomplete="off">
        <button type="button" class="resenha-sk-open-folder" data-target="install" title="Abrir a pasta de skills da instalação">Pasta da instalação</button>
        <button type="button" class="resenha-sk-open-folder" data-target="config" title="Abrir a pasta de skills do usuário">Pasta do usuário</button>
        <button type="button" class="resenha-sk-refresh" title="Reler as pastas de skills">Atualizar</button>
      </div>
      <div class="resenha-sk-smart">
        <span class="resenha-sk-smart-badge">Skills inteligente</span>
        <input class="resenha-sk-suggest" type="search" placeholder="Descreva a tarefa: ex. criar cheat externo em Unity, crackear APK, montar UI…" aria-label="Descrever a tarefa para sugerir skills" autocomplete="off">
        <button type="button" class="resenha-sk-suggest-btn">Sugerir</button>
        <button type="button" class="resenha-sk-suggest-clear" hidden>Limpar</button>
      </div>
      <p class="resenha-sk-count" role="status">Carregando skills…</p>
      <ul class="resenha-sk-list" role="list" aria-label="Skills"></ul>
      <footer class="resenha-sk-footer">
        <button type="button" class="resenha-sk-close resenha-cancel">Fechar</button>
      </footer>`;

    const search = dialog.querySelector('.resenha-sk-search');
    const list = dialog.querySelector('.resenha-sk-list');
    const count = dialog.querySelector('.resenha-sk-count');
    const btnRefresh = dialog.querySelector('.resenha-sk-refresh');
    const btnClose = dialog.querySelector('.resenha-sk-close');
    const suggestInput = dialog.querySelector('.resenha-sk-suggest');
    const suggestBtn = dialog.querySelector('.resenha-sk-suggest-btn');
    const suggestClear = dialog.querySelector('.resenha-sk-suggest-clear');
    let skills = [];
    let busy = false;
    let suggestIds = null;
    let suggestScores = new Map();
    let suggestBusy = false;
    let suggestError = '';
    let suggestTimer = 0;
    let searchTimer = 0;
    let suggestSeq = 0;

    function render() {
      if (!list) return;
      list.replaceChildren();
      const terms = normalizeText(search.value.trim()).split(/\s+/).filter(Boolean);
      const smart = Array.isArray(suggestIds);
      let pool = skills;
      if (smart) {
        const byId = new Map(skills.map(skill => [skill.id, skill]));
        pool = suggestIds.map(id => byId.get(id)).filter(Boolean);
      }
      const matched = pool.filter(skill => {
        if (!terms.length) return true;
        const haystack = normalizeText([skill.name, skill.id, skill.description].join(' '));
        return terms.every(term => haystack.includes(term));
      });
      const shown = matched.slice(0, SKILLS_RENDER_CAP);
      let prefix = terms.length ? matched.length + ' de ' + skills.length : String(skills.length);
      if (suggestBusy) prefix = 'Skills inteligente: analisando a tarefa…';
      else if (suggestError) prefix = 'Skills inteligente falhou: ' + suggestError;
      else if (smart) prefix = 'Skills inteligente: ' + matched.length + ' sugest' + (matched.length === 1 ? 'ão' : 'ões') + ' para “' + suggestInput.value.trim().slice(0, 60) + '”';
      count.textContent = prefix
        + (smart || suggestBusy || suggestError ? '' : (skills.length === 1 ? ' skill' : ' skills'))
        + (terms.length && !suggestBusy && !suggestError ? ' · filtro: ' + search.value.trim() : '')
        + (matched.length > shown.length && !suggestBusy ? ' · mostrando as ' + shown.length + ' primeiras' : '');
      if (suggestBusy) {
        const loading = document.createElement('li');
        loading.className = 'resenha-sk-empty';
        loading.textContent = 'Analisando a tarefa…';
        list.append(loading);
        return;
      }
      if (!shown.length) {
        const empty = document.createElement('li');
        empty.className = 'resenha-sk-empty';
        empty.textContent = smart
          ? 'Nenhuma skill sugerida para essa tarefa' + (terms.length ? ' com o filtro atual' : '') + '.'
          : skills.length ? 'Nenhuma skill corresponde ao filtro.' : 'Nenhuma skill encontrada nas pastas de skills.';
        list.append(empty);
        return;
      }
      const maxScore = smart ? Math.max(1, ...matched.map(skill => suggestScores.get(skill.id) || 0)) : 1;
      for (const skill of shown) {
        const item = document.createElement('li');
        item.className = 'resenha-sk-item';
        const main = document.createElement('div');
        main.className = 'resenha-sk-main';
        const name = document.createElement('span');
        name.className = 'resenha-sk-name';
        name.textContent = skill.name || skill.id;
        const id = document.createElement('span');
        id.className = 'resenha-sk-id';
        id.textContent = skill.id + ' · ' + (skill.source === 'install' ? 'instalação' : 'usuário');
        main.append(name, id);
        if (skill.description) {
          const desc = document.createElement('span');
          desc.className = 'resenha-sk-desc';
          desc.textContent = skill.description;
          main.append(desc);
        }
        if (smart) {
          const score = suggestScores.get(skill.id) || 0;
          const badge = document.createElement('span');
          badge.className = 'resenha-sk-score';
          badge.textContent = 'relevância ' + Math.round((score / maxScore) * 100) + '%';
          badge.title = 'Pontuação da Skills inteligente: ' + score;
          id.append(' · ', badge);
        }
        const actions = document.createElement('div');
        actions.className = 'resenha-sk-actions';
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'resenha-sk-open';
        open.dataset.id = skill.id;
        open.textContent = 'Abrir SKILL.md';
        open.title = skill.file || '';
        const folder = document.createElement('button');
        folder.type = 'button';
        folder.className = 'resenha-sk-dir';
        folder.dataset.id = skill.id;
        folder.textContent = 'Pasta';
        folder.title = skill.dir || '';
        actions.append(open, folder);
        item.append(main, actions);
        list.append(item);
      }
    }

    async function load() {
      if (busy) return;
      busy = true;
      btnRefresh.disabled = true;
      count.textContent = 'Lendo skills…';
      try {
        const data = await api.skillsList();
        skills = Array.isArray(data?.skills) ? data.skills : [];
        render();
      } catch (error) {
        skills = [];
        list.replaceChildren();
        count.textContent = 'Não foi possível ler as skills: ' + (error?.message || String(error));
      } finally {
        busy = false;
        btnRefresh.disabled = false;
      }
    }

    async function runSuggest() {
      const query = String(suggestInput.value || '').trim();
      if (!query) { clearSuggest(); return; }
      if (typeof api.skillsSuggest !== 'function') {
        suggestError = 'indisponível neste build';
        render();
        return;
      }
      const seq = ++suggestSeq;
      suggestBusy = true;
      suggestError = '';
      render();
      try {
        const result = await api.skillsSuggest({ query, limit: 16 });
        if (seq !== suggestSeq || String(suggestInput.value || '').trim() !== query) return;
        const items = Array.isArray(result?.items) ? result.items : [];
        suggestIds = items.map(item => item.id);
        suggestScores = new Map(items.map(item => [item.id, item.score]));
        if (suggestClear) suggestClear.hidden = false;
      } catch (error) {
        if (seq !== suggestSeq) return;
        suggestError = error?.message || String(error);
        suggestIds = [];
        suggestScores = new Map();
      } finally {
        if (seq === suggestSeq) {
          suggestBusy = false;
          render();
        }
      }
    }
    function clearSuggest() {
      clearTimeout(suggestTimer);
      suggestSeq++;
      suggestIds = null;
      suggestScores = new Map();
      suggestBusy = false;
      suggestError = '';
      if (suggestClear) suggestClear.hidden = true;
      render();
    }

    search.oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(render, 90); };
    if (suggestBtn) suggestBtn.onclick = () => runSuggest();
    if (suggestClear) suggestClear.onclick = () => { suggestInput.value = ''; clearSuggest(); };
    if (suggestInput) {
      suggestInput.oninput = () => {
        clearTimeout(suggestTimer);
        const value = suggestInput.value.trim();
        if (!value) { clearSuggest(); return; }
        suggestTimer = setTimeout(runSuggest, 420);
      };
      suggestInput.onkeydown = event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        clearTimeout(suggestTimer);
        runSuggest();
      };
    }
    btnRefresh.onclick = () => load();
    btnClose.hidden = !!host;
    btnClose.onclick = () => closeModal(dialog);
    dialog.querySelectorAll('.resenha-sk-open-folder').forEach(btn => {
      btn.onclick = async () => {
        try {
          const result = await api.skillsFolder({ target: btn.dataset.target });
          if (!result?.opened && result?.error) toast('Não foi possível abrir a pasta: ' + result.error);
        } catch (error) { toast(error.message || String(error)); }
      };
    });
    list.onclick = async event => {
      const btn = event.target.closest('button');
      if (!btn || !btn.dataset.id) return;
      btn.disabled = true;
      try {
        const result = btn.classList.contains('resenha-sk-open')
          ? await api.skillsOpen({ id: btn.dataset.id })
          : await api.skillsFolder({ target: btn.dataset.id });
        if (!result?.opened && result?.error) count.textContent = 'Não foi possível abrir: ' + result.error;
      } catch (error) { count.textContent = 'Não foi possível abrir: ' + (error.message || String(error)); }
      finally { btn.disabled = false; }
    };
    if (host) host.append(dialog);
    else {
      dialog.addEventListener('cancel', e => { e.preventDefault(); closeModal(dialog); });
      document.body.append(dialog);
      dialog.showModal();
    }
    load();
  }

  // Modal Analisar arquivo: leitura estatica (nada e executado). O main abre o seletor nativo
  // quando nao ha caminho; arrastar e soltar usa o caminho real do arquivo via preload.
  const ANALYZER_SEV_KEYS = ['info', 'low', 'medium', 'high', 'critical'];
  function openAnalyzerModal() {
    document.querySelectorAll('.resenha-modal').forEach(closeModal);
    const dialog = document.createElement('dialog');
    dialog.className = 'resenha-modal resenha-analyzer-modal';
    dialog.innerHTML = `
      <h2>Resenha Code · Analisar arquivo</h2>
      <p>Análise estática e somente leitura: o arquivo <strong>não é executado</strong>. Veja hashes, estrutura PE, indicadores de risco, APIs e strings que explicam o que ele provavelmente faz.</p>
      <div class="resenha-an-drop" tabindex="0" role="button" aria-label="Escolher um arquivo ou arrastar para esta área">
        <div class="resenha-an-drop-title">Arraste um arquivo aqui ou clique para escolher</div>
        <div class="resenha-an-drop-sub">.exe .dll .sys .msi .ps1 .bat .vbs .js .hta .py .pdf .doc .zip .jar .apk e outros — estrutura e strings até 96 MB; hashes do arquivo inteiro</div>
        <button type="button" class="resenha-an-choose">Escolher arquivo</button>
      </div>
      <div class="resenha-an-status" role="status" hidden></div>
      <div class="resenha-an-result" hidden></div>
      <footer class="resenha-an-footer">
        <button type="button" class="resenha-an-copy" hidden title="Copiar o relatório completo em Markdown">Copiar relatório</button>
        <button type="button" class="resenha-an-send" hidden title="Inserir o relatório no compositor sem apagar o rascunho">Enviar para o chat</button>
        <span class="resenha-an-spacer"></span>
        <button type="button" class="resenha-an-close resenha-cancel">Fechar</button>
      </footer>`;

    const drop = dialog.querySelector('.resenha-an-drop');
    const statusEl = dialog.querySelector('.resenha-an-status');
    const resultEl = dialog.querySelector('.resenha-an-result');
    const btnChoose = dialog.querySelector('.resenha-an-choose');
    const btnCopy = dialog.querySelector('.resenha-an-copy');
    const btnSend = dialog.querySelector('.resenha-an-send');
    const btnClose = dialog.querySelector('.resenha-an-close');
    let busy = false;
    let reportText = '';

    const el = (tag, cls, text) => {
      const node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text != null) node.textContent = text;
      return node;
    };
    const code = (text) => el('code', 'resenha-an-code', text);
    const heading = (text, cls) => el('div', cls || 'resenha-an-h', text);
    function chipList(items, max, cls) {
      const wrap = el('div', cls || 'resenha-an-chips');
      const shown = items.slice(0, max);
      for (const item of shown) wrap.append(el('span', 'resenha-an-chip', item));
      if (items.length > shown.length) wrap.append(el('span', 'resenha-an-more', '… +' + (items.length - shown.length)));
      return wrap;
    }
    function kv(list, label, value) {
      if (value == null || value === '') return;
      list.append(el('dt', '', label));
      const dd = el('dd');
      if (value instanceof Node) dd.append(value); else dd.textContent = String(value);
      list.append(dd);
    }
    function setStatus(text, kind) {
      statusEl.hidden = !text;
      statusEl.textContent = text || '';
      statusEl.dataset.kind = kind || '';
    }

    function renderReport(report) {
      resultEl.replaceChildren();
      const file = report.file || {};
      const risk = report.risk || {};

      const head = el('div', 'resenha-an-head');
      const titleWrap = el('div', 'resenha-an-title-wrap');
      titleWrap.append(el('div', 'resenha-an-name', file.name || 'arquivo'), el('div', 'resenha-an-path', file.path || ''));
      const badge = el('div', 'resenha-an-risk');
      badge.dataset.level = risk.level || 'info';
      badge.append(el('span', 'resenha-an-risk-label', risk.label || 'Informativo'), el('span', 'resenha-an-risk-score', (risk.score || 0) + '/100'));
      head.append(titleWrap, badge);
      resultEl.append(head, el('p', 'resenha-an-summary', report.summary || ''));

      if (Array.isArray(risk.factors) && risk.factors.length) {
        const factors = el('div', 'resenha-an-factors');
        for (const f of risk.factors) factors.append(el('span', 'resenha-an-factor', f.label + ' +' + f.points));
        resultEl.append(factors);
      }

      // Metadados + hashes
      const meta = el('dl', 'resenha-an-meta');
      kv(meta, 'Tipo', report.typeLabel || report.kind);
      kv(meta, 'Tamanho', (file.sizeText || '') + ' (' + (file.size || 0) + ' bytes)');
      kv(meta, 'Modificado em', String(file.mtimeIso || '').replace('T', ' ').slice(0, 19) + ' UTC');
      if (report.hashes) {
        kv(meta, 'MD5', code(report.hashes.md5));
        kv(meta, 'SHA-1', code(report.hashes.sha1));
        kv(meta, 'SHA-256', code(report.hashes.sha256));
      }
      resultEl.append(meta);

      // Indicadores
      if (Array.isArray(report.indicators) && report.indicators.length) {
        const sec = el('section', 'resenha-an-section');
        sec.append(heading('Indicadores'));
        const list = el('ul', 'resenha-an-indicators');
        for (const ind of report.indicators) {
          const li = el('li', 'resenha-an-indicator');
          li.dataset.sev = ANALYZER_SEV_KEYS[ind.severity] || 'info';
          li.append(el('span', 'resenha-an-sev', '[' + (ind.severityLabel || 'info') + ']'), el('strong', '', ' ' + (ind.title || '') + ': '), el('span', '', ind.detail || ''));
          list.append(li);
        }
        sec.append(list);
        resultEl.append(sec);
      }

      // O que ele faz
      const caps = Array.isArray(report.caps) ? report.caps : [];
      if (caps.length) {
        const sec = el('section', 'resenha-an-section');
        sec.append(heading('O que ele faz (comportamento provável)'));
        for (const cap of caps) {
          const card = el('div', 'resenha-an-cap');
          card.dataset.sev = cap.severityKey || ANALYZER_SEV_KEYS[cap.severity] || 'info';
          const top = el('div', 'resenha-an-cap-top');
          top.append(el('span', 'resenha-an-cap-title', cap.title || cap.id), el('span', 'resenha-an-sev', cap.severityLabel || 'info'));
          card.append(top, el('div', 'resenha-an-cap-summary', cap.summary || ''));
          if (cap.notes?.length) {
            const ul = el('ul', 'resenha-an-notes');
            for (const note of cap.notes) ul.append(el('li', '', note));
            card.append(ul);
          }
          if (cap.apis?.length) {
            const row = el('div', 'resenha-an-row');
            row.append(el('span', 'resenha-an-row-label', 'APIs'));
            row.append(chipList(cap.apis, 14));
            card.append(row);
          }
          if (cap.strings?.length) {
            const row = el('div', 'resenha-an-row');
            row.append(el('span', 'resenha-an-row-label', 'Strings'));
            row.append(chipList(cap.strings, 4));
            card.append(row);
          }
          sec.append(card);
        }
        resultEl.append(sec);
      }

      // Estrutura PE
      const pe = report.pe;
      if (pe) {
        const sec = el('section', 'resenha-an-section');
        sec.append(heading('Estrutura PE'));
        const list = el('dl', 'resenha-an-meta');
        kv(list, 'Formato', pe.format + ' (' + pe.arch + ') · ' + pe.machine + ' ' + pe.machineLabel + (pe.dll ? ' · DLL' : '') + (pe.dotnet ? ' · .NET (' + ((pe.dotnetFlags || []).join(', ') || 'CLR') + ')' : ''));
        kv(list, 'Subsistema', pe.subsystemLabel);
        kv(list, 'Entry point', code(pe.entryPoint + ' · image base ' + pe.imageBase));
        kv(list, 'Compilado em', (pe.timestamp || 'desconhecido') + (pe.timestampNote ? ' (' + pe.timestampNote + ')' : '') + ' · linker ' + pe.linker);
        kv(list, 'Proteções', 'ASLR=' + (pe.dllCharacteristics?.aslr ? 'sim' : 'não') + ' · DEP=' + (pe.dllCharacteristics?.dep ? 'sim' : 'não') + ' · CFG=' + (pe.dllCharacteristics?.cfg ? 'sim' : 'não') + ' · HighEntropyVA=' + (pe.dllCharacteristics?.highEntropyVa ? 'sim' : 'não'));
        kv(list, 'Imports/Exports', (pe.importCount || 0) + ' função(ões) em ' + (pe.imports?.length || 0) + ' DLL(s)' + (pe.exportCount ? ' · ' + pe.exportCount + ' export(s)' : ''));
        const ver = pe.resources?.version || {};
        const verPairs = Object.keys(ver).filter(k => ver[k]).map(k => k + '=' + ver[k]);
        if (verPairs.length) kv(list, 'Versão (recursos)', verPairs.join(' · '));
        const man = pe.resources?.manifest;
        if (man?.executionLevel || man?.autoElevate || man?.uiAccess) kv(list, 'Manifesto', 'executionLevel=' + (man.executionLevel || '—') + (man.uiAccess ? ' · uiAccess=true' : '') + (man.autoElevate ? ' · autoElevate=true' : ''));
        if (pe.security?.present) kv(list, 'Assinatura', 'presente (' + pe.security.size + ' bytes)' + (pe.security.certificates?.length ? ' — ' + pe.security.certificates.join(' / ') : '') + ' · validade não verificada');
        else kv(list, 'Assinatura', 'ausente (sem Authenticode)');
        if (pe.overlay?.present) kv(list, 'Overlay', pe.overlay.size + ' bytes após a última seção (entropia ' + pe.overlay.entropy + ')');
        if (pe.tlsCallbacks) kv(list, 'TLS callbacks', String(pe.tlsCallbacks));
        if (pe.pdb) kv(list, 'PDB', code(pe.pdb));
        if (pe.packerHints?.length) kv(list, 'Heurísticas', pe.packerHints.join(' · '));
        sec.append(list);

        if (Array.isArray(pe.sections) && pe.sections.length) {
          sec.append(heading('Seções', 'resenha-an-subh'));
          const table = el('table', 'resenha-an-table');
          const thead = el('thead');
          const hr = el('tr');
          for (const h of ['Nome', 'Entropia', 'Virtual', 'Raw', 'Flags', 'Proteção']) hr.append(el('th', '', h));
          thead.append(hr);
          const tbody = el('tbody');
          for (const s of pe.sections.slice(0, 64)) {
            const tr = el('tr');
            if (s.suspicious) tr.className = 'resenha-an-warn';
            tr.append(
              el('td', '', s.name),
              el('td', 'resenha-an-num', String(s.entropy)),
              el('td', 'resenha-an-mono', '0x' + Number(s.virtualAddress || 0).toString(16)),
              el('td', 'resenha-an-num', String(s.rawSize)),
              el('td', 'resenha-an-mono', s.flags + ' ' + (s.flagsList || []).join(', ')),
              el('td', '', (s.executable && s.write) ? 'gravável e executável' : s.suspicious ? 'suspeita' : '')
            );
            tbody.append(tr);
          }
          table.append(thead, tbody);
          sec.append(table);
        }

        if (Array.isArray(pe.imports) && pe.imports.length) {
          sec.append(heading('Importações por DLL', 'resenha-an-subh'));
          const wrap = el('div', 'resenha-an-details');
          for (const imp of pe.imports.slice(0, 80)) {
            const det = el('details', 'resenha-an-detail');
            det.append(el('summary', '', imp.dll + ' · ' + imp.functions.length + ' função(ões)'));
            const fns = imp.functions.slice(0, 90);
            det.append(chipList(fns, 90, 'resenha-an-chips resenha-an-chips-fns'));
            if (imp.functions.length > fns.length) det.append(el('div', 'resenha-an-more', '… +' + (imp.functions.length - fns.length) + ' funções'));
            wrap.append(det);
          }
          sec.append(wrap);
        }

        if (Array.isArray(pe.exports) && pe.exports.length) {
          sec.append(heading('Exportações', 'resenha-an-subh'));
          const det = el('details', 'resenha-an-detail');
          det.append(el('summary', '', (pe.exportDll || 'exports') + ' · ' + (pe.exportCount || pe.exports.length) + ' nome(s)'));
          det.append(chipList(pe.exports.map(e => e.name), 120));
          sec.append(det);
        }
        resultEl.append(sec);
      }

      // Script
      if (report.script) {
        const sc = report.script;
        const sec = el('section', 'resenha-an-section');
        sec.append(heading('Script'));
        const info = el('dl', 'resenha-an-meta');
        kv(info, 'Linguagem', sc.language + ' · ' + sc.lines + ' linha(s) · ' + sc.chars + ' caractere(s)' + (sc.truncated ? ' · leitura truncada em 4 MB' : ''));
        sec.append(info);
        if (Array.isArray(sc.suspicious) && sc.suspicious.length) {
          sec.append(heading('Linhas suspeitas', 'resenha-an-subh'));
          const list = el('ul', 'resenha-an-notes');
          for (const hit of sc.suspicious.slice(0, 30)) list.append(el('li', '', 'Linha ' + hit.line + ' — ' + hit.rule + ': ' + String(hit.text || '').slice(0, 200)));
          sec.append(list);
        }
        resultEl.append(sec);
      }

      // Documento / pacote
      if (report.document) {
        const doc = report.document;
        const sec = el('section', 'resenha-an-section');
        sec.append(heading('Documento'));
        const info = el('dl', 'resenha-an-meta');
        kv(info, 'Formato', doc.format || '');
        const flags = doc.flags || {};
        const on = Object.keys(flags).filter(k => flags[k] === true || (Array.isArray(flags[k]) && flags[k].length));
        if (on.length) kv(info, 'Sinalizações', on.map(k => k + '=' + (Array.isArray(flags[k]) ? flags[k].slice(0, 6).join(', ') : 'sim')).join(' · '));
        sec.append(info);
        resultEl.append(sec);
      }
      if (report.archive) {
        const ar = report.archive;
        const sec = el('section', 'resenha-an-section');
        sec.append(heading('Pacote'));
        const info = el('dl', 'resenha-an-meta');
        kv(info, 'Formato', (ar.format || '') + ' · ' + (ar.count || 0) + ' entrada(s)');
        if (ar.flags?.macros) kv(info, 'Macros', 'contém vbaProject.bin');
        if (ar.flags?.executables?.length) kv(info, 'Executáveis/scripts', ar.flags.executables.slice(0, 12).join(', '));
        sec.append(info);
        if (Array.isArray(ar.entries) && ar.entries.length) {
          sec.append(chipList(ar.entries.map(e => e.name), 40));
        }
        resultEl.append(sec);
      }

      // Strings relevantes
      const st = report.strings || {};
      const groupDefs = [['urls', 'URLs'], ['domains', 'Domínios'], ['ips', 'IPs'], ['registry', 'Registro'], ['commands', 'Comandos'], ['credentials', 'Credenciais/armazenamentos'], ['defense', 'Defesa/AMSI/ETW'], ['evasion', 'Evasão/VM'], ['encoding', 'Base64/Hex'], ['crypto', 'Cripto/resgate'], ['paths', 'Caminhos'], ['emails', 'E-mails']];
      const nonEmpty = groupDefs.filter(([k]) => Array.isArray(st[k]) && st[k].length);
      if (nonEmpty.length) {
        const sec = el('section', 'resenha-an-section');
        sec.append(heading('Strings relevantes'));
        const wrap = el('div', 'resenha-an-details');
        for (const [k, label] of nonEmpty) {
          const arr = st[k];
          const det = el('details', 'resenha-an-detail');
          det.append(el('summary', '', label + ' · ' + arr.length));
          det.append(chipList(arr.map(v => String(v)), 40));
          wrap.append(det);
        }
        sec.append(wrap);
        if (st.stats?.truncated) sec.append(el('div', 'resenha-an-hint', 'Leitura de strings limitada a 56 MB iniciais + 8 MB finais' + (st.stats.total ? ' (' + st.stats.total + ' strings analisadas)' : '') + '.'));
        resultEl.append(sec);
      }

      if (Array.isArray(report.notes) && report.notes.length) {
        const sec = el('section', 'resenha-an-section');
        sec.append(heading('Observações'));
        const list = el('ul', 'resenha-an-notes');
        for (const note of report.notes) list.append(el('li', '', note));
        sec.append(list);
        resultEl.append(sec);
      }
    }

    async function analyze(pathArg) {
      if (busy) return;
      busy = true;
      btnChoose.disabled = true;
      drop.classList.add('resenha-an-busy');
      reportText = '';
      resultEl.hidden = true;
      resultEl.replaceChildren();
      btnCopy.hidden = true;
      btnSend.hidden = true;
      const name = pathArg ? String(pathArg).split(/[\\/]/).pop() : '';
      setStatus(name ? 'Analisando ' + name + '… (somente leitura)' : 'Aguardando a escolha do arquivo…', 'busy');
      try {
        const result = await api.analyzeFile(pathArg ? { path: pathArg } : {});
        if (result?.canceled) { setStatus('', ''); return; }
        if (!result?.ok || !result.report) { setStatus('Falha na análise: ' + (result?.error || 'erro desconhecido'), 'error'); return; }
        reportText = result.text || '';
        renderReport(result.report);
        resultEl.hidden = false;
        btnCopy.hidden = !reportText;
        btnSend.hidden = !reportText;
        setStatus('Análise concluída — ' + result.report.file.sizeText + ' · risco ' + result.report.risk.label + ' (' + result.report.risk.score + '/100).', 'ok');
      } catch (error) {
        setStatus('Falha na análise: ' + (error?.message || String(error)), 'error');
      } finally {
        busy = false;
        btnChoose.disabled = false;
        drop.classList.remove('resenha-an-busy');
      }
    }

    btnChoose.onclick = event => { event.stopPropagation(); analyze(''); };
    drop.onclick = event => { if (event.target.closest('button')) return; analyze(''); };
    drop.onkeydown = event => {
      if (event.target.closest('button')) return;
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); analyze(''); }
    };
    drop.ondragover = event => { event.preventDefault(); drop.classList.add('resenha-an-drag'); };
    drop.ondragleave = () => drop.classList.remove('resenha-an-drag');
    drop.ondrop = event => {
      event.preventDefault();
      drop.classList.remove('resenha-an-drag');
      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      const filePath = window.electron?.getPathForFile?.(file) || file.path || '';
      if (!filePath) { setStatus('Não foi possível obter o caminho do arquivo arrastado. Use Escolher arquivo.', 'error'); return; }
      analyze(filePath);
    };
    btnCopy.onclick = async () => {
      if (!reportText) return;
      try { await navigator.clipboard.writeText(reportText); toast('Relatório copiado para a área de transferência.'); }
      catch { toast('Não foi possível copiar o relatório para a área de transferência.'); }
    };
    btnSend.onclick = () => {
      if (!reportText) return;
      const editor = composerEditor();
      if (!editor) return toast('Abra uma conversa para enviar o relatório ao chat.');
      const current = (editor.innerText || '').replace(/\u200b/g, '');
      const payload = (current.trim() ? '\n\n' : '') + reportText;
      editor.focus();
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
      let applied = false;
      try { applied = document.execCommand('insertText', false, payload); } catch { applied = false; }
      if (applied) editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: payload }));
      else replace(editor, current + payload);
      closeModal(dialog);
      toast('Relatório inserido no compositor. Revise antes de enviar.');
    };
    btnClose.onclick = () => closeModal(dialog);
    dialog.addEventListener('cancel', event => { event.preventDefault(); closeModal(dialog); });
    document.body.append(dialog);
    dialog.showModal();
  }

  // Modal de Fundo: escolhe uma imagem do PC (dialogo nativo no main), volta ao padrao ou
  // desliga o fundo. O preview usa a mesma data URL ja carregada pelo applyWallpaper.
  function openWallpaperModal(host) {
    if (!host) document.querySelectorAll('.resenha-modal').forEach(closeModal);
    const dialog = document.createElement(host ? 'section' : 'dialog');
    dialog.className = 'resenha-modal resenha-wallpaper-modal';
    dialog.innerHTML = `
      <h2>Resenha Code · Plano de fundo</h2>
      <p>Escolha uma imagem do seu PC (PNG, JPG, WEBP, GIF, BMP ou AVIF, até 30 MB). O fundo escolhido vale na hora, em toda a interface. “Usar fundo padrão” volta à arte original; “Sem fundo” deixa a tela escura lisa.</p>
      <div class="resenha-wp-preview" aria-hidden="true"></div>
      <p class="resenha-wp-current"></p>
      <p class="resenha-wp-note" role="status"></p>
      <div class="resenha-wp-actions">
        <button type="button" class="resenha-wp-choose resenha-primary">Escolher imagem do PC…</button>
        <button type="button" class="resenha-wp-default">Usar fundo padrão</button>
        <button type="button" class="resenha-wp-off">Sem fundo</button>
        <span class="resenha-wp-spacer"></span>
        <button type="button" class="resenha-wp-close resenha-cancel">Fechar</button>
      </div>`;

    const preview = dialog.querySelector('.resenha-wp-preview');
    const current = dialog.querySelector('.resenha-wp-current');
    const note = dialog.querySelector('.resenha-wp-note');
    const btnChoose = dialog.querySelector('.resenha-wp-choose');
    const btnDefault = dialog.querySelector('.resenha-wp-default');
    const btnOff = dialog.querySelector('.resenha-wp-off');
    const btnClose = dialog.querySelector('.resenha-wp-close');
    let busy = false;

    function update() {
      const off = settings?.wallpaper === false;
      const file = settings?.wallpaperImage || '';
      const mode = off ? 'off' : file ? 'custom' : 'default';
      preview.dataset.mode = mode;
      preview.style.backgroundImage = mode === 'custom' && wallpaperUrl ? 'url("' + String(wallpaperUrl).replace(/["\\]/g, '\\$&') + '")' : '';
      if (mode === 'off') current.textContent = 'Sem fundo: a interface usa o fundo escuro liso.';
      else if (mode === 'custom') current.textContent = 'Fundo personalizado: ' + file;
      else current.textContent = 'Fundo padrão: arte original do Resenha Code (Tropa.jpg).';
      current.title = mode === 'custom' ? file : '';
      btnDefault.disabled = busy || mode === 'default';
      btnOff.disabled = busy || mode === 'off';
      btnChoose.disabled = busy;
      btnChoose.textContent = busy ? 'Abrindo…' : 'Escolher imagem do PC…';
    }

    async function refreshPreview() {
      if (settings?.wallpaper !== false && settings?.wallpaperImage && !wallpaperUrl) {
        try {
          const result = await api.wallpaperGet();
          if (result?.dataUrl) { wallpaperUrl = result.dataUrl; setWallpaperImage(result.dataUrl); }
          else if (result?.error) note.textContent = 'Imagem atual indisponível: ' + result.error;
        } catch (error) { note.textContent = error.message || String(error); }
      }
      update();
    }

    btnChoose.onclick = async () => {
      if (busy) return;
      busy = true;
      note.textContent = '';
      update();
      try {
        const result = await api.wallpaperChoose();
        if (result?.canceled) return;
        wallpaperUrl = result?.dataUrl || '';
        if (result?.settings) {
          settings = result.settings;
          wallpaperFile = result.settings.wallpaperImage || '';
        }
        setWallpaperImage(wallpaperUrl);
        updateWallpaperButton();
        update();
        note.textContent = 'Fundo aplicado: ' + (result?.name || 'imagem');
      } catch (error) {
        note.textContent = 'Não foi possível usar essa imagem: ' + (error?.message || String(error));
      } finally {
        busy = false;
        update();
      }
    };

    btnDefault.onclick = async () => {
      if (busy) return;
      busy = true;
      note.textContent = '';
      update();
      try {
        const next = await api.save({ wallpaperImage: '', wallpaper: true });
        settings = next;
        wallpaperFile = '';
        wallpaperUrl = '';
        setWallpaperImage('');
        apply(next);
        note.textContent = 'Fundo padrão restaurado.';
      } catch (error) { note.textContent = 'Não foi possível restaurar o fundo: ' + (error.message || String(error)); }
      finally { busy = false; update(); }
    };

    btnOff.onclick = async () => {
      if (busy) return;
      busy = true;
      note.textContent = '';
      update();
      try {
        const next = await api.save({ wallpaper: false });
        settings = next;
        apply(next);
        note.textContent = 'Fundo desligado.';
      } catch (error) { note.textContent = 'Não foi possível desligar o fundo: ' + (error.message || String(error)); }
      finally { busy = false; update(); }
    };

    btnClose.hidden = !!host;
    btnClose.onclick = () => closeModal(dialog);
    if (host) host.append(dialog);
    else {
      dialog.addEventListener('cancel', e => { e.preventDefault(); closeModal(dialog); });
      document.body.append(dialog);
      dialog.showModal();
    }
    update();
    refreshPreview();
  }

  function editorFor(anchor) {
    return anchor?.closest('[data-component="composer"]')?.querySelector('[data-component="composer-editor"][contenteditable=true]');
  }

  function replace(editor, text) {
    editor.focus();
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(editor);
    selection.removeAllRanges();
    selection.addRange(range);
    if (!document.execCommand('insertText', false, text)) throw new Error('Não foi possível atualizar o editor. Seu texto foi preservado.');
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  }

  async function improve(toolbar, button) {
    const editor = editorFor(toolbar);
    if (!editor) return toast('Abra uma conversa para editar o prompt.');
    if (editor.querySelector('[data-mention]')) return toast('Melhore o texto antes de adicionar menções. Seus anexos foram preservados.');
    const before = editor.innerText.trim();
    if (!before) return toast('Escreva seu pedido antes de melhorar.');
    button.disabled = true; button.textContent = 'Melhorando…';
    try {
      const result = await api.improve(before);
      if (!editor.isConnected || editor.innerText.trim() !== before) return toast('O prompt mudou durante a melhoria. Seu texto atual foi preservado.');
      original = { editor, text: before };
      replace(editor, result.text);
      toolbar.querySelector('.resenha-undo').hidden = false;
      if (result.mode === 'local' && result.reason) console.info('[Resenha] Melhorar usou o modo local:', result.reason);
      toast(result.mode === 'local'
        ? 'Prompt organizado localmente. Revise antes de enviar.'
        : 'Prompt melhorado por IA. Revise antes de enviar.');
    } catch (error) { toast(error.message || String(error)); }
    finally { button.disabled = false; button.textContent = '+ Melhorar'; }
  }

  async function rotateWarp() {
    if (rotating) return;
    rotating = true;
    document.querySelectorAll('.resenha-system,.resenha-rotate').forEach(button => { button.disabled = true; });
    document.querySelectorAll('.resenha-rotate').forEach(button => { button.textContent = 'Trocando…'; });
    try {
      const state = await api.rotate();
      const ok = state?.Reason === 'ok';
      const via = state?.Method === 'tor' ? 'Tor' : state?.Method === 'custom' ? 'comando próprio' : state?.Method === 'auto' ? 'VPN detectada' : state?.Method && state.Method !== 'warp' ? String(state.Method).toUpperCase() : 'WARP';
      if (state?.Reason === 'manual') toast(state.Message || 'Rotação manual neste método.', 12000);
      else toast(ok ? ('IP novo verificado (' + via + (state?.Address ? ': ' + state.Address : '') + ')') : ('Não foi possível trocar o IP: ' + (state?.Message || 'erro desconhecido')), ok ? 6000 : 14000);
      await warpStatus();
    }
    catch (error) { toast(error.message || String(error)); }
    finally {
      rotating = false;
      document.querySelectorAll('.resenha-system,.resenha-rotate').forEach(button => { button.disabled = false; });
      document.querySelectorAll('.resenha-rotate').forEach(button => { button.textContent = 'Rotacionar IP'; });
    }
  }

  async function useSystem() {
    if (rotating) return;
    rotating = true;
    document.querySelectorAll('.resenha-system,.resenha-rotate').forEach(button => { button.disabled = true; });
    try { const state = await api.useSystem(); toast(state.Message); await warpStatus(); }
    catch (error) { toast(error.message || String(error)); }
    finally {
      rotating = false;
      document.querySelectorAll('.resenha-system,.resenha-rotate').forEach(button => { button.disabled = false; });
    }
  }

  // O roteador do app usa abas em memoria e um link interno real: history.pushState muda a URL
  // mas nao cria aba. A rota precisa do serverKey em base64url (ex.: sidecar -> c2lkZWNhcg)
  // e a aba so abre quando o clique passa pela interceptacao de links do app.
  function encodeServerKey(raw) {
    const bytes = new TextEncoder().encode(String(raw || 'sidecar'));
    let bin = '';
    for (const byte of bytes) bin += String.fromCharCode(byte);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function openSessionTab(sessionId, serverKey) {
    const openTab = document.querySelector('a[href^="/server/"]')?.getAttribute('href') || '';
    const encoded = openTab.match(/^\/server\/([^/]+)\/session\//)?.[1] || encodeServerKey(serverKey || 'sidecar');
    const route = `/server/${encoded}/session/${sessionId}`;
    const anchor = document.createElement('a');
    anchor.href = route;
    anchor.textContent = 'abrir sessao';
    anchor.tabIndex = -1;
    anchor.setAttribute('aria-hidden', 'true');
    anchor.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;';
    document.body.appendChild(anchor);
    try {
      anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, button: 0 }));
    } finally {
      anchor.remove();
    }
    return new Promise(resolve => {
      const started = Date.now();
      const check = () => {
        const opened = !!document.querySelector(`a[href="${route}"]`);
        if (opened || Date.now() - started > 1500) resolve(opened);
        else setTimeout(check, 80);
      };
      check();
    });
  }

  async function createJailbreak(button) {
    if (button.dataset.busy === '1') return;
    button.dataset.busy = '1';
    const buttons = document.querySelectorAll('.resenha-jailbreak');
    const labels = new Map();
    buttons.forEach(b => { labels.set(b, b.textContent); b.disabled = true; b.textContent = 'Criando…'; });
    try {
      const result = await api.jailbreak({});
      const opened = result.id ? await openSessionTab(result.id, result.serverKey) : false;
      toast(result.promptAccepted
        ? (opened ? 'Conversa de jailbreak criada. Responda a entrevista curta na conversa.' : 'Conversa criada. Abra a sessão criada na busca de sessões.')
        : 'Conversa criada, mas o envio da entrevista falhou: ' + (result.warning || 'erro desconhecido'));
    } catch (error) { toast(error.message || String(error)); }
    finally {
      button.dataset.busy = '0';
      buttons.forEach(b => { b.disabled = false; b.textContent = labels.get(b) || 'Criar Jailbreak'; });
    }
  }

  function friendlyNetMessage(state) {
    const raw = String(state?.Message || '');
    if (/Status update:\s*Connected/i.test(raw)) return 'WARP conectado';
    if (/Status update:\s*Disconnected/i.test(raw) && state?.Mode === 'system') return 'Internet normal (sem WARP)';
    return raw || 'Sem estado da rede';
  }

  function netMethodLabel(state) {
    const method = state?.Method || settings?.ipMethod || 'warp';
    const labels = { tor: 'TOR', custom: 'MANUAL', auto: 'AUTO', warp: 'WARP', mullvad: 'MULLVAD', ivpn: 'IVPN', proton: 'PROTON', kaspersky: 'KASPERSKY' };
    return labels[method] || String(method).toUpperCase();
  }

  async function warpStatus() {
    try {
      const state = await api.warp();
      const method = state?.Method || '';
      const tor = method === 'tor';
      const prefix = method === 'tor' ? 'TOR' : method === 'custom' ? 'MANUAL' : method === 'warp' || !method ? 'WARP' : String(method).toUpperCase();
      document.querySelectorAll('.resenha-proxy').forEach(el => {
        el.textContent = state.Busy ? (prefix + ' · rotacionando') : state.Connected ? (prefix + ' ON') : state.Mode === 'system' ? 'INTERNET NORMAL' : (prefix + ' OFF');
        el.title = state.Busy ? (tor ? 'Trocando o circuito de saída do Tor…' : 'Reconectando o túnel Cloudflare WARP…')
          : state.Connected ? (state.Message || (tor ? 'Rede Tor ativa' : method === 'custom' ? 'Troca por comando próprio' : 'Cloudflare WARP conectado'))
          : state.Mode === 'system' ? 'Internet normal do computador'
          : (state.Message || 'Rede indisponível');
        el.dataset.state = state.Connected ? 'on' : state.Mode === 'system' ? 'system' : 'off';
        el.dataset.reason = state.Reason || '';
      });
      document.querySelectorAll('.resenha-net-state').forEach(el => { el.textContent = netMethodLabel(state); });
      document.querySelectorAll('.resenha-net-status').forEach(el => {
        const ip = state?.Address ? ' · IP ' + state.Address : '';
        let text = state.Busy ? 'Rotacionando…' : friendlyNetMessage(state);
        el.textContent = text + ip;
        el.dataset.state = state.Connected ? 'on' : state.Mode === 'system' ? 'system' : 'off';
      });
      document.querySelectorAll('.resenha-net-detected').forEach(el => {
        el.textContent = state?.Detected ? ('Detectado agora: ' + state.Detected + ' (' + (state.DetectedMethod || '') + ')') : '';
      });
      document.querySelectorAll('.resenha-net-tor-state').forEach(el => {
        el.textContent = tor || state?.TorFound ? (state?.TorPath ? ('Tor: ' + state.TorPath) : '') : 'Tor não encontrado neste PC — baixe o Tor Browser ou escolha o tor.exe do Tor Browser.';
      });
      document.querySelectorAll('.resenha-system').forEach(button => button.setAttribute('aria-pressed', String(state.Mode === 'system')));
    } catch {
      document.querySelectorAll('.resenha-proxy').forEach(el => { el.textContent = 'REDE OFF'; el.title = 'Troca de IP indisponível'; el.dataset.state = 'off'; });
      document.querySelectorAll('.resenha-net-status').forEach(el => { el.textContent = 'Troca de IP indisponível neste build.'; });
    }
  }

  // ---------------------------------------------------------------- Rede (botao na barra do compositor)
  // O botao Rede fica na barrinha do compositor e abre o painel de metodos (WARP, Tor, VPN,
  // comando proprio). O painel e posicionado acima do botao (posicao fixa, fora do overflow
  // do composer). Rotacionar, Auto-rotacao e Internet normal seguem na mesma barra.
  // Downloads sao paginas oficiais (allowlist no main).
  const TOR_DOWNLOAD_URL = 'https://www.torproject.org/download/';
  const NET_METHOD_TEXT = {
    auto: 'Detecta a VPN ativa no sistema (WARP, Mullvad, IVPN, Proton, Kaspersky) e rotaciona pelo método dela. Kaspersky e VPNs sem CLI são detectadas, mas a rotação fica no app delas ou no Comando próprio.',
    warp: 'Cloudflare WARP: cliente oficial, IP novo a cada reconexão. O Resenha põe o WARP em modo proxy HTTP (127.0.0.1:<porta>) ao iniciar, como o Infinity: o motor e a sonda saem por esse proxy e a porta vem do próprio cliente. Trocar de método com o app aberto pede reiniciar o Resenha Code.',
    tor: 'Rede Tor: usa o tor.exe do Tor Browser (ou o firefox.exe, binário Tor), sobe SOCKS 127.0.0.1:9050 e proxy HTTP 127.0.0.1:9052 (HTTPTunnelPort), rotaciona o circuito (NEWNYM) e confirma o IP de saída. O motor do Resenha sai pelo proxy HTTP do Tor. Trocar de método com o app aberto pede reiniciar o Resenha Code.',
    custom: 'Comando próprio: o comando de troca roda em Rotacionar IP; o de restauração roda em Internet normal. O IP novo é confirmado pela sonda cdn-cgi/trace.'
  };

  function syncNetPanel(value) {
    const method = value?.ipMethod || 'tor';
    document.querySelectorAll('input[name="resenha-net-method"]').forEach(radio => { radio.checked = radio.value === method; });
    document.querySelectorAll('.resenha-net-desc').forEach(el => { el.textContent = NET_METHOD_TEXT[method] || ''; });
    document.querySelectorAll('.resenha-net-custom').forEach(el => { el.hidden = method !== 'custom'; });
    document.querySelectorAll('.resenha-net-tor').forEach(el => { el.hidden = method !== 'tor'; });
    const cmd = document.querySelector('.resenha-net-cmd');
    const restore = document.querySelector('.resenha-net-restore');
    if (cmd && document.activeElement !== cmd) cmd.value = value?.ipCommand || '';
    if (restore && document.activeElement !== restore) restore.value = value?.ipRestore || '';
  }

  function sidebarRightEdge() {
    // A sidebar e uma camada fixa acima do conteudo; o painel nunca pode nascer embaixo dela.
    const sidebar = document.querySelector('#vertical-tabs-sidebar, [data-slot="vertical-tabs-sidebar"]');
    if (!sidebar) return 0;
    const state = sidebar.getAttribute('data-state');
    if (state === 'closed') return 0;
    const style = getComputedStyle(sidebar);
    if (style.display === 'none' || style.visibility === 'hidden') return 0;
    const rect = sidebar.getBoundingClientRect();
    if (rect.width <= 0 || rect.right <= 0) return 0;
    return Math.min(window.innerWidth, Math.max(0, rect.right));
  }

  function placeNetPanel(panel, anchor) {
    if (!panel || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const viewport = Math.max(220, window.innerWidth - 16);
    const minLeft = Math.max(8, sidebarRightEdge() + 8);
    const maxLeft = Math.max(minLeft, window.innerWidth - 8);
    const width = Math.min(340, Math.max(200, maxLeft - minLeft), viewport);
    // Abre alinhado pela esquerda do botao (o botao Rede fica no inicio da barra); se nao
    // couber, encosta na borda direita e por fim respeita a sidebar.
    const left = Math.max(minLeft, Math.min(maxLeft - width, rect.left));
    panel.style.width = width + 'px';
    panel.style.left = left + 'px';
    panel.style.right = 'auto';
    panel.style.bottom = Math.max(8, window.innerHeight - rect.top + 8) + 'px';
  }

  let netAnchor = null;
  function setNetExpanded(open) {
    document.querySelectorAll('.resenha-net-pill, .resenha-proxy').forEach(el => el.setAttribute('aria-expanded', String(open)));
  }
  function closeNetPanel() {
    const panel = document.querySelector('.resenha-net-panel');
    if (panel && !panel.hidden) panel.hidden = true;
    const root = document.querySelector('.resenha-net');
    if (root) root.dataset.open = 'false';
    netAnchor = null;
    setNetExpanded(false);
  }
  function openNetPanel(anchor) {
    const panel = document.querySelector('.resenha-net-panel');
    const root = document.querySelector('.resenha-net');
    if (!panel || !root || !anchor) return;
    netAnchor = anchor;
    root.dataset.open = 'true';
    placeNetPanel(panel, anchor);
    panel.hidden = false;
    setNetExpanded(true);
    syncNetPanel(settings);
    warpStatus();
  }
  function toggleNetPanel(anchor) {
    const panel = document.querySelector('.resenha-net-panel');
    if (!panel) return;
    if (panel.hidden) openNetPanel(anchor);
    else closeNetPanel();
  }
  window.addEventListener('resize', () => {
    const panel = document.querySelector('.resenha-net-panel');
    if (panel && !panel.hidden && netAnchor && netAnchor.isConnected) placeNetPanel(panel, netAnchor);
  });

  function wireNet(root) {
    root.querySelectorAll('input[name="resenha-net-method"]').forEach(radio => {
      radio.onchange = async () => {
        if (!radio.checked) return;
        try {
          const previous = settings?.ipMethod || '';
          apply(await api.save({ ipMethod: radio.value }));
          syncNetPanel(settings);
          const proxied = method => method === 'tor' || method === 'warp';
          const needsRestart = proxied(radio.value) || proxied(previous);
          toast('Método de rede: ' + radio.closest('label').textContent.trim() + '.' + (needsRestart ? ' Reinicie o Resenha Code para o motor usar o novo caminho de rede.' : ''));
          await warpStatus();
        } catch (error) { toast(error.message || String(error)); syncNetPanel(settings); }
      };
    });
    root.querySelector('.resenha-net-proxifier').onclick = async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const result = await api.proxifierProfile();
        toast(result.openedProxifier
          ? 'Regra Proxifier gerada e aberta: só ResenhaCode.exe/opencode-cli.exe via Tor.'
          : 'Regra Proxifier gerada em ' + result.file + ' (instale o Proxifier e abra o arquivo).', 12000);
      } catch (error) { toast(error.message || String(error)); }
      finally { button.disabled = false; }
    };
    root.querySelector('.resenha-net-savecmd').onclick = async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        apply(await api.save({
          ipCommand: root.querySelector('.resenha-net-cmd').value,
          ipRestore: root.querySelector('.resenha-net-restore').value
        }));
        syncNetPanel(settings);
        toast('Comando de troca de IP salvo.');
      } catch (error) { toast(error.message || String(error)); }
      finally { button.disabled = false; }
    };
    root.querySelector('.resenha-net-torchoose').onclick = async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const result = await api.torChoose();
        if (!result?.canceled) { apply(result.settings); syncNetPanel(settings); toast('Tor selecionado: ' + result.path); await warpStatus(); }
      } catch (error) { toast(error.message || String(error)); }
      finally { button.disabled = false; }
    };
    root.querySelectorAll('[data-net-url]').forEach(button => {
      button.onclick = async () => {
        try { await api.openExternal({ url: button.dataset.netUrl }); }
        catch (error) { toast(error.message || String(error)); }
      };
    });
  }

  function mountNet() {
    if (document.querySelector('.resenha-net')) return;
    const root = document.createElement('div');
    root.className = 'resenha-net';
    root.dataset.open = 'false';
    root.innerHTML = `
      <div class="resenha-net-panel" hidden role="dialog" aria-label="Troca de IP">
        <div class="resenha-net-title">Rede / Trocar IP</div>
        <p class="resenha-net-hint">Escolha o método. Os botões Rotacionar IP, Auto-rotação e Internet normal ficam na barrinha do compositor.</p>
        <label><input type="radio" name="resenha-net-method" value="warp"> Cloudflare WARP</label>
        <label><input type="radio" name="resenha-net-method" value="tor"> Rede Tor (Tor Browser)</label>
        <label><input type="radio" name="resenha-net-method" value="auto"> VPN conectada (detectar automaticamente)</label>
        <label><input type="radio" name="resenha-net-method" value="custom"> Comando próprio</label>
        <p class="resenha-net-desc"></p>
        <p class="resenha-net-detected"></p>
        <p class="resenha-net-status" role="status">Verificando rede...</p>
        <div class="resenha-net-tor" hidden>
          <p class="resenha-net-tor-state"></p>
          <div class="resenha-net-downloads">
            <button type="button" class="resenha-net-torchoose">Escolher tor.exe...</button>
            <button type="button" data-net-url="${TOR_DOWNLOAD_URL}" title="${TOR_DOWNLOAD_URL}">Baixar Tor Browser</button>
            <button type="button" class="resenha-net-proxifier" title="Gera regra do Proxifier para rotear só o Resenha Code pelo Tor (não mexe no resto do PC)">Regra Proxifier (só Resenha)</button>
          </div>
        </div>
        <div class="resenha-net-custom" hidden>
          <label>Comando de troca de IP<input class="resenha-net-cmd" type="text" spellcheck="false" placeholder="ex.: meu-rotador.exe --next"></label>
          <label>Comando de restauração<input class="resenha-net-restore" type="text" spellcheck="false" placeholder="ex.: meu-rotador.exe --restore"></label>
          <div class="resenha-net-downloads"><button type="button" class="resenha-net-savecmd">Salvar comando</button></div>
        </div>
      </div>`;
    document.body.append(root);
    wireNet(root);
    if (settings) syncNetPanel(settings);
  }
  document.addEventListener('click', event => {
    const root = document.querySelector('.resenha-net');
    if (!root || root.dataset.open !== 'true') return;
    if (event.target instanceof Element && event.target.closest('.resenha-net-panel, .resenha-net-pill, .resenha-proxy')) return;
    closeNetPanel();
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const panel = document.querySelector('.resenha-net-panel');
    if (panel && !panel.hidden) closeNetPanel();
  }, true);

  // ---------------------------------------------------------------- Auto WARP
  // Motor padrão: daemon AutoWARP do main (runtime/autowarp.mjs, upstream ckfranckk/autowarp).
  // Ele vigia o serviço local, detecta o limite grátis pela API, troca o IP pelo Cloudflare WARP
  // e reenvia a continuação na mesma sessão. Quando o main responde daemon: true, o detector
  // abaixo não roda para não duplicar troca de IP nem continuação.
  // Reserva (daemon fora do ar): ao aparecer a mensagem de limite grátis no chat (linhas
  // Error/Notice recentes da timeline, desde da última mensagem do usuário) com o toggle ligado:
  // fecha o aviso de upsell, troca o IP do Cloudflare WARP e envia a continuação pelo compositor.
  // Qualquer etapa que ainda não esteja pronta só reagenda a tentativa: o ciclo insiste até a
  // mensagem sair, ou até o toggle ser desligado. O estado do toggle fica gravado no perfil (main).
  const AUTO_WARP_MESSAGE = 'Continue de onde você parou. Retome exatamente a tarefa anterior do ponto em que foi interrompida e siga até concluir.';
  // Além dos textos antigos de limite grátis, cobre a resposta real do gateway
  // ("Free usage limit reached. Free models work in OpenCode...") e o erro de compactação que
  // aparece no lugar dela quando o contexto estoura o teto de saída do modelo grátis.
  const AUTO_WARP_LIMIT = /Voc[eê] usou as mensagens gratuitas de hoje|Limite de uso gratuito excedido|Limite gratuito atingido|FreeUsageLimitError|You['’]ve used today['’]s free messages|Free limit reached|Free usage exceeded|Free usage limit reached|Free models work in OpenCode|usage limit reached|rate limit reached|Compaction summary reached the output token limit|compaction\.failed/i;
  const AUTO_WARP_DISMISS = ['Não mostrar novamente', "Don't show again", 'No mostrar de nuevo', 'Ne plus afficher à nouveau', 'Non mostrare più', 'Nicht mehr anzeigen', 'No volver a mostrar', 'Nie pokazuj ponownie', '不再显示', '今後表示しない'];
  const AUTO_WARP_RETRY_MS = 2500;
  const autoWarpHandled = new Set();
  let autoWarpEnabled = false;
  let autoWarpDaemon = false;
  let autoWarpBusy = false;
  let autoWarpCheckTimer = 0;
  let autoWarpDismissTimer = 0;

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const autoWarpLog = (...args) => console.info('[Resenha][AutoWARP]', ...args);

  function applyAutoWarpButtons() {
    document.querySelectorAll('.resenha-autowarp').forEach(button => {
      button.setAttribute('aria-pressed', String(autoWarpEnabled));
      button.dataset.busy = autoWarpBusy ? '1' : '0';
      button.title = autoWarpEnabled
        ? (autoWarpDaemon
          ? 'Auto-rotação ligada (daemon AutoWARP): quando a mensagem de limite grátis aparecer no chat, troca o IP pelo Cloudflare WARP e envia a continuação, insistindo até conseguir'
          : 'Auto-rotação ligada: quando a mensagem de limite grátis aparecer no chat, troca o IP pelo método escolhido (WARP, Tor ou comando próprio) e envia a continuação, insistindo até conseguir')
        : 'Auto-rotação desligada: clicar liga a troca do IP pelo método escolhido + envio automático da continuação quando a mensagem de limite grátis aparecer no chat';
    });
  }

  function applyAutoWarp(enabled, info) {
    autoWarpEnabled = !!enabled;
    autoWarpDaemon = autoWarpEnabled && !!info?.daemon;
    applyAutoWarpButtons();
  }

  async function toggleAutoWarp() {
    if (!api.autoWarpSet) return toast('Auto WARP indisponível neste build.');
    if (autoWarpBusy) return;
    autoWarpBusy = true;
    applyAutoWarpButtons();
    const next = !autoWarpEnabled;
    try {
      const saved = await api.autoWarpSet({ enabled: next });
      applyAutoWarp(saved?.enabled === true, saved);
      toast(autoWarpEnabled
        ? (autoWarpDaemon
          ? 'Auto-rotação ativada (daemon AutoWARP): ao aparecer a mensagem de limite grátis no chat, o daemon troca o IP pelo Cloudflare WARP e envia a continuação até conseguir.'
          : 'Auto-rotação ativada: ao aparecer a mensagem de limite grátis no chat, troca o IP pelo método escolhido e envia a continuação até conseguir.')
        : 'Auto-rotação desativada.', 9000);
    } catch (error) { toast('Auto WARP: ' + (error?.message || String(error))); }
    finally { autoWarpBusy = false; applyAutoWarpButtons(); }
  }

  function normalizeLabel(value) {
    return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  // Fecha o diálogo de upsell pelo botão "Não mostrar novamente"/"Don't show again" (persiste go_upsell_dont_show).
  // Nunca clica no X nem no botão de assinar: o X abre o diálogo de conectar provedor.
  function dismissUpsell() {
    const stack = document.querySelector('[data-component="dialog-stack"]');
    if (!stack) return false;
    const wanted = new Set(AUTO_WARP_DISMISS.map(normalizeLabel));
    const buttons = [...stack.querySelectorAll('button, [role="button"]')];
    const target = buttons.find(b => wanted.has(normalizeLabel(b.textContent)) || wanted.has(normalizeLabel(b.getAttribute('aria-label'))));
    if (!target) return false;
    autoWarpLog('diálogo de upsell fechado pelo botão:', normalizeLabel(target.textContent) || normalizeLabel(target.getAttribute('aria-label')));
    target.click();
    return true;
  }

  // Linhas reais da timeline (o app monta cada uma dentro de um [data-timeline-key]);
  // TurnGap e bottom-spacer ficam fora do conjunto de mensagens.
  function timelineRows() {
    return [...document.querySelectorAll('[data-timeline-key] [data-timeline-row]')].filter(row => row.getAttribute('data-timeline-row') !== 'TurnGap');
  }

  function composerEditor() {
    const editors = [...document.querySelectorAll('[data-component="composer-editor"][contenteditable="true"]')];
    return editors.find(ed => ed.offsetParent !== null) || editors[0] || null;
  }

  function sendButton() {
    const buttons = [...document.querySelectorAll('form[data-component="composer"] button[aria-label]')];
    return buttons.find(b => /^(Enviar|Send)$/i.test((b.getAttribute('aria-label') || '').trim()) && !b.disabled)
      || buttons.find(b => /^(Enviar|Send)$/i.test((b.getAttribute('aria-label') || '').trim()))
      || null;
  }

  async function waitFor(getter, timeoutMs, intervalMs = 120) {
    const started = Date.now();
    while (Date.now() - started <= timeoutMs) {
      const value = getter();
      if (value) return value;
      await sleep(intervalMs);
    }
    return null;
  }

  function scheduleAutoWarpCheck(delay = 350) {
    clearTimeout(autoWarpCheckTimer);
    autoWarpCheckTimer = setTimeout(checkAutoWarp, delay);
  }

  // Procura o limite nas linhas desde a última mensagem do usuário até o fim da timeline:
  // o erro de limite pode ser seguido por aviso/erro de compactação no mesmo turno, então
  // olhar só a última linha perdia o gatilho. A chave é o data-message-id (userMessageID)
  // da linha, que muda a cada continuação enviada.
  function checkAutoWarp() {
    if (!autoWarpEnabled) return;
    if (autoWarpDaemon) {
      // O daemon cuida da rotação e da continuação pela API; aqui só fecha o diálogo de upsell.
      if (document.querySelector('[data-component="dialog-stack"]')) dismissUpsell();
      return;
    }
    if (autoWarpBusy) return;
    const rows = timelineRows();
    if (!rows.length) return;
    let match = null, matchIndex = -1;
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      const tag = row.getAttribute('data-timeline-row');
      if (tag === 'UserMessage') break;
      if (tag !== 'Error' && tag !== 'Notice') continue;
      const text = String(row.innerText || row.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || !AUTO_WARP_LIMIT.test(text)) continue;
      match = { row, text };
      matchIndex = i;
      break;
    }
    if (!match) return;
    const key = match.row.getAttribute('data-message-id') || ('idx:' + matchIndex + ':' + match.text.slice(0, 120));
    if (autoWarpHandled.has(key)) return;
    autoWarpLog('limite grátis detectado na timeline; chave:', key, '| texto:', match.text.slice(0, 140));
    runAutoWarpCycle(key);
  }

  // Uma tentativa do ciclo: sem IP novo verificado, rotaciona; com o IP novo, preenche o
  // compositor e clica em Enviar. Só devolve sent: true quando a continuação saiu.
  async function autoWarpAttempt(verified) {
    if (!verified) {
      let state = null;
      try {
        state = await api.rotate();
      } catch (error) {
        autoWarpLog('rotação falhou; nova tentativa em instantes:', error?.message || String(error));
        return { verified: null, sent: false };
      }
      if (!state || state.Reason !== 'ok' || !state.Address) {
        autoWarpLog('rotação sem confirmação; nova tentativa em instantes:', JSON.stringify({ Reason: state?.Reason, Changed: state?.Changed, Address: state?.Address, PreviousAddress: state?.PreviousAddress, Strategy: state?.Strategy, Attempts: state?.Attempts, Probe: state?.Probe, Message: state?.Message }));
        if (state?.Reason === 'manual') return { verified: null, sent: false, stop: state.Message || 'Rotação manual necessária neste método.' };
        return { verified: null, sent: false };
      }
      autoWarpLog('rotação:', JSON.stringify({ Address: state.Address, PreviousAddress: state.PreviousAddress, Changed: state.Changed, Reason: state.Reason, Strategy: state.Strategy, Attempts: state.Attempts, Probe: state.Probe, Message: state.Message }));
      verified = state;
    }
    if (!autoWarpEnabled) return { verified, sent: false };
    dismissUpsell();
    const editor = composerEditor();
    if (!editor) {
      autoWarpLog('compositor não encontrado; nova tentativa em instantes');
      return { verified, sent: false };
    }
    replace(editor, AUTO_WARP_MESSAGE);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(250);
    const send = await waitFor(() => {
      const btn = sendButton();
      return btn && !btn.disabled ? btn : null;
    }, 3000, 100);
    if (!send) {
      autoWarpLog('botão Enviar não habilitou; nova tentativa em instantes');
      return { verified, sent: false };
    }
    if (!autoWarpEnabled) return { verified, sent: false };
    send.click();
    return { verified, sent: true };
  }

  async function runAutoWarpCycle(key) {
    if (autoWarpBusy || autoWarpDaemon) return;
    autoWarpBusy = true;
    applyAutoWarpButtons();
    autoWarpDismissTimer = setInterval(dismissUpsell, 250);
    toast('Auto-rotação: mensagem de limite grátis detectada. Trocando o IP e enviando a continuação…', 20000);
    try {
      let verified = null;
      while (autoWarpEnabled) {
        let result = { verified, sent: false };
        try {
          result = await autoWarpAttempt(verified);
        } catch (error) {
          autoWarpLog('tentativa falhou; nova tentativa em instantes:', error?.message || String(error));
        }
        verified = result.verified;
        if (result.stop) {
          toast('Auto-rotação: ' + result.stop, 14000);
          break;
        }
        if (result.sent) {
          autoWarpHandled.add(key);
          if (autoWarpHandled.size > 300) autoWarpHandled.delete(autoWarpHandled.values().next().value);
          autoWarpLog('continuação enviada:', JSON.stringify({ key, address: verified.Address, previous: verified.PreviousAddress, strategy: verified.Strategy, attempts: verified.Attempts, probe: verified.Probe }));
          const trocado = verified.PreviousAddress && verified.Address && verified.PreviousAddress !== verified.Address
            ? 'IP trocado (' + verified.PreviousAddress + ' → ' + verified.Address + ')'
            : 'WARP em ' + (verified.Address || '?');
          toast('Auto WARP: ' + trocado + '. Continuação enviada.', 20000);
          return;
        }
        if (!autoWarpEnabled) break;
        await sleep(AUTO_WARP_RETRY_MS);
      }
    } finally {
      if (autoWarpDismissTimer) { clearInterval(autoWarpDismissTimer); autoWarpDismissTimer = 0; }
      autoWarpBusy = false;
      applyAutoWarpButtons();
    }
  }

  // ---------------------------------------------------------------- Missões (barra estilo Claude)
  // Lê a última chamada concluída da ferramenta `todowrite` (experimental.todo) da sessão
  // ativa pelo IPC resenha:session-todos e mostra progresso, etapa atual e lista expansível.
  const MISSIONS_POLL_MS = 2500;
  const MISSIONS_DONE_HIDE_MS = 7000;
  const missions = { sessionId: '', todos: [], updatedAt: 0, expanded: true, busy: false, sig: '', hiddenForSig: '', hideTimer: 0 };

  function currentSessionId() {
    const fromLocation = (String(location.hash || '') + ' ' + String(location.pathname || '') + ' ' + String(location.search || '')).match(/ses_[A-Za-z0-9]{8,}/);
    if (fromLocation) return fromLocation[0];
    const link = document.querySelector('a[href*="/session/ses_"][aria-current="page"], a[href*="/session/ses_"][data-active="true"]');
    const fromLink = link && String(link.getAttribute('href') || '').match(/ses_[A-Za-z0-9]{8,}/);
    return fromLink ? fromLink[0] : '';
  }

  // A barra fica fixa sobre a coluna do chat (nao sobre a sidebar nem sobre o painel de
  // contexto) e reserva a propria altura como padding no topo da timeline; mensagem nenhuma
  // fica escondida atras dela.
  let missionsObservedPanel = null;
  let missionsResizeObserver = null;

  function missionArea() {
    const panel = document.querySelector('[data-slot="session-chat-panel"]');
    if (panel) {
      const rect = panel.getBoundingClientRect();
      if (rect.width >= 240 && rect.height >= 200) return { left: rect.left, width: rect.width };
    }
    const left = sidebarRightEdge();
    return { left, width: Math.max(280, window.innerWidth - left) };
  }

  function syncMissionsLayout(root) {
    if (!root) root = document.querySelector('.resenha-missions');
    if (!root) return;
    const rs = document.documentElement;
    if (root.hidden) {
      rs.removeAttribute('data-resenha-missions');
      rs.style.removeProperty('--resenha-missions-space');
      return;
    }
    const area = missionArea();
    const width = Math.max(260, Math.min(600, area.width - 48));
    root.style.width = width + 'px';
    root.style.left = Math.round(area.left + area.width / 2) + 'px';
    const rect = root.getBoundingClientRect();
    // A timeline comeca 64px abaixo do topo (espacador do cabecalho da sessao).
    const space = Math.max(0, Math.round(rect.bottom + 10 - 65));
    rs.setAttribute('data-resenha-missions', 'on');
    rs.style.setProperty('--resenha-missions-space', space + 'px');
  }

  function observeMissionArea() {
    const panel = document.querySelector('[data-slot="session-chat-panel"]');
    if (!panel || panel === missionsObservedPanel) return;
    if (!missionsResizeObserver) missionsResizeObserver = new ResizeObserver(() => syncMissionsLayout());
    if (missionsObservedPanel) missionsResizeObserver.unobserve(missionsObservedPanel);
    missionsObservedPanel = panel;
    missionsResizeObserver.observe(panel);
  }
  window.addEventListener('resize', () => syncMissionsLayout());

  function mountMissions() {
    if (document.querySelector('.resenha-missions')) return;
    const root = document.createElement('section');
    root.className = 'resenha-missions';
    root.hidden = true;
    root.setAttribute('data-component', 'resenha-missions');
    root.setAttribute('aria-label', 'Missões da sessão');
    root.innerHTML = `
      <button type="button" class="resenha-missions-head" aria-expanded="true">
        <span class="resenha-missions-title">Missões</span>
        <span class="resenha-missions-count">0/0</span>
        <span class="resenha-missions-track" aria-hidden="true"><span class="resenha-missions-fill"></span></span>
        <span class="resenha-missions-pct">0%</span>
        <span class="resenha-missions-chevron" aria-hidden="true">▾</span>
      </button>
      <div class="resenha-missions-current"><span class="resenha-missions-dot" aria-hidden="true"></span><span class="resenha-missions-current-text"></span></div>
      <ul class="resenha-missions-list" role="list"></ul>`;
    root.querySelector('.resenha-missions-head').onclick = () => {
      missions.expanded = !missions.expanded;
      const root = document.querySelector('.resenha-missions');
      if (root) renderMissions(root);
    };
    document.body.append(root);
  }

  function bestMissionTodo(todos) {
    return todos.find(t => t.status === 'in_progress') || todos.find(t => t.status === 'pending') || todos[todos.length - 1] || null;
  }

  function renderMissions(root) {
    if (!root) root = document.querySelector('.resenha-missions');
    if (!root) return;
    const todos = missions.todos;
    const total = todos.length;
    if (!total) { root.hidden = true; syncMissionsLayout(root); return; }
    const completed = todos.filter(t => t.status === 'completed').length;
    const finished = todos.filter(t => t.status === 'completed' || t.status === 'cancelled').length;
    const allDone = finished >= total;
    const pct = Math.round((finished / total) * 100);
    const current = allDone ? null : bestMissionTodo(todos);
    if (missions.hiddenForSig && missions.hiddenForSig === missions.sig) { root.hidden = true; syncMissionsLayout(root); return; }
    root.hidden = false;
    root.dataset.state = allDone ? 'done' : 'active';
    if (allDone) {
      const sig = missions.sig;
      clearTimeout(missions.hideTimer);
      missions.hideTimer = setTimeout(() => {
        missions.hiddenForSig = sig;
        const el = document.querySelector('.resenha-missions');
        if (el && missions.sig === sig) { el.hidden = true; syncMissionsLayout(el); }
      }, MISSIONS_DONE_HIDE_MS);
    } else {
      clearTimeout(missions.hideTimer);
    }
    const head = root.querySelector('.resenha-missions-head');
    if (head) head.setAttribute('aria-expanded', String(missions.expanded));
    root.querySelector('.resenha-missions-title').textContent = allDone ? 'Missões concluídas' : 'Missões';
    root.querySelector('.resenha-missions-count').textContent = completed + '/' + total;
    root.querySelector('.resenha-missions-fill').style.width = pct + '%';
    root.querySelector('.resenha-missions-pct').textContent = pct + '%';
    root.querySelector('.resenha-missions-chevron').style.transform = missions.expanded ? '' : 'rotate(-90deg)';
    const curEl = root.querySelector('.resenha-missions-current');
    const dot = curEl.querySelector('.resenha-missions-dot');
    const curText = curEl.querySelector('.resenha-missions-current-text');
    if (allDone) {
      curEl.hidden = false;
      curEl.dataset.status = 'completed';
      dot.dataset.status = 'completed';
      curText.textContent = 'Todas as missões foram concluídas.';
    } else if (current) {
      curEl.hidden = false;
      curEl.dataset.status = current.status;
      dot.dataset.status = current.status;
      curText.textContent = current.content;
    } else {
      curEl.hidden = true;
    }
    const list = root.querySelector('.resenha-missions-list');
    const listHidden = !missions.expanded || allDone;
    list.hidden = listHidden;
    if (!listHidden) {
      list.replaceChildren();
      const frag = document.createDocumentFragment();
      for (const todo of todos) {
        const li = document.createElement('li');
        li.className = 'resenha-missions-item';
        li.dataset.status = todo.status;
        const glyph = document.createElement('span');
        glyph.className = 'resenha-missions-glyph';
        glyph.setAttribute('aria-hidden', 'true');
        glyph.textContent = todo.status === 'completed' ? '✓' : todo.status === 'cancelled' ? '×' : todo.status === 'in_progress' ? '●' : '○';
        const text = document.createElement('span');
        text.className = 'resenha-missions-item-text';
        text.textContent = todo.content;
        li.append(glyph, text);
        frag.append(li);
      }
      list.append(frag);
    }
    syncMissionsLayout(root);
  }

  async function refreshMissions() {
    if (typeof api.sessionTodos !== 'function') return;
    if (document.visibilityState !== 'visible') return;
    const sessionId = currentSessionId();
    const root = document.querySelector('.resenha-missions');
    observeMissionArea();
    if (!sessionId) {
      missions.sessionId = '';
      missions.todos = [];
      missions.sig = '';
      if (root) { root.hidden = true; syncMissionsLayout(root); }
      return;
    }
    if (missions.busy) return;
    missions.busy = true;
    try {
      const result = await api.sessionTodos({ sessionId });
      if (sessionId !== currentSessionId()) return;
      const todos = Array.isArray(result?.todos) ? result.todos : [];
      const sig = sessionId + '|' + (result?.callId || result?.updatedAt || '') + '|' + todos.map(t => t.status + ':' + t.content).join('\n');
      if (sig !== missions.sig) {
        const prevSession = missions.sessionId;
        missions.sessionId = sessionId;
        missions.todos = todos;
        missions.updatedAt = result?.updatedAt || 0;
        missions.sig = sig;
        if (prevSession !== sessionId) { missions.expanded = true; missions.hiddenForSig = ''; }
        if (missions.hiddenForSig && missions.hiddenForSig !== sig) missions.hiddenForSig = '';
        clearTimeout(missions.hideTimer);
        renderMissions(root);
      } else {
        syncMissionsLayout(root);
      }
    } catch {
      // silencioso: a sessão pode ter acabado de trocar ou o serviço reiniciado
    } finally {
      missions.busy = false;
    }
  }

  // ---------------------------------------------------------------- Destravar limite grátis
  // O painel nativo `session-free-limit` substitui o compositor enquanto resetAt > agora.
  // Este botão limpa o estado persistido (drafts.sqlite) e recarrega a janela; com o daemon
  // AutoWARP ativo o main também recarrega sozinho depois que a continuação é enviada.
  function ensureFreeLimitUnlock() {
    const panel = document.querySelector('[data-component="session-free-limit"]');
    if (!panel || typeof api.clearFreeLimit !== 'function') return;
    if (panel.querySelector('.resenha-unlock')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'resenha-unlock';
    button.textContent = 'Já rotacionei · destravar compositor';
    button.title = 'Limpa o bloqueio de limite grátis persistido e recarrega a janela para liberar o compositor';
    button.onclick = async () => {
      if (button.dataset.busy === '1') return;
      button.dataset.busy = '1';
      button.disabled = true;
      button.textContent = 'Destravando…';
      try {
        const result = await api.clearFreeLimit({ reload: true });
        if (result && result.error) {
          button.dataset.busy = '0';
          button.disabled = false;
          button.textContent = 'Já rotacionei · destravar compositor';
          toast('Não foi possível limpar o bloqueio: ' + result.error);
        } else if (result && result.reload === false) {
          button.dataset.busy = '0';
          button.disabled = false;
          button.textContent = 'Já rotacionei · destravar compositor';
          toast('Estado limpo (' + (result.cleared || 0) + ' registro(s)). Recarregue a janela se o painel continuar.');
        }
      } catch (error) {
        button.dataset.busy = '0';
        button.disabled = false;
        button.textContent = 'Já rotacionei · destravar compositor';
        toast('Não foi possível destravar: ' + (error?.message || String(error)));
      }
    };
    panel.append(button);
  }

  // ---------------------------------------------------------------- Ditado por voz (microfone)
  // Botao de microfone ao lado do Enviar: grava PCM mono pelo Web Audio (16 kHz), envia ao main
  // (IPC resenha:speech-transcribe -> whisper.cpp local) e insere o texto reconhecido no compositor.
  const MIC_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/><path d="M8.5 21h7"/></svg>';
  const STOP_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>';
  const SPIN_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/></svg>';
  const MIC_STATES = {
    idle: { label: 'Ditar por voz', title: 'Ditar por voz: fale o prompt e o Resenha Code transcreve no compositor (whisper.cpp local)', icon: MIC_ICON },
    starting: { label: 'Abrindo microfone', title: 'Abrindo o microfone…', icon: SPIN_ICON },
    recording: { label: 'Parar gravação e transcrever', title: 'Gravando… clique para parar e transcrever o prompt', icon: STOP_ICON },
    transcribing: { label: 'Transcrevendo áudio', title: 'Transcrevendo o áudio com o whisper.cpp local…', icon: SPIN_ICON }
  };
  const DICTATION_MAX_MS = 180000;
  // ScriptProcessor entrega blocos de 2048 amostras (~128 ms a 16 kHz): ao parar, espera uma
  // cauda para o ultimo bloco chegar antes de cortar tracks/contexto.
  const DICTATION_TAIL_MS = 320;
  const dictation = { state: 'idle', stream: null, ctx: null, source: null, proc: null, mute: null, timer: 0, chunks: [], frames: 0, sampleRate: 16000 };
  let dictationPendingSend = false;
  const dictationLog = (...args) => console.info('[Resenha][Ditado]', ...args);

  // Progresso do download do motor de ditado (primeira vez): atualiza o titulo do microfone.
  if (api.onSpeechSetupProgress) {
    api.onSpeechSetupProgress(progress => {
      if (!progress || dictation.state !== 'starting') return;
      const percent = Math.max(0, Math.min(100, Math.round(Number(progress.percent) || 0)));
      const label = progress.phase === 'model' ? 'Baixando o modelo de ditado' : 'Baixando o whisper.cpp';
      document.querySelectorAll('.resenha-mic').forEach(button => {
        button.title = label + '… ' + percent + '%';
      });
    });
  }

  function applyDictationButtons() {
    const meta = MIC_STATES[dictation.state] || MIC_STATES.idle;
    document.querySelectorAll('.resenha-mic').forEach(button => {
      button.dataset.state = dictation.state;
      button.setAttribute('aria-label', meta.label);
      button.setAttribute('aria-pressed', String(dictation.state === 'recording'));
      button.title = meta.title;
      if (button.dataset.icon !== dictation.state) {
        button.innerHTML = meta.icon;
        button.dataset.icon = dictation.state;
      }
    });
  }

  function setDictationState(state) {
    dictation.state = state;
    applyDictationButtons();
  }

  function cleanupDictationAudio() {
    clearTimeout(dictation.timer);
    dictation.timer = 0;
    const { stream, ctx, source, proc, mute } = dictation;
    dictation.stream = dictation.ctx = dictation.source = dictation.proc = dictation.mute = null;
    if (proc) { try { proc.onaudioprocess = null; proc.disconnect(); } catch {} }
    if (source) { try { source.disconnect(); } catch {} }
    if (mute) { try { mute.disconnect(); } catch {} }
    if (stream) { for (const track of stream.getTracks()) { try { track.stop(); } catch {} } }
    if (ctx) { try { ctx.close(); } catch {} }
  }

  function insertDictation(editor, text) {
    editor.focus({ preventScroll: true });
    const selection = window.getSelection();
    const inside = !!(selection && selection.rangeCount && editor.contains(selection.anchorNode));
    const current = (editor.innerText || '').replace(/\u200b/g, '');
    const trimmed = current.trim();
    let insert = text;
    if (!inside) {
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
      if (trimmed && !/\s$/.test(current)) insert = ' ' + text;
    } else {
      // Com o cursor dentro do editor, separa do texto vizinho com um espaco quando faltar.
      const range = selection.getRangeAt(0);
      const before = range.cloneRange();
      before.selectNodeContents(editor);
      before.setEnd(range.startContainer, range.startOffset);
      const after = range.cloneRange();
      after.selectNodeContents(editor);
      after.setStart(range.endContainer, range.endOffset);
      const beforeText = before.toString().replace(/\u200b/g, '');
      const afterText = after.toString().replace(/\u200b/g, '');
      if (beforeText && !/\s$/.test(beforeText)) insert = ' ' + insert;
      if (afterText && !/^\s/.test(afterText)) insert = insert + ' ';
    }
    let applied = false;
    try { applied = document.execCommand('insertText', false, insert); } catch { applied = false; }
    if (!applied) {
      replace(editor, trimmed ? trimmed + ' ' + text : text);
      return;
    }
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: insert }));
  }

  async function startDictation() {
    if (dictation.state !== 'idle') return;
    if (!api.speechTranscribe || !api.speechStatus) return toast('Ditado por voz indisponível neste build.');
    if (!navigator.mediaDevices?.getUserMedia) return toast('Este computador não expôs o microfone para o app.');
    setDictationState('starting');
    let micStatus;
    try { micStatus = await api.speechStatus(); }
    catch (error) { setDictationState('idle'); return toast('Ditado: ' + (error?.message || String(error)), 12000); }
    if (!micStatus?.available && api.speechSetup) {
      // Motor de ditado sob demanda: o instalador não traz o whisper.cpp nem o modelo.
      toast('Ditado: baixando o motor de ditado (whisper.cpp + modelo ~547 MB) só desta vez…', 14000);
      let setup;
      try { setup = await api.speechSetup(); }
      catch (error) { setup = { ok: false, error: error?.message || String(error) }; }
      if (!setup?.ok || !setup?.available) {
        setDictationState('idle');
        return toast('Ditado: não deu para baixar o motor (' + (setup?.error || 'falha desconhecida') + '). Confira a internet e tente de novo.', 14000);
      }
      micStatus = setup;
      toast('Motor de ditado pronto. Abrindo o microfone…', 5000);
    }
    if (!micStatus?.available) {
      setDictationState('idle');
      const detail = micStatus && micStatus.binaryExists === false
        ? 'binário whisper-cli.exe ausente'
        : 'modelo do Whisper ausente em ' + ((micStatus?.modelDirs || [])[0] || 'runtime\\whisper\\models');
      return toast('Ditado indisponível: ' + detail + '. Toque no microfone novamente para baixar o motor de ditado.', 14000);
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx({ sampleRate: 16000 });
      await ctx.resume().catch(() => {});
      const source = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(2048, 1, 1);
      const mute = ctx.createGain();
      mute.gain.value = 0;
      dictation.stream = stream; dictation.ctx = ctx; dictation.source = source; dictation.proc = proc; dictation.mute = mute;
      dictation.chunks = []; dictation.frames = 0; dictation.sampleRate = ctx.sampleRate || 16000;
      dictationPendingSend = false;
      proc.onaudioprocess = event => {
        if (dictation.proc !== proc) return;
        const input = event.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        dictation.chunks.push(copy);
        dictation.frames += copy.length;
      };
      source.connect(proc);
      proc.connect(mute);
      mute.connect(ctx.destination);
      for (const track of stream.getAudioTracks()) track.onended = () => { if (dictation.state === 'recording') stopDictation(); };
      dictation.timer = setTimeout(() => {
        if (dictation.state === 'recording') { toast('Ditado: limite de 3 minutos atingido; transcrevendo…', 6000); stopDictation(); }
      }, DICTATION_MAX_MS);
      setDictationState('recording');
      dictationLog('gravação iniciada | sampleRate:', dictation.sampleRate, '| microfone:', stream.getAudioTracks()[0]?.label || '?');
      toast('Gravando… fale o prompt e clique no microfone de novo para parar e transcrever.', 6000);
    } catch (error) {
      cleanupDictationAudio();
      setDictationState('idle');
      const name = error?.name || '';
      toast(name === 'NotAllowedError' || name === 'SecurityError'
        ? 'Microfone bloqueado: permita o acesso ao microfone nas configurações de privacidade do Windows.'
        : 'Não foi possível abrir o microfone: ' + (error?.message || String(error)), 12000);
    }
  }

  async function stopDictation() {
    if (dictation.state !== 'recording') return;
    clearTimeout(dictation.timer);
    dictation.timer = 0;
    setDictationState('transcribing');
    // Deixa o ultimo bloco do ScriptProcessor chegar antes de cortar tracks/contexto.
    await sleep(DICTATION_TAIL_MS);
    const chunks = dictation.chunks;
    const frames = dictation.frames;
    const rate = dictation.sampleRate;
    const seconds = frames / Math.max(1, rate);
    cleanupDictationAudio();
    try {
      if (!frames) {
        dictationPendingSend = false;
        setDictationState('idle');
        return toast('Nenhum áudio capturado. Clique no microfone e fale de novo.', 6000);
      }
      const all = new Float32Array(frames);
      let offset = 0;
      for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.length; }
      const pcm = new Int16Array(frames);
      for (let i = 0; i < frames; i++) {
        const s = Math.max(-1, Math.min(1, all[i]));
        pcm[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
      }
      const bytes = new Uint8Array(pcm.buffer);
      let binary = '';
      const step = 0x8000;
      for (let i = 0; i < bytes.length; i += step) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
      const pcm16Base64 = btoa(binary);
      dictationLog('gravação parada | segundos:', seconds.toFixed(2), '| PCM bytes:', bytes.length);
      toast('Transcrevendo o áudio…', 8000);
      const result = await api.speechTranscribe({ pcm16Base64, sampleRate: rate, language: 'pt' });
      dictationLog('transcrição:', JSON.stringify({ ok: result?.ok, ms: result?.ms, silent: result?.silent, code: result?.code, text: result?.text ? String(result.text).slice(0, 120) : '' }));
      if (!result?.ok) {
        dictationPendingSend = false;
        setDictationState('idle');
        return toast('Ditado: ' + (result?.error || 'falha ao transcrever.'), 12000);
      }
      const text = String(result.text || '').replace(/\s+/g, ' ').trim();
      if (!text) {
        dictationPendingSend = false;
        setDictationState('idle');
        return toast(result?.silent ? 'Nenhuma fala reconhecida. Fale mais perto do microfone e tente de novo.' : 'Nada foi reconhecido. Fale mais perto do microfone e tente de novo.', 8000);
      }
      const editor = composerEditor();
      if (!editor) {
        dictationPendingSend = false;
        try { await navigator.clipboard.writeText(text); toast('Texto ditado copiado para a área de transferência. Abra uma conversa e cole.', 10000); }
        catch { toast('Texto ditado: ' + text, 12000); }
        setDictationState('idle');
        return;
      }
      const sendNow = dictationPendingSend;
      dictationPendingSend = false;
      insertDictation(editor, text);
      setDictationState('idle');
      if (sendNow) {
        await sleep(120);
        const send = await waitFor(() => sendButton(), 3000, 80);
        if (send) {
          send.click();
          toast('Prompt ditado e enviado.', 6000);
          return;
        }
        toast('Prompt ditado inserido, mas o botão Enviar não habilitou. Revise e envie manualmente.', 10000);
        return;
      }
      toast('Prompt ditado e inserido (' + (seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)) + 's de áudio). Revise antes de enviar.', 6000);
    } catch (error) {
      dictationPendingSend = false;
      setDictationState('idle');
      toast('Ditado: ' + (error?.message || String(error)), 12000);
    }
  }

  function toggleDictation() {
    if (dictation.state === 'idle') startDictation();
    else if (dictation.state === 'recording') stopDictation();
  }

  function dictationActive() {
    return dictation.state === 'recording' || dictation.state === 'transcribing';
  }

  function sendControlFrom(target) {
    if (!(target instanceof Element)) return null;
    const button = target.closest('form[data-component="composer"] button[aria-label]');
    if (!button) return null;
    return /^(Enviar|Send)$/i.test((button.getAttribute('aria-label') || '').trim()) ? button : null;
  }

  // Enviar durante a gravação/transcrição não descarta a fala: termina de capturar a cauda,
  // transcreve, insere o texto no compositor e só então dispara o envio.
  function queueDictationSend(event) {
    if (!dictationActive()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    dictationPendingSend = true;
    if (dictation.state === 'recording') stopDictation();
    else toast('Terminando a transcrição e enviando o prompt ditado…', 6000);
  }

  document.addEventListener('click', event => {
    if (!dictationActive() || !sendControlFrom(event.target)) return;
    queueDictationSend(event);
  }, true);

  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    if (!dictationActive()) return;
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('[data-component="composer-editor"]')) return;
    queueDictationSend(event);
  }, true);

  // Insere o botao de microfone imediatamente a esquerda do Enviar (composer-actions).
  function mountMic() {
    for (const composer of document.querySelectorAll('form[data-component="composer"]')) {
      // O React remonta o composer durante a navegacao e o Enviar pode ficar momentaneamente
      // dentro de outro no; ancora no filho direto de composer-actions que contem o Enviar.
      try {
        const actions = composer.querySelector('[data-slot="composer-actions"]');
        if (!actions || actions.querySelector('.resenha-mic')) continue;
        const send = [...actions.querySelectorAll('button[aria-label]')].find(b => /^(Enviar|Send)$/i.test((b.getAttribute('aria-label') || '').trim()));
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'resenha-mic';
        button.dataset.state = dictation.state;
        button.onclick = toggleDictation;
        let anchor = send || null;
        while (anchor && anchor.parentNode !== actions) anchor = anchor.parentNode;
        if (anchor && anchor.parentNode === actions) actions.insertBefore(button, anchor);
        else actions.prepend(button);
      } catch (error) {
        console.warn('[Resenha][Ditado] falha ao montar o microfone:', error?.message || String(error));
      }
    }
    applyDictationButtons();
  }

  // ---------------------------------------------------------------- Densidade da barra
  // Em skins classicas a densidade compacta padding/fonte em compositor estreito (ou com label
  // temporario maior, como "Trocando…" e "Criando…"). Na Infinity os botoes mantem o tamanho
  // normal e a barra quebra em linha quando falta espaco. Medida pela largura real da barra.
  const toolbarObservers = new WeakMap();
  // Sem marca na barra (so chip de rede + acoes), os limites desceram em relacao a 2.11.2;
  // o loop de overflow abaixo cobre qualquer estimativa otimista.
  function updateToolbarDensity(bar) {
    // Skin Infinity: os botoes ficam no tamanho normal e a barra quebra em linha quando
    // falta espaco; densidade compacta so existe no visual padrao.
    if (document.documentElement.dataset.resenhaSkin === 'infinity') {
      if (bar.dataset.density !== 'wide') bar.dataset.density = 'wide';
      return;
    }
    // Largura border-box da barra: estavel mesmo quando a densidade muda o padding.
    const width = bar.clientWidth;
    let density = width < 520 ? 'tight' : width < 590 ? 'narrow' : width < 668 ? 'medium' : 'wide';
    if (bar.dataset.density !== density) bar.dataset.density = density;
    // Label temporario pode crescer depois do ultimo resize; sobe a compactacao ate caber.
    while (bar.scrollWidth > bar.clientWidth && density !== 'tight') {
      density = density === 'wide' ? 'medium' : density === 'medium' ? 'narrow' : 'tight';
      bar.dataset.density = density;
    }
  }
  function refreshToolbarDensity() {
    document.querySelectorAll('.resenha-tools').forEach(updateToolbarDensity);
  }
  function observeToolbar(bar) {
    updateToolbarDensity(bar);
    if (toolbarObservers.has(bar)) return;
    const observer = new ResizeObserver(() => updateToolbarDensity(bar));
    observer.observe(bar, { box: 'border-box' });
    toolbarObservers.set(bar, observer);
  }

  let updateProgressUnsub = null;
  function wireUpdateSection(host) {
    const status = host.querySelector('.resenha-update-status');
    const btnCheck = host.querySelector('.resenha-update-check');
    const btnInstall = host.querySelector('.resenha-update-install');
    const auto = host.querySelector('.resenha-autoupdate');
    if (!updateProgressUnsub && api.onUpdateProgress) {
      updateProgressUnsub = api.onUpdateProgress(progress => {
        // A secao e remontada a cada abertura das Configuracoes; resolve o status vivo.
        const live = document.querySelector('[data-resenha-settings] .resenha-update-status') || status;
        if (!live) return;
        if (progress?.phase === 'download' && progress.total > 0) {
          live.textContent = 'Baixando atualização… ' + Math.round(progress.received / progress.total * 100) + '%';
        } else if (progress?.phase === 'done') {
          live.textContent = 'Download conferido (SHA-256 ok). Instalando…';
        } else if (progress?.phase === 'installing') {
          live.textContent = 'Instalando a atualização v' + (progress.version || '') + ' — o app fecha e reabre sozinho.';
        } else if (progress?.phase === 'auto-available') {
          live.textContent = 'Nova versão v' + (progress.latestVersion || '') + ' disponível: baixando em segundo plano; use o botão Atualizar na barra do compositor ou "Baixar e instalar" acima.';
        } else if (progress?.phase === 'auto-waiting') {
          live.textContent = 'Atualização v' + (progress.latestVersion || '') + ' baixada e conferida; será instalada automaticamente quando o app ficar ocioso (ou clique em Atualizar na barra).';
        } else if (progress?.phase === 'auto-found') {
          live.textContent = 'Baixando a atualização v' + (progress.latestVersion || '') + ' automaticamente…';
        } else if (progress?.phase === 'auto-retry') {
          live.textContent = 'Atualização automática: nova tentativa em instantes (' + (progress.message || 'falha de rede') + ')…';
        } else if (progress?.phase === 'auto-error') {
          live.textContent = 'Atualização automática falhou: ' + (progress.message || 'erro desconhecido') + '. Use "Verificar agora".';
        }
      });
    }
    auto.checked = settings?.autoUpdate !== false;
    auto.onchange = async () => {
      try { apply(await api.save({ autoUpdate: auto.checked })); }
      catch (error) { toast(error.message || String(error)); auto.checked = settings?.autoUpdate !== false; }
    };
    async function refresh() {
      btnCheck.disabled = true;
      status.textContent = 'Consultando o GitHub…';
      try {
        const info = await api.updateCheck();
        status.textContent = info.message || '';
        btnInstall.hidden = !(info && !info.upToDate && !info.disabled);
        btnInstall.textContent = info.latestVersion ? ('Baixar e instalar v' + info.latestVersion) : 'Baixar e instalar';
        return info;
      } catch (error) {
        status.textContent = 'Falha ao verificar: ' + (error?.message || String(error));
        return null;
      } finally { btnCheck.disabled = false; }
    }
    btnCheck.onclick = () => { refresh(); };
    btnInstall.onclick = async () => {
      btnInstall.disabled = true;
      btnCheck.disabled = true;
      try {
        status.textContent = 'Baixando o instalador…';
        const down = await api.updateDownload();
        status.textContent = 'SHA-256 conferido (' + (down.sha256 || '').slice(0, 12) + '…). Instalando v' + (down.version || '') + ' — o app vai fechar e reabrir atualizado.';
        await api.updateInstall();
      } catch (error) {
        status.textContent = 'Falha na atualização: ' + (error?.message || String(error));
        btnInstall.disabled = false;
        btnCheck.disabled = false;
      }
    };
    refresh();
  }

  // ---------------------------------------------------------------- Resenha nas Configuracoes
  // A secao Resenha vive na aba Preferencias das Configuracoes nativas do app, com as
  // mesmas classes e tokens das linhas nativas (settings-section / settings-row).
  // Nao existe botao proprio nem modal de engrenagem na barra do compositor.
  const PREFERENCES_TITLE = /^(prefer[êe]ncias|preferences)$/i;
  const RESENHA_THEMES = [['tropa', 'Padrão'], ['aurora', 'Aurora'], ['nebula', 'Nebulosa'], ['grid', 'Grade'], ['mono', 'Monocromático']];
  const RESENHA_SETTINGS_HTML = `
    <h3 class="settings-section-title">Resenha Code</h3>
    <div data-component="settings-list">
      <div data-component="settings-row" data-align="start">
        <div data-slot="settings-row-copy">
          <div data-slot="settings-row-title">Atualizações</div>
          <div data-slot="settings-row-description">Verifica o último release no GitHub, baixa o instalador, confere o SHA-256 e instala por cima. Chats, configurações e perfil ficam fora da pasta do programa e não são tocados.</div>
          <div class="resenha-settings-status" role="status" aria-live="polite">
            <p class="resenha-update-status">Carregando…</p>
            <div class="resenha-settings-actions">
              <button type="button" class="resenha-update-check">Verificar agora</button>
              <button type="button" class="resenha-update-install" hidden>Baixar e instalar</button>
            </div>
          </div>
        </div>
      </div>
      <div data-component="settings-row">
        <div data-slot="settings-row-copy">
          <div data-slot="settings-row-title">Atualizar automaticamente ao abrir</div>
          <div data-slot="settings-row-description">A cada abertura procura versão nova no GitHub e baixa em segundo plano; quando o app fica ocioso (sem sessão gerando e sem uso de teclado/mouse por 1 minuto), instala em silêncio e reabre sozinho. O botão Atualizar na barra instala na hora. Desligado, só atualiza pelo botão acima.</div>
        </div>
        <div data-slot="settings-row-control">
          <label data-component="switch" class="resenha-switch">
            <input type="checkbox" data-slot="switch-input" class="resenha-autoupdate">
            <span data-slot="switch-control"><span data-slot="switch-thumb"></span></span>
            <span data-slot="switch-label" class="resenha-visually-hidden">Atualizar automaticamente ao abrir</span>
          </label>
        </div>
      </div>
      <div data-component="settings-row">
        <div data-slot="settings-row-copy">
          <div data-slot="settings-row-title">Tema do Resenha</div>
          <div data-slot="settings-row-description">Paleta completa do app: fundo, textos, botões e destaques.</div>
        </div>
        <div data-slot="settings-row-control">
          <select class="resenha-native-select resenha-theme" aria-label="Tema do Resenha"></select>
        </div>
      </div>
      <div data-component="settings-row">
        <div data-slot="settings-row-copy">
          <div data-slot="settings-row-title">Papel de parede</div>
          <div data-slot="settings-row-description">Imagem de fundo atrás da interface, ou o fundo escuro liso com as estrelas.</div>
        </div>
        <div data-slot="settings-row-control">
          <button type="button" class="resenha-wallpaper-open">Escolher imagem…</button>
        </div>
      </div>
      <div data-component="settings-row">
        <div data-slot="settings-row-copy">
          <div data-slot="settings-row-title">Opacidade do fundo</div>
          <div data-slot="settings-row-description">Quanto a imagem de fundo aparece atrás da interface.</div>
        </div>
        <div data-slot="settings-row-control">
          <div class="resenha-native-range-wrap"><input type="range" class="resenha-native-range resenha-opacity" min="0.05" max="1" step="0.01" aria-label="Opacidade do fundo"><output class="resenha-native-range-out resenha-opacity-out"></output></div>
        </div>
      </div>
      <div data-component="settings-row">
        <div data-slot="settings-row-copy">
          <div data-slot="settings-row-title">Desfoque do fundo</div>
          <div data-slot="settings-row-description">Desfoque somente na imagem de fundo (padrão 0).</div>
        </div>
        <div data-slot="settings-row-control">
          <div class="resenha-native-range-wrap"><input type="range" class="resenha-native-range resenha-blur" min="0" max="16" step="1" aria-label="Desfoque do fundo"><output class="resenha-native-range-out resenha-blur-out"></output></div>
        </div>
      </div>
      <div data-component="settings-row">
        <div data-slot="settings-row-copy">
          <div data-slot="settings-row-title">Efeitos e animações</div>
          <div data-slot="settings-row-description">Campo de estrelas, halo de matriz sob o compositor, aura do logo e respiração da borda. Atalho: Ctrl+Alt+X.</div>
        </div>
        <div data-slot="settings-row-control">
          <label data-component="switch" class="resenha-switch">
            <input type="checkbox" data-slot="switch-input" class="resenha-fx">
            <span data-slot="switch-control"><span data-slot="switch-thumb"></span></span>
            <span data-slot="switch-label" class="resenha-visually-hidden">Efeitos e animações</span>
          </label>
        </div>
      </div>
      <div data-component="settings-row">
        <div data-slot="settings-row-copy">
          <div data-slot="settings-row-title">Sons da interface</div>
          <div data-slot="settings-row-description">Cliques, abertura de menus e avisos. Atalho: Ctrl+Alt+S.</div>
        </div>
        <div data-slot="settings-row-control">
          <label data-component="switch" class="resenha-switch">
            <input type="checkbox" data-slot="switch-input" class="resenha-sound">
            <span data-slot="switch-control"><span data-slot="switch-thumb"></span></span>
            <span data-slot="switch-label" class="resenha-visually-hidden">Sons da interface</span>
          </label>
        </div>
      </div>
      <div data-component="settings-row" data-align="start">
        <div data-slot="settings-row-copy">
          <div data-slot="settings-row-title">Som do clique</div>
          <div data-slot="settings-row-description">Escolhe um áudio do PC para cliques, abertura de menus e avisos (MP3, WAV, OGG, M4A, AAC, FLAC, OPUS ou WEBM, até 8 MB). Hover e latido continuam os do Resenha.</div>
          <div class="resenha-sound-status"><span class="resenha-sound-name">Padrão do Resenha</span></div>
        </div>
        <div data-slot="settings-row-control">
          <div class="resenha-sound-actions">
            <button type="button" class="resenha-sound-choose">Escolher som…</button>
            <button type="button" class="resenha-sound-clear" hidden>Usar padrão</button>
          </div>
        </div>
      </div>
      <div data-component="settings-row">
        <div data-slot="settings-row-copy">
          <div data-slot="settings-row-title">Habilidades</div>
          <div data-slot="settings-row-description">Biblioteca completa de skills da instalação e do usuário.</div>
        </div>
        <div data-slot="settings-row-control">
          <button type="button" class="resenha-skills-open">Abrir biblioteca</button>
        </div>
      </div>
    </div>`;

  function syncResenhaSwitch(input) {
    const sw = input?.closest('[data-component="switch"]');
    if (sw) sw.toggleAttribute('data-checked', !!input.checked);
  }

  // Som de clique personalizado: o main guarda o arquivo no perfil e devolve um data URL.
  // resenha-motion.js e um script defer posterior; se o payload chegar antes dele existir,
  // fica pendente e e aplicado no primeiro flush com ResenhaMotion disponivel.
  let clickSoundPending = null;
  let clickSoundToken = 0;
  let clickSoundBooted = false;

  function motionReady() {
    return !!(window.ResenhaMotion && typeof window.ResenhaMotion.setClickSound === 'function');
  }

  function pushClickSound(payload) {
    clickSoundPending = payload;
    if (!motionReady()) return false;
    window.ResenhaMotion.setClickSound(payload);
    clickSoundPending = null;
    return true;
  }

  function flushClickSound() {
    if (clickSoundPending && motionReady()) {
      window.ResenhaMotion.setClickSound(clickSoundPending);
      clickSoundPending = null;
    }
  }

  function hydrateClickSound() {
    if (clickSoundBooted || !motionReady() || typeof api.soundGet !== 'function') return;
    clickSoundBooted = true;
    const token = clickSoundToken;
    api.soundGet().then(result => {
      if (token !== clickSoundToken) return;
      if (result && result.dataUrl) pushClickSound({ src: result.dataUrl, name: result.name || '' });
    }).catch(() => {});
  }

  let motionPoll = 0;
  function waitForMotion() {
    if (motionReady()) { hydrateClickSound(); return; }
    if (++motionPoll > 150) return;
    setTimeout(waitForMotion, 40);
  }

  function refreshResenhaSettings() {
    document.querySelectorAll('[data-resenha-settings]').forEach(section => {
      const theme = section.querySelector('.resenha-theme');
      if (theme && document.activeElement !== theme) {
        theme.value = RESENHA_THEMES.some(([id]) => id === settings?.background) ? settings.background : 'tropa';
      }
      const opacity = section.querySelector('.resenha-opacity');
      const opacityOut = section.querySelector('.resenha-opacity-out');
      if (opacity && document.activeElement !== opacity) opacity.value = String(settings?.opacity ?? 0.72);
      if (opacity && opacityOut) opacityOut.textContent = Math.round(Number(opacity.value) * 100) + '%';
      const blur = section.querySelector('.resenha-blur');
      const blurOut = section.querySelector('.resenha-blur-out');
      if (blur && document.activeElement !== blur) blur.value = String(settings?.blur ?? 0);
      if (blur && blurOut) blurOut.textContent = blur.value + ' px';
      const auto = section.querySelector('.resenha-autoupdate');
      if (auto) { auto.checked = settings?.autoUpdate !== false; syncResenhaSwitch(auto); }
      const fx = section.querySelector('.resenha-fx');
      if (fx) { fx.checked = window.ResenhaMotion ? !!window.ResenhaMotion.fx : true; syncResenhaSwitch(fx); }
      const sound = section.querySelector('.resenha-sound');
      if (sound) { sound.checked = window.ResenhaMotion ? !!window.ResenhaMotion.sounds : true; syncResenhaSwitch(sound); }
      const soundName = section.querySelector('.resenha-sound-name');
      const soundClear = section.querySelector('.resenha-sound-clear');
      const hasClickSound = !!(settings && settings.clickSound);
      if (soundName) {
        const label = hasClickSound ? (settings.clickSoundName || 'Som personalizado') : 'Padrão do Resenha';
        if (soundName.textContent !== label) soundName.textContent = label;
      }
      if (soundClear && soundClear.hidden === hasClickSound) soundClear.hidden = !hasClickSound;
    });
  }

  function wireResenhaSettings(section) {
    wireUpdateSection(section);

    const theme = section.querySelector('.resenha-theme');
    for (const [id, name] of RESENHA_THEMES) {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = name;
      theme.append(option);
    }
    theme.onchange = async () => {
      theme.disabled = true;
      try { apply(await api.save({ background: theme.value })); }
      catch (error) { theme.value = settings?.background || 'tropa'; toast(error.message || String(error)); }
      finally { theme.disabled = false; }
    };

    section.querySelector('.resenha-wallpaper-open').onclick = () => openWallpaperModal();

    const opacity = section.querySelector('.resenha-opacity');
    const opacityOut = section.querySelector('.resenha-opacity-out');
    const blur = section.querySelector('.resenha-blur');
    const blurOut = section.querySelector('.resenha-blur-out');
    opacity.oninput = () => {
      opacityOut.textContent = Math.round(Number(opacity.value) * 100) + '%';
      apply({ ...(settings || {}), opacity: Number(opacity.value) });
    };
    blur.oninput = () => {
      blurOut.textContent = blur.value + ' px';
      apply({ ...(settings || {}), blur: Number(blur.value) });
    };
    opacity.onchange = async () => { try { apply(await api.save({ opacity: Number(opacity.value) })); } catch (error) { toast(error.message || String(error)); } };
    blur.onchange = async () => { try { apply(await api.save({ blur: Number(blur.value) })); } catch (error) { toast(error.message || String(error)); } };

    const fx = section.querySelector('.resenha-fx');
    fx.onchange = () => {
      syncResenhaSwitch(fx);
      if (window.ResenhaMotion) window.ResenhaMotion.setFx(fx.checked);
    };
    const sound = section.querySelector('.resenha-sound');
    sound.onchange = () => {
      syncResenhaSwitch(sound);
      if (window.ResenhaMotion) window.ResenhaMotion.setSounds(sound.checked);
    };
    const soundChoose = section.querySelector('.resenha-sound-choose');
    const soundClear = section.querySelector('.resenha-sound-clear');
    soundChoose.onclick = async () => {
      soundChoose.disabled = true;
      try {
        const result = await api.soundChoose();
        if (!result || result.canceled) return;
        clickSoundToken++;
        clickSoundBooted = true;
        if (result.settings) apply(result.settings);
        pushClickSound({ src: result.dataUrl || '', name: result.name || '' });
        refreshResenhaSettings();
        toast(result.name ? 'Som do clique: ' + result.name : 'Som do clique definido.');
      } catch (error) {
        toast('Não foi possível usar esse som: ' + (error?.message || String(error)));
      } finally { soundChoose.disabled = false; }
    };
    soundClear.onclick = async () => {
      soundClear.disabled = true;
      try {
        const result = await api.soundClear();
        clickSoundToken++;
        clickSoundBooted = true;
        if (result?.settings) apply(result.settings);
        pushClickSound({ src: '', name: '' });
        refreshResenhaSettings();
        toast('Som do clique voltou ao padrão.');
      } catch (error) {
        toast('Não foi possível restaurar o som: ' + (error?.message || String(error)));
      } finally { soundClear.disabled = false; }
    };
    const auto = section.querySelector('.resenha-autoupdate');
    auto.addEventListener('change', () => syncResenhaSwitch(auto));

    section.querySelector('.resenha-skills-open').onclick = () => openSkillsModal();

    refreshResenhaSettings();
  }

  function mountNativeSettings() {
    for (const panel of document.querySelectorAll('.settings-panel')) {
      if (panel.hidden) continue;
      const title = panel.querySelector('.settings-tab-title');
      if (!title || !PREFERENCES_TITLE.test((title.textContent || '').trim())) continue;
      if (panel.querySelector('[data-resenha-settings]')) continue;
      const body = panel.querySelector('.settings-tab-body');
      if (!body) continue;
      const section = document.createElement('section');
      section.className = 'settings-section resenha-settings-section';
      section.setAttribute('data-resenha-settings', '');
      section.innerHTML = RESENHA_SETTINGS_HTML;
      body.append(section);
      wireResenhaSettings(section);
    }
  }

  // ---------------------------------------------------------------- Extensoes (Habilidades, Plug-ins, MCP)
  // A tela nativa so lista as poucas skills que o servidor conhece; a biblioteca do Resenha
  // vive em runtime/defaults/skills + perfil/skills. O bloco abaixo injeta a lista completa
  // na aba Habilidades com as mesmas classes das linhas nativas, e um botao no cabecalho da
  // pagina abre a pasta certa conforme a subaba ativa (MCP / Plug-ins / Habilidades).
  const EXT_FOLDER_TABS = [
    { target: 'mcp', label: 'Abrir pasta do MCP', test: /^mcp$/i },
    { target: 'plugins', label: 'Abrir pasta de plug-ins', test: /^(plugins?|plug-ins?)$/i },
    { target: 'skills-install', label: 'Abrir pasta de habilidades', test: /^(habilidades|skills)$/i }
  ];
  const EXT_SKILLS_PAGE = 120;
  const extSkills = {
    status: 'idle', list: [], error: '', query: '', limit: EXT_SKILLS_PAGE, sig: '',
    smartQuery: '', smartIds: [], smartScores: {}, smartApplied: false, smartBusy: false, smartError: '', smartTimer: 0
  };

  function extTabsRoot() {
    return document.querySelector('.settings-extensions-tabs');
  }

  function extFolderButton(actions) {
    let btn = actions.querySelector('.resenha-ext-folder');
    if (btn) return btn;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'resenha-ext-folder';
    btn.addEventListener('click', async () => {
      const target = btn.dataset.target || '';
      if (!target) return;
      btn.disabled = true;
      try {
        const result = await api.extFolder(target);
        if (result && result.opened === false) toast('Não foi possível abrir a pasta: ' + (result.error || 'erro desconhecido'));
      } catch (error) {
        toast('Não foi possível abrir a pasta: ' + (error?.message || String(error)));
      } finally { btn.disabled = false; }
    });
    actions.append(btn);
    return btn;
  }

  function loadExtSkills(force) {
    if (extSkills.status === 'loading') return;
    if (extSkills.status === 'ready' && !force) return;
    if (typeof api.skillsList !== 'function') return;
    extSkills.status = 'loading';
    extSkills.error = '';
    api.skillsList().then(result => {
      extSkills.list = Array.isArray(result?.skills) ? result.skills.slice() : [];
      extSkills.status = 'ready';
      extSkills.sig = '';
      document.querySelectorAll('.resenha-ext-skills').forEach(renderExtSkills);
    }).catch(error => {
      extSkills.status = 'error';
      extSkills.error = error?.message || String(error);
      extSkills.sig = '';
      document.querySelectorAll('.resenha-ext-skills').forEach(renderExtSkills);
    });
  }

  function filteredExtSkills() {
    const query = extSkills.query.trim().toLowerCase();
    let base = extSkills.list;
    if (extSkills.smartApplied) {
      const byId = new Map(extSkills.list.map(skill => [skill.id, skill]));
      base = extSkills.smartIds.map(id => byId.get(id)).filter(Boolean);
    }
    if (!query) return base;
    return base.filter(skill => ((skill.name || '') + ' ' + (skill.id || '') + ' ' + (skill.description || '')).toLowerCase().includes(query));
  }

  function extSkillIcon() {
    const icon = document.createElement('span');
    icon.className = 'resenha-ext-skill-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2.5h5l3 3v8H4z"/><path d="M9 2.5v3h3"/></svg>';
    return icon;
  }

  async function openExtSkill(skill, btn) {
    btn.disabled = true;
    try {
      const result = await api.skillsOpen({ id: skill.id });
      if (result && result.opened === false) toast('Não foi possível abrir a habilidade: ' + (result.error || 'erro desconhecido'));
    } catch (error) {
      toast('Não foi possível abrir a habilidade: ' + (error?.message || String(error)));
    } finally { btn.disabled = false; }
  }

  async function openExtSkillFolder(skill, btn) {
    btn.disabled = true;
    try {
      const result = await api.skillsFolder({ target: skill.id });
      if (result && result.opened === false) toast('Não foi possível abrir a pasta: ' + (result.error || 'erro desconhecido'));
    } catch (error) {
      toast('Não foi possível abrir a pasta: ' + (error?.message || String(error)));
    } finally { btn.disabled = false; }
  }

  function renderExtSkills(block) {
    const listEl = block.querySelector('.resenha-ext-list');
    const countEl = block.querySelector('.resenha-ext-skills-count');
    const moreEl = block.querySelector('.resenha-ext-more');
    if (!listEl || !countEl || !moreEl) return;
    if (extSkills.status === 'error') {
      const sig = 'error:' + extSkills.error;
      if ((block.dataset.rsExtSig || '') !== sig) {
        block.dataset.rsExtSig = sig;
        listEl.replaceChildren();
        const err = document.createElement('div');
        err.className = 'resenha-ext-empty';
        err.textContent = 'Não foi possível ler a biblioteca: ' + extSkills.error;
        listEl.append(err);
      }
      if (countEl.textContent !== 'falhou') countEl.textContent = 'falhou';
      if (!moreEl.hidden) moreEl.hidden = true;
      return;
    }
    if (extSkills.status !== 'ready') {
      if (countEl.textContent !== 'Carregando…') countEl.textContent = 'Carregando…';
      return;
    }
    const filtered = filteredExtSkills();
    const shown = filtered.slice(0, extSkills.limit);
    const smartActive = extSkills.smartApplied && !extSkills.smartError && !extSkills.smartBusy;
    let countText = filtered.length === extSkills.list.length
      ? extSkills.list.length + ' habilidades'
      : filtered.length + ' de ' + extSkills.list.length;
    if (extSkills.smartBusy) countText = 'Skills inteligente: analisando a tarefa…';
    else if (extSkills.smartError) countText = 'Skills inteligente falhou: ' + extSkills.smartError;
    else if (smartActive) countText = 'Skills inteligente: ' + filtered.length + ' sugest' + (filtered.length === 1 ? 'ão' : 'ões') + ' para “' + extSkills.smartQuery.slice(0, 56) + '”';
    if (countEl.textContent !== countText) countEl.textContent = countText;
    const moreHidden = filtered.length <= shown.length;
    if (moreEl.hidden !== moreHidden) moreEl.hidden = moreHidden;
    if (!moreHidden) {
      const moreText = 'Mostrar mais (' + (filtered.length - shown.length) + ')';
      if (moreEl.textContent !== moreText) moreEl.textContent = moreText;
    }
    const sig = [extSkills.query.trim().toLowerCase(), extSkills.limit, extSkills.list.length, filtered.length,
      extSkills.smartApplied ? '1' : '0', extSkills.smartIds.join(','), extSkills.smartBusy ? '1' : '0', extSkills.smartError].join('|');
    if ((block.dataset.rsExtSig || '') === sig) return;
    block.dataset.rsExtSig = sig;
    listEl.replaceChildren();
    if (!shown.length) {
      const empty = document.createElement('div');
      empty.className = 'resenha-ext-empty';
      empty.textContent = smartActive
        ? 'Nenhuma habilidade sugerida pela Skills inteligente para "' + extSkills.smartQuery + '".'
        : extSkills.list.length ? 'Nenhuma habilidade encontrada para "' + extSkills.query.trim() + '".' : 'Nenhuma habilidade instalada.';
      listEl.append(empty);
      return;
    }
    const frag = document.createDocumentFragment();
    for (const skill of shown) {
      const row = document.createElement('div');
      row.className = 'settings-extension-row resenha-ext-skill-row';
      if (skill.description) row.title = skill.description;
      const lead = document.createElement('div');
      lead.className = 'settings-extension-lead';
      const name = document.createElement('span');
      name.className = 'settings-extension-name truncate';
      name.textContent = skill.name || skill.id || 'skill';
      lead.append(extSkillIcon(), name);
      const trailing = document.createElement('div');
      trailing.className = 'settings-extension-trailing resenha-ext-row-actions';
      const source = document.createElement('span');
      source.className = 'resenha-ext-source';
      source.textContent = skill.source === 'config' ? 'usuário' : 'instalação';
      if (smartActive) {
        const score = extSkills.smartScores[skill.id] || 0;
        const badge = document.createElement('span');
        badge.className = 'resenha-ext-score';
        badge.textContent = 'match ' + score;
        badge.title = 'Pontuação da Skills inteligente para a tarefa descrita';
        trailing.append(badge);
      }
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'resenha-ext-row-btn';
      open.textContent = 'Abrir';
      open.title = 'Abrir o SKILL.md desta habilidade';
      open.onclick = () => openExtSkill(skill, open);
      const folder = document.createElement('button');
      folder.type = 'button';
      folder.className = 'resenha-ext-row-btn';
      folder.textContent = 'Pasta';
      folder.title = 'Abrir a pasta desta habilidade';
      folder.onclick = () => openExtSkillFolder(skill, folder);
      trailing.append(source, open, folder);
      row.append(lead, trailing);
      frag.append(row);
    }
    listEl.append(frag);
  }

  function wireExtSkillsBlock(block) {
    const input = block.querySelector('.resenha-ext-search-input');
    input.addEventListener('input', () => {
      extSkills.query = input.value || '';
      extSkills.limit = EXT_SKILLS_PAGE;
      renderExtSkills(block);
    });
    block.querySelectorAll('.resenha-ext-folder-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const target = btn.dataset.target || 'skills-install';
        btn.disabled = true;
        try {
          const result = await api.skillsFolder({ target });
          if (result && result.opened === false) toast('Não foi possível abrir a pasta: ' + (result.error || 'erro desconhecido'));
        } catch (error) {
          toast('Não foi possível abrir a pasta: ' + (error?.message || String(error)));
        } finally { btn.disabled = false; }
      });
    });
    block.querySelector('.resenha-ext-more').addEventListener('click', () => {
      extSkills.limit += EXT_SKILLS_PAGE;
      renderExtSkills(block);
    });

    const smartInput = block.querySelector('.resenha-ext-smart-input');
    const smartBtn = block.querySelector('.resenha-ext-smart-btn');
    const smartClear = block.querySelector('.resenha-ext-smart-clear');
    const renderAllSmart = () => document.querySelectorAll('.resenha-ext-skills').forEach(renderExtSkills);
    const clearSmart = () => {
      clearTimeout(extSkills.smartTimer);
      extSkills.smartQuery = '';
      extSkills.smartIds = [];
      extSkills.smartScores = {};
      extSkills.smartApplied = false;
      extSkills.smartBusy = false;
      extSkills.smartError = '';
      extSkills.limit = EXT_SKILLS_PAGE;
      extSkills.sig = '';
      if (smartInput) smartInput.value = '';
      if (smartClear) smartClear.hidden = true;
      renderAllSmart();
    };
    const runSmart = async () => {
      const query = String(smartInput?.value || '').trim();
      if (!query) { clearSmart(); return; }
      if (typeof api.skillsSuggest !== 'function') {
        extSkills.smartError = 'indisponível neste build';
        extSkills.sig = '';
        renderAllSmart();
        return;
      }
      extSkills.smartQuery = query;
      extSkills.smartApplied = false;
      extSkills.smartBusy = true;
      extSkills.smartError = '';
      extSkills.sig = '';
      renderAllSmart();
      try {
        const result = await api.skillsSuggest({ query, limit: 16 });
        if (String(smartInput?.value || '').trim() !== query) return;
        const items = Array.isArray(result?.items) ? result.items : [];
        extSkills.smartIds = items.map(item => item.id);
        extSkills.smartScores = Object.fromEntries(items.map(item => [item.id, item.score]));
        extSkills.smartApplied = true;
        if (smartClear) smartClear.hidden = false;
      } catch (error) {
        extSkills.smartError = error?.message || String(error);
        extSkills.smartIds = [];
        extSkills.smartScores = {};
        extSkills.smartApplied = false;
      } finally {
        if (extSkills.smartQuery === query) extSkills.smartBusy = false;
        extSkills.limit = EXT_SKILLS_PAGE;
        extSkills.sig = '';
        renderAllSmart();
      }
    };
    if (smartBtn) smartBtn.addEventListener('click', runSmart);
    if (smartClear) smartClear.addEventListener('click', clearSmart);
    if (smartInput) {
      smartInput.addEventListener('input', () => {
        clearTimeout(extSkills.smartTimer);
        const value = smartInput.value.trim();
        if (!value) { clearSmart(); return; }
        extSkills.smartTimer = setTimeout(runSmart, 420);
      });
      smartInput.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        clearTimeout(extSkills.smartTimer);
        runSmart();
      });
    }
  }

  function createExtSkillsBlock() {
    const block = document.createElement('div');
    block.className = 'resenha-ext-skills';
    block.innerHTML = `
      <div class="resenha-ext-skills-head">
        <span class="settings-extension-heading text-13-medium">Resenha Code · Biblioteca de habilidades</span>
        <span class="resenha-ext-skills-count text-13-regular">Carregando…</span>
      </div>
      <div class="resenha-ext-skills-tools">
        <div class="resenha-ext-search"><input type="search" class="resenha-ext-search-input" placeholder="Buscar habilidade…" aria-label="Buscar habilidade" autocomplete="off" spellcheck="false"></div>
        <button type="button" class="resenha-ext-folder-btn" data-target="skills-install">Pasta da instalação</button>
        <button type="button" class="resenha-ext-folder-btn" data-target="skills-config">Pasta do usuário</button>
      </div>
      <div class="resenha-ext-smart">
        <span class="resenha-ext-smart-badge">Skills inteligente</span>
        <input type="search" class="resenha-ext-smart-input" placeholder="Descreva a tarefa e receba as habilidades certas…" aria-label="Descrever tarefa para Skills inteligente" autocomplete="off" spellcheck="false">
        <button type="button" class="resenha-ext-smart-btn">Sugerir</button>
        <button type="button" class="resenha-ext-smart-clear" hidden>Limpar</button>
      </div>
      <div data-component="settings-list" data-variant="catalog" class="resenha-ext-list"></div>
      <div class="resenha-ext-skills-foot"><button type="button" class="resenha-ext-more" hidden>Mostrar mais</button></div>`;
    wireExtSkillsBlock(block);
    return block;
  }

  function watchExtTabs(root) {
    if (root.dataset.resenhaExtWatch === '1') return;
    root.dataset.resenhaExtWatch = '1';
    // O observer geral so ve childList/characterData; a troca de subaba nativa muda
    // aria-selected/hidden por atributo, entao o botao de pasta precisa deste gatilho proprio.
    const refresh = () => requestAnimationFrame(() => mountExtensions());
    root.addEventListener('click', refresh, true);
    root.addEventListener('keydown', event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Home' || event.key === 'End') refresh();
    }, true);
    new MutationObserver(refresh).observe(root, { attributes: true, subtree: true, attributeFilter: ['aria-selected', 'hidden', 'data-state'] });
  }

  function mountExtensions() {
    const root = extTabsRoot();
    if (!root) return;
    watchExtTabs(root);
    const triggers = Array.from(root.querySelectorAll('[role="tab"]'));
    const activeTrigger = triggers.find(t => t.getAttribute('aria-selected') === 'true');
    const activeLabel = (activeTrigger?.textContent || '').trim();
    const folderTab = EXT_FOLDER_TABS.find(tab => tab.test.test(activeLabel)) || null;

    // Botao de pasta no cabecalho da pagina Extensoes, seguindo a subaba ativa.
    let actions = null;
    let page = root.parentElement;
    for (let depth = 0; page && depth < 8 && !actions; depth++, page = page.parentElement) {
      actions = page.querySelector('.settings-tab-header-actions');
    }
    if (actions) {
      const btn = extFolderButton(actions);
      if (folderTab) {
        if (btn.dataset.target !== folderTab.target) btn.dataset.target = folderTab.target;
        if (btn.textContent !== folderTab.label) btn.textContent = folderTab.label;
        if (btn.hidden) btn.hidden = false;
      } else if (!btn.hidden) {
        btn.hidden = true;
      }
    }

    // Biblioteca completa dentro do painel de Habilidades.
    const link = root.querySelector('a[href*="docs/skills"], .settings-extension-link[href*="skills"]');
    const section = link ? link.closest('.settings-section') : null;
    if (!section) return;
    let block = section.querySelector('.resenha-ext-skills');
    if (!block) {
      block = createExtSkillsBlock();
      section.append(block);
      loadExtSkills(false);
    }
    renderExtSkills(block);
  }

  // ---------------------------------------------------------------- Menu do hamburguer
  // Mantem so o essencial: Recarregar, Reiniciar, Arquivo > Configuracoes e Ajuda > Exportar logs.
  // O restante (Editar, Visualizar, Ir, Janela, Nova sessao, Nova janela, Fechar janela) some.
  const MENU_ROOT_HIDE = /^(editar|visualizar|ir|janela|edit|view|go|window)$/i;
  const MENU_FILE_KEEP = /^(configura[çc][õo]es|settings)$/i;
  const MENU_HELP_KEEP = /^(exportar logs|export logs|export debug logs)/i;

  function menuItemLabel(item) {
    const content = item.querySelector('[data-slot="menu-v2-item-content"]');
    return ((content || item).textContent || '').replace(/\s+/g, ' ').trim();
  }

  function hideMenuNode(el) {
    if (!el || el.dataset.resenhaMenuHidden === '1') return;
    el.dataset.resenhaMenuHidden = '1';
    el.style.setProperty('display', 'none', 'important');
  }

  function resenhaMenuItem(id, label, action) {
    const item = document.createElement('div');
    item.setAttribute('data-component', 'menu-v2-item');
    item.setAttribute('data-resenha-menu-item', id);
    item.setAttribute('role', 'menuitem');
    item.setAttribute('tabindex', '0');
    const content = document.createElement('span');
    content.setAttribute('data-slot', 'menu-v2-item-content');
    content.textContent = label;
    item.append(content);
    const on = () => item.setAttribute('data-highlighted', '');
    const off = () => item.removeAttribute('data-highlighted');
    item.addEventListener('mouseenter', on);
    item.addEventListener('mouseleave', off);
    item.addEventListener('focus', on);
    item.addEventListener('blur', off);
    item.addEventListener('click', action);
    item.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); action(); }
    });
    return item;
  }

  function pruneDesktopMenu() {
    const root = document.querySelector('[data-component="menu-v2-content"].desktop-app-menu:not(.desktop-app-menu-sub)');
    if (!root) return;
    const isOurs = el => el.hasAttribute('data-resenha-menu-item');

    // Submenus: Arquivo > so Configuracoes; Ajuda > so Exportar logs; qualquer outro esvazia.
    document.querySelectorAll('.desktop-app-menu-sub').forEach(menu => {
      const items = Array.from(menu.querySelectorAll('[data-component="menu-v2-item"]')).filter(el => !isOurs(el));
      const keep = items.find(el => MENU_FILE_KEEP.test(menuItemLabel(el))) || items.find(el => MENU_HELP_KEEP.test(menuItemLabel(el))) || null;
      for (const el of items) {
        if (el !== keep) hideMenuNode(el);
      }
      menu.querySelectorAll('[data-slot="menu-v2-separator"]').forEach(hideMenuNode);
    });

    // Raiz: some Editar/Visualizar/Ir/Janela; localiza Arquivo para inserir os itens proprios antes.
    const rootItems = Array.from(root.querySelectorAll('[data-component="menu-v2-item"]')).filter(el => !isOurs(el));
    let arquivo = null;
    for (const el of rootItems) {
      if (!el.querySelector('[data-slot="menu-v2-item-chevron"]')) continue;
      const label = menuItemLabel(el);
      if (MENU_ROOT_HIDE.test(label)) hideMenuNode(el);
      else if (/^(arquivo|file)$/i.test(label)) arquivo = el;
    }
    root.querySelectorAll('[data-slot="menu-v2-separator"]').forEach(hideMenuNode);

    if (arquivo && !root.querySelector('[data-resenha-menu-item]')) {
      const reload = resenhaMenuItem('reload', 'Recarregar', () => { location.reload(); });
      const relaunch = resenhaMenuItem('relaunch', 'Reiniciar', () => {
        if (relaunch.dataset.busy === '1') return;
        relaunch.dataset.busy = '1';
        Promise.resolve(typeof api.relaunch === 'function' ? api.relaunch() : null)
          .catch(error => { relaunch.dataset.busy = '0'; toast('Não foi possível reiniciar: ' + (error?.message || String(error))); });
      });
      const sep = document.createElement('div');
      sep.className = 'resenha-menu-sep';
      sep.setAttribute('role', 'separator');
      arquivo.parentElement.insertBefore(reload, arquivo);
      arquivo.parentElement.insertBefore(relaunch, arquivo);
      arquivo.parentElement.insertBefore(sep, arquivo);
    }
  }

  // ---------------------------------------------------------------- Colagem de imagem no compositor
  // Alguns apps colocam a imagem no clipboard como data URL ou base64 dentro de text/plain
  // (as vezes junto com text/html). O editor nativo so le text/plain e despeja a base64
  // inteira no chat. Aqui esse texto vira File e e reentregue ao handler nativo como um
  // paste de arquivo, que o anexo do compositor ja sabe tratar.
  const PASTE_IMAGE_DATA_URL = /^data:(image\/(?:png|jpe?g|gif|webp|bmp|avif));base64,([\s\S]+)$/i;
  const syntheticPastes = new WeakSet();

  function imageMimeFromBase64(clean) {
    if (clean.startsWith('iVBORw0KGgo')) return 'image/png';
    if (clean.startsWith('/9j/')) return 'image/jpeg';
    if (clean.startsWith('R0lGOD')) return 'image/gif';
    if (clean.startsWith('UklGR')) return 'image/webp';
    if (/^Qk[0-9A-Za-z]/.test(clean)) return 'image/bmp';
    return '';
  }

  function dataUrlToImageFile(dataUrl) {
    const match = PASTE_IMAGE_DATA_URL.exec(String(dataUrl || '').trim());
    if (!match) return null;
    const mime = match[1].toLowerCase();
    const clean = match[2].replace(/\s+/g, '');
    if (clean.length < 64 || clean.length > 30000000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return null;
    let bytes;
    try {
      const bin = atob(clean);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } catch { return null; }
    if (bytes.length < 32) return null;
    const ext = mime === 'image/jpeg' ? 'jpg' : mime.slice(6);
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    try { return new File([bytes], 'imagem-colada-' + stamp + '.' + ext, { type: mime }); }
    catch { return null; }
  }

  function imageFileFromClipboard(cd) {
    if (!cd) return null;
    try {
      if (Array.from(cd.items || []).some(item => item.kind === 'file')) return null;
    } catch {}
    let plain = '';
    let html = '';
    try { plain = String(cd.getData('text/plain') || '').trim(); } catch {}
    try { html = String(cd.getData('text/html') || ''); } catch {}
    if (plain && PASTE_IMAGE_DATA_URL.test(plain)) {
      const file = dataUrlToImageFile(plain);
      if (file) return file;
    }
    if (plain && plain.length >= 128 && plain.length <= 30000000 && /^[A-Za-z0-9+/=\s]+$/.test(plain)) {
      const clean = plain.replace(/\s+/g, '');
      const mime = imageMimeFromBase64(clean);
      if (mime) {
        const file = dataUrlToImageFile('data:' + mime + ';base64,' + clean);
        if (file) return file;
      }
    }
    if (html) {
      const match = /<img\b[^>]*\bsrc\s*=\s*["'](data:image\/[^"']+)["']/i.exec(html);
      if (match) {
        const file = dataUrlToImageFile(match[1].replace(/&amp;/g, '&'));
        if (file) return file;
      }
    }
    return null;
  }

  function dispatchImagePaste(editor, file) {
    const dt = new DataTransfer();
    dt.items.add(file);
    try {
      const pasted = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      if (pasted.clipboardData) {
        syntheticPastes.add(pasted);
        editor.dispatchEvent(pasted);
        if (pasted.defaultPrevented) return true;
      }
    } catch {}
    try {
      const dropped = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true });
      syntheticPastes.add(dropped);
      editor.dispatchEvent(dropped);
      return true;
    } catch { return false; }
  }

  document.addEventListener('paste', event => {
    if (syntheticPastes.has(event)) return;
    const target = event.target instanceof Element ? event.target.closest('[data-component="composer-editor"]') : null;
    if (!target) return;
    const file = imageFileFromClipboard(event.clipboardData);
    if (!file) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
    if (!dispatchImagePaste(target, file)) toast('Não foi possível anexar a imagem colada.');
  }, true);

  // O fluxo automatico roda no main (resenha-updates.js): ao abrir, procura release novo,
  // baixa em segundo plano e instala sozinho quando o app fica ocioso. O botao Atualizar vX
  // na barra do compositor instala na hora; o instalador silencioso reabre o app atualizado.
  let startupUpdateChecked = false;
  let updatePillState = { visible: false, busy: false, version: '', label: 'Atualizar', title: 'Baixar e instalar atualização automaticamente e reabrir o app' };
  let updateInstallBusy = false;

  function syncUpdatePills() {
    document.querySelectorAll('.resenha-update-pill').forEach(button => {
      button.hidden = !updatePillState.visible;
      button.disabled = updatePillState.busy;
      button.dataset.busy = updatePillState.busy ? '1' : '0';
      button.textContent = updatePillState.label;
      button.title = updatePillState.title;
    });
    refreshToolbarDensity();
  }

  function setUpdatePill(patch) {
    updatePillState = { ...updatePillState, ...patch };
    syncUpdatePills();
  }

  function resetUpdatePillLabel() {
    const version = updatePillState.version;
    setUpdatePill({
      busy: false,
      label: version ? 'Atualizar v' + version : 'Atualizar',
      title: 'Baixar e instalar atualização automaticamente e reabrir o app'
    });
  }

  async function installUpdateFromPill() {
    if (updateInstallBusy) return;
    if (typeof api.updateAutoInstall !== 'function') {
      toast('Atualização automática indisponível neste build.', 10000);
      return;
    }
    updateInstallBusy = true;
    setUpdatePill({ visible: true, busy: true, label: 'Atualizando…', title: 'Baixando e instalando a atualização' });
    try {
      await api.updateAutoInstall();
      setUpdatePill({ visible: true, busy: true, label: 'Instalando…', title: 'O app vai fechar e reabrir atualizado' });
    } catch (error) {
      const showToast = updateInstallBusy;
      updateInstallBusy = false;
      if (updatePillState.visible) resetUpdatePillLabel();
      if (showToast) toast('Falha na atualização: ' + (error?.message || String(error)), 12000);
    }
  }

  function applyUpdateProgress(progress) {
    const phase = progress?.phase;
    if (!phase) return;
    if (phase === 'auto-available') {
      const version = progress.latestVersion || '';
      updatePillState.version = version;
      updateInstallBusy = false;
      setUpdatePill({
        visible: true,
        busy: false,
        label: version ? 'Atualizar v' + version : 'Atualizar',
        title: 'Baixar e instalar a atualização' + (version ? ' v' + version : '') + ' automaticamente e reabrir o app'
      });
      return;
    }
    if (phase === 'auto-waiting') {
      const version = progress.latestVersion || updatePillState.version || '';
      updatePillState.version = version;
      updateInstallBusy = false;
      setUpdatePill({
        visible: true,
        busy: false,
        label: version ? 'Atualizar v' + version : 'Atualizar',
        title: 'Instalar agora a atualização' + (version ? ' v' + version : '') + ' e reabrir o app; ela também é instalada sozinha quando o app fica ocioso'
      });
      return;
    }
    if (phase === 'auto-found') {
      if (progress.latestVersion) updatePillState.version = progress.latestVersion;
      if (updatePillState.visible && (updateInstallBusy || progress.auto)) setUpdatePill({ busy: true, label: 'Atualizando…', title: 'Baixando e instalando a atualização' });
      return;
    }
    if (phase === 'download') {
      if (!updatePillState.visible || !(progress.total > 0) || !(updateInstallBusy || progress.auto)) return;
      const pct = Math.max(0, Math.min(100, Math.round(progress.received / progress.total * 100)));
      setUpdatePill({ busy: true, label: 'Atualizando ' + pct + '%', title: 'Baixando a atualização' });
      return;
    }
    if (phase === 'done') {
      if (updatePillState.visible && (updateInstallBusy || progress.auto)) setUpdatePill({ busy: true, label: 'Conferindo…', title: 'SHA-256 conferido; preparando a instalação' });
      return;
    }
    if (phase === 'installing') {
      if (updateInstallBusy || progress.auto) {
        setUpdatePill({ visible: true, busy: true, label: 'Instalando…', title: 'O app vai fechar e reabrir atualizado' });
        toast('Instalando a atualização v' + (progress.version || '') + '. O app vai fechar e reabrir sozinho.', 8000);
      }
      return;
    }
    if (phase === 'auto-none') {
      if (!updatePillState.busy) setUpdatePill({ visible: false });
      return;
    }
    if (phase === 'auto-error') {
      const wasBusy = updateInstallBusy;
      updateInstallBusy = false;
      if (updatePillState.visible) resetUpdatePillLabel();
      if (wasBusy) toast('Falha na atualização: ' + (progress.message || 'erro desconhecido'), 12000);
    }
  }

  function checkUpdateOnStartup() {
    if (startupUpdateChecked) return;
    startupUpdateChecked = true;
    if (api.onUpdateProgress) {
      api.onUpdateProgress(progress => applyUpdateProgress(progress));
    }
    if (typeof api.updateStatus === 'function') {
      api.updateStatus().then(status => {
        if (status?.auto) applyUpdateProgress(status.auto);
      }).catch(() => {});
    }
  }

  // ---------------------------------------------------------------- Checkpoints por tarefa
  // Antes de cada envio o main grava uma foto do worktree do projeto (refs/resenha/checkpoints).
  // A foto é assíncrona e tem teto de tempo: envio nunca fica preso esperando o git.
  const CHECKPOINT_WAIT_MS = 2500;
  let checkpointInFlight = null;
  function saveAutoCheckpoint(label) {
    if (!api || typeof api.checkpointCreate !== 'function') return Promise.resolve({ ok: false });
    if (checkpointInFlight) return checkpointInFlight;
    const call = api.checkpointCreate({ label: label || 'antes de enviar', auto: true })
      .catch(error => ({ ok: false, error: error?.message || String(error) }));
    const ceiling = new Promise(resolve => setTimeout(() => resolve({ ok: false, timeout: true }), CHECKPOINT_WAIT_MS));
    checkpointInFlight = Promise.race([call, ceiling]).then(result => {
      if (result && result.ok && result.checkpoint) {
        document.documentElement.dataset.resenhaCheckpoint = result.checkpoint.id;
      }
      return result;
    }).finally(() => { checkpointInFlight = null; });
    return checkpointInFlight;
  }
  function isSendButton(node) {
    const button = node && node.closest ? node.closest('form[data-component="composer"] button[aria-label]') : null;
    if (!button) return null;
    return /^(Enviar|Send)$/i.test((button.getAttribute('aria-label') || '').trim()) ? button : null;
  }
  function installCheckpointHook() {
    if (window.__resenhaCheckpointHook) return;
    window.__resenhaCheckpointHook = true;
    // Captura o clique em Enviar: grava o checkpoint, devolve o clique ao app depois. A flag no
    // botão evita que o clique devolvido seja interceptado de novo.
    document.addEventListener('click', async event => {
      const button = isSendButton(event.target);
      if (!button || button.disabled || button.dataset.resenhaCheckpoint === '1') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      button.dataset.resenhaCheckpoint = '1';
      try { await saveAutoCheckpoint(); } catch {}
      try { button.click(); } catch {}
      setTimeout(() => { delete button.dataset.resenhaCheckpoint; }, 150);
    }, true);
    // Enter no compositor manda sem passar pelo botão; mesma coreografia, com clique sintético
    // no fim (o app escuta keydown, então reemitir tecla não funcionaria).
    document.addEventListener('keydown', async event => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.resenhaCheckpointReplay) return;
      const editor = event.target && event.target.closest ? event.target.closest('[data-component="composer-editor"]') : null;
      if (!editor) return;
      const button = sendButton();
      if (!button || button.disabled || button.dataset.resenhaCheckpoint === '1') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      button.dataset.resenhaCheckpoint = '1';
      try { await saveAutoCheckpoint(); } catch {}
      try { button.click(); } catch {}
      setTimeout(() => { delete button.dataset.resenhaCheckpoint; }, 150);
    }, true);
  }
  function checkpointDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  function openCheckpointsModal() {
    if (document.querySelector('.resenha-checkpoints-dialog')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'resenha-modal resenha-checkpoints-dialog';
    dialog.innerHTML = '<h2>Checkpoints do projeto</h2>'
      + '<p>Antes de cada envio o Resenha fotografa o worktree do projeto aberto (rastreados e não rastreados, respeitando o .gitignore). Restaurar devolve os arquivos daquela foto e apaga os criados depois; o estado atual é salvo antes como checkpoint, então o próprio rollback também volta.</p>'
      + '<div class="resenha-ckpt-list" role="list"></div>'
      + '<p class="resenha-ckpt-feedback" role="status" aria-live="polite"></p>'
      + '<footer><button type="button" class="resenha-ckpt-manual">Criar checkpoint agora</button><button type="button" class="resenha-ckpt-close">Fechar</button></footer>';
    const list = dialog.querySelector('.resenha-ckpt-list');
    const feedback = dialog.querySelector('.resenha-ckpt-feedback');
    const manual = dialog.querySelector('.resenha-ckpt-manual');
    dialog.querySelector('.resenha-ckpt-close').onclick = () => dialog.remove();
    dialog.addEventListener('cancel', event => { event.preventDefault(); dialog.remove(); });
    function render(items) {
      list.textContent = '';
      if (!items.length) {
        const empty = document.createElement('p');
        empty.className = 'resenha-ckpt-empty';
        empty.textContent = 'Nenhum checkpoint ainda. Eles nascem no próximo envio ou em "Criar checkpoint agora".';
        list.append(empty);
        return;
      }
      for (const entry of items) {
        const row = document.createElement('div');
        row.className = 'resenha-ckpt-row';
        row.setAttribute('role', 'listitem');
        const main = document.createElement('div');
        main.className = 'resenha-ckpt-main';
        const title = document.createElement('span');
        title.className = 'resenha-ckpt-label';
        title.textContent = entry.label || 'checkpoint';
        const meta = document.createElement('span');
        meta.className = 'resenha-ckpt-meta';
        meta.textContent = checkpointDate(entry.createdAt) + ' · ' + entry.files + (entry.files === 1 ? ' arquivo' : ' arquivos') + (entry.branch ? ' · ' + entry.branch : '') + (entry.clean ? ' · sem alterações' : '');
        main.append(title, meta);
        const restore = document.createElement('button');
        restore.type = 'button';
        restore.className = 'resenha-ckpt-restore';
        restore.textContent = 'Restaurar';
        restore.onclick = async () => {
          if (!window.confirm('Restaurar o checkpoint "' + (entry.label || entry.id) + '"?\n\nOs arquivos alterados depois dele voltam ao estado dele; os criados depois são apagados. O estado atual é salvo antes como checkpoint "antes de restaurar".')) return;
          restore.disabled = true;
          feedback.textContent = 'Restaurando…';
          try {
            const result = await api.checkpointRestore({ id: entry.id });
            if (!result || !result.ok) throw new Error(result?.error || 'Falha ao restaurar.');
            feedback.textContent = 'Restaurado: ' + result.restored + ' arquivo(s) da foto, ' + result.removed + ' removido(s). Estado anterior guardado como ' + (result.safety?.id || 'checkpoint' ) + '.';
            toast('Checkpoint restaurado.');
          } catch (error) {
            feedback.textContent = error?.message || String(error);
          } finally {
            restore.disabled = false;
            refresh();
          }
        };
        row.append(main, restore);
        list.append(row);
      }
    }
    async function refresh() {
      try {
        const result = await api.checkpointList({});
        if (!result || !result.ok) {
          feedback.textContent = result?.error || 'Não foi possível listar os checkpoints.';
          render([]);
          return;
        }
        render(result.checkpoints || []);
      } catch (error) {
        feedback.textContent = error?.message || String(error);
      }
    }
    manual.onclick = async () => {
      manual.disabled = true;
      feedback.textContent = 'Fotografando o worktree…';
      try {
        const result = await api.checkpointCreate({ label: 'manual' });
        if (!result || !result.ok) throw new Error(result?.error || 'Falha ao criar checkpoint.');
        feedback.textContent = 'Checkpoint ' + result.checkpoint.id + ' criado (' + result.checkpoint.files + ' arquivos).';
        refresh();
      } catch (error) {
        feedback.textContent = error?.message || String(error);
      } finally {
        manual.disabled = false;
      }
    };
    document.body.append(dialog);
    dialog.showModal();
    refresh();
  }

  function wire(bar) {
    // Rotacionar, auto-rotação e internet normal ficam na barrinha do compositor. O botão Rede também.
    bar.querySelectorAll('.resenha-net-pill').forEach(b => { b.onclick = event => { event.stopPropagation(); toggleNetPanel(b); }; });
    bar.querySelectorAll('.resenha-proxy').forEach(el => {
      el.onclick = event => { event.stopPropagation(); toggleNetPanel(el); };
      el.onkeydown = event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleNetPanel(el); }
      };
    });
    bar.querySelectorAll('.resenha-rotate').forEach(b => { b.onclick = rotateWarp; });
    bar.querySelectorAll('.resenha-system').forEach(b => { b.onclick = useSystem; });
    bar.querySelectorAll('.resenha-autowarp').forEach(b => { b.onclick = toggleAutoWarp; });
    bar.querySelectorAll('.resenha-jailbreak').forEach(b => { b.onclick = e => createJailbreak(e.currentTarget); });
    bar.querySelectorAll('.resenha-analyze').forEach(b => { b.onclick = () => openAnalyzerModal(); });
    bar.querySelectorAll('.resenha-checkpoints').forEach(b => { b.onclick = () => openCheckpointsModal(); });
    bar.querySelectorAll('.resenha-improve').forEach(b => { b.onclick = e => improve(bar, e.currentTarget); });
    bar.querySelectorAll('.resenha-jailbreak-lib').forEach(b => { b.onclick = () => openJailbreakModal(); });
    bar.querySelectorAll('.resenha-update-pill').forEach(b => { b.onclick = () => installUpdateFromPill(); });
    bar.querySelectorAll('.resenha-undo').forEach(b => {
      b.onclick = () => {
        const editor = editorFor(bar);
        if (original && original.editor === editor) {
          replace(editor, original.text);
          original = undefined;
          bar.querySelectorAll('.resenha-undo').forEach(u => { u.hidden = true; });
          toast('Texto original restaurado.');
        }
      };
    });
  }

  function mountWordmark() {
    for (const host of document.querySelectorAll('[data-component="new-session-wordmark"]')) {
      if (host.querySelector('.resenha-wordmark')) continue;
      const mark = document.createElement('div');
      mark.className = 'resenha-wordmark';
      mark.setAttribute('aria-hidden', 'true');
      mark.innerHTML = '<span class="resenha-wordmark-mark">R</span><span class="resenha-wordmark-name">RESENHA</span><span class="resenha-wordmark-code">CODE</span>';
      host.append(mark);
    }
  }

  function mount() {
    mountWordmark();
    mountNet();
    mountMissions();
    ensureFreeLimitUnlock();
    refreshToolbarDensity();
    for (const composer of document.querySelectorAll('[data-component="composer"]')) {
      if (composer.querySelector('.resenha-tools')) continue;
      const bar = document.createElement('div');
      bar.className = 'resenha-tools';
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', 'Resenha Code');
      bar.innerHTML = `
        <div class="resenha-tools-group" data-group="rede">
          <button type="button" class="resenha-net-pill" aria-expanded="false" aria-haspopup="true" title="Escolher método de troca de IP (WARP / Tor / VPN / comando)">
            <span class="resenha-net-label">Rede</span><span class="resenha-net-state">...</span>
          </button>
          <span class="resenha-proxy" role="button" tabindex="0" aria-expanded="false" title="Estado da rede (WARP/Tor) — clique para trocar o método">…</span>
          <button type="button" class="resenha-rotate" title="Rotacionar o IP pelo método escolhido no botão Rede (na barra)">Rotacionar IP</button>
          <button type="button" class="resenha-autowarp" aria-pressed="false" title="Auto-rotação: ao aparecer a mensagem de limite grátis no chat, troca o IP pelo método escolhido e envia a continuação">Auto-rotação</button>
          <button type="button" class="resenha-system" title="Voltar à conexão normal do computador (sem WARP/Tor/VPN)">Internet normal</button>
        </div>
        <div class="resenha-tools-group" data-group="acoes">
          <button type="button" class="resenha-update-pill" hidden title="Baixar e instalar atualização automaticamente e reabrir o app">Atualizar</button>
          <button type="button" class="resenha-jailbreak" title="Cria uma conversa nova com a skill jailbreak-creator-v12: entrevista curta com persona, apelido e nível de agressividade personalizados">Criar Jailbreak</button>
          <button type="button" class="resenha-improve" title="Reescreve o prompt do compositor: usa o modelo conectado e cai para organização local se a IA falhar">+ Melhorar</button>
          <button type="button" class="resenha-analyze" title="Analisar um arquivo (.exe, .dll, script, documento, pacote) sem executá-lo: estrutura, indicadores de risco e o que ele provavelmente faz">Analisar arquivo</button>
          <button type="button" class="resenha-checkpoints" title="Checkpoints do projeto: foto do worktree antes de cada envio, com restauração de um clique">Checkpoints</button>
          <button type="button" class="resenha-undo" hidden title="Restaurar o texto original">Desfazer</button>
          <button type="button" class="resenha-jailbreak-lib" data-active="false" title="Biblioteca de jailbreaks do projeto e colar texto">Biblioteca</button>
        </div>
`;
      composer.prepend(bar);
      observeToolbar(bar);
      wire(bar);
      applyAutoWarpButtons();
      syncUpdatePills();
      if (settings) apply(settings);
    }
    syncUpdatePills();
    mountMic();
    mountNativeSettings();
    mountExtensions();
    pruneDesktopMenu();
    flushClickSound();
    warpStatusIfNeeded();
  }

  let warpTick = 0;
  function warpStatusIfNeeded() {
    if (Date.now() - warpTick < 15000) return;
    warpTick = Date.now();
    warpStatus();
  }

  const wallpaper = document.createElement('div');
  wallpaper.id = 'resenha-wallpaper';
  wallpaper.setAttribute('aria-hidden', 'true');
  const shade = document.createElement('div');
  shade.id = 'resenha-shade';
  shade.setAttribute('aria-hidden', 'true');
  document.body.append(wallpaper, shade);
  // O campo de estrelas e o halo de matriz vem da camada resenha-motion.js.

  let scheduled = false;
  // Pausa o observer durante o mount: escritas do proprio mount nao reagendam o loop.
  let mountObserver = null;
  const mountNow = () => {
    if (!scheduled) return;
    scheduled = false;
    if (mountObserver) mountObserver.disconnect();
    try { mount(); } finally { if (mountObserver) mountObserver.observe(document.body, { childList: true, subtree: true }); }
  };
  mountObserver = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    // rAF da prioridade ao frame; o timer cobre janela oculta/minimizada, onde o rAF fica pausado.
    requestAnimationFrame(mountNow);
    setTimeout(mountNow, 120);
    scheduleAutoWarpCheck();
  });
  // childList apenas: o streaming de texto mexe em characterData a cada token e nao muda
  // nenhum componente que o mount precise recriar (custo alto por token).
  mountObserver.observe(document.body, { childList: true, subtree: true });

  installCheckpointHook();
  mount();
  api.get().then(value => { apply(value); checkUpdateOnStartup(); }).catch(error => toast(error.message || String(error)));
  api.autoWarpGet?.().then(value => { applyAutoWarp(!!value?.enabled, value); if (autoWarpEnabled) scheduleAutoWarpCheck(800); }).catch(() => {});
  waitForMotion();
  setInterval(() => { if (document.visibilityState === 'visible') warpStatus(); }, 15000);
  setInterval(() => { if (document.visibilityState === 'visible') checkAutoWarp(); }, 5000);
  setInterval(refreshMissions, MISSIONS_POLL_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshMissions(); });
  refreshMissions();

  window.addEventListener('error', event => { console.error('[Resenha] erro na página:', event.message); });
})();
