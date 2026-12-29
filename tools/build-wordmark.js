// Gera a marca do Resenha em pixel art (grade 21x21) para overlay/renderer/resenha-wordmark.svg.
// Uso: <node> tools/build-wordmark.js
// A saida e mergeada por corrida horizontal (path unico, fill branco, crispEdges).
const fs = require('node:fs');
const path = require('node:path');

const SIZE = 21;
const CENTER = (SIZE - 1) / 2;

// Glifo A em 7x7 (linha por linha).
const GLYPH_A = [
  '..###..',
  '.#...#.',
  '#.....#',
  '#.....#',
  '#######',
  '#.....#',
  '#.....#'
];

function octDistance(dx, dy) {
  return Math.max(Math.abs(dx), Math.abs(dy), (Math.abs(dx) + Math.abs(dy)) / Math.SQRT2);
}

function buildGrid() {
  const grid = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));

  // Anel octogonal: 1 px de espessura entre 8.2 e 10.4 de distancia.
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const d = octDistance(x - CENTER, y - CENTER);
      if (d >= 8.2 && d <= 10.4) grid[y][x] = true;
    }
  }

  // Letra A centralizada: 7x7 em (7..13, 7..13).
  const ox = 7;
  const oy = 7;
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) {
      if (GLYPH_A[y][x] === '#') grid[oy + y][ox + x] = true;
    }
  }

  // Brilhos em cruz nos quatro cantos, fora do anel.
  for (const [cx, cy] of [[2, 2], [18, 2], [2, 18], [18, 18]]) {
    grid[cy][cx] = true;
    grid[cy - 1][cx] = true;
    grid[cy + 1][cx] = true;
    grid[cy][cx - 1] = true;
    grid[cy][cx + 1] = true;
  }

  return grid;
}

function gridToPath(grid) {
  const parts = [];
  for (let y = 0; y < SIZE; y++) {
    let x = 0;
    while (x < SIZE) {
      if (!grid[y][x]) { x++; continue; }
      let run = 1;
      while (x + run < SIZE && grid[y][x + run]) run++;
      parts.push('M' + x + ' ' + y + 'h' + run + 'v1h-' + run + 'z');
      x += run;
    }
  }
  return parts.join('');
}

const grid = buildGrid();
const d = gridToPath(grid);
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + SIZE + ' ' + SIZE +
  '" width="' + SIZE * 10 + '" height="' + SIZE * 10 +
  '" shape-rendering="crispEdges" role="img" aria-label="Resenha">' +
  '<path fill="#ffffff" d="' + d + '"/></svg>\n';

const out = path.join(__dirname, '..', 'overlay', 'renderer', 'resenha-wordmark.svg');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, svg);
console.log('[wordmark]', out, svg.length, 'bytes,', d.length, 'de path');
