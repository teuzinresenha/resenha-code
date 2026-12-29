const fs = require('fs');
for (const f of ['resenha-os.css','resenha-glass.css','resenha-glass.js','resenha-infinity.css','resenha-infinity.js','resenha-custom.js','resenha-custom.css']) {
  let s; try { s = fs.readFileSync(f, 'utf8'); } catch { continue; }
  const lines = s.split(/\r?\n/);
  let hits = 0;
  lines.forEach((l, i) => { if (/titlebar|window-control|win-control|minimize|maximize|traffic|app-region|gb-v6-win|close-button|window-button/i.test(l) && hits < 25) { console.log(f + ':' + (i + 1) + ': ' + l.trim().slice(0, 170)); hits++; } });
}
