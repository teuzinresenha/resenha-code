const fs = require('fs');
const s = fs.readFileSync('resenha-custom.css', 'utf8');
const i = s.indexOf('progress-circle');
console.log('resenha-custom.css around progress-circle:\n', s.slice(Math.max(0, i - 500), i + 350));
