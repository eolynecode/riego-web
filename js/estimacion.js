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

/**
 * Parte con el suelo lleno en "desde" y avanza hora a hora hasta "ahora".
 * clima(t): { eto, lluvia } en mm, de la hora que termina en t
 * riegos: [{ inicio, horas, anotado, atrasado }] · calicatas: [{ t, prof, medida }]
 * Cada calicata reemplaza lo estimado en su profundidad.
 */
export function estimar(c, { desde, ahora, clima, riegos = [], calicatas = [] }) {
  const esp = espesores(c.profundidades, c.raiz), mm = esp.map((e) => Math.max(e, 10) / 10 * c.mojado / 100);
  const agua = mm.map((m) => c.cc * m), umbral = 1 - c.agotamiento / 100;
  const tasa = c.precipitacion * c.eficiencia / 100;
  const humedad = () => agua.map((w, i) => w / mm[i]);
  // El agua llena cada capa hasta su capacidad y pasa a la siguiente; lo que sobra se pierde en profundidad.
  const entrar = (lamina) => agua.forEach((w, i) => { const cabe = Math.max(0, Math.min(lamina, c.cc * mm[i] - w)); agua[i] += cabe; lamina -= cabe; });

  const inicio = Math.floor(desde / HORA) * HORA, lecturas = [{ t: inicio, humedad: humedad() }];
  for (let t = inicio + HORA; t <= ahora; t += HORA) {
    const { eto, lluvia } = clima(t);
    // Bajo el mínimo la planta consume cada vez menos.
    const et = eto * c.kc * Math.min(1, balance(c, humedad()).fraccion / umbral);
    const disp = agua.map((w, i) => esp[i] ? RAICES[i] * Math.max(0, w - c.pmp * mm[i]) : 0), total = disp.reduce((a, b) => a + b, 0);
    if (total) agua.forEach((w, i) => { agua[i] = Math.max(Math.min(w, c.pmp * mm[i]), w - et * disp[i] / total); });

    const regado = riegos.reduce((a, r) => a + Math.max(0, Math.min(t, r.inicio + r.horas * HORA) - Math.max(t - HORA, r.inicio)) / HORA, 0);
    entrar(aporteLluvia(c, lluvia) + regado * tasa);

    for (const k of calicatas) if (Math.floor(k.t / HORA) * HORA === t) {
      const i = c.profundidades.indexOf(k.prof);
      if (i >= 0) agua[i] = Math.max(0, Math.min(k.medida, c.cc)) * mm[i];
    }
    // Un riego anotado después de una calicata de la misma hora no puede quedar borrado por ella.
    for (const r of riegos) if (!r.atrasado && Math.ceil((r.inicio + r.horas * HORA) / HORA) * HORA === t
      && calicatas.some((k) => Math.floor(k.t / HORA) * HORA === t && k.t < r.anotado)) entrar(r.horas * tasa);
    lecturas.push({ t, humedad: humedad() });
  }
  return lecturas;
}
