// Genera los PNG del ícono sin dependencias: node iconos/generar.mjs
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';
const trozo = (tipo, datos) => {
  const t = Buffer.concat([Buffer.from(tipo), datos]), l = Buffer.alloc(4), c = Buffer.alloc(4);
  l.writeUInt32BE(datos.length); c.writeUInt32BE(crc32(t));
  return Buffer.concat([l, t, c]);
};
const gota = (x, y) => { // coordenadas 0..1
  const dx = x - .5, dy = y - .58, r = .19;
  if (Math.hypot(dx, dy) <= r) return true;
  const k = (y - .2) / (.485 - .2);
  return k >= 0 && k <= 1 && Math.abs(dx) <= .165 * Math.pow(k, 1.15);
};
for (const n of [192, 512]) {
  const px = Buffer.alloc(n * (n * 3 + 1));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let a = 0;
    for (let i = 0; i < 16; i++) a += gota((x + (i % 4 + .5) / 4) / n, (y + ((i >> 2) + .5) / 4) / n) / 16;
    [0x17, 0x47, 0x33].forEach((v, i) => { px[y * (n * 3 + 1) + 1 + x * 3 + i] = Math.round(v + (255 - v) * a); });
  }
  const cab = Buffer.alloc(13); cab.writeUInt32BE(n, 0); cab.writeUInt32BE(n, 4); cab[8] = 8; cab[9] = 2;
  writeFileSync(new URL(`icono-${n}.png`, import.meta.url), Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', cab), trozo('IDAT', deflateSync(px)), trozo('IEND', Buffer.alloc(0))]));
}
