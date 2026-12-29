const fs = require('fs');
const s = fs.readFileSync('C:/Users/Teuzin/Projects/resenha-code/overlay/renderer/resenha-glass.js', 'utf8').split(/\r?\n/);
console.log('lines', s.length);
s.forEach((l, i) => { if (/^(\(function|\(\(\)|const |let |var |function |  function |  const [A-Za-z_]+ = (?:\(|function)|  window\.|  document\.addEventListener|  new MutationObserver|  setInterval|  setTimeout|  requestAnimationFrame|  const ensure|  const sync|  const apply|  const mount|  const boot)/.test(l) || /ensureUi|MutationObserver|ResenhaPersonalizacao|wallpaperChoose|syncWindowActive|setInterval/.test(l)) { if (l.length < 220) console.log((i + 1) + ': ' + l.trim().slice(0, 160)); } });
