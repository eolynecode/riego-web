// Única puerta de datos de la app. Los cuarteles de ejemplo usan sensores simulados; los del
// usuario se estiman con el clima. Para conectar sensores reales, reemplazar aquí las lecturas.
import { CUARTELES, simular, horaEntera, HORA, DIA, HORAS_LLUVIA } from './simulador.js';
import { estimar, sol } from './estimacion.js';
import { traerClima, unir, enHora } from './clima.js';

const CLAVE = 'riego-web.v1';
const nuevo = () => ({ ancla: Date.now(), eto: 5.5, riegos: [], calicatas: [], params: {}, propios: [], borrados: [], siguiente: 7, lluvias: [], lugar: null, clima: null, turnos: { horasDia: 20, simultaneos: 2, inicio: 6 } });

/** Fecha local como AAAA-MM-DD. */
export const claveDia = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

let memoria;
function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(memoria)); return true; } catch { return false; }
}
function estado() {
  if (!memoria) {
    try { memoria = { ...nuevo(), ...JSON.parse(localStorage.getItem(CLAVE)) }; } catch { memoria = nuevo(); }
    guardar();
  }
  return memoria;
}

/** Corrección por profundidad: la última calicata manda. */
function correcciones(id, crudas, profundidades) {
  return profundidades.map((prof) => {
    const cal = estado().calicatas.filter((x) => x.cuartel === id && x.prof === prof).at(-1);
    return cal ? cal.correccion : 0;
  });
}

const DIAS_LLUVIA = 7; // más allá, el pronóstico de lluvia es muy incierto para atrasar riegos

/** Desde cuándo se estima: el último riego completo que indicó el usuario. */
const partida = (c) => c.lleno ? Math.min(new Date(`${c.lleno}T12:00:00`).getTime(), horaEntera(c.creado)) : horaEntera(c.creado);

/** Clima por hora. Lo que el usuario anotó reemplaza la lluvia de ese día; sin datos, usa el consumo de Ajustes. */
function climaPorHora(e) {
  const anotados = new Set(e.lluvias.filter((l) => l.tipo === 'caida').map((l) => l.dia)), caidas = e.lluvias.filter((l) => l.tipo === 'caida');
  const memo = new Map();
  return (t) => {
    if (!memo.has(t)) {
      const x = enHora(e.clima, t), propia = caidas.reduce((a, l) => a + (t > l.t && t <= l.t + HORAS_LLUVIA * HORA ? l.mm / HORAS_LLUVIA : 0), 0);
      memo.set(t, { eto: x.eto ?? e.eto * sol(t - HORA), lluvia: propia + (anotados.has(claveDia(t - 1)) ? 0 : x.lluvia ?? 0) });
    }
    return memo.get(t);
  };
}
/** Totales del clima por día local: { 'AAAA-MM-DD': { eto, lluvia, porCaer, horas } } */
function climaPorDia(clima, ahora) {
  const dias = {};
  clima?.eto.forEach((eto, i) => {
    const t = clima.desde + i * HORA, d = dias[claveDia(t - 1)] ??= { eto: 0, lluvia: 0, porCaer: 0, horas: 0 }, mm = clima.lluvia[i] ?? 0;
    if (eto !== null) { d.eto += eto; d.horas++; }
    if (t > ahora) d.porCaer += mm; else d.lluvia += mm;
  });
  return dias;
}

export async function obtenerCampo(nDias = 14) {
  const e = estado(), ahora = Date.now();
  const lluvias = e.lluvias.filter((l) => l.tipo === 'caida'), clima = climaPorHora(e), porDia = climaPorDia(e.clima, ahora);
  const cuarteles = [...CUARTELES.filter((c) => !e.borrados.includes(c.id)), ...e.propios].map((guardado) => {
    const original = { ...guardado, ...e.params[guardado.id] };
    const usuario = e.riegos.filter((r) => r.cuartel === original.id), calicatas = e.calicatas.filter((x) => x.cuartel === original.id);
    const { sim, ...publico } = original;
    let lecturas, riegos = [], nodo = null, desde = null;
    if (original.ejemplo) {
      const s = simular(original, { ancla: e.ancla, ahora, riegosUsuario: usuario, lluvias });
      const corr = correcciones(original.id, s.lecturas, original.profundidades);
      lecturas = s.lecturas.map((l) => ({ t: l.t, humedad: l.humedad.map((h, i) => Math.max(0, h + corr[i])) }));
      riegos = s.riegos;
      nodo = { id: `NODO-${original.id.slice(1).padStart(2, '0')}`, bateria: sim.bateria, senal: sim.senal };
    } else {
      desde = partida(original);
      lecturas = estimar(original, { desde, ahora, clima, riegos: usuario, calicatas });
    }
    return {
      ...publico, lecturas, ultima: lecturas.at(-1), nodo, desde, estimado: !original.ejemplo,
      riegos: [...riegos, ...usuario].sort((a, b) => b.inicio - a.inicio), calicatas: calicatas.reverse(),
    };
  });
  const pronostico = Array.from({ length: nDias }, (_, i) => {
    const x = new Date(ahora); x.setDate(x.getDate() + i);
    const dia = claveDia(x), d = porDia[dia], propias = e.lluvias.filter((l) => l.dia === dia), esperadas = propias.filter((l) => l.tipo === 'esperada');
    // Lo anotado manda. Con lluvia ya caída hoy, no se suma además la del pronóstico.
    const lluvia = esperadas.length ? esperadas.reduce((a, l) => a + l.mm, 0) : propias.length || i >= DIAS_LLUVIA ? 0 : d?.porCaer ?? 0;
    return { lluvia: lluvia < .5 ? 0 : lluvia, eto: Math.max(.1, d?.horas >= 20 ? d.eto : e.eto) };
  });
  return {
    ahora, eto: pronostico[0].eto, etoManual: e.eto, pronostico, turnos: e.turnos, cuarteles, lugar: e.lugar, climaVisto: e.clima?.visto ?? null,
    lluvias: [...e.lluvias].sort((a, b) => b.dia.localeCompare(a.dia)),
    lluviasClima: Object.entries(porDia).filter(([dia, d]) => d.lluvia >= 1 && !lluvias.some((l) => l.dia === dia)).map(([dia, d]) => ({ dia, mm: d.lluvia, t: new Date(`${dia}T12:00:00`).getTime() })),
  };
}

/** Actualiza el clima si tiene más de 3 horas o si un cuartel necesita días anteriores. Devuelve si hubo cambios. */
let intento = 0;
export async function actualizarClima() {
  const e = estado(), ahora = Date.now();
  if (!e.lugar) return false;
  const primero = Math.max(ahora - 90 * DIA, Math.min(ahora, ...e.propios.map(partida)));
  const faltan = e.clima && primero < e.clima.desde;
  if (e.clima && !faltan && ahora - e.clima.visto < 3 * HORA) return false;
  if (ahora - intento < 5 * 6e4) return false;
  intento = ahora;
  const lugar = e.lugar, nuevoClima = await traerClima(lugar, e.clima && !faltan ? e.clima.visto - DIA : primero, ahora);
  if (estado().lugar !== lugar) return false; // cambió de lugar mientras llegaba la respuesta
  estado().clima = unir(e.clima, nuevoClima);
  guardar(); intento = 0;
  return true;
}
export const reintentarClima = () => { intento = 0; };
export async function guardarLugar(lugar) { Object.assign(estado(), { lugar, clima: null }); intento = 0; return guardar(); }

/** Sin "dia", el riego terminó recién. Con un día anterior, parte a la hora de los turnos. */
export async function registrarRiego(cuartel, horas, dia) {
  const id = crypto.randomUUID?.() ?? String(Date.now());
  const ahora = Date.now(), atrasado = !!dia && dia < claveDia(ahora);
  const inicio = atrasado ? new Date(`${dia}T00:00:00`).getTime() + estado().turnos.inicio * HORA : horaEntera(ahora) - Math.ceil(horas) * HORA;
  estado().riegos.push({ id, cuartel, horas, inicio, atrasado, anotado: ahora });
  return { id, ok: guardar() };
}
export async function eliminarRiego(id) {
  estado().riegos = estado().riegos.filter((r) => r.id !== id);
  return guardar();
}
/** medidas: [{ prof, medida }] en % volumétrico. */
export async function registrarCalicata(cuartel, medidas) {
  const c = (await obtenerCampo()).cuarteles.find((x) => x.id === cuartel), t = Date.now();
  for (const { prof, medida } of medidas) {
    const i = c.profundidades.indexOf(prof), sensor = c.ultima.humedad[i];
    const previa = c.estimado ? 0 : correcciones(cuartel, null, c.profundidades)[i];
    estado().calicatas.push({ cuartel, prof, medida, sensor, t, correccion: previa + medida - sensor });
  }
  return guardar();
}
export async function guardarParametros(id, valores) { estado().params[id] = valores; return guardar(); }
export async function crearCuartel(valores) {
  const e = estado(), id = `c${e.siguiente++}`;
  e.propios.push({ id, profundidades: [30, 60, 90], ...valores, creado: Date.now() });
  return { id, ok: guardar() };
}
export async function borrarCuartel(id) {
  const e = estado();
  if (CUARTELES.some((c) => c.id === id)) e.borrados.push(id);
  e.propios = e.propios.filter((c) => c.id !== id);
  e.riegos = e.riegos.filter((r) => r.cuartel !== id);
  e.calicatas = e.calicatas.filter((r) => r.cuartel !== id);
  delete e.params[id];
  return guardar();
}
export async function quitarEjemplos() {
  for (const c of CUARTELES) if (!estado().borrados.includes(c.id)) await borrarCuartel(c.id);
  return guardar();
}
export async function guardarTurnos(turnos) { estado().turnos = turnos; return guardar(); }

// La lluvia de hoy se supone recién terminada; la de días anteriores, a mediodía.
const caida = (dia) => ({ tipo: 'caida', t: dia === claveDia(Date.now()) ? horaEntera(Date.now()) - HORAS_LLUVIA * HORA : new Date(`${dia}T12:00:00`).getTime() });
/** Fecha futura: lluvia esperada, que solo afecta al calendario. Hoy o antes: lluvia caída. */
export async function registrarLluvia(dia, mm) {
  estado().lluvias.push({ id: crypto.randomUUID?.() ?? String(Date.now()), dia, mm, ...(dia > claveDia(Date.now()) ? { tipo: 'esperada' } : caida(dia)) });
  return guardar();
}
export async function confirmarLluvia(id) {
  const l = estado().lluvias.find((x) => x.id === id);
  if (l) Object.assign(l, caida(l.dia));
  return guardar();
}
export async function eliminarLluvia(id) { estado().lluvias = estado().lluvias.filter((l) => l.id !== id); return guardar(); }
export async function guardarEto(eto) { estado().eto = eto; return guardar(); }
export async function reiniciar() { memoria = nuevo(); return guardar(); }
