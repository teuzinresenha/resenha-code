const fs = require('fs');
const s = fs.readFileSync('resenha-infinity.css', 'utf8');
for (const pat of ['[data-session-title]', 'session-header', 'vertical-tabs', 'titlebar']) {
  let i = 0, n = 0;
  while ((i = s.indexOf(pat, i)) >= 0 && n < 6) { console.log('##', pat, '@', i, '::', s.slice(Math.max(0, i - 200), i + 300).replace(/\s+/g, ' ')); i += pat.length; n++; }
}
