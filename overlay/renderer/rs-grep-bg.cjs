const fs = require('fs');
for (const f of ['resenha-os.css','resenha-glass.css','resenha-infinity.js','resenha-custom.js','resenha-glass.js']) {
  const s = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  s.forEach((l, i) => { if (/bg-v2-background|v2-background-bg-base|tabs-trigger|session-side|review-panel|backdrop-filter/.test(l)) console.log(f + ':' + (i + 1) + ': ' + l.trim().slice(0, 180)); });
}
