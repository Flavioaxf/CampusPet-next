// Gera os ícones da PWA (marca neutra, 05 §8) a partir da logo em docs/assets/logo.svg:
// desenho na cor da marca sobre o fundo claro do app. O contorno (comandos M/L/Z, regra evenodd)
// é rasterizado por varredura com superamostragem; PNG gravado só com node:zlib, sem dependências.
// Uso: node scripts/pwa/gerar-icones.mjs   (grava em public/icons/)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const INK = [0x7d, 0x2f, 0x1a]; // --color-brand-800
const PAPER = [0xfa, 0xf8, 0xf1]; // fundo do app (background_color do manifest)
const LOGO = new URL('../../docs/assets/logo.svg', import.meta.url);
const OUT = new URL('../../public/icons/', import.meta.url);

/** Lê os contornos da logo: lista de polígonos [[x, y], ...]. Aceita só M, L e Z. */
function readLogo() {
  const svg = readFileSync(LOGO, 'utf8');
  const d = svg.match(/\sd="([^"]+)"/)?.[1];
  if (!d) throw new Error('logo.svg sem atributo d');
  const polys = [];
  let cur = null;
  for (const [, cmd, args] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const nums = args
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (cmd === 'M') {
      cur = [[nums[0], nums[1]]];
      polys.push(cur);
      for (let i = 2; i < nums.length; i += 2) cur.push([nums[i], nums[i + 1]]);
    } else if (cmd === 'L') {
      for (let i = 0; i < nums.length; i += 2) cur.push([nums[i], nums[i + 1]]);
    } else if (cmd === 'Z') {
      cur = null;
    } else {
      throw new Error(`comando de path não suportado: ${cmd}`);
    }
  }
  return polys;
}

const POLYS = readLogo();
const BOX = POLYS.flat().reduce(
  (b, [x, y]) => ({
    x0: Math.min(b.x0, x),
    y0: Math.min(b.y0, y),
    x1: Math.max(b.x1, x),
    y1: Math.max(b.y1, y),
  }),
  { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity },
);

/** Cobertura (0 a 1) da logo em cada pixel, com o lado maior ocupando `scale` do ícone. */
function coverage(size, scale) {
  const k = (scale * size) / Math.max(BOX.x1 - BOX.x0, BOX.y1 - BOX.y0);
  const ox = (size - (BOX.x1 - BOX.x0) * k) / 2 - BOX.x0 * k;
  const oy = (size - (BOX.y1 - BOX.y0) * k) / 2 - BOX.y0 * k;
  const edges = [];
  for (const poly of POLYS) {
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[(i + 1) % poly.length];
      if (ay !== by) edges.push([ax * k + ox, ay * k + oy, bx * k + ox, by * k + oy]);
    }
  }
  const SS = 8; // sublinhas por pixel; na horizontal a cobertura é exata
  const cov = new Float64Array(size * size);
  const xs = [];
  for (let py = 0; py < size; py++) {
    for (let s = 0; s < SS; s++) {
      const y = py + (s + 0.5) / SS;
      xs.length = 0;
      for (const [x1, y1, x2, y2] of edges) {
        if ((y1 <= y && y < y2) || (y2 <= y && y < y1)) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.max(0, xs[i]);
        const b = Math.min(size, xs[i + 1]);
        for (let px = Math.floor(a); px < b; px++) {
          const overlap = Math.min(b, px + 1) - Math.max(a, px);
          if (overlap > 0) cov[py * size + px] += overlap / SS;
        }
      }
    }
  }
  return cov;
}

/**
 * @param size lado em pixels
 * @param scale fração do lado ocupada pela logo
 * @param corner raio dos cantos (fração do lado); 0 = fundo inteiro (maskable, Apple)
 */
function render(size, scale, corner) {
  const cov = coverage(size, scale);
  const SS = 4;
  const rgba = Buffer.alloc(size * size * 4);
  const r = corner * size;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let bg = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = px + (sx + 0.5) / SS;
          const y = py + (sy + 0.5) / SS;
          // Fundo com cantos arredondados.
          const dx = Math.max(r - x, x - (size - r), 0);
          const dy = Math.max(r - y, y - (size - r), 0);
          if (r === 0 || dx * dx + dy * dy <= r * r) bg++;
        }
      }
      const w = Math.min(1, cov[py * size + px]);
      const i = (py * size + px) * 4;
      for (let c = 0; c < 3; c++) rgba[i + c] = Math.round(PAPER[c] + (INK[c] - PAPER[c]) * w);
      rgba[i + 3] = Math.round((bg / (SS * SS)) * 255);
    }
  }
  return png(size, rgba);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // 8 bits por canal
  header[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
const files = {
  'icon-192.png': render(192, 0.8, 0.22),
  'icon-512.png': render(512, 0.8, 0.22),
  // Maskable: o sistema recorta a forma; a logo fica dentro da zona segura (círculo de 80%).
  'icon-maskable-512.png': render(512, 0.66, 0),
  'apple-touch-icon.png': render(180, 0.78, 0),
  'favicon-32.png': render(32, 0.92, 0.18),
};
for (const [name, data] of Object.entries(files)) {
  writeFileSync(new URL(name, OUT), data);
  console.log(`${name}: ${data.length} bytes`);
}
