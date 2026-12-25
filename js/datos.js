// Única puerta de datos de la app. Para conectar sensores reales, reemplazar
// el cuerpo de estas funciones por llamadas fetch() al servidor; las pantallas no cambian.
import { CUARTELES, simular, horaEntera, HORA, HORAS_LLUVIA } from './simulador.js';

const CLAVE = 'riego-web.v1';
const nuevo = () => ({ ancla: Date.now(), eto: 5.5, riegos: [], calicatas: [], params: {}, propios: [], borrados: [], siguiente: 7, lluvias: [], turnos: { horasDia: 20, simultaneos: 2, inicio: 6 } });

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

export async function obtenerCampo() {
  const e = estado(), ahora = Date.now();
  const lluvias = e.lluvias.filter((l) => l.tipo === 'caida');
  const cuarteles = [...CUARTELES.filter((c) => !e.borrados.includes(c.id)), ...e.propios].map((guardado) => {
    const original = { ...guardado, ...e.params[guardado.id] };
    const usuario = e.riegos.filter((r) => r.cuartel === original.id);
    const { lecturas: crudas, riegos } = simular(original, { ancla: original.creado ?? e.ancla, ahora, riegosUsuario: usuario, lluvias });
    const corr = correcciones(original.id, crudas, original.profundidades);
    const { sim, ...publico } = original;
    const lecturas = crudas.map((l) => ({ t: l.t, humedad: l.humedad.map((h, i) => Math.max(0, h + corr[i])) }));
    return {
      ...publico, lecturas, ultima: lecturas.at(-1),
      riegos: [...riegos, ...usuario].sort((a, b) => b.inicio - a.inicio),
      calicatas: e.calicatas.filter((x) => x.cuartel === original.id).reverse(),
      nodo: { id: `NODO-${original.id.slice(1).padStart(2, '0')}`, bateria: sim.bateria, senal: sim.senal },
    };
  });
  return { ahora, eto: e.eto, turnos: e.turnos, lluvias: [...e.lluvias].sort((a, b) => b.dia.localeCompare(a.dia)), cuarteles };
}

export async function registrarRiego(cuartel, horas) {
  const id = crypto.randomUUID?.() ?? String(Date.now());
  estado().riegos.push({ id, cuartel, horas, inicio: horaEntera(Date.now()) - Math.ceil(horas) * HORA });
  return { id, ok: guardar() };
}
export async function eliminarRiego(id) {
  estado().riegos = estado().riegos.filter((r) => r.id !== id);
  return guardar();
}
export async function registrarCalicata(cuartel, prof, medida) {
  const c = (await obtenerCampo()).cuarteles.find((x) => x.id === cuartel);
  const i = c.profundidades.indexOf(prof), sensor = c.ultima.humedad[i];
  const previa = correcciones(cuartel, null, c.profundidades)[i];
  estado().calicatas.push({ cuartel, prof, medida, sensor, t: Date.now(), correccion: previa + medida - sensor });
  return guardar();
}
export async function guardarParametros(id, valores) { estado().params[id] = valores; return guardar(); }
export async function crearCuartel(valores) {
  const e = estado(), id = `c${e.siguiente++}`;
  // Mientras no haya sensor, el cuartel nuevo recibe lecturas simuladas.
  e.propios.push({ id, profundidades: [30, 60, 90], ...valores, creado: Date.now(), sim: { sesgo: [0, 0, 0], bateria: 100, senal: -90 } });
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
