// Resenha Motion — camada de animação e presença do Resenha Code.
// Porta o que presta da camada visual do Infinity para o overlay do Resenha:
// campo de estrelas ambiente, halo de matriz sob o composer, aura/wordmark do
// hero e o motor de sons de interface (cues com debounce e volume por tipo).
// Desliga tudo com html[data-am="off"] ou prefers-reduced-motion.
(() => {
  if (window.ResenhaMotion) return;

  const root = document.documentElement;
  const LS_FX = 'resenha.fx';
  const LS_SND = 'resenha.uiSounds';

  const readFlag = (key, fallback) => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v !== 'off';
    } catch { return fallback; }
  };
  const writeFlag = (key, on) => {
    try { localStorage.setItem(key, on ? 'on' : 'off'); } catch {}
  };

  let fxOn = readFlag(LS_FX, true);
  let sndOn = readFlag(LS_SND, true);
  // data-am="force" (preview) ignora o prefers-reduced-motion do sistema.
  const reduced = () => root.dataset.am !== 'force' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function applyFxFlag() {
    if (fxOn) { if (root.dataset.am !== 'force') root.removeAttribute('data-am'); }
    else root.setAttribute('data-am', 'off');
  }

  // ---------------------------------------------------------------- utilidades

  // Hash determinístico 2D. Mesma função do renderizador original: estável por
  // célula, serve para descarte pseudoaleatório sem guardar estado por ponto.
  function hash2(x, y) {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) ^ 1540483477;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  // ------------------------------------------------------------- campo estrelas

  function createStarfield() {
    const canvas = document.createElement('canvas');
    canvas.id = 'am-starfield';
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    let w = 0, h = 0, dpr = 1;
    let stars = [];
    let raf = 0;
    let last = 0;
    let running = false;

    function seed() {
      const count = Math.max(48, Math.min(220, Math.round((w * h) / 14000)));
      stars = new Array(count);
      for (let i = 0; i < count; i++) {
        const r = hash2(i + 17, 91);
        stars[i] = {
          x: hash2(i, 3) * w,
          y: hash2(i, 13) * h,
          size: 0.7 + hash2(i, 29) * 1.1,
          alpha: 0.14 + r * 0.66,
          speed: 0.0004 + hash2(i, 41) * 0.0016,
          phase: hash2(i, 53) * 6.28318,
          drift: (hash2(i, 67) - 0.5) * 0.006
        };
      }
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const nextW = Math.max(1, Math.round(rect.width));
      const nextH = Math.max(1, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      if (nextW === w && nextH === h && canvas.width === Math.round(w * dpr)) return;
      w = nextW; h = nextH;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
      if (!running) render(0);
    }

    function render(t) {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const tw = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
        ctx.globalAlpha = s.alpha * tw;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(s.x, s.y, s.size, s.size);
      }
      ctx.globalAlpha = 1;
    }

    function step(t) {
      if (!running) return;
      raf = requestAnimationFrame(step);
      if (t - last < 33) return;
      const dt = Math.min(64, t - last);
      last = t;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        s.y += s.drift * dt;
        if (s.y < 0) s.y += h;
        else if (s.y > h) s.y -= h;
      }
      render(t);
    }

    function start() {
      if (running || reduced() || !fxOn) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(step);
    }
    function stop() {
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    }
    function sync() {
      if (!fxOn) { stop(); return; }
      resize();
      render(0);
      if (document.hidden || reduced()) { stop(); return; }
      start();
    }

    resize();
    render(0);
    const ro = new ResizeObserver(sync);
    ro.observe(canvas);
    document.addEventListener('visibilitychange', sync, { passive: true });
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', sync);
    sync();

    return {
      element: canvas,
      sync,
      destroy() { stop(); ro.disconnect(); document.removeEventListener('visibilitychange', sync); canvas.remove(); }
    };
  }

  // -------------------------------------------------- halo de matriz (composer)
  // Mesma grade de quadrados do efeito original: células de 5.5 px, quadrados de
  // 2 px, máscara em gradiente horizontal, queda por hash e duas ondas senoidais.
  // A diferença é o envelope vertical: brilha onde encosta no composer e apaga
  // até o fim da faixa.

  function createHalo() {
    const canvas = document.createElement('canvas');
    canvas.id = 'am-halo';
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const CELL = 5.5;
    const SQUARE = 2;
    const MAX_ALPHA = 0.40;
    const PAD = 84;
    const DEPTH = 172;

    let w = 0, h = 0, dpr = 1;
    let raf = 0, last = 0, running = false, phase = 0;
    let composer = null;
    let rect = null;

    function bind() {
      composer = document.querySelector('form[data-component="composer"]');
      return !!composer;
    }

    function locate() {
      if (!composer || !composer.isConnected) { if (!bind()) return false; }
      const r = composer.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      const left = Math.round(r.left - PAD);
      const top = Math.round(r.bottom - 10);
      const width = Math.round(r.width + PAD * 2);
      const height = DEPTH;
      const styleKey = left + ',' + top + ',' + width;
      if (rect?.key !== styleKey) {
        rect = { key: styleKey, left, top, width, height };
        canvas.style.left = left + 'px';
        canvas.style.top = top + 'px';
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
        w = width; h = height;
        dpr = Math.min(window.devicePixelRatio || 1, 1.25);
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      return true;
    }

    function draw() {
      if (!rect) return;
      ctx.clearRect(0, 0, w, h);
      const colors = typeof window.ResenhaMotion?.accent === 'function' ? window.ResenhaMotion.accent() : '255, 255, 255';
      ctx.fillStyle = 'rgba(' + colors + ', 1)';

      const rows = Math.floor(h / CELL) + 1;
      const cols = Math.ceil(w / CELL) + 1;
      const yOffset = ((phase * 10.5) % CELL + CELL) % CELL;

      for (let row = 0; row < rows; row++) {
        const y = row * CELL + yOffset;
        if (y < 0 || y > h) continue;
        // Envelope vertical: 1 no topo (encostado no composer), 0 no fim da faixa.
        const vy = Math.max(0, 1 - y / h);
        const vertical = Math.pow(vy, 1.8);

        for (let col = 0; col < cols; col++) {
          const x = col * CELL;
          if (x < 0 || x > w) continue;
          const hsh = hash2(col, row);
          if (hsh < 0.42) continue;

          // Máscara horizontal: apaga nas pontas.
          const hx = Math.min(x / PAD, (w - x) / PAD);
          const horizontal = Math.min(1, Math.max(0, hx));

          const waveA = 0.5 + 0.5 * Math.sin(phase * 2.4 + hsh * 3.4);
          const waveB = 0.5 + 0.5 * Math.sin(col * 0.45 - phase * 2.0 + row * 0.55);
          const drop = (hsh - 0.42) / 0.58;

          const alpha = MAX_ALPHA * (0.72 + waveA * 0.28) * (0.78 + waveB * 0.22) * (0.70 + drop * 0.30) * vertical * horizontal;
          if (alpha < 0.006) continue;

          const size = SQUARE + waveA * 1.2;
          ctx.globalAlpha = alpha;
          ctx.fillRect(x - size / 2, y - size / 2, size, size);
        }
      }
      ctx.globalAlpha = 1;
    }

    function step(t) {
      if (!running) return;
      raf = requestAnimationFrame(step);
      if (t - last < 48) return;
      const dt = last ? Math.min(96, t - last) : 48;
      last = t;
      phase += dt * 0.0012;
      if (locate()) draw();
    }

    function start() {
      if (running || reduced() || !fxOn) return;
      if (!locate()) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(step);
    }
    function stop() {
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    }
    function sync() {
      if (!fxOn) { stop(); ctx.clearRect(0, 0, w, h); return; }
      if (!locate()) return;
      // Desenha um quadro mesmo com a aba escondida: a cena aparece parada.
      draw();
      if (document.hidden || reduced()) { stop(); return; }
      start();
    }

    const observer = new MutationObserver(() => {
      if (!composer || !composer.isConnected) { bind(); locate(); }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', sync, { passive: true });
    window.addEventListener('focus', sync, { passive: true });
    window.addEventListener('pageshow', sync, { passive: true });
    document.addEventListener('visibilitychange', sync, { passive: true });
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', sync);

    return {
      element: canvas,
      sync,
      destroy() { stop(); observer.disconnect(); window.removeEventListener('resize', sync); document.removeEventListener('visibilitychange', sync); canvas.remove(); }
    };
  }

  // ----------------------------------------------------------- motor de sons
  // Cues copiados do app de origem: seis sons nomeados + seis variantes de latido,
  // com o mesmo volume por cue e as mesmas janelas de debounce (hover 310 ms,
  // clique 105 ms, clique contra latido 290 ms).

  const CUES = {
    tap: { src: './sounds/resenha-tap.wav', volume: 0.06 },
    shift: { src: './sounds/resenha-shift.wav', volume: 0.075 },
    open: { src: './sounds/resenha-open.wav', volume: 0.085 },
    hover: { src: './sounds/resenha-hover.wav', volume: 0.034 },
    saved: { src: './sounds/resenha-saved.wav', volume: 0.09 },
    enter: { src: './sounds/resenha-enter.wav', volume: 0.12 }
  };
  const BARKS = [1, 2, 3, 4, 5, 6].map(n => './sounds/resenha-bark-' + n + '.wav');
  const BARK_VOLUME = 0.095;

  const HOVER_SELECTOR = 'button,a[href],summary,[role="button"],[role="switch"],[role="tab"],[role="option"],[role="menuitem"],input[type="checkbox"]';
  const SHIFT_SELECTOR = '[role="tab"],[role="switch"],[role="checkbox"],[role="menuitem"],.resenha-tools button';

  function createSoundEngine() {
    const pool = new Map();
    let lastBark = -1;
    let lastAny = -1;
    let lastHover = -1;
    let lastBarkAt = -Infinity;
    let lastNameAt = -Infinity;
    let customSrc = '';
    let customName = '';

    function audioFor(src, volume, realSrc) {
      const source = realSrc || src;
      let el = pool.get(src);
      // Troca de som personalizado: o elemento tocando o audio antigo e descartado.
      if (el && el.__resenhaSrc !== source) {
        try { el.pause(); } catch {}
        pool.delete(src);
        el = undefined;
      }
      if (!el) {
        el = new Audio(source);
        el.preload = 'auto';
        el.volume = volume;
        el.__resenhaSrc = source;
        pool.set(src, el);
      }
      return el;
    }

    // Audio escolhido pelo operador (data URL vinda do main). Vale para os cliques e
    // avisos (tap, shift, open, saved, enter); hover e latidos continuam os embutidos.
    function setCustom(payload) {
      const raw = payload && typeof payload.src === 'string' ? payload.src : '';
      const next = raw.startsWith('data:audio/') ? raw : '';
      if (next !== customSrc) {
        customSrc = next;
        for (const [key, el] of pool) {
          if (!key.startsWith('custom:')) continue;
          try { el.pause(); } catch {}
          pool.delete(key);
        }
      }
      customName = payload && typeof payload.name === 'string' ? payload.name : '';
      return { custom: !!customSrc, name: customName };
    }

    function playCue(kind) {
      if (!sndOn || document.hidden) return;
      if (!navigator.userActivation?.hasBeenActive) return;
      const now = performance.now();

      if (kind === 'hover') {
        if (now - lastHover < 310 || now - lastAny < 260) return;
        lastHover = now;
      } else if (kind === 'bark') {
        if (now - lastBarkAt < 355) return;
        lastBarkAt = now;
        lastAny = now;
      } else {
        if (now - lastAny < 105 || now - lastBarkAt < 290) return;
        lastAny = now;
      }

      let el;
      if (kind === 'bark') {
        const index = Math.floor(Math.random() * (BARKS.length - Number(lastBark >= 0)));
        lastBark = lastBark >= 0 && index >= lastBark ? index + 1 : index;
        el = audioFor(BARKS[lastBark], BARK_VOLUME);
      } else {
        const cue = CUES[kind];
        if (!cue) return;
        el = customSrc
          ? audioFor('custom:' + cue.src, cue.volume, customSrc)
          : audioFor(cue.src, cue.volume);
      }
      try {
        if (!el.paused) el.currentTime = 0;
        el.play().catch(() => {});
      } catch {}
    }

    function classify(target) {
      if (!(target instanceof Element)) return null;
      const hit = target.closest(HOVER_SELECTOR);
      if (!hit) return null;
      if (hit.matches('button[type="submit"], [data-slot="composer-actions"] button')) return 'enter';
      if (hit.matches(SHIFT_SELECTOR)) return 'shift';
      if (hit.matches('summary,[aria-haspopup],a[href]')) return 'open';
      return 'tap';
    }

    function onClick(event) {
      if (!event.isTrusted) return;
      const kind = classify(event.target);
      if (kind) playCue(kind);
    }

    function onOver(event) {
      if (!event.isTrusted || event.pointerType !== 'mouse') return;
      if (!(event.target instanceof Element)) return;
      const hit = event.target.closest(HOVER_SELECTOR);
      if (!hit || hit.matches(':disabled,[aria-disabled="true"]')) return;
      if (event.relatedTarget instanceof Node && hit.contains(event.relatedTarget)) return;
      playCue('hover');
    }

    document.addEventListener('click', onClick, true);
    document.addEventListener('pointerover', onOver, true);

    return {
      cue: playCue,
      setCustom,
      get customName() { return customName; },
      destroy() {
        document.removeEventListener('click', onClick, true);
        document.removeEventListener('pointerover', onOver, true);
        for (const el of pool.values()) el.pause();
        pool.clear();
      }
    };
  }

  // ------------------------------------------------------ hero: aura + marca
  function mountWordmark() {
    for (const host of document.querySelectorAll('[data-component="new-session-wordmark"]')) {
      const mark = host.querySelector('.resenha-wordmark');
      if (!mark) continue;
      if (!mark.querySelector('.resenha-wordmark-aura')) {
        const aura = document.createElement('span');
        aura.className = 'resenha-wordmark-aura';
        aura.setAttribute('aria-hidden', 'true');
        mark.prepend(aura);
      }
      const glyph = mark.querySelector('.resenha-wordmark-mark');
      if (glyph && !glyph.querySelector('img')) {
        glyph.textContent = '';
        const img = document.createElement('img');
        img.src = './resenha-wordmark.svg';
        img.alt = '';
        img.setAttribute('aria-hidden', 'true');
        glyph.append(img);
      }
    }
  }

  // ------------------------------------------------------------- acentos
  function accent() {
    try {
      const raw = getComputedStyle(root).getPropertyValue('--resenha-accent').trim();
      const hex = /^#([0-9a-f]{6})$/i.exec(raw);
      if (hex) {
        const n = parseInt(hex[1], 16);
        return ((n >> 16) & 255) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255);
      }
    } catch {}
    return '255, 255, 255';
  }

  // ------------------------------------------------------------- montagem
  // O skin Infinity monta o proprio campo ambiente, halo e hero (resenha-infinity.js).
  // Criar os dois motores juntos duplicaria canvas e sobreporia dois wordmarks.
  const infinitySkin = root.dataset.resenhaSkin === 'infinity';
  const starfield = infinitySkin ? null : createStarfield();
  const halo = infinitySkin ? null : createHalo();
  const sounds = createSoundEngine();

  if (starfield) document.body.append(starfield.element);
  if (halo) document.body.append(halo.element);

  applyFxFlag();
  if (!infinitySkin) mountWordmark();

  const observer = new MutationObserver(() => {
    if (!infinitySkin) mountWordmark();
    halo?.sync();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  function toast(message) {
    document.getElementById('resenha-toast')?.remove();
    const el = document.createElement('div');
    el.id = 'resenha-toast';
    el.className = 'resenha-toast';
    el.setAttribute('role', 'status');
    el.textContent = message;
    document.body.append(el);
    setTimeout(() => el.remove(), 2600);
  }

  function setFx(on) {
    fxOn = !!on;
    writeFlag(LS_FX, fxOn);
    applyFxFlag();
    starfield?.sync();
    halo?.sync();
    toast('Efeitos: ' + (fxOn ? 'ligados' : 'desligados'));
    return fxOn;
  }

  function setSounds(on) {
    sndOn = !!on;
    writeFlag(LS_SND, sndOn);
    toast('Sons: ' + (sndOn ? 'ligados' : 'desligados'));
    return sndOn;
  }

  window.addEventListener('keydown', event => {
    if (!event.ctrlKey || !event.altKey || event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === 'x') { event.preventDefault(); setFx(!fxOn); }
    if (key === 's') { event.preventDefault(); setSounds(!sndOn); }
  });

  window.ResenhaMotion = {
    cue: sounds.cue,
    accent,
    toast,
    setFx,
    setSounds,
    setClickSound(payload) { return sounds.setCustom(payload || {}); },
    get clickSound() { return sounds.customName; },
    get fx() { return fxOn; },
    get sounds() { return sndOn; },
    matrix: halo,
    starfield
  };
})();
