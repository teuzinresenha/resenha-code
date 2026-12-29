const fs = require('fs');
for (const f of ['resenha-os.css','resenha-glass.css','resenha-glass.js','resenha-infinity.js','resenha-custom.js']) {
  const s = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  s.forEach((l, i) => { if (/session-header|sticky|top-0|header|titlebar|review|side-region|side-panel/i.test(l)) console.log(f + ':' + (i + 1) + ': ' + l.trim().slice(0, 190)); });
}
