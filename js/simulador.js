// Campo simulado. Se elimina cuando existan sensores reales.
import { espesores, balance, aplicar, aporteLluvia } from './riego.js';

export const HORA = 36e5, DIA = 24 * HORA;
export const horaEntera = (t) => Math.floor(t / HORA) * HORA;

const base = { profundidades: [30, 60, 90], eficiencia: 90, riego: 'Goteo' };
// "ultimo" y "cada": días desde el último riego y frecuencia. "forma": polígono del plano.
export const CUARTELES = [
  { ...base, id: 'c1', nombre: 'Cuartel 1', cultivo: 'Cerezos', suelo: 'Franco', ha: 4.2, cc: 28, pmp: 14, raiz: 90, agotamiento: 40, mojado: 45, kc: 1.0, precipitacion: 2.0,
    forma: [[20, 40], [205, 22], [212, 190], [28, 200]], sim: { ultimo: 4.4, cada: 4, sesgo: [1, -1, .5], bateria: 92, senal: -88 } },
  { ...base, id: 'c2', nombre: 'Cuartel 2', cultivo: 'Cerezos', suelo: 'Franco arenoso', ha: 3.6, cc: 20, pmp: 9, raiz: 90, agotamiento: 40, mojado: 45, kc: 1.0, precipitacion: 2.0,
    forma: [[215, 21], [395, 15], [398, 180], [222, 189]], sim: { ultimo: 1.3, cada: 3, sesgo: [-1, 0, 1], bateria: 81, senal: -97 } },
  { ...base, id: 'c3', nombre: 'Cuartel 3', cultivo: 'Nogales', suelo: 'Franco arcilloso', ha: 6.8, cc: 34, pmp: 18, raiz: 110, agotamiento: 45, mojado: 60, kc: 1.1, precipitacion: 2.4,
    forma: [[405, 15], [580, 30], [572, 210], [408, 180]], sim: { ultimo: 1.6, cada: 7, sesgo: [.5, 1, -1], bateria: 76, senal: -104 } },
  { ...base, id: 'c4', nombre: 'Cuartel 4', cultivo: 'Uva de mesa', suelo: 'Franco', ha: 5.1, cc: 27, pmp: 13, raiz: 80, agotamiento: 35, mojado: 50, kc: .85, precipitacion: 1.8,
    forma: [[29, 210], [213, 199], [220, 375], [40, 385]], sim: { ultimo: 2.2, cada: 4, sesgo: [0, -.5, .5], bateria: 34, senal: -91 } },
  { ...base, id: 'c5', nombre: 'Cuartel 5', cultivo: 'Uva de mesa', suelo: 'Arcilloso', ha: 2.9, cc: 38, pmp: 22, raiz: 80, agotamiento: 35, mojado: 50, kc: .85, precipitacion: 1.8,
    forma: [[223, 198], [398, 190], [404, 370], [230, 375]], sim: { ultimo: .45, cada: 5, sobreriego: 1.7, sesgo: [.5, 0, 0], bateria: 88, senal: -83 } },
  { ...base, id: 'c6', nombre: 'Cuartel 6', cultivo: 'Nogales', suelo: 'Franco', ha: 4.7, cc: 29, pmp: 14, raiz: 110, agotamiento: 45, mojado: 60, kc: 1.1, precipitacion: 2.4,
    forma: [[408, 190], [571, 220], [560, 380], [414, 370]], sim: { ultimo: 3, cada: 6, sesgo: [0, 0, 0], bateria: 7, senal: -118, corte: 14 } },
];

// Ruido determinista: la misma hora entrega siempre la misma lectura.
function ruido(semilla) {
  const x = Math.sin(semilla * 12.9898) * 43758.5453;
  return x - Math.floor(x) - .5;
}

/** Humedad horaria "sin corregir" desde 30 días antes del ancla hasta ahora. */
// Sin "cada", el cuartel se riega solo al llegar al mínimo, hasta el ancla.
export const HORAS_LLUVIA = 4;
export function simular(c, { ancla, ahora, riegosUsuario = [], lluvias = [] }) {
  const n = +c.id.slice(1), s = c.sim;
  const inicio = horaEntera(ancla) - 30 * DIA, fin = horaEntera(ahora);
  const mmPorPunto = espesores(c.profundidades, c.raiz).map((e) => Math.max(e, 10) / 10 * c.mojado / 100);
  const raices = [.5, .33, .17];
  const agua = mmPorPunto.map((m) => c.cc * m);
  const programados = [];
  if (s.cada) for (let d = s.ultimo; d < 30; d += s.cada) programados.unshift(horaEntera(ancla - d * DIA));

  const lecturas = [], riegos = [];
  let regandoHasta = 0;
  for (let t = inicio; t <= fin; t += HORA) {
    const tasa = c.precipitacion * c.eficiencia / 100;
    if (programados[0] <= t) {
      programados.shift();
      const falta = agua.reduce((a, w, i) => a + Math.max(0, c.cc * mmPorPunto[i] - w), 0);
      const horas = Math.max(1, Math.round(falta / tasa * (s.sobreriego ?? 1)));
      riegos.push({ inicio: t, horas });
      regandoHasta = t + horas * HORA;
    }
    if (!s.cada && t < ancla && t >= regandoHasta) {
      const b = balance(c, agua.map((w, i) => w / mmPorPunto[i]));
      if (b.fraccion < 1 - c.agotamiento / 100) {
        const horas = Math.max(1, Math.round(aplicar(c, b.deficit).horas));
        riegos.push({ inicio: t, horas });
        regandoHasta = t + horas * HORA;
      }
    }
    for (const l of lluvias) if (t >= l.t && t < l.t + HORAS_LLUVIA * HORA) agua[0] += aporteLluvia(c, l.mm / HORAS_LLUVIA);
    if (t < regandoHasta || riegosUsuario.some((r) => t >= r.inicio && t < r.inicio + r.horas * HORA)) agua[0] += tasa;

    // Evapotranspiración: solo de día, con máximo a las 14 h y variación diaria.
    const h = new Date(t).getHours();
    const sol = h >= 7 && h <= 21 ? Math.sin(Math.PI * (h - 7) / 14) / 8.92 : 0;
    const et = 5.5 * c.kc * (1 + .25 * ruido(n * 97 + Math.floor(t / DIA))) * sol;
    const disp = agua.map((w, i) => raices[i] * Math.max(0, w / mmPorPunto[i] - c.pmp));
    const total = disp.reduce((a, b) => a + b, 0) || 1;
    agua.forEach((_, i) => { agua[i] -= et * disp[i] / total; });

    // Drenaje del exceso hacia la capa siguiente.
    agua.forEach((w, i) => {
      const baja = Math.max(0, w - c.cc * mmPorPunto[i]) * (i === 2 ? .06 : .35);
      agua[i] -= baja;
      if (i < 2) agua[i + 1] += baja;
    });
    lecturas.push({ t, humedad: agua.map((w, i) => Math.min(w / mmPorPunto[i], c.cc * 1.35) + s.sesgo[i] + .35 * ruido(n * 1000 + i * 77 + t / HORA % 99991)) });
  }
  const corte = s.corte ? horaEntera(ancla) - s.corte * HORA : Infinity;
  return { lecturas: lecturas.filter((l) => l.t <= corte), riegos };
}
