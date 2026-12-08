// Gera os ícones genéricos da PWA (marca neutra, 05 §8): pata branca sobre a cor padrão da marca.
// Desenho vetorial simples, rasterizado com superamostragem; PNG gravado só com node:zlib.
// Uso: node scripts/pwa/gerar-icones.mjs   (grava em public/icons/)
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BRAND = [0xa5, 0x40, 0x24]; // --color-brand-700
const OUT = new URL('../../public/icons/', import.meta.url);

// Pata em coordenadas de 0 a 1 (centro em 0,5): almofada e quatro dedos (elipses).
const PAW = [
  { cx: 0.5, cy: 0.645, rx: 0.205, ry: 0.175 },
  { cx: 0.275, cy: 0.42, rx: 0.08, ry: 0.1 },
  { cx: 0.405, cy: 0.295, rx: 0.082, ry: 0.105 },
  { cx: 0.595, cy: 0.295, rx: 0.082, ry: 0.105 },
  { cx: 0.725, cy: 0.42, rx: 0.08, ry: 0.1 },
];

function inPaw(x, y) {
  return PAW.some((e) => ((x - e.cx) / e.rx) ** 2 + ((y - e.cy) / e.ry) ** 2 <= 1);
}

/**
 * @param size lado em pixels
 * @param pawScale fração do lado ocupada pela pata
 * @param corner raio dos cantos (fração do lado); 0 = fundo inteiro (maskable, Apple)
 */
function render(size, pawScale, corner) {
  const SS = 4;
  const rgba = Buffer.alloc(size * size * 4);
  const r = corner * size;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let bg = 0;
      let paw = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = px + (sx + 0.5) / SS;
          const y = py + (sy + 0.5) / SS;
          // Fundo com cantos arredondados.
          const dx = Math.max(r - x, x - (size - r), 0);
          const dy = Math.max(r - y, y - (size - r), 0);
          if (r === 0 || dx * dx + dy * dy <= r * r) {
            bg++;
            const u = 0.5 + (x / size - 0.5) / pawScale;
            const v = 0.5 + (y / size - 0.5) / pawScale;
            if (inPaw(u, v)) paw++;
          }
        }
      }
      const n = SS * SS;
      const a = bg / n;
      const w = bg ? paw / bg : 0;
      const i = (py * size + px) * 4;
      rgba[i] = Math.round(BRAND[0] + (255 - BRAND[0]) * w);
      rgba[i + 1] = Math.round(BRAND[1] + (255 - BRAND[1]) * w);
      rgba[i + 2] = Math.round(BRAND[2] + (255 - BRAND[2]) * w);
      rgba[i + 3] = Math.round(a * 255);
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
  'icon-192.png': render(192, 0.78, 0.22),
  'icon-512.png': render(512, 0.78, 0.22),
  // Maskable: o sistema recorta a forma; a pata fica dentro da zona segura (círculo de 80%).
  'icon-maskable-512.png': render(512, 0.56, 0),
  'apple-touch-icon.png': render(180, 0.7, 0),
  'favicon-32.png': render(32, 0.86, 0.18),
};
for (const [name, data] of Object.entries(files)) {
  writeFileSync(new URL(name, OUT), data);
  console.log(`${name}: ${data.length} bytes`);
}
