// Resenha Code — camada visual do skin Infinity:
// canvas ambiente, halo/onda de cor, hero (icone do EXE + titulo com scramble),
// sidebar, tela de boas-vindas (primeira execucao), Aparência e desempenho
// (8 temas do Infinity, desempenho, conta), splash e persistencia de aparencia.
// Respeita html[data-am="off"], data-motion="reduce", prefers-reduced-motion
// (salvo data-am="force") e data-gb-lite="on"; data-gb-matrix="off" desliga so os canvases.
(() => {
  if (window.ResenhaInfinity) return;

  const root = document.documentElement;
  root.dataset.resenhaSkin = 'infinity';

  const LS_NAME = 'resenha-infinity-name';
  const DEFAULT_NAME = 'Você';
  const LOGO_SRC = './resenha-icon.png';
  const BRAND_SRC = './resenha-wordmark.svg';
  const CHAR_SET = '!@#$%^*_+=-<>/?[]01#X';
  const PHRASES = ['Resenha Code', 'Criar.', 'Perguntar.', 'Construir.', 'Explorar.'];

  // Os 8 temas do Infinity (mesmas paletas do app original).
  const INFINITY_THEMES = [
    { id: 'ink', name: 'Infinity Matrix', tagline: 'Preto puro OLED + Matrix', bgBase: '#000000', bgDeep: '#030304', bgLayer1: '#070709', bgLayer2: '#0d0d10', bgLayer3: '#141418', accent: '#ffffff', accentHover: '#e5e5ea', onAccent: '#000000', text: '#f5f5f7', textMuted: '#8f8f99', border: '#1f1f26', matrixRgb: [255, 255, 255] },
    { id: 'obsidian-violet', name: 'Obsidian Violet', tagline: 'Roxo neon escuro', bgBase: '#05040a', bgDeep: '#080610', bgLayer1: '#0d0a18', bgLayer2: '#141024', bgLayer3: '#1d1733', accent: '#a855f7', accentHover: '#c084fc', onAccent: '#ffffff', text: '#f5f3ff', textMuted: '#9b93b3', border: '#282040', matrixRgb: [168, 85, 247] },
    { id: 'cyber-cyan', name: 'Cyber Cyan', tagline: 'Ciano elétrico OLED', bgBase: '#02070a', bgDeep: '#040b10', bgLayer1: '#071219', bgLayer2: '#0c1b25', bgLayer3: '#122634', accent: '#22d3ee', accentHover: '#67e8f9', onAccent: '#02070a', text: '#ecfeff', textMuted: '#89a8b5', border: '#173242', matrixRgb: [34, 211, 238] },
    { id: 'emerald-matrix', name: 'Emerald Matrix', tagline: 'Verde terminal hacker', bgBase: '#020805', bgDeep: '#040d08', bgLayer1: '#07140d', bgLayer2: '#0c1f15', bgLayer3: '#122c1e', accent: '#34d399', accentHover: '#6ee7b7', onAccent: '#020805', text: '#ecfdf5', textMuted: '#86a897', border: '#183828', matrixRgb: [52, 211, 153] },
    { id: 'amber-gold', name: 'Amber Gold', tagline: 'Dourado quente escuro', bgBase: '#080602', bgDeep: '#0e0a04', bgLayer1: '#141007', bgLayer2: '#1d170c', bgLayer3: '#292112', accent: '#fbbf24', accentHover: '#fcd34d', onAccent: '#080602', text: '#fffbeb', textMuted: '#a89d86', border: '#362b16', matrixRgb: [251, 191, 36] },
    { id: 'crimson-velvet', name: 'Crimson Velvet', tagline: 'Rubi escuro elegante', bgBase: '#090305', bgDeep: '#100508', bgLayer1: '#16080d', bgLayer2: '#210c14', bgLayer3: '#2e121c', accent: '#fb7185', accentHover: '#fda4af', onAccent: '#090305', text: '#fff1f2', textMuted: '#ad8e94', border: '#3b1824', matrixRgb: [251, 113, 133] },
    { id: 'midnight-cobalt', name: 'Midnight Cobalt', tagline: 'Azul profundo studio', bgBase: '#030711', bgDeep: '#060c1a', bgLayer1: '#0a1224', bgLayer2: '#101b33', bgLayer3: '#172645', accent: '#60a5fa', accentHover: '#93c5fd', onAccent: '#030711', text: '#eff6ff', textMuted: '#8c9db8', border: '#1d2e52', matrixRgb: [96, 165, 250] },
    { id: 'graphite-studio', name: 'Graphite Studio', tagline: 'Grafite fosco suave', bgBase: '#0b0c10', bgDeep: '#101218', bgLayer1: '#151821', bgLayer2: '#1d212c', bgLayer3: '#262b38', accent: '#e4e4e7', accentHover: '#ffffff', onAccent: '#0b0c10', text: '#f4f4f5', textMuted: '#989da8', border: '#2c3140', matrixRgb: [228, 228, 231] },
  ];
  const LS_THEME = 'resenha-infinity-theme';
  const LS_SESSION = 'resenha-last-session';
  const THEME_MAP = new Map(INFINITY_THEMES.map(t => [t.id, t]));

  // Aplica o tema salvo antes do primeiro paint para o app nao nascer no tema padrao.
  try {
    const savedTheme = localStorage.getItem(LS_THEME);
    if (savedTheme && THEME_MAP.has(savedTheme)) root.dataset.gbTheme = savedTheme;
  } catch {}

  let appSettings = null;
  let avatarData = { file: '', dataUrl: '' };
  let bannerData = { file: '', dataUrl: '' };
  let welcomeOpen = false;
  let lastSessionId = '';

  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const bridge = () => (window.resenha && typeof window.resenha === 'object' ? window.resenha : null);

  // ze no Infinity: máquina fraca (menos núcleos) reduz densidade e frequência.
  const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4;

  const prefersReduce = () =>
    matchMedia('(prefers-reduced-motion: reduce)').matches && root.dataset.am !== 'force';

  // Equivalente ao D()/I() do Infinity, somando data-am="off" do Resenha.
  function effectsOff() {
    return (
      root.dataset.am === 'off' ||
      root.dataset.motion === 'reduce' ||
      prefersReduce() ||
      root.dataset.gbLite === 'on' ||
      root.dataset.gbMatrix === 'off'
    );
  }

  // xe() do Infinity: cor de acento em RGB, lida de --studio-accent ("255 255 255").
  function accent() {
    try {
      const raw = getComputedStyle(root).getPropertyValue('--studio-accent').trim();
      const parts = raw.split(/[\s,]+/).map(Number);
      if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) return parts.slice(0, 3);
    } catch {}
    return [255, 255, 255];
  }

  // ls(e, t) do Infinity — hash determinístico 2D por célula.
  function cellHash(c, r) {
    let n = (Math.imul(c, 374761393) + Math.imul(r, 668265263)) ^ 1540483477;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  const ATTRS = [
    'data-am', 'data-motion', 'data-gb-lite', 'data-gb-matrix',
    'data-gb-jb', 'data-gb-jb-accent',
  ];
  const observeAttrs = (fn) => {
    const mo = new MutationObserver(fn);
    mo.observe(root, { attributes: true, attributeFilter: ATTRS });
    return mo;
  };

  // ------------------------------------------------------------ canvas ambiente (fs)
  function createAmbient() {
    const ambient = document.createElement('div');
    ambient.className = 'gb-void-ambient';
    ambient.setAttribute('aria-hidden', 'true');
    ambient.innerHTML = '<canvas class="gb-void-canvas"></canvas><div class="gb-void-vignette"></div>';
    const canvas = ambient.querySelector('.gb-void-canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return { destroy() { ambient.remove(); } };

    let raf = 0, width = 0, height = 0, left = 0, top = 0;
    let jbLevel = +(root.getAttribute('data-gb-jb') === 'on');
    let focusLevel = 0, focused = false, impulse = 0;
    let pointerX = -9999, pointerY = -9999;
    let lastFrame = 0, lastDraw = 0, time = 0, inactive = document.hidden;

    const measure = () => {
      const box = canvas.getBoundingClientRect();
      left = box.left;
      top = box.top;
      if (box.width <= 0 || box.height <= 0) {
        if (width || height) canvas.width = canvas.height = 1;
        width = height = 0;
        return;
      }
      if (!(width === box.width && height === box.height && canvas.width > 1 && canvas.height > 1)) {
        width = box.width;
        height = box.height;
        canvas.width = Math.max(1, Math.floor(width));
        canvas.height = Math.max(1, Math.floor(height));
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
    };

    const stop = () => { if (raf) { cancelAnimationFrame(raf); raf = 0; } };
    const disabled = () => document.hidden || inactive || effectsOff();
    const start = () => { if (!raf && !disabled()) { lastFrame = 0; raf = requestAnimationFrame(frame); } };
    const boost = () => { impulse = Math.min(1, impulse + 0.32); };
    const jbBoost = () => { impulse = 1; };

    const onPointer = (e) => { pointerX = e.clientX - left; pointerY = e.clientY - top; };
    const onBlur = () => { inactive = true; stop(); };
    const onFocus = () => { inactive = false; measure(); start(); };
    const onVisibility = () => {
      if (document.hidden) { stop(); canvas.width = canvas.height = 1; }
      else { inactive = !document.hasFocus(); measure(); start(); }
    };

    const frame = (now) => {
      raf = 0;
      if (disabled() || width <= 0 || height <= 0) { lastFrame = now; return; }
      raf = requestAnimationFrame(frame);
      if (now - lastDraw < (lowEnd ? 48 : 33)) return;
      lastDraw = now;

      const dt = lastFrame ? Math.min(0.05, Math.max(0, (now - lastFrame) * 0.001)) : 0.033;
      lastFrame = now;

      const jb = +(root.getAttribute('data-gb-jb') === 'on' && root.getAttribute('data-gb-jb-accent') !== 'preserve');
      const ease = 1 - Math.exp(-8 * dt);
      jbLevel += (jb - jbLevel) * ease;
      focusLevel += (+focused - focusLevel) * (1 - Math.exp(-10 * dt));
      impulse *= 0.06 ** dt;
      time += dt * (1 + jbLevel * 0.35 + impulse * 0.6);

      ctx.clearRect(0, 0, width, height);

      const [ar, ag, ab] = accent();
      const cr = Math.round(ar + (255 - ar) * jbLevel);
      const cg = Math.round(ag + (30 - ag) * jbLevel);
      const cb = Math.round(ab + (52 - ab) * jbLevel);
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;

      const cx = width * 0.5, cy = height * 0.22, rx = width * 0.49, ry = height * 0.78;
      const shift = time * 4.5;
      const rowBase = Math.floor(shift / 9);
      const rowFrac = shift - rowBase * 9;
      const cols = Math.ceil(width / 9) + 1;
      const rows = Math.ceil(height / 9) + 1;

      for (let row = 0; row < rows; row++) {
        const py = row * 9 + 4;
        const ny = (py - cy) / ry;
        const ny2 = ny * ny;
        if (ny2 >= 1.05) continue;
        for (let col = -1; col <= cols; col++) {
          const px = col * 9 + rowFrac;
          const nx = (px - cx) / rx;
          const norm = nx * nx + ny2;
          if (norm >= 1.02) continue;

          const gi = col - rowBase;
          const falloff = Math.max(0, 1 - norm);
          const radial = falloff * falloff;
          const waveA = Math.sin(gi * 0.42 - time * 2 + row * 0.28);
          const waveB = Math.cos(row * 0.55 + time * 1.4 - gi * 0.16);
          const base = 0.5 + 0.5 * (waveA * 0.6 + waveB * 0.4);
          const seed = cellHash(gi, row);
          const pulse = Math.sin(time * (1.7 + seed * 1.1) + seed * 6.28318);
          const pulseSq = pulse > 0 ? pulse * pulse : 0;
          const pulse4 = pulseSq * pulseSq;
          const pulse8 = pulse4 * pulse4;

          let light = 0;
          const dx = px - pointerX, dy = py - pointerY;
          const dist2 = dx * dx + dy * dy;
          if (dist2 < 14400) light = (1 - Math.sqrt(dist2) / 120) * 0.55;

          const alpha = (0.14 + base * 0.25 + pulse8 * 0.48 + focusLevel * 0.24 + impulse * 0.32 + light) * radial;
          if (alpha < 0.025) continue;

          const size = 2 + base * 0.58 + pulse8 * 1.2 + light * 1.15 + impulse * 0.58;
          ctx.globalAlpha = alpha > 0.95 ? 0.95 : alpha;
          ctx.fillRect(px - size * 0.5, py - size * 0.5, size, size);
        }
      }
      ctx.globalAlpha = 1;
    };

    const resize = new ResizeObserver(() => {
      if (document.hidden) return;
      measure();
      if (width && height) start(); else stop();
    });

    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('keydown', boost, { passive: true });
    window.addEventListener('gambiarra:jb-changed', jbBoost);
    window.addEventListener('blur', onBlur, { passive: true });
    window.addEventListener('focus', onFocus, { passive: true });
    document.addEventListener('visibilitychange', onVisibility, { passive: true });
    ambient.addEventListener('focusin', () => { focused = true; }, { passive: true });
    ambient.addEventListener('focusout', () => { focused = false; }, { passive: true });

    const attrObserver = observeAttrs(() => {
      if (effectsOff()) stop();
      else { if (canvas.width <= 1 || canvas.height <= 1) measure(); start(); }
    });

    resize.observe(canvas);
    measure();
    start();

    return {
      element: ambient,
      destroy() {
        stop();
        resize.disconnect();
        attrObserver.disconnect();
        window.removeEventListener('pointermove', onPointer);
        window.removeEventListener('keydown', boost);
        window.removeEventListener('gambiarra:jb-changed', jbBoost);
        window.removeEventListener('blur', onBlur);
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onVisibility);
        ambient.remove();
      },
    };
  }

  // --------------------------------------------------- halo do composer (ps)
  function createHalo() {
    let canvas = null;
    let ctx = null;
    let raf = 0;

    // dimensões lógicas (janela) e estado do frame
    let winW = Math.max(1, window.innerWidth), winH = Math.max(1, window.innerHeight);
    let dotSize = 20;
    let targetX = winW * 0.52, targetY = winH * 0.44;
    let smoothX = targetX, smoothY = targetY;
    let jbLevel = +(root.getAttribute('data-gb-jb') === 'on');
    let lastTime = 0, time = 0;
    let trail = [];
    let inputBoostUntil = 0;
    let clickPoint = null;
    let ringStart = -5000;
    let ringX = targetX, ringY = targetY;
    let ringRadius = Math.hypot(winW, winH);
    let ringStartJb = jbLevel;
    let ringStops;
    let waveAnim = null;
    let bursts = [];
    let stars = [];
    let lastDraw = 0;
    let dialogOpen = false, lastDialogCheck = 0;
    let inactive = document.hidden;

    const makeTrail = () => Array.from({ length: 9 }, () => ({ x: targetX, y: targetY, energy: 0 }));
    trail = makeTrail();

    const wave = document.createElement('canvas');
    wave.width = wave.height = 512;
    wave.className = 'gb-color-wave';
    wave.setAttribute('aria-hidden', 'true');

    const disabled = () =>
      document.hidden || inactive || effectsOff();

    const addBurst = (x, y, maxR = 340, strength = 0.85) => {
      if (disabled()) return;
      if (bursts.length > 6) bursts.shift();
      bursts.push({ x, y, r: 6, maxR, str: strength });
    };

    const onPointerMove = (e) => {
      if (inputBoostUntil && !document.hidden) resume();
      targetX = e.clientX;
      targetY = e.clientY;
      inputBoostUntil = performance.now() + 360;
    };

    const onPointerDown = (e) => {
      if (e.target instanceof Element && e.target.closest('.gb-jb-toggle')) {
        clickPoint = { x: e.clientX, y: e.clientY, time: performance.now() };
      }
      addBurst(e.clientX, e.clientY, 340, 0.85);
    };

    const onInput = () => { inputBoostUntil = performance.now() + 220; };

    // Onda de cor (ripple em tela cheia) + shake do logo: só quando o modo jb muda.
    const onJbChanged = () => {
      if (
        root.dataset.gbJbAccent === 'preserve' ||
        root.dataset.motion === 'reduce' ||
        root.dataset.gbLite === 'on' ||
        root.dataset.am === 'off' ||
        prefersReduce()
      ) return;
      const nearClick = clickPoint && performance.now() - clickPoint.time < 1500 ? clickPoint : undefined;
      clickPoint = undefined;
      const x = nearClick?.x ?? targetX;
      const y = nearClick?.y ?? targetY;
      ringX = x;
      ringY = y;
      ringStartJb = jbLevel;
      ringStart = performance.now();
      const span = x * 1.3;
      const g = wave.getContext('2d');
      if (g) {
        const rgb = root.dataset.gbJb === 'on' ? '255 32 54' : accent().join(' ');
        const grad = g.createRadialGradient(256, 256, 0, 256, 256, 256);
        grad.addColorStop(0.25, `rgb(${rgb} / .04)`);
        grad.addColorStop(0.76, `rgb(${rgb} / .14)`);
        grad.addColorStop(0.86, `rgb(${rgb} / .28)`);
        grad.addColorStop(1, `rgb(${rgb} / 0)`);
        g.clearRect(0, 0, 512, 512);
        g.fillStyle = grad;
        g.fillRect(0, 0, 512, 512);
      }
      wave.style.left = `${x - 256}px`;
      wave.style.top = `${y - 256}px`;
      const scale = span / 256;
      ringStops = undefined;
      waveAnim?.cancel();
      waveAnim = wave.animate(
        [
          { transform: `scale(${0.015 * scale})`, opacity: 0 },
          { opacity: 1, offset: 0.17 },
          { opacity: 0.82, offset: 0.65 },
          { transform: `scale(${scale})`, opacity: 0 },
        ],
        { duration: 980, easing: 'cubic-bezier(.19,.61,.29,1)' }
      );
      addBurst(x, y, span, 1.25);
    };

    const rebuildStars = () => {
      stars = Array.from({ length: 18 }, () => ({
        x: Math.random() * winW,
        y: Math.random() * winH,
        vx: (Math.random() - 0.5) * 11,
        vy: -6 - Math.random() * 11,
        s: 1.2 + Math.random() * 1.1,
        a: 0.05 + Math.random() * 0.11,
        ph: Math.random() * 6.28318,
      }));
    };
    rebuildStars();

    const resize = () => {
      if (!canvas) return;
      winW = Math.max(1, window.innerWidth);
      winH = Math.max(1, window.innerHeight);
      const tight = Math.min(1, Math.sqrt((lowEnd ? 105e4 : 2073600) / (winW * winH)));
      dotSize = Math.max(20, Math.ceil(Math.sqrt((winW * winH) / (lowEnd ? 3e3 : 6e3))));
      const w = Math.max(1, Math.round(winW * tight));
      const h = Math.max(1, Math.round(winH * tight));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      if (!ctx) ctx = canvas.getContext('2d');
      ctx?.setTransform(w / winW, 0, 0, h / winH, 0, 0);
    };

    const stop = () => { if (raf) { cancelAnimationFrame(raf); raf = 0; } };
    const resume = () => { if (!raf && !disabled()) { lastTime = 0; raf = requestAnimationFrame(frame); } };
    const pause = () => { stop(); };
    const onBlur = () => { inactive = true; stop(); };
    const onFocus = () => { inactive = false; if (canvas && (canvas.width <= 1 || canvas.height <= 1)) resize(); resume(); };
    const onVisibility = () => {
      if (document.hidden) { stop(); if (canvas) { canvas.width = 1; canvas.height = 1; } }
      else { inactive = !document.hasFocus(); resize(); resume(); }
    };

    const frame = (now) => {
      raf = 0;
      if (disabled()) { lastTime = now; return; }
      raf = requestAnimationFrame(frame);

      if (now - lastDialogCheck > 250) {
        lastDialogCheck = now;
        dialogOpen = !!document.querySelector('[data-component="dialog-v2"], [role="dialog"]');
      }
      const active = now < inputBoostUntil || bursts.length > 0 || now - ringStart < 1200;
      const interval = dialogOpen || now < inputBoostUntil + 220 ? 80 : active ? (lowEnd ? 32 : 16) : 64;
      if (now - lastDraw < interval) return;
      lastDraw = now;

      const dt = lastTime ? Math.min(0.1, Math.max(0, (now - lastTime) * 0.001)) : 0.016;
      lastTime = now;

      const jb = +(root.getAttribute('data-gb-jb') === 'on' && root.getAttribute('data-gb-jb-accent') !== 'preserve');
      jbLevel += (jb - jbLevel) * (1 - Math.exp(-7 * dt));
      const follow = 1 - Math.exp(-10 * dt);
      const energyTarget = Math.min(1, Math.hypot(targetX - smoothX, targetY - smoothY) / 90);
      const trailFollow = 1 - Math.exp(-30 * dt);

      let minY = winH, maxY = 0, minX = winW, maxX = 0;
      for (let i = trail.length - 1; i >= 0; i--) {
        const pt = trail[i], prev = trail[i - 1];
        pt.x += ((prev?.x ?? smoothX) - pt.x) * trailFollow;
        pt.y += ((prev?.y ?? smoothY) - pt.y) * trailFollow;
        pt.energy += ((prev?.energy ?? energyTarget) - pt.energy) * trailFollow;
        minY = Math.min(minY, pt.y - 68);
        maxY = Math.max(maxY, pt.y + 68);
        minX = Math.min(minX, pt.x - 68);
        maxX = Math.max(maxX, pt.x + 68);
      }
      smoothX += (targetX - smoothX) * follow;
      smoothY += (targetY - smoothY) * follow;

      const ringProgress = Math.min(1, Math.max(0, (now - ringStart) / 1050));
      const ringNow = ringRadius * (1 - (1 - ringProgress) ** 2);
      const timeSpeed = 1 + jbLevel * 0.35 + (1 - ringProgress) * 3;
      time += dt * timeSpeed;

      const g = ctx ?? canvas?.getContext('2d');
      if (!g) return;
      g.clearRect(0, 0, winW, winH);

      const decay = 0.11 ** dt;
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.r += (430 + jbLevel * 130) * dt;
        b.str *= decay;
        if (b.r > b.maxR || b.str < 0.02) bursts.splice(i, 1);
      }

      const [ar, ag, ab] = accent();
      const cr = Math.round(ar + (255 - ar) * jbLevel);
      const cg = Math.round(ag + (30 - ag) * jbLevel);
      const cb = Math.round(ab + (52 - ab) * jbLevel);

      g.globalAlpha = 1;
      const glow = g.createRadialGradient(smoothX, smoothY, 0, smoothX, smoothY, 230);
      glow.addColorStop(0, `rgba(${cr},${cg},${cb},${(0.022 + jbLevel * 0.026).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = glow;
      g.fillRect(smoothX - 230, smoothY - 230, 460, 460);

      const offX = time * 5.8, offY = time * 4;
      const cell = dotSize;
      const baseCol = Math.floor(offX / cell), baseRow = Math.floor(offY / cell);
      const fracX = offX - baseCol * cell, fracY = offY - baseRow * cell;
      const endCol = Math.ceil(winW / cell) + 1, endRow = Math.ceil(winH / cell) + 1;
      const hasBursts = bursts.length > 0;
      const trailWindow = now < inputBoostUntil + 450;

      let stops;
      if (ringProgress < 1) {
        ringStops ??= Array.from({ length: 33 }, (_, i) => {
          const mix = ringStartJb + (jb - ringStartJb) * (i / 32);
          return `rgb(${Math.round(ar + (255 - ar) * mix)},${Math.round(ag + (30 - ag) * mix)},${Math.round(ab + (52 - ab) * mix)})`;
        });
        stops = ringStops;
      }
      let lastStop = -1;
      g.fillStyle = `rgb(${cr},${cg},${cb})`;

      for (let row = -1; row <= endRow; row++) {
        const py = row * cell + fracY;
        if (py < -6 || py > winH + 6) continue;
        const ri = row - baseRow;
        const rowWave = Math.cos(ri * 0.28 + time * 0.95) * 1.3;
        const dy = py - smoothY;
        const dy2 = dy * dy;

        for (let col = -1; col <= endCol; col++) {
          const px = col * cell + fracX;
          if (px < -6 || px > winW + 6) continue;

          const ci = col - baseCol;
          const base = 0.5 + 0.5 * Math.sin(ci * 0.35 - time * 1.35 + rowWave);
          const seed = cellHash(ci, ri);
          const pulse = Math.sin(time * (1.2 + seed * 1.3) + seed * 6.28318);
          const pulseSq = pulse > 0 ? pulse * pulse : 0;
          const pulse4 = pulseSq * pulseSq;
          const pulse16 = pulse4 * pulse4 * pulse4 * pulseSq;

          let halo = 0;
          const dx = px - smoothX;
          const dist2 = dx * dx + dy2;
          if (dist2 < 40000) {
            const v = 1 - Math.sqrt(dist2) / 200;
            halo = v * v * 0.16;
          }

          let trailEnergy = 0;
          if (trailWindow && py >= minY && py <= maxY && px >= minX && px <= maxX) {
            for (let i = 0; i < trail.length; i += 2) {
              const pt = trail[i];
              const oy = py - pt.y;
              if (Math.abs(oy) > 68) continue;
              const ox = px - pt.x;
              const reach = 1 - (ox * ox + oy * oy) / 4624;
              if (reach > 0) trailEnergy = Math.max(trailEnergy, pt.energy * reach * reach * (1 - i / 11));
            }
          }

          let burstEnergy = 0;
          if (hasBursts) {
            for (let i = 0; i < bursts.length; i++) {
              const b = bursts[i];
              const gap = Math.abs(Math.sqrt((px - b.x) ** 2 + (py - b.y) ** 2) - b.r);
              if (gap < 44) burstEnergy += (1 - gap / 44) * b.str * 0.34;
            }
          }

          let ring = 0;
          if (stops) {
            const dist = Math.sqrt((px - ringX) ** 2 + (py - ringY) ** 2);
            const mix = Math.max(0, Math.min(1, (ringNow - dist) / 110 + 0.5));
            ring = Math.max(0, 1 - Math.abs(dist - ringNow) / 115) * (1 - ringProgress);
            const stopIndex = Math.round(mix * 32);
            if (stopIndex !== lastStop) {
              g.fillStyle = stops[stopIndex];
              lastStop = stopIndex;
            }
          }

          const alpha =
            0.014 +
            base * (0.022 + jbLevel * 0.015) +
            pulse16 * (0.12 + jbLevel * 0.07) +
            halo +
            burstEnergy +
            ring * 0.7 +
            trailEnergy * 0.52;
          if (alpha < 0.016) continue;

          const size = 1.5 + base * 0.35 + pulse16 * 0.75 + halo * 5 + burstEnergy * 4 + ring * 5 + trailEnergy * 3;
          const half = size * 0.5;
          g.globalAlpha = Math.min(0.85, alpha);
          const push = halo * 0.88;
          g.fillRect(
            px - half + dx * push,
            py - half + dy * push - burstEnergy * 15 - ring * 9 - trailEnergy * 8,
            size,
            size
          );
        }
      }

      const starSpeed = 1 + jbLevel * 0.6;
      for (let i = 0; i < stars.length; i++) {
        const st = stars[i];
        st.x += (st.vx * starSpeed + Math.sin(time * 1.2 + st.ph) * 5) * dt;
        st.y += st.vy * starSpeed * dt;
        if (st.y < -8) { st.y = winH + 8; st.x = Math.random() * winW; }
        if (st.x < -8) st.x = winW + 8;
        if (st.x > winW + 8) st.x = -8;
        const a = st.a * (0.65 + 0.35 * Math.sin(time * 2 + st.ph)) * (1 + jbLevel * 0.45);
        g.globalAlpha = a > 0.28 ? 0.28 : a;
        g.fillRect(st.x, st.y, st.s, st.s);
      }
      g.globalAlpha = 1;
    };

    const onResize = () => resize();

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('gambiarra:jb-changed', onJbChanged);
    window.addEventListener('input', onInput, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onBlur, { passive: true });
    window.addEventListener('focus', onFocus, { passive: true });
    document.addEventListener('visibilitychange', onVisibility, { passive: true });

    const attrObserver = observeAttrs(() => {
      if (effectsOff()) stop();
      else { if (canvas && (canvas.width <= 1 || canvas.height <= 1)) resize(); resume(); }
    });

    return {
      attach(el) {
        if (canvas === el) { resume(); return; }
        canvas = el;
        ctx = canvas.getContext('2d');
        ringStops = undefined;
        resize();
        resume();
      },
      detach(el) {
        if (el && canvas !== el) return;
        stop();
        canvas = null;
        ctx = null;
      },
      element() { return wave; },
      destroy() {
        stop();
        attrObserver.disconnect();
        waveAnim?.cancel();
        wave.remove();
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('gambiarra:jb-changed', onJbChanged);
        window.removeEventListener('input', onInput);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('blur', onBlur);
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onVisibility);
      },
    };
  }

  // ------------------------------------------------------------------ hero
  function createHero(stage, host) {
    const wrap = stage.querySelector('.gb-hero-logo-wrap');
    const slice = stage.querySelector('.gb-hero-logo-slice');
    const img = stage.querySelector('.gb-hero-logo-img');
    const row = stage.querySelector('.gb-glitch-title-row');
    const title = stage.querySelector('.gb-glitch-title');
    if (!wrap || !slice || !img || !row || !title) return null;

    slice.src = LOGO_SRC;
    img.src = LOGO_SRC;

    let index = 0;
    let timer = 0;
    let glitchTimer = 0;

    const finish = (text) => {
      if (timer) { clearInterval(timer); timer = 0; }
      title.textContent = text;
      title.removeAttribute('data-scrambling');
    };

    // us() do Infinity: revela o título caractere a caractere com chars do cs.
    const scramble = (text) => {
      if (timer) { clearInterval(timer); timer = 0; }
      if (root.dataset.motion === 'reduce' || root.dataset.gbLite === 'on') {
        finish(text);
        return;
      }
      title.setAttribute('data-scrambling', 'true');
      const chars = Array.from(text);
      let tick = 0;
      const total = Math.max(10, chars.length + 5);
      timer = setInterval(() => {
        tick += 1;
        const revealed = Math.floor((tick / total) * chars.length);
        const out = chars
          .map((ch, i) => (ch === ' ' ? ' ' : i < revealed ? ch : CHAR_SET[Math.floor(Math.random() * 21)]))
          .join('');
        title.textContent = out;
        if (tick >= total) finish(text);
      }, 26);
    };

    const glitch = (ms = 320) => {
      wrap.setAttribute('data-glitching', 'true');
      clearTimeout(glitchTimer);
      glitchTimer = setTimeout(() => wrap.removeAttribute('data-glitching'), ms);
    };

    const syncJb = () => {
      if (root.getAttribute('data-gb-jb') === 'on') row.setAttribute('data-jb', 'on');
      else row.removeAttribute('data-jb');
      if (root.getAttribute('data-gb-jb') === 'on') wrap.setAttribute('data-jb', 'on');
      else wrap.removeAttribute('data-jb');
    };

    row.addEventListener('click', () => {
      index = (index + 1) % PHRASES.length;
      scramble(PHRASES[index]);
    });
    wrap.addEventListener('click', () => {
      glitch(320);
      scramble(PHRASES[index]);
    });
    wrap.addEventListener('mouseenter', () => glitch(260));

    const attrObserver = observeAttrs(() => {
      if (root.dataset.motion === 'reduce' || root.dataset.gbLite === 'on' || root.dataset.am === 'off') {
        finish(PHRASES[index]);
      }
      syncJb();
    });
    window.addEventListener('gambiarra:jb-changed', syncJb);

    syncJb();
    scramble(PHRASES[0]);

    return {
      host,
      stage,
      destroy() {
        clearTimeout(glitchTimer);
        if (timer) clearInterval(timer);
        attrObserver.disconnect();
        window.removeEventListener('gambiarra:jb-changed', syncJb);
      },
    };
  }

  // --------------------------------------------------------------- sidebar
  function readName() {
    if (appSettings && typeof appSettings.userName === 'string' && appSettings.userName.trim()) {
      return appSettings.userName.trim().slice(0, 28);
    }
    try {
      const stored = localStorage.getItem(LS_NAME);
      if (stored && stored.trim()) return stored.trim().slice(0, 28);
    } catch {}
    return DEFAULT_NAME;
  }

  function avatarSrc(name) {
    return avatarData.dataUrl || pixelAvatar(name || readName());
  }

  function bannerSrc() {
    return bannerData.dataUrl || '';
  }

  // Carrega avatar e banner salvos no perfil (o main devolve data URL; file:// e bloqueado aqui).
  async function loadProfileMedia() {
    const api = bridge();
    if (!api) return;
    try {
      if (typeof api.avatarGet === 'function') {
        const value = await api.avatarGet();
        if (value && value.dataUrl) avatarData = { file: value.file || '', dataUrl: value.dataUrl };
      }
    } catch {}
    try {
      if (typeof api.bannerGet === 'function') {
        const value = await api.bannerGet();
        if (value && value.dataUrl) bannerData = { file: value.file || '', dataUrl: value.dataUrl };
      }
    } catch {}
    refreshGreeting();
    syncBanner();
    syncPerformanceUI();
  }

  // Guarda o id da ultima conversa aberta: a tela de Configuracoes troca a rota e a
  // exportacao em TXT usa esse id (o main confere e cai para a conversa mais recente).
  function rememberSession() {
    const href = String(location.pathname || '') + ' ' + String(location.hash || '');
    const match = href.match(/\/session\/([A-Za-z0-9_-]{6,80})/);
    if (!match) return;
    if (match[1] === lastSessionId) return;
    lastSessionId = match[1];
    try { localStorage.setItem(LS_SESSION, lastSessionId); } catch {}
  }

  function currentSessionId() {
    rememberSession();
    if (lastSessionId) return lastSessionId;
    try { return localStorage.getItem(LS_SESSION) || ''; } catch { return ''; }
  }

  // Avatar pixelado determinístico (mesma linguagem do avatar do Infinity).
  function pixelAvatar(seed) {
    const size = 12;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    if (!g) return '';
    g.fillStyle = '#0d0d10';
    g.fillRect(0, 0, size, size);
    let h = 2166136261;
    for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) / 4294967296; };
    const half = size / 2;
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < half; x++) {
        const roll = rnd();
        if (roll < 0.46) continue;
        g.fillStyle = roll > 0.8 ? '#f5f5f7' : roll > 0.62 ? '#c9c9d3' : '#8f8f9c';
        g.fillRect(x, y, 1, 1);
        g.fillRect(size - 1 - x, y, 1, 1);
      }
    }
    // olhos escuros fixos para ler como rosto
    g.fillStyle = '#0d0d10';
    g.fillRect(3, 4, 1, 2);
    g.fillRect(size - 4, 4, 1, 2);
    return c.toDataURL('image/png');
  }

  function formatLastLogin() {
    try {
      return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
    } catch {
      return new Date().toLocaleDateString('pt-BR');
    }
  }

  function buildBrandRow() {
    const row = document.createElement('div');
    row.className = 'gb-v6-sb-brand-row';
    row.innerHTML = [
      '<button type="button" class="gb-v6-sb-brand" aria-label="Resenha Code">',
      '<span class="gb-v6-sb-logo-box"><img class="gb-v6-sb-logo-img" alt="" src="' + LOGO_SRC + '"></span>',
      '<span class="gb-v6-sb-brand-copy"><span class="gb-v6-sb-brand-name">Resenha Code</span></span>',
      '</button>',
      '<button type="button" class="gb-v6-sb-collapse-btn" aria-label="Recolher barra lateral" title="Recolher barra lateral">',
      '<svg viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M8.75 3.5 5.25 7l3.5 3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      '</button>',
    ].join('');
    row.querySelector('.gb-v6-sb-collapse-btn')?.addEventListener('click', toggleSidebar);
    return row;
  }

  function buildBanner() {
    const box = document.createElement('div');
    box.className = 'gb-v6-sb-banner';
    box.hidden = true;
    box.innerHTML = '<img alt="Banner do perfil">';
    return box;
  }

  // Sem nome salvo, "Boas-vindas, Você" soa como erro de tradução; o cartão vira a
  // saudação do próprio app. Com nome definido, mantém a saudação pessoal.
  function greetingCopy(name) {
    if (name === DEFAULT_NAME) return { kicker: 'Boas-vindas ao', name: 'Resenha Code', fallback: true };
    return { kicker: 'Boas-vindas,', name, fallback: false };
  }

  function buildGreeting(name) {
    const copy = greetingCopy(name);
    const card = document.createElement('div');
    card.className = 'gb-v6-sb-greeting' + (copy.fallback ? ' is-default' : '');
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.innerHTML = [
      '<div class="gb-v6-sb-greeting-top">',
      '<span class="gb-v6-sb-avatar-wrap"><img class="gb-v6-sb-avatar" alt=""><span class="gb-v6-sb-avatar-dot"></span></span>',
      '<span class="gb-v6-sb-welcome-text">',
      '<span class="gb-v6-sb-welcome-kicker"></span>',
      '<span class="gb-v6-sb-welcome-name"></span>',
      '</span>',
      '<span class="gb-v6-sb-badge" aria-hidden="true">V2</span>',
      '</div>',
      '<div class="gb-v6-sb-last-login"><span></span><span class="gb-v6-sb-pixel-mark" aria-hidden="true"></span></div>',
    ].join('');
    const avatar = card.querySelector('.gb-v6-sb-avatar');
    if (avatar) avatar.src = avatarSrc(name);
    card.querySelector('.gb-v6-sb-welcome-kicker').textContent = copy.kicker;
    card.querySelector('.gb-v6-sb-welcome-name').textContent = copy.name;
    card.querySelector('.gb-v6-sb-last-login span').textContent = 'Último acesso · ' + formatLastLogin();
    return card;
  }

  // ---------------------------------------------------------- configurações
  function syncSettingsFooter() {
    const theme = THEME_MAP.get(root.dataset.gbTheme || 'ink') || INFINITY_THEMES[0];
    for (const nav of document.querySelectorAll('.settings-screen .settings-sidebar .settings-nav')) {
      let foot = nav.querySelector('.gb-inf-settings-footer');
      if (!foot) {
        foot = document.createElement('div');
        foot.className = 'gb-inf-settings-footer';
        foot.innerHTML = '<span>Resenha Code</span><span data-gb-skin-label></span>';
        nav.append(foot);
      }
      const label = foot.querySelector('[data-gb-skin-label]');
      if (label) { const next = 'Tema · ' + theme.name; if (label.textContent !== next) label.textContent = next; }
    }
  }

  function syncBanner() {
    const src = bannerSrc();
    for (const box of document.querySelectorAll('.gb-v6-sb-banner')) {
      const img = box.querySelector('img');
      box.hidden = !src;
      if (!img) continue;
      if (src) { if (img.getAttribute('src') !== src) img.src = src; }
      else img.removeAttribute('src');
    }
  }

  function refreshGreeting() {
    const name = readName();
    const copy = greetingCopy(name);
    for (const card of document.querySelectorAll('.gb-v6-sb-greeting')) {
      card.classList.toggle('is-default', copy.fallback);
      const kickerEl = card.querySelector('.gb-v6-sb-welcome-kicker');
      if (kickerEl && kickerEl.textContent !== copy.kicker) kickerEl.textContent = copy.kicker;
      const nameEl = card.querySelector('.gb-v6-sb-welcome-name');
      if (nameEl && nameEl.textContent !== copy.name) nameEl.textContent = copy.name;
      const avatar = card.querySelector('.gb-v6-sb-avatar');
      const src = avatarSrc(name);
      if (avatar && avatar.getAttribute('src') !== src) avatar.src = src;
    }
    syncRailAvatar();
    syncBanner();
  }

  // ------------------------------------------------------------ persistencia
  function toast(message) {
    if (window.ResenhaMotion && typeof window.ResenhaMotion.toast === 'function') { window.ResenhaMotion.toast(message); return; }
    document.getElementById('resenha-toast')?.remove();
    const el = document.createElement('div');
    el.id = 'resenha-toast';
    el.className = 'resenha-toast';
    el.setAttribute('role', 'status');
    el.textContent = message;
    document.body.append(el);
    setTimeout(() => el.remove(), 2600);
  }

  async function saveSettings(patch) {
    if (appSettings) Object.assign(appSettings, patch);
    const api = bridge();
    if (!api || typeof api.save !== 'function') return appSettings;
    try {
      const next = await api.save(patch);
      if (next && typeof next === 'object') appSettings = Object.assign({}, appSettings, next);
    } catch (error) {
      toast('Não foi possível salvar: ' + (error?.message || String(error)));
    }
    return appSettings;
  }

  async function loadSettings() {
    const api = bridge();
    if (!api || typeof api.get !== 'function') return;
    try {
      const value = await api.get();
      onSettings(value, true);
    } catch {}
  }

  function onSettings(value, boot) {
    if (!value || typeof value !== 'object') return;
    appSettings = value;
    if (typeof value.userName === 'string' && value.userName.trim()) {
      try { localStorage.setItem(LS_NAME, value.userName.trim().slice(0, 28)); } catch {}
    }
    if (value.infinityTheme) applyTheme(value.infinityTheme, false);
    applyPerformance(value);
    refreshGreeting();
    syncPerformanceUI();
    if (boot) maybeWelcome();
  }

  window.addEventListener('resenha:settings', event => { onSettings(event.detail, false); });

  // --------------------------------------------------------------- temas
  let themeSaveTimer = 0;

  function applyTheme(id, persist) {
    const theme = THEME_MAP.get(id) || INFINITY_THEMES[0];
    root.dataset.gbTheme = theme.id;
    try { localStorage.setItem(LS_THEME, theme.id); } catch {}
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.bgBase);
    syncThemeCards();
    syncSettingsFooter();
    if (persist) {
      clearTimeout(themeSaveTimer);
      themeSaveTimer = setTimeout(() => { saveSettings({ infinityTheme: theme.id }); }, 300);
    }
  }

  function syncThemeCards() {
    const theme = THEME_MAP.get(root.dataset.gbTheme || 'ink') || INFINITY_THEMES[0];
    for (const card of document.querySelectorAll('[data-gb-theme-pick]')) {
      const on = card.dataset.gbThemePick === theme.id;
      card.setAttribute('aria-checked', String(on));
      card.dataset.active = on ? 'true' : 'false';
    }
    document.querySelectorAll('[data-gb-ap-current]').forEach(el => { if (el.textContent !== theme.name) el.textContent = theme.name; });
  }

  // ---------------------------------------------------------- desempenho
  function applyPerformance(settings) {
    if (!settings || typeof settings !== 'object') return;
    root.dataset.gbLite = settings.liteMode === true ? 'on' : 'off';
    if (settings.gbMotion === false) root.dataset.motion = 'reduce';
    else if (root.dataset.motion === 'reduce') delete root.dataset.motion;
    root.dataset.gbXmas = settings.gbXmas === true ? 'on' : 'off';
    if (typeof settings.gbSounds === 'boolean' && window.ResenhaMotion && typeof window.ResenhaMotion.setSounds === 'function') {
      if (window.ResenhaMotion.sounds !== settings.gbSounds) window.ResenhaMotion.setSounds(settings.gbSounds);
    }
  }

  function syncPerformanceUI() {
    const s = appSettings || {};
    const set = (key, on) => document.querySelectorAll('[data-gb-ap="' + key + '"]').forEach(el => { if (el.checked !== on) el.checked = on; });
    set('lite', s.liteMode === true);
    set('motion', s.gbMotion !== false);
    set('sounds', s.gbSounds !== false);
    set('xmas', s.gbXmas === true);
    const name = readName();
    const shownName = name === DEFAULT_NAME ? 'Resenha Code' : name;
    const profile = shownName + (avatarData.dataUrl ? ' · foto de perfil' : ' · avatar pixel');
    document.querySelectorAll('[data-gb-ap-profile]').forEach(el => { el.textContent = profile; });
    document.querySelectorAll('input[data-gb-ap="profile-name"]').forEach(el => {
      const shown = name === DEFAULT_NAME ? '' : name;
      if (document.activeElement !== el && el.value !== shown) el.value = shown;
    });
    document.querySelectorAll('img[data-gb-ap-avatar]').forEach(el => {
      const src = avatarSrc(name);
      if (el.getAttribute('src') !== src) el.src = src;
    });
    const banner = bannerSrc();
    document.querySelectorAll('[data-gb-ap-banner]').forEach(el => {
      el.dataset.has = banner ? 'true' : 'false';
      const img = el.querySelector('img');
      if (!img) return;
      if (banner) { if (img.getAttribute('src') !== banner) img.src = banner; }
      else img.removeAttribute('src');
    });
  }

  // ------------------------------------------------------------- splash
  const splashStart = performance.now();
  let splashGone = false;

  function hideSplash(force) {
    if (splashGone) return;
    const el = document.getElementById('rs-splash') || document.getElementById('resenha-splash');
    if (!el) { splashGone = true; return; }
    const mounted = !!document.querySelector('#root [data-component="new-session"], #root [data-slot="new-session-composer"], #root [data-component="composer"], #root .settings-screen');
    if (!force && !mounted) return;
    const wait = Math.max(0, 620 - (performance.now() - splashStart));
    if (!force && wait > 0) { setTimeout(() => hideSplash(false), wait); return; }
    splashGone = true;
    el.setAttribute('data-done', 'true');
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 660);
  }

  // -------------------------------------------- Aparência e desempenho (tela)
  const AP_TITLE_RE = /^apar[eê]ncia(\s+e\s+desempenho)?$/i;

  function apRow(key, title, desc) {
    return [
      '<div class="gb-ap-row">',
      '<div class="gb-ap-row-copy"><div class="gb-ap-row-title">' + title + '</div><div class="gb-ap-row-desc">' + desc + '</div></div>',
      '<label class="gb-ap-switch"><input type="checkbox" data-gb-ap="' + key + '" aria-label="' + title + '"><span class="gb-ap-switch-track"><span class="gb-ap-switch-thumb"></span></span></label>',
      '</div>'
    ].join('');
  }

  function apPanelHtml() {
    const cards = INFINITY_THEMES.map(t => [
      '<button type="button" class="gb-ap-theme-card" role="radio" aria-checked="false" data-active="false" data-gb-theme-pick="' + t.id + '">',
      '<span class="gb-ap-theme-preview" style="--p-bg:' + t.bgBase + ';--p-deep:' + t.bgDeep + ';--p-layer:' + t.bgLayer1 + ';--p-layer2:' + t.bgLayer2 + ';--p-accent:' + t.accent + ';--p-text:' + t.text + '">',
      '<span class="gb-ap-theme-side"><i></i><i></i><i></i></span>',
      '<span class="gb-ap-theme-main"><span class="gb-ap-theme-bar"></span><span class="gb-ap-theme-line"></span><span class="gb-ap-theme-line gb-ap-theme-line-short"></span><span class="gb-ap-theme-pill"></span></span>',
      '</span>',
      '<span class="gb-ap-theme-copy"><span class="gb-ap-theme-name">' + t.name + '</span><span class="gb-ap-theme-tag">' + t.tagline + '</span></span>',
      '</button>'
    ].join(''));
    return [
      '<header class="gb-ap-head">',
      '<div class="gb-ap-head-copy"><h2 class="settings-tab-title">Aparência e desempenho</h2>',
      '<p class="gb-ap-sub">Temas, peso do app e sua conta. Tudo fica salvo neste PC.</p></div>',
      '<button type="button" class="gb-ap-reset" data-gb-ap="reset" title="Voltar ao tema Infinity Matrix e religar os efeitos">Restaurar padrão</button>',
      '</header>',
      '<section class="gb-ap-section">',
      '<div class="gb-ap-section-head"><h3 class="gb-ap-section-title">Temas</h3><span class="gb-ap-current" data-gb-ap-current>Infinity Matrix</span></div>',
      '<p class="gb-ap-section-sub">Os 8 temas do Infinity, com as mesmas paletas. A troca vale para o app inteiro na hora.</p>',
      '<div class="gb-ap-theme-grid" role="radiogroup" aria-label="Temas">' + cards.join('') + '</div>',
      '</section>',
      '<section class="gb-ap-section">',
      '<div class="gb-ap-section-head"><h3 class="gb-ap-section-title">Perfil</h3></div>',
      '<p class="gb-ap-section-sub">Nome, foto e banner animado. Foto e banner aceitam imagem ou GIF e ficam salvos só neste PC.</p>',
      '<div class="gb-ap-profile">',
      '<div class="gb-ap-avatar-col">',
      '<button type="button" class="gb-ap-avatar" data-gb-ap="avatar-pick" title="Escolher foto de perfil" aria-label="Escolher foto de perfil"><img alt="" data-gb-ap-avatar></button>',
      '<button type="button" class="gb-ap-btn" data-gb-ap="avatar-clear">Usar avatar pixel</button>',
      '</div>',
      '<div class="gb-ap-fields">',
      '<label class="gb-ap-label" for="gb-ap-name">Seu nome</label>',
      '<div class="gb-ap-line"><input id="gb-ap-name" class="gb-ap-input" type="text" maxlength="28" placeholder="Como devemos te chamar?" autocomplete="off" spellcheck="false" data-gb-ap="profile-name"><button type="button" class="gb-ap-btn" data-gb-ap="profile-save">Salvar</button></div>',
      '<span class="gb-ap-label">Banner da barra lateral (aceita GIF animado)</span>',
      '<div class="gb-ap-banner" data-gb-ap-banner data-has="false"><img alt=""><span>Sem banner — escolha uma imagem ou GIF</span></div>',
      '<div class="gb-ap-line"><button type="button" class="gb-ap-btn" data-gb-ap="banner-pick">Escolher banner…</button><button type="button" class="gb-ap-btn" data-gb-ap="banner-clear">Remover banner</button></div>',
      '<p class="gb-ap-note" data-gb-ap-profile-note>O nome aparece na saudação da barra lateral; o banner fica logo acima dela.</p>',
      '</div></div>',
      '</section>',
      '<section class="gb-ap-section">',
      '<div class="gb-ap-section-head"><h3 class="gb-ap-section-title">Desempenho</h3></div>',
      '<div class="gb-ap-rows">',
      apRow('lite', 'Lite Mode', 'Desliga animações, campos em movimento e efeitos para gastar menos CPU e bateria.'),
      apRow('motion', 'Movimento da interface', 'Scramble do título, flutuação da marca e transições do skin.'),
      apRow('sounds', 'Sons da interface', 'Cliques, abertura de painéis e sons do compositor.'),
      apRow('xmas', 'Detalhes de Natal', 'Enfeites sazonais discretos no tema Infinity Matrix.'),
      '</div>',
      '</section>',
      '<section class="gb-ap-section">',
      '<div class="gb-ap-section-head"><h3 class="gb-ap-section-title">Seus dados</h3></div>',
      '<p class="gb-ap-section-sub">Exporta a conversa inteira (não só o que está na tela) para um .txt, com resumo no topo e o histórico completo em ordem.</p>',
      '<div class="gb-ap-rows">',
      '<div class="gb-ap-row"><div class="gb-ap-row-copy"><div class="gb-ap-row-title">Exportar conversa em TXT</div><div class="gb-ap-row-desc" data-gb-ap-export-note>Exporta a conversa mais recente com resumo no topo e histórico completo.</div></div>',
      '<div class="gb-ap-row-actions"><button type="button" class="gb-ap-btn" data-gb-ap="export-chat">Exportar .txt</button></div></div>',
      '</div>',
      '</section>',
      '<section class="gb-ap-section">',
      '<div class="gb-ap-section-head"><h3 class="gb-ap-section-title">Conta</h3></div>',
      '<div class="gb-ap-rows">',
      '<div class="gb-ap-row"><div class="gb-ap-row-copy"><div class="gb-ap-row-title">Boas-vindas</div><div class="gb-ap-row-desc" data-gb-ap-profile>Você</div></div>',
      '<div class="gb-ap-row-actions"><button type="button" class="gb-ap-btn" data-gb-ap="welcome">Abrir boas-vindas</button></div></div>',
      '<div class="gb-ap-row"><div class="gb-ap-row-copy"><div class="gb-ap-row-title">Música agora</div><div class="gb-ap-row-desc" data-gb-ap-music>Toque para ver o que está tocando no PC.</div></div>',
      '<div class="gb-ap-row-actions"><button type="button" class="gb-ap-btn" data-gb-ap="music">Ver o que está tocando</button></div></div>',
      '</div>',
      '</section>'
    ].join('');
  }

  function renameApTrigger(target, label) {
    const host = target.querySelector('[data-slot="tabs-v2-trigger"]') || target;
    const current = (host.textContent || '').trim();
    if (current === label || /desempenho/i.test(current)) return;
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (/apar[eê]ncia/i.test(node.nodeValue || '')) {
        node.nodeValue = node.nodeValue.replace(/apar[eê]ncia/i, label);
        return;
      }
    }
    host.append(' ' + label);
  }

  function openApPanel(screen) {
    if (!screen) return;
    screen.dataset.gbApOpen = '1';
    syncThemeCards();
    syncPerformanceUI();
    describeExportNote();
    screen.querySelector('.gb-ap-panel')?.scrollTo?.(0, 0);
  }

  function closeApPanel(screen) {
    if (screen && screen.dataset.gbApOpen === '1') delete screen.dataset.gbApOpen;
  }

  function wireApPanel(panel) {
    panel.addEventListener('click', event => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const pick = target.closest('[data-gb-theme-pick]');
      if (pick) { applyTheme(pick.dataset.gbThemePick, true); return; }
      const actionEl = target.closest('button[data-gb-ap]');
      if (!actionEl) return;
      const action = actionEl.dataset.gbAp;
      if (action === 'reset') {
        applyTheme('ink', true);
        saveSettings({ liteMode: false, gbMotion: true, gbSounds: true, gbXmas: false, infinityTheme: 'ink' }).then(next => {
          applyPerformance(next);
          syncPerformanceUI();
          toast('Aparência restaurada ao padrão (Infinity Matrix).');
        });
      } else if (action === 'welcome') {
        openWelcome();
      } else if (action === 'music') {
        panelMusic(actionEl);
      } else if (action === 'avatar-pick') {
        chooseAvatar();
      } else if (action === 'avatar-clear') {
        clearAvatar();
      } else if (action === 'banner-pick') {
        chooseBanner();
      } else if (action === 'banner-clear') {
        clearBanner();
      } else if (action === 'profile-save') {
        saveProfileName(panel.querySelector('input[data-gb-ap="profile-name"]')?.value);
      } else if (action === 'export-chat') {
        exportChatTxt(actionEl);
      }
    });
    panel.addEventListener('change', async event => {
      const input = event.target instanceof HTMLInputElement ? event.target : null;
      if (!input || !input.dataset.gbAp) return;
      const key = input.dataset.gbAp;
      if (key === 'profile-name') { saveProfileName(input.value); return; }
      const on = input.checked;
      const patch = key === 'lite' ? { liteMode: on }
        : key === 'motion' ? { gbMotion: on }
        : key === 'sounds' ? { gbSounds: on }
        : key === 'xmas' ? { gbXmas: on }
        : null;
      if (!patch) return;
      const next = await saveSettings(patch);
      applyPerformance(next);
      syncPerformanceUI();
    });
    panel.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      const input = event.target instanceof HTMLInputElement ? event.target : null;
      if (!input) return;
      if (input.dataset.gbAp === 'profile-name') { event.preventDefault(); saveProfileName(input.value); }
    });
  }

  function ensureApPanel() {
    for (const screen of document.querySelectorAll('.settings-screen')) {
      const content = screen.querySelector('.settings-content');
      if (content && !content.querySelector(':scope > .gb-ap-panel')) {
        const panel = document.createElement('div');
        panel.className = 'gb-ap-panel';
        panel.setAttribute('data-gb-ap-panel', '');
        panel.innerHTML = apPanelHtml();
        content.append(panel);
        wireApPanel(panel);
      }
      const nav = screen.querySelector('.settings-nav');
      if (!nav) continue;
      const triggers = Array.from(nav.querySelectorAll('[data-slot="tabs-v2-trigger-wrapper"], [role="tab"]'));
      const target = triggers.find(el => AP_TITLE_RE.test((el.textContent || '').replace(/\s+/g, ' ').trim()));
      if (target) {
        target.dataset.gbApTrigger = '1';
        renameApTrigger(target, 'Aparência e desempenho');
      }
      if (!nav.dataset.gbApWired) {
        nav.dataset.gbApWired = '1';
        nav.addEventListener('click', event => {
          const host = nav.closest('.settings-screen');
          const el = event.target instanceof Element ? event.target.closest('[data-gb-ap-trigger="1"]') : null;
          if (el) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            openApPanel(host);
          } else if (host && host.dataset.gbApOpen === '1') {
            closeApPanel(host);
          }
        }, true);
      }
    }
    if (root.dataset.gbApOnSettings !== undefined) syncThemeCards();
  }

  // ------------------------------------------------ perfil (nome, avatar, banner)
  async function saveProfileName(value) {
    const name = String(value || '').trim().replace(/\s+/g, ' ').slice(0, 28);
    try {
      if (name) localStorage.setItem(LS_NAME, name); else localStorage.removeItem(LS_NAME);
    } catch {}
    await saveSettings({ userName: name });
    refreshGreeting();
    syncPerformanceUI();
    toast(name ? 'Nome salvo: ' + name + '.' : 'Nome padrão restaurado.');
  }

  async function chooseBanner() {
    const api = bridge();
    if (!api || typeof api.bannerChoose !== 'function') { toast('Escolha de banner indisponível neste build.'); return; }
    try {
      const result = await api.bannerChoose();
      if (!result || result.canceled) return;
      bannerData = { file: result.file || '', dataUrl: result.dataUrl || '' };
      if (result.settings) appSettings = result.settings;
      syncBanner();
      syncPerformanceUI();
      toast('Banner atualizado.');
    } catch (error) {
      toast('Banner: ' + (error?.message || String(error)));
    }
  }

  async function clearBanner() {
    const api = bridge();
    bannerData = { file: '', dataUrl: '' };
    if (api && typeof api.bannerClear === 'function') {
      try {
        const result = await api.bannerClear();
        if (result && result.settings) appSettings = result.settings;
      } catch {}
    }
    syncBanner();
    syncPerformanceUI();
    toast('Banner removido.');
  }

  // ---------------------------------------------------- exportar conversa em TXT
  function describeExportNote() {
    const note = document.querySelector('[data-gb-ap-export-note]');
    if (!note) return;
    const id = currentSessionId();
    note.textContent = id
      ? 'Exporta a última conversa aberta neste PC (ou a mais recente, se ela não existir mais). O arquivo sai com resumo no topo e histórico completo.'
      : 'Exporta a conversa mais recente do serviço local. O arquivo sai com resumo no topo e histórico completo.';
  }

  let exporting = false;
  async function exportChatTxt(button) {
    if (exporting) return;
    const api = bridge();
    if (!api || typeof api.exportChat !== 'function') { toast('Exportação indisponível neste build.'); return; }
    exporting = true;
    const previous = button ? button.textContent : '';
    if (button) { button.disabled = true; button.textContent = 'Exportando…'; }
    try {
      const sessionId = currentSessionId();
      const result = await api.exportChat(sessionId ? { sessionId } : {});
      if (!result || result.canceled) return;
      const parts = [];
      if (result.stats?.total) parts.push(result.stats.total + ' mensagens');
      if (result.stats?.tools) parts.push(result.stats.tools + ' chamadas de ferramenta');
      const size = Number(result.bytes) > 0 ? ' · ' + Math.max(1, Math.round(result.bytes / 1024)) + ' KB' : '';
      toast('Conversa exportada' + (parts.length ? ' (' + parts.join(', ') + size + ')' : '') + ': ' + result.path);
    } catch (error) {
      toast('Exportar: ' + (error?.message || String(error)));
    } finally {
      exporting = false;
      if (button) { button.disabled = false; button.textContent = previous || 'Exportar .txt'; }
    }
  }

  // ---------------------------------------------- música tocando (SMTC/Windows)
  const APP_NAMES = [
    [/spotify/i, 'Spotify'], [/msedge|edge/i, 'Microsoft Edge'], [/chrome/i, 'Google Chrome'],
    [/firefox/i, 'Firefox'], [/brave/i, 'Brave'], [/opera/i, 'Opera'], [/vivaldi/i, 'Vivaldi'],
    [/foobar/i, 'foobar2000'], [/musicbee/i, 'MusicBee'], [/vlc/i, 'VLC'], [/aimp/i, 'AIMP'],
    [/itunes/i, 'iTunes'], [/applemusic/i, 'Apple Música'], [/youtube/i, 'YouTube'], [/deezer/i, 'Deezer'], [/tidal/i, 'TIDAL']
  ];

  function appLabel(raw) {
    const value = String(raw || '');
    if (!value) return '';
    for (const [re, name] of APP_NAMES) if (re.test(value)) return name;
    const base = value.split(/[\\/]/).pop().replace(/\.exe$/i, '').replace(/!.*$/, '').replace(/^Microsoft\./i, '');
    return base.trim().slice(0, 28);
  }

  function describeNowPlaying(info) {
    if (!info || info.available === false) {
      return { state: 'off', title: 'Não consegui consultar a mídia do Windows', sub: (info && info.error) || 'Tente de novo em alguns segundos.' };
    }
    const title = String(info.title || '').trim();
    const artist = String(info.artist || '').trim();
    const app = appLabel(info.app);
    if (!title) {
      return {
        state: info.playing ? 'playing' : 'idle',
        title: 'Nada tocando agora',
        sub: app ? 'Último player: ' + app : 'Abra uma música no Spotify ou no navegador e toque de novo.'
      };
    }
    const parts = [];
    if (artist) parts.push(artist);
    if (info.playing) parts.push(app || 'tocando');
    else parts.push('pausado' + (app ? ' · ' + app : ''));
    return { state: info.playing ? 'playing' : 'paused', title, sub: parts.join(' · ') };
  }

  async function panelMusic(button) {
    const row = button.closest('.gb-ap-row');
    const out = row?.querySelector('[data-gb-ap-music]');
    const api = bridge();
    if (!api || typeof api.nowPlaying !== 'function') { if (out) out.textContent = 'Consulta de mídia indisponível neste build.'; return; }
    if (out) out.textContent = 'Consultando o Windows…';
    button.disabled = true;
    try {
      const view = describeNowPlaying(await api.nowPlaying());
      if (out) out.textContent = view.title + ' — ' + view.sub;
    } catch (error) {
      if (out) out.textContent = 'Não consegui consultar: ' + (error?.message || String(error));
    } finally { button.disabled = false; }
  }

  // ------------------------------------------------- boas-vindas (1a execução)
  const WELCOME_STEPS = 4;
  let welcomeEl = null;
  let welcomeStep = 1;
  let lastMusic = null;

  function welcomeHtml() {
    return [
      '<div class="gb-welcome-card" role="dialog" aria-modal="true" aria-labelledby="gb-welcome-title">',
      '<div class="gb-welcome-head">',
      '<span class="gb-welcome-brand"><img src="' + LOGO_SRC + '" alt=""><span>Resenha Code</span></span>',
      '<button type="button" class="gb-welcome-skip" data-gb-welcome="skip">Pular configuração</button>',
      '</div>',
      '<div class="gb-welcome-dots" aria-hidden="true">' + Array.from({ length: WELCOME_STEPS }, (_, i) => '<i data-gb-welcome-dot="' + (i + 1) + '"></i>').join('') + '</div>',

      '<section class="gb-welcome-step" data-gb-welcome-step="1">',
      '<div class="gb-welcome-hero"><span class="gb-welcome-hero-ring"></span><img class="gb-welcome-hero-icon" src="' + LOGO_SRC + '" alt=""></div>',
      '<p class="gb-welcome-kicker">Primeira execução</p>',
      '<h1 class="gb-welcome-title" id="gb-welcome-title">Bem-vindo ao Resenha Code</h1>',
      '<p class="gb-welcome-lead">Seu workspace de código e criação neste PC. Em menos de um minuto: seu nome, sua foto e o que está tocando agora.</p>',
      '<div class="gb-welcome-list"><span><i>1</i> Nome e foto</span><span><i>2</i> Música no PC</span><span><i>3</i> Versão do app</span></div>',
      '<div class="gb-welcome-actions"><button type="button" class="gb-welcome-primary" data-gb-welcome="next">Começar <span aria-hidden="true">→</span></button></div>',
      '</section>',

      '<section class="gb-welcome-step" data-gb-welcome-step="2" hidden>',
      '<p class="gb-welcome-kicker">Passo 2 de 4 · Perfil</p>',
      '<h2 class="gb-welcome-title">Como podemos te chamar?</h2>',
      '<p class="gb-welcome-lead">Esse nome aparece na saudação da barra lateral. A foto fica salva só neste PC.</p>',
      '<div class="gb-welcome-profile">',
      '<button type="button" class="gb-welcome-avatar" data-gb-welcome="avatar" title="Escolher foto de perfil" aria-label="Escolher foto de perfil"><img alt="" data-gb-welcome-avatar><span class="gb-welcome-avatar-plus" aria-hidden="true">+</span></button>',
      '<div class="gb-welcome-fields">',
      '<label class="gb-welcome-label" for="gb-welcome-name">Seu nome</label>',
      '<input id="gb-welcome-name" class="gb-welcome-input" type="text" maxlength="28" placeholder="Como devemos te chamar?" autocomplete="off" spellcheck="false" data-gb-welcome-name>',
      '<div class="gb-welcome-mini-actions"><button type="button" class="gb-welcome-ghost" data-gb-welcome="avatar">Escolher foto…</button><button type="button" class="gb-welcome-ghost" data-gb-welcome="avatar-clear">Usar avatar pixel</button></div>',
      '</div></div>',
      '<div class="gb-welcome-actions"><button type="button" class="gb-welcome-back" data-gb-welcome="back">Voltar</button><button type="button" class="gb-welcome-primary" data-gb-welcome="next">Continuar <span aria-hidden="true">→</span></button></div>',
      '</section>',

      '<section class="gb-welcome-step" data-gb-welcome-step="3" hidden>',
      '<p class="gb-welcome-kicker">Passo 3 de 4 · Música</p>',
      '<h2 class="gb-welcome-title">O que está tocando agora?</h2>',
      '<p class="gb-welcome-lead">O botão pergunta ao Windows qual música está tocando no seu navegador ou no Spotify e mostra aqui.</p>',
      '<div class="gb-welcome-music" data-gb-welcome-music data-state="idle">',
      '<span class="gb-welcome-music-art" aria-hidden="true"><i></i></span>',
      '<span class="gb-welcome-music-copy"><span class="gb-welcome-music-title" data-gb-music-title>Toque no botão para ver a música</span><span class="gb-welcome-music-sub" data-gb-music-sub>Spotify, Edge, Chrome ou qualquer player do Windows</span></span>',
      '<span class="gb-welcome-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>',
      '</div>',
      '<div class="gb-welcome-actions"><button type="button" class="gb-welcome-back" data-gb-welcome="back">Voltar</button><button type="button" class="gb-welcome-ghost gb-welcome-music-btn" data-gb-welcome="music">Ver o que está tocando</button><button type="button" class="gb-welcome-primary" data-gb-welcome="next">Continuar <span aria-hidden="true">→</span></button></div>',
      '</section>',

      '<section class="gb-welcome-step" data-gb-welcome-step="4" hidden>',
      '<p class="gb-welcome-kicker">Passo 4 de 4 · Pronto</p>',
      '<h2 class="gb-welcome-title">Tudo pronto.</h2>',
      '<p class="gb-welcome-lead">Seu perfil está salvo. Boa sessão.</p>',
      '<div class="gb-welcome-update" data-gb-welcome-update data-state="idle">',
      '<img src="' + LOGO_SRC + '" alt="">',
      '<span class="gb-welcome-update-copy"><span class="gb-welcome-update-title">Resenha Code <span data-gb-welcome-version>v2.15.1</span></span><span class="gb-welcome-update-sub" data-gb-welcome-update-msg>Procurando atualizações…</span></span>',
      '<span class="gb-welcome-update-dot" aria-hidden="true"></span>',
      '</div>',
      '<div class="gb-welcome-summary" data-gb-welcome-summary></div>',
      '<div class="gb-welcome-actions"><button type="button" class="gb-welcome-back" data-gb-welcome="back">Voltar</button><button type="button" class="gb-welcome-primary gb-welcome-finish" data-gb-welcome="finish">Abrir o Resenha Code <span aria-hidden="true">→</span></button></div>',
      '</section>',
      '</div>'
    ].join('');
  }

  function ensureWelcome() {
    if (welcomeEl) return welcomeEl;
    welcomeEl = document.createElement('div');
    welcomeEl.id = 'gb-welcome';
    welcomeEl.className = 'gb-welcome';
    welcomeEl.hidden = true;
    welcomeEl.innerHTML = welcomeHtml();
    welcomeEl.addEventListener('click', onWelcomeClick);
    welcomeEl.addEventListener('input', onWelcomeInput);
    welcomeEl.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); welcomeGo(welcomeStep + 1); }
    });
    document.body.append(welcomeEl);
    return welcomeEl;
  }

  function onWelcomeKey(event) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    if (appSettings && appSettings.welcomeDone === true) closeWelcome();
    else finishWelcome(true);
  }

  function onWelcomeInput(event) {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.matches('[data-gb-welcome-name]')) {
      const img = welcomeEl?.querySelector('[data-gb-welcome-avatar]');
      if (img && !avatarData.dataUrl) img.src = pixelAvatar(target.value.trim() || readName());
    }
  }

  function syncWelcomeProfile() {
    if (!welcomeEl) return;
    const nameInput = welcomeEl.querySelector('[data-gb-welcome-name]');
    const img = welcomeEl.querySelector('[data-gb-welcome-avatar]');
    if (img) img.src = avatarSrc((nameInput?.value || '').trim() || readName());
  }

  function welcomeGo(n) {
    if (!welcomeEl) return;
    welcomeStep = Math.max(1, Math.min(WELCOME_STEPS, n));
    for (const sec of welcomeEl.querySelectorAll('[data-gb-welcome-step]')) sec.hidden = Number(sec.dataset.gbWelcomeStep) !== welcomeStep;
    for (const dot of welcomeEl.querySelectorAll('[data-gb-welcome-dot]')) dot.dataset.on = Number(dot.dataset.gbWelcomeDot) <= welcomeStep ? 'true' : 'false';
    welcomeEl.dataset.step = String(welcomeStep);
    if (welcomeStep === 2) setTimeout(() => welcomeEl?.querySelector('[data-gb-welcome-name]')?.focus(), 60);
    if (welcomeStep === 3) refreshMusic();
    if (welcomeStep === 4) refreshUpdateCard();
  }

  function openWelcome() {
    ensureWelcome();
    welcomeOpen = true;
    const nameInput = welcomeEl.querySelector('[data-gb-welcome-name]');
    if (nameInput && !nameInput.value) nameInput.value = (appSettings && appSettings.userName) || (readName() === DEFAULT_NAME ? '' : readName());
    syncWelcomeProfile();
    welcomeEl.hidden = false;
    requestAnimationFrame(() => { if (welcomeOpen) welcomeEl?.setAttribute('data-open', 'true'); });
    welcomeGo(1);
    window.addEventListener('keydown', onWelcomeKey, true);
    setTimeout(() => welcomeEl?.querySelector('[data-gb-welcome="next"]')?.focus(), 80);
  }

  function closeWelcome() {
    if (!welcomeEl) return;
    welcomeOpen = false;
    welcomeEl.removeAttribute('data-open');
    window.removeEventListener('keydown', onWelcomeKey, true);
    const el = welcomeEl;
    setTimeout(() => { if (!welcomeOpen) el.hidden = true; }, 280);
  }

  function maybeWelcome() {
    if (!appSettings || appSettings.welcomeDone === true || welcomeOpen) return;
    openWelcome();
  }

  async function finishWelcome(skip) {
    const name = (welcomeEl?.querySelector('[data-gb-welcome-name]')?.value || '').trim().slice(0, 28);
    try {
      if (name) localStorage.setItem(LS_NAME, name);
      else localStorage.removeItem(LS_NAME);
    } catch {}
    await saveSettings({ welcomeDone: true, userName: name });
    if (appSettings) appSettings.welcomeDone = true;
    refreshGreeting();
    syncPerformanceUI();
    closeWelcome();
    if (!skip) toast(name ? 'Bem-vindo, ' + name + '.' : 'Boas-vindas concluídas.');
  }

  async function onWelcomeClick(event) {
    const el = event.target instanceof Element ? event.target.closest('[data-gb-welcome]') : null;
    if (!el) return;
    const action = el.dataset.gbWelcome;
    if (action === 'next') { welcomeGo(welcomeStep + 1); return; }
    if (action === 'back') { welcomeGo(welcomeStep - 1); return; }
    if (action === 'skip') { await finishWelcome(true); return; }
    if (action === 'finish') { await finishWelcome(false); return; }
    if (action === 'avatar') { await chooseAvatar(); return; }
    if (action === 'avatar-clear') { await clearAvatar(); return; }
    if (action === 'music') { refreshMusic(); return; }
  }

  async function chooseAvatar() {
    const api = bridge();
    if (!api || typeof api.avatarChoose !== 'function') { toast('Escolha de foto indisponível neste build.'); return; }
    try {
      const result = await api.avatarChoose();
      if (!result || result.canceled) return;
      avatarData = { file: result.file || '', dataUrl: result.dataUrl || '' };
      if (result.settings) appSettings = result.settings;
      syncWelcomeProfile();
      refreshGreeting();
      syncPerformanceUI();
    } catch (error) {
      toast('Foto: ' + (error?.message || String(error)));
    }
  }

  async function clearAvatar() {
    const api = bridge();
    avatarData = { file: '', dataUrl: '' };
    if (api && typeof api.avatarClear === 'function') {
      try {
        const result = await api.avatarClear();
        if (result && result.settings) appSettings = result.settings;
      } catch {}
    }
    syncWelcomeProfile();
    refreshGreeting();
    syncPerformanceUI();
  }

  async function refreshMusic() {
    if (!welcomeEl) return;
    const box = welcomeEl.querySelector('[data-gb-welcome-music]');
    const titleEl = box?.querySelector('[data-gb-music-title]');
    const subEl = box?.querySelector('[data-gb-music-sub]');
    const button = welcomeEl.querySelector('.gb-welcome-music-btn');
    if (!box || !titleEl || !subEl) return;
    const api = bridge();
    if (!api || typeof api.nowPlaying !== 'function') {
      box.dataset.state = 'off';
      titleEl.textContent = 'Consulta de mídia indisponível neste build';
      subEl.textContent = '';
      return;
    }
    box.dataset.state = 'loading';
    titleEl.textContent = 'Consultando o Windows…';
    subEl.textContent = 'Spotify, navegador ou player aberto agora';
    if (button) button.disabled = true;
    try {
      const info = await api.nowPlaying();
      lastMusic = info;
      const view = describeNowPlaying(info);
      box.dataset.state = view.state;
      titleEl.textContent = view.title;
      subEl.textContent = view.sub;
    } catch (error) {
      box.dataset.state = 'off';
      titleEl.textContent = 'Não consegui consultar a mídia do Windows';
      subEl.textContent = error?.message || String(error);
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function refreshUpdateCard() {
    if (!welcomeEl) return;
    const box = welcomeEl.querySelector('[data-gb-welcome-update]');
    const msg = box?.querySelector('[data-gb-welcome-update-msg]');
    const versionEl = welcomeEl.querySelector('[data-gb-welcome-version]');
    const summary = welcomeEl.querySelector('[data-gb-welcome-summary]');
    if (!box || !msg) return;
    const api = bridge();
    let version = '';
    try { if (api && typeof api.appVersion === 'function') version = String((await api.appVersion()) || ''); } catch {}
    if (versionEl && version) versionEl.textContent = 'v' + version;
    const name = (welcomeEl.querySelector('[data-gb-welcome-name]')?.value || '').trim();
    if (summary) {
      summary.innerHTML = [
        '<span><b>Nome</b>' + (name ? escapeHtml(name) : 'Você') + '</span>',
        '<span><b>Foto</b>' + (avatarData.dataUrl ? 'Foto escolhida' : 'Avatar pixel') + '</span>',
        '<span><b>Música</b>' + (lastMusic && lastMusic.title ? escapeHtml(lastMusic.title) : 'Não consultada') + '</span>'
      ].join('');
    }
    if (!api || typeof api.updateCheck !== 'function') {
      box.dataset.state = 'idle';
      msg.textContent = 'Atualização automática indisponível neste build.';
      return;
    }
    box.dataset.state = 'loading';
    msg.textContent = 'Procurando atualizações…';
    try {
      const info = await api.updateCheck();
      if (!info) throw new Error('sem resposta');
      if (info.disabled) {
        box.dataset.state = 'idle';
        msg.textContent = 'Atualização automática desativada.';
      } else if (info.upToDate) {
        box.dataset.state = 'ok';
        msg.textContent = 'Você está na versão mais recente' + (info.currentVersion ? ' (v' + info.currentVersion + ')' : '') + '.';
      } else {
        box.dataset.state = 'new';
        msg.textContent = 'Nova versão disponível: v' + (info.latestVersion || '?') + '. Ao fechar esta tela, aparece o botão Atualizar na barra do compositor.';
      }
    } catch (error) {
      box.dataset.state = 'off';
      msg.textContent = 'Não foi possível verificar agora (' + (error?.message || String(error)) + ').';
    }
  }

  // ------------------------------------------------------------- montagem
  const ambient = createAmbient();
  document.body.append(ambient.element);

  // Faixa fina de arrasto no topo: o titlebar nativo fica oculto na skin Infinity.
  const dragStrip = document.createElement('div');
  dragStrip.className = 'gb-v6-drag-strip';
  dragStrip.setAttribute('aria-hidden', 'true');
  document.body.append(dragStrip);

  const halo = createHalo();
  document.body.append(halo.element());

  const heroes = new Map();
  let sidebarObserver = null;
  let syncQueued = false;

  function syncHero() {
    const hosts = document.querySelectorAll('[data-component="new-session-wordmark"]');
    const seen = new Set();
    for (const host of hosts) {
      seen.add(host);
      const existing = host.querySelector('.gb-hero-stage');
      if (existing) continue;
      const anchor = host.closest('[data-component="new-session"] > div');
      if (anchor && anchor.querySelector('[data-component="new-session-wordmark"]') === host) anchor.classList.add('gb-home-anchor');
      const stage = document.createElement('div');
      stage.className = 'gb-hero-stage';
      stage.dataset.component = 'gambiarra-hero-brand';
      stage.innerHTML = [
        '<div class="gb-hero-logo-wrap" data-infinity>',
        '<div class="gb-hero-logo-aura" aria-hidden="true"></div>',
        '<img alt="" aria-hidden="true" class="gb-hero-logo-slice">',
        '<img class="gb-hero-logo-img" alt="Resenha Code">',
        '</div>',
        '<div class="gb-glitch-title-row"><span class="gb-glitch-title"></span></div>',
      ].join('');
      host.prepend(stage);
      const hero = createHero(stage, host);
      if (hero) heroes.set(stage, hero);
    }
    for (const [stage, hero] of heroes) {
      if (!stage.isConnected) {
        hero.destroy();
        heroes.delete(stage);
      }
    }
  }

  function syncAnchor() {
    const ns = document.querySelector('[data-component="new-session"]');
    if (!ns) return;
    const host = ns.querySelector('[data-component="new-session-wordmark"]');
    if (!host) return;
    const anchor = host.parentElement?.parentElement === ns ? host.parentElement : null;
    if (anchor) anchor.classList.add('gb-home-anchor');
    else if (host.parentElement === ns) host.classList.add('gb-home-anchor');
  }

  function syncHalo() {
    const host = document.querySelector('[data-slot="new-session-composer"]');
    if (!host) { halo.detach(); return; }
    let canvas = host.querySelector(':scope > .gb-composer-halo-canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.setAttribute('data-studio-matrix', '');
      canvas.className = 'gb-composer-halo-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      host.prepend(canvas);
    }
    halo.attach(canvas);
  }

  // ------------------------------------------- sidebar Infinity (v2.15.1)
  // A barra nativa e substituida por uma navegacao no estilo Infinity: marca, perfil,
  // Programar (Area de trabalho, Projetos e historico) e rodape com Configuracoes.
  // Fechada, vira um rail de 68px com icones.
  const SB_ICONS = {
    newchat: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M10 4v12M4 10h12"/></svg>',
    home: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9.5 10 3l7 6.5V17h-4.5v-4.5h-5V17H3z"/></svg>',
    history: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 3.8 3.8"/></svg>',
    settings: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="10" cy="10" r="3"/><path d="M10 2.6v2.2M10 15.2v2.2M2.6 10h2.2M15.2 10h2.2M4.8 4.8l1.5 1.5M13.7 13.7l1.5 1.5M15.2 4.8l-1.5 1.5M6.3 13.7l-1.5 1.5"/></svg>',
  };
  function clickNative(action) {
    const el = document.querySelector('#vertical-tabs-sidebar [data-action="' + action + '"]') || document.querySelector('[data-action="' + action + '"]');
    if (!el) return false;
    el.click();
    return true;
  }

  let settingsOpening = false;

  // Painel de Configuracoes renderizado e com tamanho (o preview mantem o root em hidden).
  function settingsVisible() {
    const el = document.querySelector('.settings-screen, [data-slot="settings-window-shell"]');
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function settingsRouteOpen() {
    return location.pathname.replace(/\/+$/, '') === '/settings' || location.hash === '#settings' || settingsVisible();
  }

  // A navegacao nativa e assincrona: o clique no botao so agenda a troca de rota. Espera o
  // painel aparecer no DOM em vez de ler a rota no mesmo tique (que era o que quebrava).
  function waitSettingsVisible(timeoutMs) {
    return new Promise(resolve => {
      const started = Date.now();
      const tick = () => {
        if (settingsVisible() || location.hash === '#settings') { resolve(true); return; }
        if (Date.now() - started >= timeoutMs) { resolve(false); return; }
        setTimeout(tick, 70);
      };
      tick();
    });
  }

  async function openSettingsFromSidebar() {
    if (settingsOpening || settingsVisible()) return;
    // 1) Botao nativo de Configuracoes, quando o layout o renderiza (sidebar, rail ou menu).
    if (clickNative('vertical-tabs-settings')) {
      if (settingsVisible() || location.hash === '#settings') return;
      settingsOpening = true;
      try {
        if (await waitSettingsVisible(900)) return;
      } finally {
        settingsOpening = false;
      }
    }
    // 2) Atalho nativo settings.open (mod+,) como fallback unico quando nao ha botao nativo.
    //    O keymap escuta na captura do documentElement; evento disparado em window nao chega la.
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', {
      key: ',', code: 'Comma', ctrlKey: true, bubbles: true, cancelable: true, composed: true,
    }));
    if (settingsVisible() || location.hash === '#settings') return;
    settingsOpening = true;
    try {
      if (await waitSettingsVisible(500)) return;
      // 3) Ultimo recurso: rota direta /settings pelo history (origem oc://renderer).
      try {
        history.pushState(null, '', '/settings');
        window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
      } catch (error) {}
      if (await waitSettingsVisible(700)) return;
      if (!settingsRouteOpen()) toast('Configurações indisponível neste build.');
    } finally {
      settingsOpening = false;
    }
  }

  function toggleSidebar() {
    const button = document.querySelector('button[aria-controls="vertical-tabs-sidebar"]') || document.querySelector('[data-slot="collapsed-sidebar-toggle"] button');
    if (button) { button.click(); return; }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  }

  function sidebarRow(kind, label, icon) {
    return '<button type="button" class="gb-v6-sb-row" data-gb-sb="' + kind + '" title="' + label + '"><span class="gb-v6-sb-row-icon" aria-hidden="true">' + icon + '</span><span class="gb-v6-sb-row-label">' + label + '</span></button>';
  }

  function buildSidebarNav() {
    const nav = document.createElement('nav');
    nav.className = 'gb-v6-sb-nav';
    nav.setAttribute('aria-label', 'Navegação principal');
    nav.innerHTML = [
      '<div class="gb-v6-sb-group"><span class="gb-v6-sb-group-label">Programar</span>',
      sidebarRow('newchat', 'Novo chat', SB_ICONS.newchat),
      sidebarRow('home', 'Área de trabalho', SB_ICONS.home),
      sidebarRow('history', 'Projetos e histórico', SB_ICONS.history),
      '</div>',
    ].join('');
    return nav;
  }

  function buildSidebarFooter() {
    const foot = document.createElement('div');
    foot.className = 'gb-v6-sb-footer';
    foot.innerHTML = sidebarRow('settings', 'Configurações', SB_ICONS.settings);
    return foot;
  }

  // Novo chat de verdade: aciona o botao nativo de nova sessao (cria o draft no servidor).
  // Fallbacks: atalho nativo tab.new (mod+n) e, por ultimo, a acao de nova sessao da home.
  function goNewChat() {
    if (clickNative('vertical-tabs-new-session')) return;
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'n', code: 'KeyN', ctrlKey: true, bubbles: true, cancelable: true, composed: true,
    }));
    if (clickNative('home-new-session')) return;
    if (clickNative('vertical-tabs-home')) return;
    toast('Novo chat indisponível neste build.');
  }

  function onSidebarAction(kind) {
    if (kind === 'newchat') { goNewChat(); return; }
    if (kind === 'home') { if (!clickNative('vertical-tabs-home')) goNewChat(); return; }
    if (kind === 'history') { if (!clickNative('vertical-tabs-search')) toast('Projetos e histórico indisponível neste build.'); return; }
    if (kind === 'settings') openSettingsFromSidebar();
  }

  function wireSidebarActions(host) {
    if (host.dataset.gbSbWired === '1') return;
    host.dataset.gbSbWired = '1';
    host.addEventListener('click', event => {
      const row = event.target instanceof Element ? event.target.closest('[data-gb-sb]') : null;
      if (!row || !host.contains(row)) return;
      event.preventDefault();
      onSidebarAction(row.dataset.gbSb);
    });
  }

  function buildRail() {
    const rail = document.createElement('div');
    rail.className = 'gb-v6-sb-rail';
    rail.innerHTML = [
      '<div class="gb-v6-sb-rail-top">',
      '<span class="gb-v6-sb-rail-logo"><img alt="Resenha Code" src="' + LOGO_SRC + '"></span>',
      '<button type="button" class="gb-v6-sb-rail-expand" data-gb-sb-rail="expand" aria-label="Expandir barra lateral" title="Expandir barra lateral"><svg viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M5.25 3.5 8.75 7l-3.5 3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>',
      '<button type="button" class="gb-v6-sb-rail-avatar" data-gb-sb-rail="account" aria-label="Perfil e configurações" title="Perfil e configurações"><img alt=""></button>',
      '</div>',
      '<div class="gb-v6-sb-rail-nav">',
      '<button type="button" class="gb-v6-sb-rail-btn" data-gb-sb-rail="newchat" aria-label="Novo chat" title="Novo chat">' + SB_ICONS.newchat + '</button>',
      '<button type="button" class="gb-v6-sb-rail-btn" data-gb-sb-rail="home" aria-label="Área de trabalho" title="Área de trabalho">' + SB_ICONS.home + '</button>',
      '<button type="button" class="gb-v6-sb-rail-btn" data-gb-sb-rail="history" aria-label="Projetos e histórico" title="Projetos e histórico">' + SB_ICONS.history + '</button>',
      '</div>',
      '<div class="gb-v6-sb-rail-foot">',
      '<button type="button" class="gb-v6-sb-rail-btn" data-gb-sb-rail="settings" aria-label="Configurações" title="Configurações">' + SB_ICONS.settings + '</button>',
      '</div>',
    ].join('');
    rail.addEventListener('click', event => {
      const btn = event.target instanceof Element ? event.target.closest('[data-gb-sb-rail]') : null;
      if (!btn) return;
      const kind = btn.dataset.gbSbRail;
      if (kind === 'expand') { toggleSidebar(); return; }
      if (kind === 'account') { openSettingsFromSidebar(); return; }
      onSidebarAction(kind);
    });
    return rail;
  }

  function syncRailAvatar() {
    const src = avatarSrc(readName());
    for (const img of document.querySelectorAll('.gb-v6-sb-rail-avatar img')) {
      if (img.getAttribute('src') !== src) img.src = src;
    }
  }

  function syncSidebar() {
    const mounts = document.querySelectorAll('[data-slot="vertical-tabs-mount"]');
    for (const mount of mounts) {
      if (!mount.querySelector('.gb-v6-sb-brand-row')) {
        const brand = buildBrandRow();
        const banner = buildBanner();
        const greeting = buildGreeting(readName());
        const header = mount.querySelector(':scope > [data-slot="sidebar-header"]');
        if (header) {
          header.before(brand);
          brand.after(banner);
          banner.after(greeting);
        } else {
          mount.prepend(brand);
          brand.after(banner);
          banner.after(greeting);
        }
      }
      const greeting = mount.querySelector(':scope > .gb-v6-sb-greeting');
      if (greeting && greeting.dataset.gbSbWired !== '1') {
        greeting.dataset.gbSbWired = '1';
        greeting.addEventListener('click', () => openSettingsFromSidebar());
        greeting.addEventListener('keydown', event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          openSettingsFromSidebar();
        });
      }
      const nativeActions = mount.querySelector('[data-action="vertical-tabs-home"], [data-action="vertical-tabs-search"], [data-action="vertical-tabs-automations"]')?.parentElement;
      if (nativeActions && nativeActions !== mount && !nativeActions.classList.contains('gb-v6-sb-native-actions')) nativeActions.classList.add('gb-v6-sb-native-actions');
      if (greeting && !mount.querySelector(':scope > .gb-v6-sb-nav')) {
        const nav = buildSidebarNav();
        greeting.after(nav);
        wireSidebarActions(nav);
      }
      if (!mount.querySelector(':scope > .gb-v6-sb-footer')) {
        const foot = buildSidebarFooter();
        mount.append(foot);
        wireSidebarActions(foot);
      }
      if (!mount.dataset.infCompact && mount.clientWidth > 0 && mount.clientWidth < 150) mount.dataset.infCompact = '1';
      if (mount.dataset.infCompact === '1' && mount.clientWidth >= 150) delete mount.dataset.infCompact;
      if (!sidebarObserver) {
        sidebarObserver = new ResizeObserver((entries) => {
          for (const entry of entries) {
            const el = entry.target;
            if (el.clientWidth > 0 && el.clientWidth < 150) el.dataset.infCompact = '1';
            else delete el.dataset.infCompact;
          }
        });
      }
      sidebarObserver.observe(mount);
    }
    for (const aside of document.querySelectorAll('aside#vertical-tabs-sidebar')) {
      if (!aside.querySelector(':scope > .gb-v6-sb-rail')) aside.append(buildRail());
    }
    syncRailAvatar();
    syncBanner();
  }

  // Sidebar de Configuracoes no formato Infinity: rail arredondado e itens de uma
  // linha so. Os grupos (Aplicativo / Conexoes e projetos / Sistema) sao os que o
  // proprio app renderiza em .settings-nav-group; os rotulos entram por CSS
  // (::before por data-value) para nao mover nos que o Solid reconcilia.
  function syncSettingsSidebar() {
    for (const nav of document.querySelectorAll('.settings-screen .settings-sidebar .settings-nav')) {
      nav.classList.add('gb-mac-sidebar-rail');
      const back = nav.querySelector(':scope > .settings-back');
      if (back) back.classList.add('gb-mac-back-btn');
      for (const sub of nav.querySelectorAll('.gb-settings-item-sub')) sub.remove();
      const groupsHost = nav.querySelector('.settings-nav-groups');
      if (groupsHost) groupsHost.classList.add('gb-mac-nav-scroll');
    }
  }

  function syncAll() {
    syncQueued = false;
    rememberSession();
    syncHero();
    syncAnchor();
    syncHalo();
    syncSidebar();
    syncSettingsFooter();
    ensureApPanel();
    syncSettingsSidebar();
    hideSplash(false);
  }

  const schedule = () => {
    if (syncQueued) return;
    syncQueued = true;
    const run = () => {
      if (!syncQueued) return;
      // Pausa o observer durante o proprio sync: escritas do syncAll nao reagendam o loop.
      domObserver.disconnect();
      try { syncAll(); } finally { domObserver.observe(document.body, { childList: true, subtree: true }); }
    };
    requestAnimationFrame(run);
    // Janela oculta/minimizada pausa o rAF; o timer mantem a sincronizacao viva.
    setTimeout(run, 120);
  };

  const domObserver = new MutationObserver(schedule);
  domObserver.observe(document.body, { childList: true, subtree: true });

  syncAll();

  // Estado inicial: perfil (avatar/banner) e ajustes/boas-vindas. O resenha:settings do
  // resenha-custom.js chega em paralelo e e idempotente (onSettings).
  loadProfileMedia();
  loadSettings();

  window.ResenhaInfinity = {
    heroPhrases: PHRASES,
    setPhrases(list) {
      if (!Array.isArray(list) || !list.length) return;
      PHRASES.splice(0, PHRASES.length, ...list.map(String));
    },
    refresh: syncAll,
    applyTheme,
    openWelcome,
    exportChat: exportChatTxt,
    destroy() {
      domObserver.disconnect();
      sidebarObserver?.disconnect();
      for (const hero of heroes.values()) hero.destroy();
      heroes.clear();
      halo.destroy();
      ambient.destroy();
    },
  };
})();
