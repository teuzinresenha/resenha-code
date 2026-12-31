// Sobre & Atualizações do Resenha Code — folha estilo iOS (Ajustes do iPhone) com a
// versão instalada e o fluxo de atualização de um clique: consulta o último release,
// baixa, confere o SHA-256 e instala por cima (o instalador reabre o app).
// Também injeta a pílula de versão na barra do compositor. Script único, sem dependências.
(function () {
  'use strict';

  var api = window.resenha || null;
  if (!api || document.getElementById('rs-about')) return;

  var state = {
    version: '',
    info: null,          // último resultado de updateCheck
    autoUpdate: true,
    busy: false,         // download/instalação em andamento
    checking: false,
    progress: null,      // último evento de progresso
    error: ''
  };

  var sheet = null;
  var refs = {};
  var opened = false;
  var lastFocus = null;
  var progressUnsub = null;

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var key in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, key)) continue;
        var value = attrs[key];
        if (value === false || value === null || value === undefined) continue;
        if (key === 'className') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key.indexOf('on') === 0 && typeof value === 'function') node.addEventListener(key.slice(2), value);
        else node.setAttribute(key, value === true ? '' : String(value));
      }
    }
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function fmtMb(bytes) {
    if (!bytes && bytes !== 0) return '';
    var mb = Number(bytes) / 1048576;
    if (!isFinite(mb) || mb <= 0) return '';
    return mb >= 100 ? mb.toFixed(0) + ' MB' : mb.toFixed(1) + ' MB';
  }

  function setVersion(version) {
    state.version = version ? String(version) : '';
    var label = state.version ? 'v' + state.version : 'v—';
    if (refs.pill) {
      refs.pill.textContent = label;
      refs.pill.title = 'Sobre e atualizações do Resenha Code' + (state.version ? ' (v' + state.version + ')' : '');
    }
    if (refs.heroVer) refs.heroVer.textContent = state.version || '—';
    if (refs.rowVer) refs.rowVer.textContent = state.version || '—';
  }

  function setPillState(tone) {
    if (!refs.pill) return;
    if (tone) refs.pill.dataset.state = tone;
    else delete refs.pill.dataset.state;
  }

  function setStatus(tone, title, sub) {
    if (!sheet) return;
    refs.statusRow.dataset.tone = tone || 'idle';
    refs.statusTitle.textContent = title || '';
    refs.statusSub.textContent = sub || '';
  }

  function setProgress(percent, indeterminate, visible) {
    if (!sheet) return;
    refs.progress.hidden = !visible;
    if (!visible) return;
    refs.progress.dataset.indeterminate = indeterminate ? 'true' : 'false';
    if (!indeterminate) refs.progressFill.style.width = Math.max(0, Math.min(100, percent || 0)) + '%';
  }

  function showAction(label, disabled) {
    if (!sheet) return;
    if (!label) {
      refs.actionRow.hidden = true;
      return;
    }
    refs.actionRow.hidden = false;
    refs.actionBtn.textContent = label;
    refs.actionBtn.disabled = !!disabled;
  }

  function renderFromInfo() {
    if (!sheet) return;
    var info = state.info;
    if (state.error) {
      setStatus('error', 'Não foi possível verificar agora', state.error);
      setProgress(0, false, false);
      showAction('', false);
      setPillState('');
      if (refs.releaseRow) refs.releaseRow.hidden = true;
      return;
    }
    if (!info) {
      setStatus('busy', 'Verificando atualização…', 'Consultando o último release no GitHub.');
      setProgress(0, true, true);
      showAction('', true);
      return;
    }
    if (info.disabled) {
      setStatus('idle', 'Atualização automática desativada', 'Defina RESENHA_DISABLE_UPDATE=0 para reativar este build.');
      setProgress(0, false, false);
      showAction('', false);
      return;
    }
    if (info.upToDate) {
      var v = info.currentVersion || state.version;
      setStatus('ok', 'Você está na versão mais recente', v ? 'Resenha Code v' + v + ' — nenhuma atualização disponível.' : 'Nenhuma atualização disponível.');
      setProgress(0, false, false);
      showAction('', false);
      setPillState('');
      if (refs.releaseRow) refs.releaseRow.hidden = !info.url;
      return;
    }
    var latest = info.latestVersion || '';
    var size = fmtMb(info.assetSize);
    setStatus('new', 'Atualização disponível', 'Versão ' + latest + ' pronta para baixar e instalar' + (size ? ' (' + size + ').' : '.'));
    setProgress(0, false, false);
    showAction('Baixar e instalar v' + latest, state.busy);
    setPillState('new');
    if (refs.pill && latest) refs.pill.title = 'Atualização v' + latest + ' disponível — abrir Sobre e atualizações';
    if (refs.releaseRow) refs.releaseRow.hidden = !info.url;
  }

  function renderFromProgress(progress) {
    if (!sheet || !progress || !progress.phase) return;
    var phase = progress.phase;
    if (phase === 'download') {
      var total = Number(progress.total) || 0;
      var received = Number(progress.received) || 0;
      var pct = total > 0 ? Math.round(received / total * 100) : 0;
      setStatus('busy', 'Baixando atualização…', pct + '%' + (total ? ' · ' + fmtMb(received) + ' de ' + fmtMb(total) : ''));
      setProgress(pct, false, true);
      showAction('Baixando…', true);
      return;
    }
    if (phase === 'done') {
      setStatus('busy', 'Download concluído', 'SHA-256 conferido. Preparando a instalação…');
      setProgress(100, false, true);
      showAction('Instalando…', true);
      return;
    }
    if (phase === 'installing') {
      setStatus('busy', 'Instalando atualização' + (progress.version ? ' v' + progress.version : '') + '…', 'O Resenha Code vai fechar e reabrir sozinho em instantes.');
      setProgress(0, true, true);
      showAction('Instalando…', true);
      return;
    }
    if (phase === 'auto-found' || phase === 'auto-check') {
      setStatus('busy', 'Atualização em andamento…', progress.latestVersion ? 'Preparando a versão ' + progress.latestVersion + '.' : 'Consultando o GitHub.');
      setProgress(0, true, true);
      return;
    }
    if (phase === 'auto-retry') {
      setStatus('busy', 'Nova tentativa em instantes…', progress.message || 'Falha de rede ao baixar a atualização.');
      setProgress(0, true, true);
      return;
    }
    if (phase === 'auto-error') {
      state.busy = false;
      state.error = progress.message || 'erro desconhecido';
      setStatus('error', 'A atualização falhou', state.error + '. Toque em Verificar atualização agora para tentar de novo.');
      setProgress(0, false, false);
      renderUpdateButton();
      return;
    }
    if (phase === 'auto-none') {
      if (progress.reason !== 'disabled') {
        state.error = '';
        renderFromInfo();
      }
      return;
    }
    if (phase === 'auto-available' || phase === 'auto-waiting') {
      setPillState('new');
      return;
    }
  }

  function renderUpdateButton() {
    if (!state.info || state.info.upToDate || state.info.disabled) { showAction('', false); return; }
    showAction('Baixar e instalar v' + (state.info.latestVersion || ''), state.busy);
  }

  function buildSheet() {
    var wrap = el('div', { id: 'rs-about', hidden: true, role: 'presentation' });
    var dim = el('div', { className: 'rs-about-dim', onclick: close });
    var panel = el('section', { className: 'rs-about-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'rs-about-heading' });

    var head = el('header', { className: 'rs-about-head' });
    var headCopy = el('div');
    headCopy.appendChild(el('p', { className: 'rs-about-eyebrow' }, 'Ajustes'));
    headCopy.appendChild(el('h2', { className: 'rs-about-title', id: 'rs-about-heading' }, 'Resenha Code'));
    var closeBtn = el('button', { type: 'button', className: 'rs-about-close', 'aria-label': 'Fechar', title: 'Fechar', onclick: close });
    closeBtn.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3.2 3.2l9.6 9.6M12.8 3.2L3.2 12.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    head.appendChild(headCopy);
    head.appendChild(closeBtn);
    panel.appendChild(head);

    var scroll = el('div', { className: 'rs-about-scroll' });

    // Herói: ícone, nome, versão
    var hero = el('div', { className: 'rs-about-hero' });
    var icon = el('img', { className: 'rs-about-icon', src: './resenha-icon.png', alt: '' });
    var name = el('div', { className: 'rs-about-name' }, 'Resenha Code');
    var ver = el('div', { className: 'rs-about-ver', text: 'Versão —' });
    var heroVer = el('span', { text: '—' });
    ver.textContent = 'Versão ';
    ver.appendChild(heroVer);
    var build = el('div', { className: 'rs-about-build' }, 'Windows · x64');
    hero.appendChild(icon);
    hero.appendChild(name);
    hero.appendChild(ver);
    hero.appendChild(build);
    scroll.appendChild(hero);

    // Grupo: Atualização de software
    scroll.appendChild(el('p', { className: 'rs-about-group-label' }, 'Atualização de software'));
    var group = el('div', { className: 'rs-about-group' });

    var rowVer = el('div', { className: 'rs-about-row' });
    rowVer.appendChild(el('span', { className: 'rs-about-row-t' }, 'Versão instalada'));
    var rowVerValue = el('span', { className: 'rs-about-row-v', text: '—' });
    rowVer.appendChild(rowVerValue);
    group.appendChild(rowVer);

    var statusRow = el('div', { className: 'rs-about-row rs-about-row-status', 'data-tone': 'busy' });
    var statusCopy = el('div', { className: 'rs-about-status-copy' });
    var statusTitle = el('span', { className: 'rs-about-row-t', text: 'Verificando atualização…' });
    var statusSub = el('span', { className: 'rs-about-row-sub', text: 'Consultando o último release no GitHub.' });
    statusCopy.appendChild(statusTitle);
    statusCopy.appendChild(statusSub);
    statusRow.appendChild(statusCopy);
    statusRow.appendChild(el('span', { className: 'rs-about-dot', 'aria-hidden': 'true' }));
    group.appendChild(statusRow);

    var progress = el('div', { className: 'rs-about-progress', 'data-indeterminate': 'true', hidden: true });
    var progressFill = el('span');
    progress.appendChild(progressFill);
    group.appendChild(progress);

    var actionRow = el('div', { className: 'rs-about-row rs-about-row-action', hidden: true });
    var actionBtn = el('button', { type: 'button', className: 'rs-about-btn rs-about-btn-primary', text: 'Baixar e instalar' });
    actionBtn.addEventListener('click', startUpdate);
    actionRow.appendChild(actionBtn);
    group.appendChild(actionRow);

    scroll.appendChild(group);

    // Grupo: Automático
    scroll.appendChild(el('p', { className: 'rs-about-group-label' }, 'Atualizações automáticas'));
    var autoGroup = el('div', { className: 'rs-about-group' });
    var autoRow = el('label', { className: 'rs-about-row rs-about-row-switch' });
    autoRow.appendChild(el('span', { className: 'rs-about-row-t' }, 'Baixar em segundo plano'));
    var autoInput = el('input', { type: 'checkbox', className: 'rs-about-switch', 'aria-label': 'Baixar atualizações em segundo plano' });
    autoInput.addEventListener('change', onAutoChange);
    var autoTrack = el('span', { className: 'rs-about-switch-track', 'aria-hidden': 'true' });
    autoTrack.appendChild(el('span', { className: 'rs-about-switch-thumb' }));
    autoRow.appendChild(autoInput);
    autoRow.appendChild(autoTrack);
    autoGroup.appendChild(autoRow);
    scroll.appendChild(autoGroup);

    // Grupo: Ações
    var actionsGroup = el('div', { className: 'rs-about-group', style: 'margin-top:14px' });
    var checkRow = el('button', { type: 'button', className: 'rs-about-row rs-about-row-link' });
    var checkLabel = el('span', { className: 'rs-about-row-t', text: 'Verificar atualização agora' });
    checkRow.appendChild(checkLabel);
    checkRow.appendChild(el('span', { className: 'rs-about-chevron', 'aria-hidden': 'true' }, '›'));
    checkRow.addEventListener('click', function () { checkForUpdates(false); });
    actionsGroup.appendChild(checkRow);

    var releaseRow = el('button', { type: 'button', className: 'rs-about-row rs-about-row-link', hidden: true });
    releaseRow.appendChild(el('span', { className: 'rs-about-row-t' }, 'Notas da versão no GitHub'));
    releaseRow.appendChild(el('span', { className: 'rs-about-chevron', 'aria-hidden': 'true' }, '›'));
    releaseRow.addEventListener('click', function () {
      if (state.info && state.info.url && typeof api.openExternal === 'function') api.openExternal(state.info.url);
    });
    actionsGroup.appendChild(releaseRow);
    scroll.appendChild(actionsGroup);

    scroll.appendChild(el('p', { className: 'rs-about-foot' },
      'O instalador é baixado do GitHub, conferido pelo SHA-256 publicado e instalado por cima. Chats, configurações e perfil ficam fora da pasta do programa e não são tocados.'));

    panel.appendChild(scroll);
    wrap.appendChild(dim);
    wrap.appendChild(panel);
    document.body.appendChild(wrap);

    sheet = wrap;
    refs = {
      panel: panel, closeBtn: closeBtn, heroVer: heroVer, rowVer: rowVerValue,
      statusRow: statusRow, statusTitle: statusTitle, statusSub: statusSub,
      progress: progress, progressFill: progressFill, actionRow: actionRow, actionBtn: actionBtn,
      autoInput: autoInput, checkRow: checkRow, checkLabel: checkLabel, releaseRow: releaseRow
    };
    wrap.addEventListener('keydown', onKeyDown, true);
    return wrap;
  }

  function onKeyDown(event) {
    if (!opened) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key !== 'Tab') return;
    var focusables = [refs.closeBtn, refs.actionBtn, refs.autoInput, refs.checkRow, refs.releaseRow].filter(function (node) {
      return node && !node.disabled && !node.hidden && node.offsetParent !== null;
    });
    if (!focusables.length) return;
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  function open() {
    if (!sheet) buildSheet();
    if (opened) return;
    opened = true;
    lastFocus = document.activeElement;
    state.error = '';
    sheet.hidden = false;
    renderFromInfo();
    applyAuto(state.autoUpdate);
    requestAnimationFrame(function () { if (opened) sheet.setAttribute('data-open', 'true'); });
    setTimeout(function () { try { refs.closeBtn.focus(); } catch (e) {} }, 60);
    checkForUpdates(true);
  }

  function close() {
    if (!opened || !sheet) return;
    opened = false;
    sheet.removeAttribute('data-open');
    setTimeout(function () { if (!opened && sheet) sheet.hidden = true; }, 300);
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus(); } catch (e) {}
    }
  }

  function applyAuto(enabled) {
    state.autoUpdate = enabled !== false;
    if (refs.autoInput) refs.autoInput.checked = state.autoUpdate;
  }

  async function onAutoChange() {
    var next = !!refs.autoInput.checked;
    refs.autoInput.disabled = true;
    try {
      if (typeof api.save !== 'function') throw new Error('Preferência indisponível neste build.');
      await api.save({ autoUpdate: next });
      state.autoUpdate = next;
    } catch (error) {
      refs.autoInput.checked = state.autoUpdate;
      state.error = error && error.message ? error.message : String(error);
      setStatus('error', 'Não foi possível salvar a preferência', state.error);
    } finally {
      refs.autoInput.disabled = false;
    }
  }

  async function loadAutoPreference() {
    try {
      if (typeof api.get !== 'function') return;
      var settings = await api.get();
      applyAuto(!settings || settings.autoUpdate !== false);
    } catch (e) {}
  }

  async function checkForUpdates(silent) {
    if (state.checking || state.busy) return;
    state.checking = true;
    state.error = '';
    if (sheet && refs.checkRow) {
      refs.checkRow.disabled = true;
      refs.checkLabel.textContent = 'Verificando…';
    }
    if (sheet && !silent) {
      setStatus('busy', 'Verificando atualização…', 'Consultando o último release no GitHub.');
      setProgress(0, true, true);
      showAction('', true);
    }
    try {
      if (typeof api.updateCheck !== 'function') throw new Error('Atualização indisponível neste build.');
      var info = await api.updateCheck();
      state.info = info || null;
      if (info && info.currentVersion) setVersion(info.currentVersion);
      renderFromInfo();
    } catch (error) {
      state.info = null;
      state.error = error && error.message ? error.message : String(error);
      if (sheet) renderFromInfo();
    } finally {
      state.checking = false;
      if (refs.checkRow) {
        refs.checkRow.disabled = false;
        refs.checkLabel.textContent = 'Verificar atualização agora';
      }
    }
  }

  async function startUpdate() {
    if (state.busy) return;
    if (state.info && state.info.upToDate) { renderFromInfo(); return; }
    if (typeof api.updateAutoInstall !== 'function') {
      state.error = 'Atualização indisponível neste build.';
      renderFromInfo();
      return;
    }
    state.busy = true;
    state.error = '';
    renderUpdateButton();
    setStatus('busy', 'Preparando atualização…', 'Consultando o último release no GitHub.');
    setProgress(0, true, true);
    try {
      var result = await api.updateAutoInstall();
      if (result && result.installing) {
        var v = result.version ? ' v' + result.version : '';
        setStatus('busy', 'Instalando atualização' + v + '…', 'O Resenha Code vai fechar e reabrir sozinho em instantes.');
        setProgress(0, true, true);
        showAction('Instalando…', true);
      } else {
        state.busy = false;
        renderUpdateButton();
      }
    } catch (error) {
      state.busy = false;
      state.error = error && error.message ? error.message : String(error);
      setStatus('error', 'A atualização falhou', state.error);
      setProgress(0, false, false);
      renderUpdateButton();
    }
  }

  function onProgress(progress) {
    state.progress = progress || null;
    if (!progress) return;
    if (progress.latestVersion) {
      setPillState(progress.phase === 'auto-error' ? '' : 'new');
    }
    if (sheet && opened) renderFromProgress(progress);
    if (progress.phase === 'installing') {
      state.busy = true;
    } else if (progress.phase === 'auto-error') {
      state.busy = false;
    }
  }

  // ---------------------------------------------------------------- pílula na barra
  function ensurePill() {
    var group = document.querySelector('.resenha-tools [data-group="acoes"]');
    if (!group) return;
    var pill = group.querySelector('.resenha-version-pill');
    if (!pill) {
      pill = el('button', { type: 'button', className: 'resenha-version-pill', text: state.version ? 'v' + state.version : 'v—' });
      pill.addEventListener('click', function (event) { event.stopPropagation(); open(); });
      group.insertBefore(pill, group.firstChild);
    }
    if (refs.pill !== pill) {
      refs.pill = pill;
      setVersion(state.version);
      if (state.info && state.info.latestVersion && !state.info.upToDate) setPillState('new');
    }
  }

  function boot() {
    if (!progressUnsub && typeof api.onUpdateProgress === 'function') {
      progressUnsub = api.onUpdateProgress(onProgress);
    }
    if (typeof api.appVersion === 'function') {
      api.appVersion().then(setVersion).catch(function () {});
    }
    loadAutoPreference();
    if (typeof api.updateStatus === 'function') {
      api.updateStatus().then(function (status) {
        if (status && status.auto) onProgress(status.auto);
      }).catch(function () {});
    }
    ensurePill();

    var scheduled = false;
    var observer = new MutationObserver(function () {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(function () {
        scheduled = false;
        ensurePill();
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  window.ResenhaAbout = { open: open, close: close, check: function () { return checkForUpdates(false); } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
