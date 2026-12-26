// Dibujo del suelo cortado. Los poros azules son el agua útil de cada capa: a mitad de agua, la mitad de los poros.
import { util } from './estimacion.js';

const FONDO = 110; // cm que se muestran
const LIMITES = [0, 45, 75, FONDO]; // cada capa rodea a su sensor (30, 60 y 90 cm)
const TIERRA = {
  Arenoso: ['#b08a5a', '#bd9866', '#c9a674'], 'Franco arenoso': ['#8c623d', '#9c7149', '#ab8157'], Franco: ['#6b4730', '#7e593c', '#90694a'],
  'Franco limoso': ['#6f5742', '#816850', '#937a60'], 'Franco arcilloso': ['#74412d', '#865038', '#985f45'], Arcilloso: ['#65362a', '#774436', '#885244'],
};

/** Azar repetible: el mismo cuartel se dibuja siempre igual. */
function azar(texto) {
  let a = [...texto].reduce((h, l) => Math.imul(h ^ l.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const r1 = (n) => Math.round(n * 10) / 10;

/** Poros repartidos en una capa. "u" ordena cuál se vacía primero, sin saltos ni zonas vacías. */
function poros(r, ancho, y0, y1, paso) {
  const lista = [];
  for (let y = y0 + paso * .7; y < y1 - paso * .3; y += paso * .86) for (let x = paso * .3; x < ancho; x += paso)
    lista.push({ x: r1(x + (r() - .5) * paso * .75), y: r1(y + (r() - .5) * paso * .6), r: r1(paso * (.13 + r() * .15)) });
  const orden = lista.map((_, i) => i);
  for (let i = orden.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [orden[i], orden[j]] = [orden[j], orden[i]]; }
  orden.forEach((k, i) => { lista[k].u = (i + .5) / lista.length; });
  return lista;
}
/** Borde entre capas, con la misma altura en ambos extremos para que los cortes vecinos calcen. */
function borde(r, ancho, y, alto) {
  const n = Math.max(3, Math.round(ancho / 60)), p = [`${0} ${y}`];
  for (let i = 1; i <= n; i++) { const x = ancho * i / n, w = ancho / n; p.push(`Q${r1(x - w / 2)} ${r1(y + (r() - .5) * alto)} ${r1(x)} ${i === n ? y : r1(y + (r() - .5) * alto * .4)}`); }
  return `M${p.join('')}`;
}
function capas(c, r, ancho, y) {
  const color = TIERRA[c.suelo] ?? TIERRA.Franco, base = y(FONDO);
  return color.map((k, i) => `<path fill="${k}" d="${i ? borde(r, ancho, y(LIMITES[i]), 9) : `M0 ${y(0)}H${ancho}`}V${base}H0Z"/>`);
}
const circulo = (p) => `M${r1(p.x - p.r)} ${p.y}a${p.r} ${p.r} 0 1 0 ${r1(p.r * 2)} 0a${p.r} ${p.r} 0 1 0 ${r1(-p.r * 2)} 0`;

/** Corte pequeño para la vista del campo. Sin lectura, el suelo queda gris y sin agua. */
export function corte(c, humedad, ancho = 240) {
  const r = azar(c.id), y = (cm) => cm * 150 / FONDO, fondo = capas(c, r, ancho, y);
  const s = fondo.map((f, i) => {
    const a = humedad ? util(c, humedad[i]) : 0, ps = poros(r, ancho, y(LIMITES[i]), y(LIMITES[i + 1]), 11);
    return `${f}<path class="mojado" style="opacity:${r1(a * 10) / 25}" d="M0 ${y(LIMITES[i])}H${ancho}V${y(LIMITES[i + 1])}H0Z"/><path class="vacios" d="${ps.filter((p) => p.u >= a).map(circulo).join('')}"/><path class="llenos" d="${ps.filter((p) => p.u < a).map(circulo).join('')}"/>`;
  }).join('');
  return `<svg class="corte${humedad ? '' : ' mudo'}" viewBox="0 0 ${ancho} 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${s}</svg>`;
}

/** Raíz que se afina: un trazo curvo con ancho variable. */
function raiz(x0, y0, x1, y1, grosor, r) {
  const cx = x0 + (x1 - x0) * (.15 + r() * .25), cy = y0 + (y1 - y0) * (.35 + r() * .2), dx = x0 + (x1 - x0) * (.7 + r() * .25), dy = y0 + (y1 - y0) * (.55 + r() * .25);
  const izq = [], der = [], N = 14;
  for (let i = 0; i <= N; i++) {
    const t = i / N, m = 1 - t, x = m ** 3 * x0 + 3 * m * m * t * cx + 3 * m * t * t * dx + t ** 3 * x1, y = m ** 3 * y0 + 3 * m * m * t * cy + 3 * m * t * t * dy + t ** 3 * y1;
    const vx = 3 * m * m * (cx - x0) + 6 * m * t * (dx - cx) + 3 * t * t * (x1 - dx), vy = 3 * m * m * (cy - y0) + 6 * m * t * (dy - cy) + 3 * t * t * (y1 - dy), l = Math.hypot(vx, vy) || 1, g = grosor * m ** .8 / 2 + .35;
    izq.push(`${r1(x - vy / l * g)} ${r1(y + vx / l * g)}`); der.unshift(`${r1(x + vy / l * g)} ${r1(y - vx / l * g)}`);
  }
  return `M${[...izq, ...der].join('L')}Z`;
}

const ANCHO = 560, SUELO = 70, ESCALA = 3; // el alto total es 400
/** Altura de una profundidad dentro de la escena, en %. */
export const altura = (cm) => (SUELO + cm * ESCALA) / 4;

/** Calicata grande: planta, raíces hasta su profundidad real y poros que se pueden vaciar día a día. */
export function escena(c) {
  const r = azar(c.id), y = (cm) => SUELO + cm * ESCALA, x = 300, fondo = capas(c, r, ANCHO, y);
  const arbol = !/tomate|ma[ií]z/i.test(c.cultivo), vid = /uva|vid|parr/i.test(c.cultivo), g = !arbol ? 8 : vid ? 15 : 30, hasta = y(Math.min(c.raiz, FONDO + 6));
  const suelo = fondo.map((f, i) => `${f}<g data-capa="${i}"><path class="mojado" d="M0 ${y(LIMITES[i])}H${ANCHO}V${y(LIMITES[i + 1])}H0Z"/>${poros(r, ANCHO, y(LIMITES[i]) + 4, y(LIMITES[i + 1]), 17).map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${p.r}" data-u="${p.u.toFixed(4)}"/>`).join('')}</g>`).join('');
  const ramas = [[0, 1, .8], [-60, .86, .6], [70, .8, .6], [-120, .55, .5], [130, .5, .5], [-165, .28, .4], [175, .24, .4]];
  const raices = ramas.map(([dx, f, w]) => { const fx = x + dx + (r() - .5) * 24, fy = SUELO + (hasta - SUELO) * f; return raiz(x + dx * .06, SUELO - 4, fx, fy, g * w * .7, r) + raiz(x + dx * .45, SUELO + (fy - SUELO) * .5, fx + (dx < 0 ? 40 : -38), fy - 8, g * w * .28, r); }).join('');
  const pasto = Array.from({ length: 46 }, (_, i) => { const px = i * 12.4 + r() * 8, h = 5 + r() * 9; return `M${r1(px)} ${SUELO + 1}q${r1((r() - .5) * 3)} ${r1(-h * .6)} ${r1((r() - .5) * 9)} ${r1(-h)}`; }).join('');
  const lluvia = Array.from({ length: 34 }, () => `M${r1(r() * ANCHO)} ${r1(r() * 48)}l-3 13`).join('');
  return `<svg viewBox="0 0 ${ANCHO} 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path class="lluvia" d="${lluvia}"/>${suelo}<path class="raices" d="${raices}"/>
    <path class="tronco" d="M${x - g * .42} -2C${x - g * .5} 30 ${x - g * .45} 50 ${x - g * .95} ${SUELO + 5}H${x + g * .95}C${x + g * .45} 50 ${x + g * .36} 30 ${x + g * .46} -2Z"/>
    ${/goteo/i.test(c.riego ?? '') ? `<path class="manguera" d="M0 ${SUELO - 4}H${ANCHO}"/>` : ''}<path class="pasto" d="${pasto}"/></svg>`;
}

/** Deja la escena con la humedad indicada. Solo cambia los poros que se llenan o se vacían. */
export function pintar(caja, c, humedad) {
  caja.querySelectorAll('[data-capa]').forEach((g, i) => {
    const a = util(c, humedad[i]);
    g.firstElementChild.style.opacity = a * .4;
    for (const p of g.querySelectorAll('circle')) p.classList.toggle('lleno', +p.dataset.u < a);
  });
}
