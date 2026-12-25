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

/** Calendario proyectado: riega el día en que el agua bajaría del umbral. */
export function proyectar(c, rec, nDias) {
  if (rec.estado === 'sin') return null;
  let agua = rec.fraccion * rec.capacidad;
  const minimo = rec.umbral * rec.capacidad;
  const plan = [];
  for (let d = 0; d < nDias; d++) {
    let riego = null;
    if (agua - rec.etc < minimo) {
      riego = aplicar(c, rec.capacidad - agua);
      agua = rec.capacidad;
    }
    agua -= rec.etc;
    plan.push(riego);
  }
  return plan;
}
