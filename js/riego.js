// Cálculo de riego: funciones puras, sin interfaz ni datos simulados.
// Humedades en % volumétrico, láminas en mm, profundidades en cm.

export const HORAS_SIN_DATOS = 6; // desde aquí la lectura no sirve para recomendar

/** Espesor de suelo (cm) que representa cada sensor, recortado a la zona de raíces. */
export function espesores(profundidades, raiz) {
  return profundidades.map((p, i) => {
    const desde = i === 0 ? 0 : (profundidades[i - 1] + p) / 2;
    const hasta = i === profundidades.length - 1 ? Infinity : (p + profundidades[i + 1]) / 2;
    return Math.max(0, Math.min(raiz, hasta) - desde);
  });
}

/** Agua en la zona de raíces, referida a toda la superficie del cuartel. */
export function balance(c, humedad) {
  const esp = espesores(c.profundidades, c.raiz);
  let capacidad = 0, deficit = 0, exceso = 0;
  esp.forEach((e, i) => {
    const mmPorPunto = (e * 10 / 100) * (c.mojado / 100); // mm por cada 1 % de humedad
    const h = Math.max(humedad[i], c.pmp);
    capacidad += (c.cc - c.pmp) * mmPorPunto;
    deficit += Math.max(0, c.cc - h) * mmPorPunto;
    exceso += Math.max(0, h - c.cc) * mmPorPunto;
  });
  return { capacidad, deficit, exceso, fraccion: 1 - deficit / capacidad };
}

/** Lámina neta (mm) -> lo que hay que aplicar con el equipo de riego. */
export function aplicar(c, neta) {
  const bruta = neta / (c.eficiencia / 100);
  return { neta, bruta, horas: bruta / c.precipitacion, m3: bruta * 10 * c.ha };
}

/** Agua que salió del equipo en un conjunto de riegos. */
export function usada(c, riegos) {
  const horas = riegos.reduce((a, r) => a + r.horas, 0), mm = horas * c.precipitacion;
  return { veces: riegos.length, horas, mm, m3: mm * 10 * c.ha };
}

/**
 * Estado y recomendación.
 * regar: queda menos de 1 día sobre el umbral · pronto: menos de 3 días
 * exceso: sobre capacidad de campo · bien · sin: no hay lectura reciente
 */
export function recomendar(c, lectura, eto, ahora) {
  const edadHoras = lectura ? (ahora - lectura.t) / 36e5 : Infinity;
  const etc = eto * c.kc;
  if (edadHoras > HORAS_SIN_DATOS) return { estado: 'sin', edadHoras, etc };
  const b = balance(c, lectura.humedad);
  const umbral = 1 - c.agotamiento / 100;
  const dias = Math.max(0, (b.fraccion - umbral) * b.capacidad / etc);
  let estado = 'bien';
  if (dias < 1) estado = 'regar';
  else if (b.exceso > b.capacidad * 0.05) estado = 'exceso';
  else if (dias < 3) estado = 'pronto';
  return { estado, edadHoras, etc, umbral, dias, ...b, riego: aplicar(c, b.deficit) };
}

/** Milímetros de lluvia que llegan al suelo que riega el equipo. */
export const LLUVIA_EFECTIVA = 0.8;
export const aporteLluvia = (c, mm) => mm * LLUVIA_EFECTIVA * c.mojado / 100;

/** Un intento de calendario. "anticipar": días que se permite adelantar un riego si sobra turno. */
function intentar(cuarteles, turnos, lluvia, nDias, anticipar) {
  const campo = cuarteles.map(({ c, rec }) => ({
    c, etc: rec.etc, etcs: rec.etcs, capacidad: rec.capacidad, minimo: rec.umbral * rec.capacidad,
    agua: rec.fraccion * rec.capacidad, dias: [], bajo: [],
  }));
  let estres = 0;
  for (let d = 0; d < nDias; d++) {
    const usadas = Array(turnos.simultaneos).fill(0);
    for (const q of campo) q.etc = q.etcs?.[d] ?? q.etc;
    for (const q of campo) { q.agua = Math.min(q.capacidad, q.agua + aporteLluvia(q.c, lluvia[d] ?? 0)); q.dias[d] = null; }
    const margen = (q) => (q.agua - q.minimo) / q.etc; // días hasta el mínimo
    for (const q of [...campo].sort((a, b) => margen(a) - margen(b))) {
      const m = margen(q), falta = aplicar(q.c, q.capacidad - q.agua).horas;
      if (m >= 1 + anticipar || falta < 0.01) continue;
      const k = usadas.indexOf(Math.min(...usadas)), libre = turnos.horasDia - usadas[k];
      if (libre < Math.min(1, falta)) continue;
      if (m >= 1 && falta > libre && falta <= turnos.horasDia) continue; // no partir un riego que puede esperar
      const h = Math.min(falta, libre), neta = h * q.c.precipitacion * q.c.eficiencia / 100;
      q.dias[d] = { ...aplicar(q.c, neta), inicio: turnos.inicio + usadas[k] };
      q.agua += neta; usadas[k] += h;
    }
    for (const q of campo) {
      q.agua -= q.etc;
      if (q.agua < q.minimo - 1e-6) { q.bajo.push(d); estres += q.minimo - q.agua; }
      q.agua = Math.max(0, q.agua);
    }
  }
  return { campo, estres };
}

/**
 * Reparte los riegos según los turnos { horasDia, simultaneos, inicio } y la lluvia esperada por día (mm).
 * Riega primero lo más urgente, y adelanta riegos solo si así menos cuarteles bajan del mínimo.
 * Con rec.etcs (consumo de cada día según el pronóstico), usa ese valor en vez de rec.etc.
 * Devuelve, por cuartel: dias (riego o null) y bajo (días que termina bajo el mínimo).
 */
export function planificar(cuarteles, turnos, lluvia, nDias) {
  let mejor;
  for (let a = 0; a <= 4; a++) {
    const r = intentar(cuarteles, turnos, lluvia, nDias, a);
    if (!mejor || r.estres < mejor.estres - 0.01) mejor = r;
  }
  return mejor.campo.map(({ dias, bajo }) => ({ dias, bajo }));
}
