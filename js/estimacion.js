// Estimación del agua del suelo sin sensores: balance por hora entre lo que consume
// el cultivo (clima) y lo que entra (riegos y lluvia). Funciones puras.
import { espesores, balance, aporteLluvia } from './riego.js';

const HORA = 36e5;
const RAICES = [.5, .33, .17]; // reparto del consumo por profundidad

/** Respuestas de una calicata al tacto -> fracción de agua útil (punto medio de cada rango). */
export const TACTO = [
  ['Seca, se desmorona', .12], ['Apenas se junta', .38], ['Forma una bola firme', .62],
  ['Bola húmeda, marca la mano', .88], ['Muy mojada, suelta agua', 1],
];
export const humedadAlTacto = (c, fraccion) => c.pmp + (c.cc - c.pmp) * fraccion;

/** Parte del consumo diario que ocurre a cada hora, cuando no hay datos de clima. */
export const sol = (t) => { const h = new Date(t).getHours(); return h >= 7 && h <= 21 ? Math.sin(Math.PI * (h - 7) / 14) / 8.88 : 0; };

/** Suelo por capas que gana y pierde agua. "agua" en mm por capa, desde la superficie. */
function suelo(c, humedad) {
  const esp = espesores(c.profundidades, c.raiz), mm = esp.map((e) => Math.max(e, 10) / 10 * c.mojado / 100);
  const agua = mm.map((m, i) => humedad[i] * m), umbral = 1 - c.agotamiento / 100;
  const actual = () => agua.map((w, i) => w / mm[i]);
  return {
    agua, mm, humedad: actual,
    /** Consumo del cultivo. Bajo el mínimo la planta consume cada vez menos. */
    consumir(eto) {
      const et = eto * c.kc * Math.min(1, balance(c, actual()).fraccion / umbral);
      const disp = agua.map((w, i) => esp[i] ? RAICES[i] * Math.max(0, w - c.pmp * mm[i]) : 0), total = disp.reduce((a, b) => a + b, 0);
      if (total) agua.forEach((w, i) => { agua[i] = Math.max(Math.min(w, c.pmp * mm[i]), w - et * disp[i] / total); });
    },
    /** El agua llena cada capa hasta su capacidad y pasa a la siguiente; lo que sobra se pierde en profundidad. */
    entrar(lamina) { agua.forEach((w, i) => { const cabe = Math.max(0, Math.min(lamina, c.cc * mm[i] - w)); agua[i] += cabe; lamina -= cabe; }); },
  };
}

/**
 * Parte con el suelo lleno en "desde" y avanza hora a hora hasta "ahora".
 * clima(t): { eto, lluvia } en mm, de la hora que termina en t
 * riegos: [{ inicio, horas, anotado, atrasado }] · calicatas: [{ t, prof, medida }]
 * Cada calicata reemplaza lo estimado en su profundidad.
 */
export function estimar(c, { desde, ahora, clima, riegos = [], calicatas = [] }) {
  const s = suelo(c, c.profundidades.map(() => c.cc)), tasa = c.precipitacion * c.eficiencia / 100;
  const inicio = Math.floor(desde / HORA) * HORA, lecturas = [{ t: inicio, humedad: s.humedad() }];
  for (let t = inicio + HORA; t <= ahora; t += HORA) {
    const { eto, lluvia } = clima(t);
    s.consumir(eto);
    const regado = riegos.reduce((a, r) => a + Math.max(0, Math.min(t, r.inicio + r.horas * HORA) - Math.max(t - HORA, r.inicio)) / HORA, 0);
    s.entrar(aporteLluvia(c, lluvia) + regado * tasa);

    for (const k of calicatas) if (Math.floor(k.t / HORA) * HORA === t) {
      const i = c.profundidades.indexOf(k.prof);
      if (i >= 0) s.agua[i] = Math.max(0, Math.min(k.medida, c.cc)) * s.mm[i];
    }
    // Un riego anotado después de una calicata de la misma hora no puede quedar borrado por ella.
    for (const r of riegos) if (!r.atrasado && Math.ceil((r.inicio + r.horas * HORA) / HORA) * HORA === t
      && calicatas.some((k) => Math.floor(k.t / HORA) * HORA === t && k.t < r.anotado)) s.entrar(r.horas * tasa);
    lecturas.push({ t, humedad: s.humedad() });
  }
  return lecturas;
}

/** "¿Y si no riego?": el suelo de hoy y de cada día siguiente, solo con consumo y lluvia. dias: [{ eto, lluvia }] */
export function secar(c, humedad, dias) {
  const s = suelo(c, humedad), foto = () => ({ humedad: s.humedad(), fraccion: balance(c, s.humedad()).fraccion });
  return [foto(), ...dias.map(({ eto, lluvia }) => {
    for (let h = 0; h < 24; h++) { s.consumir(eto / 24); s.entrar(aporteLluvia(c, lluvia / 24)); }
    return foto();
  })];
}

/** Agua útil de una humedad: 0 es seco (marchitez) y 1 es lleno (capacidad de campo). */
export const util = (c, h) => Math.max(0, Math.min(1, (h - c.pmp) / (c.cc - c.pmp)));

/**
 * Compara lo que decía la app justo antes de cada calicata con lo que había en terreno.
 * error: diferencia promedio · sesgo: positivo si la app marca de más. Ambos en fracción de agua útil.
 */
export function acierto(c, calicatas) {
  const dif = calicatas.map((k) => util(c, k.sensor) - util(c, k.medida)), n = dif.length;
  return { veces: new Set(calicatas.map((k) => k.t)).size, medidas: n, error: n ? dif.reduce((a, d) => a + Math.abs(d), 0) / n : null, sesgo: n ? dif.reduce((a, d) => a + d, 0) / n : null };
}
