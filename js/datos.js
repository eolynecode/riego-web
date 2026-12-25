// Única puerta de datos de la app. Para conectar sensores reales, reemplazar
// el cuerpo de estas funciones por llamadas fetch() al servidor; las pantallas no cambian.
import { CUARTELES, simular, horaEntera, HORA } from './simulador.js';

const CLAVE = 'riego-web.v1';
export const EDITABLES = ['nombre', 'cultivo', 'ha', 'cc', 'pmp', 'raiz', 'agotamiento', 'mojado', 'kc', 'precipitacion', 'eficiencia'];
const nuevo = () => ({ ancla: Date.now(), eto: 5.5, riegos: [], calicatas: [], params: {} });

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
  const cuarteles = CUARTELES.map((original) => {
    const usuario = e.riegos.filter((r) => r.cuartel === original.id);
    const { lecturas: crudas, riegos } = simular(original, { ancla: e.ancla, ahora, riegosUsuario: usuario });
    const corr = correcciones(original.id, crudas, original.profundidades);
    const { sim, ...publico } = original;
    const lecturas = crudas.map((l) => ({ t: l.t, humedad: l.humedad.map((h, i) => Math.max(0, h + corr[i])) }));
    return {
      ...publico, ...e.params[original.id], lecturas, ultima: lecturas.at(-1),
      riegos: [...riegos, ...usuario].sort((a, b) => b.inicio - a.inicio),
      calicatas: e.calicatas.filter((x) => x.cuartel === original.id).reverse(),
      nodo: { id: `NODO-0${original.id.slice(1)}`, bateria: sim.bateria, senal: sim.senal },
    };
  });
  return { ahora, eto: e.eto, cuarteles };
}

export async function registrarRiego(cuartel, horas) {
  estado().riegos.push({ id: crypto.randomUUID?.() ?? String(Date.now()), cuartel, horas, inicio: horaEntera(Date.now()) - Math.ceil(horas) * HORA });
  return guardar();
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
export async function guardarEto(eto) { estado().eto = eto; return guardar(); }
export async function reiniciar() { memoria = nuevo(); return guardar(); }
