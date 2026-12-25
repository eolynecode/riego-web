// Clima real desde Open-Meteo (datos CC BY 4.0). El plan gratuito es solo para uso no comercial.
const HORA = 36e5, DIA = 24 * HORA;

async function pedir(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`Clima: respuesta ${r.status}`);
  return r.json();
}

export async function buscarLugar(texto) {
  const { results = [] } = await pedir(`https://geocoding-api.open-meteo.com/v1/search?count=5&language=es&name=${encodeURIComponent(texto)}`);
  return results.map((x) => ({ nombre: x.name, detalle: [x.admin1, x.country].filter(Boolean).join(', '), ...cercano(x.latitude, x.longitude) }));
}
/** Basta con una ubicación aproximada (cerca de 1 km). */
export const cercano = (lat, lon) => ({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 });

/** Series por hora: el valor en "desde + i horas" es el total de la hora que termina ahí. */
export async function traerClima({ lat, lon }, desde, ahora) {
  const dias = Math.max(2, Math.min(92, Math.ceil((ahora - desde) / DIA) + 1));
  const { hourly: h } = await pedir(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=et0_fao_evapotranspiration,precipitation&past_days=${dias}&forecast_days=16&timeformat=unixtime`);
  if (!h?.time?.length) throw new Error('Clima: respuesta sin datos');
  return { desde: h.time[0] * 1000, eto: h.et0_fao_evapotranspiration, lluvia: h.precipitation, visto: ahora };
}

/** Conserva las horas antiguas que ya no vienen en la serie nueva. */
export function unir(vieja, nueva, maximo = 400 * 24) {
  if (!vieja || vieja.desde >= nueva.desde) return nueva;
  const n = Math.round((nueva.desde - vieja.desde) / HORA);
  const junta = (k) => [...Array.from({ length: n }, (_, i) => vieja[k][i] ?? null), ...nueva[k]].slice(-maximo);
  const eto = junta('eto');
  return { desde: nueva.desde + nueva.eto.length * HORA - eto.length * HORA, eto, lluvia: junta('lluvia'), visto: nueva.visto };
}
export function enHora(clima, t) {
  const i = clima ? Math.round((t - clima.desde) / HORA) : -1;
  return { eto: clima?.eto[i] ?? null, lluvia: clima?.lluvia[i] ?? null };
}
