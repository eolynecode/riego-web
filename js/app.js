import { recomendar, planificar, LLUVIA_EFECTIVA } from './riego.js';
import { SUELOS, CULTIVOS, RIEGOS } from './referencias.js';
import * as datos from './datos.js';
import { graficar } from './grafico.js';

const HORA = 36e5, DIA = 24 * HORA, DIAS_PLAN = 14;
const vista = document.getElementById('vista');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n, d = 0) => n.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
const horas = (h) => { const m = Math.round(h * 12) * 5; return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const fecha = (t, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(t).toLocaleString('es-CL', { hour12: false, ...o });
const corta = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
const dentroDe = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x; };
const mayus = (s) => s[0].toUpperCase() + s.slice(1);
const edad = (h) => h < 1 ? 'hace menos de 1 h' : h < 48 ? `hace ${Math.floor(h)} h` : `hace ${Math.floor(h / 24)} días`;

const ESTADOS = {
  regar: { nombre: 'Regar hoy', icono: '<path d="M8 1.5C5 5.5 3.5 7.7 3.5 10a4.5 4.5 0 0 0 9 0c0-2.3-1.5-4.5-4.5-8.5z"/>', orden: 0 },
  sin: { nombre: 'Sin datos', icono: '<path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>', orden: 1 },
  pronto: { nombre: 'Regar pronto', icono: '<path d="M8 4v4.5l3 2M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', orden: 2 },
  exceso: { nombre: 'Exceso de agua', icono: '<path d="M1.5 5c2-2 4-2 6.5 0s4.5 2 6.5 0M1.5 11c2-2 4-2 6.5 0s4.5 2 6.5 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', orden: 3 },
  bien: { nombre: 'Humedad adecuada', icono: '<path d="M2.5 8.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>', orden: 4 },
};
const icono = (e) => `<span class="icono e-${e}"><svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">${ESTADOS[e].icono}</svg><span class="oculto">${ESTADOS[e].nombre}</span></span>`;

const hora = (h) => { const m = Math.round(h * 12) * 5; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const turno = (r) => `${hora(r.inicio)} a ${hora(r.inicio + r.horas)}${r.inicio + r.horas > 24 ? ' del día siguiente' : ''}`;
const cuando = (d) => d === 0 ? 'hoy' : d === 1 ? 'mañana' : `en ${d} días`;
const fechaDia = (dia, o) => fecha(`${dia}T12:00:00`, o);

let campo, rango = 7, grafica = 'agua';
const abiertos = new Set(['historial']); // secciones desplegadas

async function cargar() {
  campo = await datos.obtenerCampo();
  for (const c of campo.cuarteles) {
    c.rec = recomendar(c, c.ultima, campo.eto, campo.ahora);
    // Justo después de regar es normal que el suelo esté sobre su capacidad: no es una alerta.
    c.recien = c.riegos.some((r) => r.id && campo.ahora - (r.inicio + r.horas * HORA) < DIA);
    if (c.recien && c.rec.estado === 'exceso') c.rec.estado = 'bien';
  }
  const claves = Array.from({ length: DIAS_PLAN }, (_, d) => datos.claveDia(dentroDe(d)));
  campo.lluvia = claves.map((k) => campo.lluvias.filter((l) => l.tipo === 'esperada' && l.dia === k).reduce((a, l) => a + l.mm, 0));
  const con = campo.cuarteles.filter((c) => c.rec.estado !== 'sin');
  planificar(con.map((c) => ({ c, rec: c.rec })), campo.turnos, campo.lluvia, DIAS_PLAN).forEach((p, i) => { con[i].plan = p; });
}
const proximo = (c) => c.plan ? c.plan.dias.findIndex(Boolean) : -1;
/** Color e icono: todo lo que se riega hoy se ve igual, aunque el riego se haya adelantado. */
const aspecto = (c) => proximo(c) === 0 ? 'regar' : c.rec.estado;

/** Lo que hay que saber del cuartel, en pocas palabras. */
function frase(c) {
  const d = proximo(c);
  if (c.rec.estado === 'sin') return `Sin señal ${edad(c.rec.edadHoras).replace('hace', 'desde hace')}`;
  if (d === 0) return `Regar hoy, ${horas(c.plan.dias[0].horas)}`;
  if (c.rec.estado === 'regar') return c.plan.bajo.includes(0) ? 'Necesita riego, sin turno hoy' : 'Esperar la lluvia de hoy';
  const riego = d < 0 ? `Sin riegos en ${DIAS_PLAN} días` : `Regar ${cuando(d)}`;
  return c.recien ? `Recién regado. ${riego}` : c.rec.estado === 'exceso' ? `Muy húmedo. ${riego}` : riego;
}
const nivel = (c) => `<span class="nivel" aria-hidden="true"><i style="width:${c.rec.fraccion * 100}%"></i><u style="left:${c.rec.umbral * 100}%"></u></span>`;
const botonRegado = (c) => `<button type="button" class="claro" data-regado="${c.id}" aria-label="Ya regué ${esc(c.nombre)}">Ya lo regué</button>`;
/** Sección plegable. Recuerda si estaba abierta al redibujar la pantalla. */
const tema = (clave, titulo, resumen, cuerpo) => `<details class="tema" data-tema="${clave}"${abiertos.has(clave) ? ' open' : ''}><summary><h2>${titulo}</h2><small>${resumen}</small></summary><div class="cuerpo">${cuerpo}</div></details>`;

/* ---------- Mi campo ---------- */
/** Usa el plano de ejemplo mientras esté completo; si cambian los cuarteles, arma un esquema ordenado. */
function formas(cs) {
  if (cs.length === 6 && cs.every((c) => c.forma)) return { alto: 400, poligonos: cs.map((c) => c.forma) };
  const cols = cs.length === 4 ? 2 : Math.min(3, cs.length), ancho = 560 / cols, alto = 180, filas = Math.ceil(cs.length / cols);
  const v = (f, k) => [20 + k * ancho + 7 * Math.sin(f * 2.3 + k), 18 + f * alto + 9 * Math.sin(k * 1.9 + f)];
  const dentro = (p, dx, dy) => [p[0] + dx, p[1] + dy];
  return { alto: filas * alto + 36, poligonos: cs.map((_, i) => {
    const f = Math.floor(i / cols), k = i % cols;
    return [dentro(v(f, k), 5, 5), dentro(v(f, k + 1), -5, 5), dentro(v(f + 1, k + 1), -5, -5), dentro(v(f + 1, k), 5, -5)];
  }) };
}
/** El campo visto desde arriba: hileras de plantas, con el color de cada cuartel según su agua. */
function plano() {
  const { alto, poligonos } = formas(campo.cuarteles);
  return `<svg class="plano" viewBox="0 0 600 ${alto}" role="group" aria-label="Plano de cuarteles">${campo.cuarteles.map((c, i) => {
    const forma = poligonos[i], e = c.rec.estado, d = proximo(c);
    const cx = forma.reduce((a, p) => a + p[0], 0) / 4, cy = forma.reduce((a, p) => a + p[1], 0) / 4;
    const giro = Math.atan2(forma[1][1] - forma[0][1], forma[1][0] - forma[0][0]) * 180 / Math.PI;
    const texto = e === 'sin' ? 'Sin señal' : d === 0 ? 'Regar hoy' : e === 'regar' ? 'Falta agua' : e === 'exceso' ? 'Muy húmedo' : d < 0 ? 'Bien' : `Regar ${cuando(d)}`;
    return `<a href="#/cuartel/${c.id}" class="e-${aspecto(c)}" aria-label="${esc(c.nombre)}: ${texto}">
      <pattern id="h-${c.id}" width="17" height="15" patternUnits="userSpaceOnUse" patternTransform="rotate(${giro.toFixed(1)})"><circle cx="8.5" cy="7.5" r="5.2"/></pattern>
      <polygon class="suelo" points="${forma.join(' ')}"/><polygon points="${forma.join(' ')}" fill="url(#h-${c.id})"/>
      <text x="${cx}" y="${cy - 2}" class="pn">${esc(c.nombre.length > 14 ? c.nombre.slice(0, 13) + '…' : c.nombre)}</text>
      <text x="${cx}" y="${cy + 24}">${texto}</text></a>`;
  }).join('')}</svg>`;
}

const SIN_CUARTELES = '<section class="vacio"><h2>Todavía no hay cuarteles</h2><p>Agregue el primero. Solo necesita saber qué cultivo tiene, su tipo de suelo y cómo lo riega.</p><a class="boton" href="#/nuevo">Agregar cuartel</a></section>';
function verCuarteles() {
  if (!campo.cuarteles.length) { vista.innerHTML = `<h1>Mi campo</h1><div class="separa">${SIN_CUARTELES}</div>`; return; }
  const orden = [...campo.cuarteles].sort((a, b) => ESTADOS[aspecto(a)].orden - ESTADOS[aspecto(b)].orden || (a.rec.dias ?? 0) - (b.rec.dias ?? 0));
  const hoy = orden.filter((c) => proximo(c) === 0).sort((a, b) => a.plan.dias[0].inicio - b.plan.dias[0].inicio);
  const pendientes = orden.filter((c) => c.rec.estado === 'regar' && proximo(c) !== 0), sinTurno = pendientes.filter((c) => c.plan.bajo.includes(0));
  const sig = orden.filter((c) => proximo(c) > 0).sort((a, b) => proximo(a) - proximo(b))[0];
  const nombres = (cs) => cs.map((c) => esc(c.nombre)).join(', ');
  const titulo = hoy.length === 1 ? `Hoy toca regar ${esc(hoy[0].nombre)}` : hoy.length ? `Hoy toca regar ${hoy.length} cuarteles` : sinTurno.length ? 'Falta riego y hoy no hay turnos' : pendientes.length ? 'Hoy conviene esperar la lluvia' : 'Hoy no hay que regar';
  vista.innerHTML = `
    <div class="panel inicio">
      <div class="hoy"><h1>${titulo}</h1><p>${mayus(fecha(campo.ahora))}</p>
        ${hoy.length ? `<ul class="turnos">${hoy.map((c) => `<li><a href="#/cuartel/${c.id}"><b>${hoy.length > 1 ? esc(c.nombre) : horas(c.plan.dias[0].horas)}</b><span>${turno(c.plan.dias[0])}</span></a>${botonRegado(c)}</li>`).join('')}</ul>`
    : sig ? `<p class="grande">El próximo riego es ${cuando(proximo(sig))}, en ${esc(sig.nombre)}.</p>` : ''}
        ${sinTurno.length ? `<p>Sin turno disponible: ${nombres(sinTurno)}. <a href="#/calendario">Cambiar los turnos</a></p>` : ''}
      </div>
      ${plano()}
    </div>
    <div class="cab"><h2>Todos los cuarteles</h2><a class="boton sec" href="#/nuevo">Agregar cuartel</a></div>
    <ul class="lista">${orden.map((c) => `<li><a href="#/cuartel/${c.id}">${icono(aspecto(c))}
      <span class="quien"><b>${esc(c.nombre)}</b><small>${esc(c.cultivo)}</small></span>
      <span class="que">${frase(c)}</span>
      ${c.rec.estado === 'sin' ? '<span class="cuanto">Sin lectura</span>' : `<span class="cuanto">${nivel(c)}<span>${num(c.rec.fraccion * 100)} %<span class="oculto"> de agua</span></span></span>`}</a></li>`).join('')}</ul>
    <details class="ayuda"><summary>¿Qué significa el porcentaje?</summary><p>Es el agua que les queda a las raíces. Con 100 % el suelo está lleno; con 0 % la planta se marchita. La marca en la barra es el mínimo recomendado para ese cultivo: conviene regar antes de llegar ahí.</p></details>`;
}

/* ---------- Detalle ---------- */
function recomendacion(c) {
  const r = c.rec;
  if (r.estado === 'sin') return `<h1>${esc(c.nombre)}</h1><p class="grande">No hay señal del sensor</p><p>La última lectura es del ${fecha(c.ultima.t, corta)}. Revise la batería y la señal de ${c.nodo.id}. Mientras tanto, conviene hacer una calicata.</p>`;
  const d = proximo(c), prox = c.plan.dias[d], natural = Math.floor(r.dias);
  const dia = prox && (d < 2 ? cuando(d) : `el ${fecha(dentroDe(d))}`);
  let titulo = prox ? `Regar ${dia}, ${horas(prox.horas)}` : `Sin riegos en los próximos ${DIAS_PLAN} días`, nota = '';
  if (r.estado === 'exceso' && d !== 0) {
    titulo = 'No regar por ahora';
    nota = `El suelo tiene más agua de la que puede retener.${prox ? ` Próximo riego: ${dia}.` : ''}`;
  } else if (r.estado === 'regar' && d !== 0) {
    const falta = c.plan.bajo.includes(0);
    titulo = falta ? 'Necesita riego, pero hoy no hay turno' : 'Esperar la lluvia de hoy';
    nota = falta ? `Los turnos de hoy son para cuarteles más urgentes.${prox ? ` Próximo turno: ${dia}.` : ''}` : `Se esperan ${num(campo.lluvia[0], 1)} mm.`;
  } else if (d === 0 && r.estado === 'regar' && prox.horas < r.riego.horas - .1 && !campo.lluvia[0]) nota = `El turno no alcanza para llenar el suelo, que necesita ${horas(r.riego.horas)}.`;
  else if (prox && d < natural) nota = 'Se adelanta para que alcancen los turnos.';
  else if (d > natural && campo.lluvia.slice(0, d + 1).some(Boolean)) nota = 'Considera la lluvia esperada.';
  return `<h1>${esc(c.nombre)}</h1><p class="grande">${titulo}</p>${nota ? `<p>${nota}</p>` : ''}
    <div class="medidor">${nivel(c)}<p><b>${num(r.fraccion * 100)} % de agua.</b> El mínimo es ${num(r.umbral * 100)} %.</p></div>
    ${prox ? `<dl class="cifras"><div><dt>Horario</dt><dd>${turno(prox)}</dd></div><div><dt>Agua total</dt><dd>${num(prox.m3)} m³</dd></div><div><dt>Lámina</dt><dd>${num(prox.bruta, 1)} mm</dd></div></dl>` : ''}
    ${d === 0 ? botonRegado(c) : ''}`;
}

function perfil(c) {
  const h = c.ultima.humedad;
  return `<figure class="perfil"><figcaption>Agua bajo la superficie</figcaption>
    <div class="capas">${c.profundidades.map((p, i) => {
      const f = Math.max(0, Math.min(1, (h[i] - c.pmp) / (c.cc - c.pmp)));
      return `<div class="capa capa${i}"><i style="width:${f * 100}%"></i><b>${p} cm</b><span>${num(h[i], 1)} %</span></div>`;
    }).join('')}</div>
    <div class="escala"><span>Seco, ${num(c.pmp)} %</span><span>Lleno, ${num(c.cc)} %</span></div>
    <p class="lectura">Lectura de ${edad(c.rec.edadHoras)}</p></figure>`;
}

const CAMPOS = {
  nombre: ['Nombre', 'text'], cultivo: ['Cultivo', 'text'], ha: ['Superficie (ha)', .1, 500, .1],
  cc: ['Capacidad de campo (% vol.)', 5, 60, .1], pmp: ['Marchitez permanente (% vol.)', 1, 45, .1], raiz: ['Profundidad de raíces (cm)', 20, 200, 1],
  agotamiento: ['Agotamiento permitido (%)', 10, 80, 1], mojado: ['Suelo mojado por el riego (%)', 10, 100, 1], kc: ['Coeficiente de cultivo (Kc)', .1, 1.5, .01],
  precipitacion: ['Precipitación del equipo (mm/h)', .1, 50, .1], eficiencia: ['Eficiencia de riego (%)', 30, 100, 1],
};

const opciones = (o, valor) => `<option value="">Elegir</option>${Object.keys(o).map((k) => `<option${k === valor ? ' selected' : ''}>${k}</option>`).join('')}`;
/** Formulario único para crear y editar. Lo básico a la vista; lo técnico se completa solo y queda plegado. */
function formulario(c, boton) {
  const campoDe = (k) => {
    const [n, a, b, paso] = CAMPOS[k];
    const extra = k === 'cultivo' ? 'list="cultivos" ' : '';
    return `<label>${n}<input name="${k}" value="${esc(c[k] ?? '')}" required ${extra}${a === 'text' ? 'maxlength="40"' : `type="number" inputmode="decimal" min="${a}" max="${b}" step="${paso}"`}></label>`;
  };
  return `<form data-form="cuartel"><div class="rejilla-form">${campoDe('nombre')}${campoDe('ha')}${campoDe('cultivo')}
    <label>Tipo de suelo<select name="suelo" required>${opciones(SUELOS, c.suelo)}</select></label>
    <label>Sistema de riego<select name="riego" required>${opciones(RIEGOS, c.riego)}</select></label></div>
    <details class="fino"><summary>Valores técnicos</summary><p>Se completan solos al elegir cultivo, suelo y sistema. Cámbielos si tiene un análisis de suelo o los datos del equipo.</p>
    <div class="rejilla-form">${['precipitacion', 'eficiencia', 'mojado', 'cc', 'pmp', 'raiz', 'agotamiento', 'kc'].map(campoDe).join('')}</div></details>
    <datalist id="cultivos">${Object.keys(CULTIVOS).map((k) => `<option value="${k}">`).join('')}</datalist>
    <p class="error" role="alert"></p><button>${boton}</button></form>`;
}
function verNuevo() {
  vista.innerHTML = `<a class="volver" href="#/">Mi campo</a><h1>Agregar cuartel</h1>
    <p class="bajada">Mientras no tenga un sensor instalado, mostrará lecturas simuladas.</p>
    <section class="angosta">${formulario({ nombre: `Cuartel ${campo.cuarteles.length + 1}` }, 'Agregar cuartel')}</section>`;
}

const boton = (atributo, valor, texto, activo) => `<button type="button" data-${atributo}="${valor}" aria-pressed="${activo}">${texto}</button>`;
function verCuartel(id) {
  const c = campo.cuarteles.find((x) => x.id === id);
  if (!c) return verNada();
  const ultimo = c.riegos[0], cal = c.calicatas[0];
  vista.innerHTML = `
    <a class="volver" href="#/">Mi campo</a>
    <div class="panel ficha"><div class="reco">${recomendacion(c)}</div>${perfil(c)}</div>
    <div class="temas">
    ${tema('historial', 'Historial', 'Cómo ha cambiado el agua', `
      <div class="cab"><div class="rangos" role="group" aria-label="Qué mostrar">${boton('grafica', 'agua', 'Agua disponible', grafica === 'agua')}${boton('grafica', 'prof', 'Por profundidad', grafica === 'prof')}</div>
        <div class="rangos" role="group" aria-label="Período">${[7, 14, 30].map((d) => boton('rango', d, `${d} días`, d === rango)).join('')}</div></div>
      <div id="grafico"></div>
      <p class="nota">Gota llena: riego. Gota vacía: lluvia.</p>
      <details class="fino"><summary>Ver en tabla o descargar</summary><div class="desliza" id="tabla"></div><button type="button" class="sec" data-csv>Descargar para Excel (CSV)</button></details>`)}
    ${tema('riegos', 'Riegos', ultimo ? `Último: ${fecha(ultimo.inicio, { day: 'numeric', month: 'long' })}, ${horas(ultimo.horas)}` : 'Todavía no hay riegos', `
      <form data-form="riego" class="linea"><label>¿Cuántas horas duró el riego que acaba de terminar?<input name="horas" type="number" inputmode="decimal" min="1" max="48" step="1" required></label><button>Registrar riego</button></form>
      <ul class="simple">${c.riegos.slice(0, 5).map((r) => `<li><span>${mayus(fecha(r.inicio, { weekday: 'short', ...corta }))}</span><span>${horas(r.horas)}${r.id ? ` <button type="button" class="enlace" data-quitar="${esc(r.id)}">Eliminar</button>` : ''}</span></li>`).join('')}</ul>`)}
    ${tema('calicatas', 'Calicatas', cal ? `Última: ${fecha(cal.t, { day: 'numeric', month: 'long' })}` : 'Compare el sensor con el terreno', `
      ${c.rec.estado === 'sin' ? '<p>Se necesita una lectura reciente del sensor para comparar.</p>' : `
      <form data-form="calicata" class="linea"><label>Profundidad<select name="prof">${c.profundidades.map((p, i) => `<option value="${p}">${p} cm (sensor: ${num(c.ultima.humedad[i], 1)} %)</option>`).join('')}</select></label>
        <label>Humedad medida (% vol.)<input name="medida" type="number" inputmode="decimal" min="0" max="70" step="0.1" required></label><button>Guardar calicata</button></form>
      <p class="nota">El sensor se corrige con la diferencia que encuentre.</p>`}
      ${c.calicatas.length ? `<ul class="simple">${c.calicatas.slice(0, 5).map((k) => `<li><span>${mayus(fecha(k.t, corta))}, ${k.prof} cm</span><span>Terreno ${num(k.medida, 1)} %, sensor ${num(k.sensor, 1)} %</span></li>`).join('')}</ul>` : ''}`)}
    ${tema('datos', 'Datos del cuartel', `${esc(c.cultivo)}, ${num(c.ha, 1)} ha, suelo ${esc(c.suelo).toLowerCase()}`, `
      <p>Consumo estimado del cultivo: ${num(c.rec.etc, 1)} mm al día.</p>
      ${formulario(c, 'Guardar cambios')}
      <button type="button" class="enlace peligro" data-borrar>Borrar este cuartel</button>`)}
    </div>`;
  dibujar(c);
}

function dibujar(c) {
  const caja = document.getElementById('grafico');
  if (!caja?.clientWidth) return; // sección plegada: se dibuja al abrirla
  const ls = c.lecturas.filter((l) => l.t >= c.ultima.t - rango * DIA), tiempos = ls.map((l) => l.t);
  const marcas = c.riegos.map((r) => ({ t: r.inicio, texto: `Riego ${fecha(r.inicio, corta)}, ${horas(r.horas)}` })).concat(campo.lluvias.filter((l) => l.tipo === 'caida').map((l) => ({ t: l.t, lluvia: true, texto: `Lluvia ${fechaDia(l.dia, { day: 'numeric', month: 'short' })}, ${num(l.mm, 1)} mm` })));
  const agua = ls.map((l) => recomendar(c, l, campo.eto, l.t).fraccion * 100);
  if (grafica === 'agua') graficar(caja, { titulo: 'Agua disponible para las raíces', tiempos, marcas, min: 0, max: 100, series: [{ nombre: 'Agua', color: 'var(--serie1)', valores: agua }], referencias: [{ nombre: 'Mínimo', valor: 100 - c.agotamiento }] });
  else {
    // Eje con cuatro pasos redondos que cubra todas las lecturas.
    const todas = ls.flatMap((l) => l.humedad), menor = Math.min(...todas), mayor = Math.max(...todas);
    const paso = [2, 5, 10, 20, 25].find((p) => Math.floor(menor / p) * p + 4 * p >= mayor) ?? 25;
    const min = Math.floor(menor / paso) * paso, max = min + 4 * paso;
    graficar(caja, { titulo: 'Humedad por profundidad', tiempos, marcas, min, max, decimales: 1, series: c.profundidades.map((p, i) => ({ nombre: `${p} cm`, color: `var(--serie${i + 1})`, valores: ls.map((l) => l.humedad[i]) })) });
  }
  const diarias = ls.map((l, i) => ({ ...l, agua: agua[i] })).filter((l, i) => i === ls.length - 1 || new Date(l.t).getDate() !== new Date(ls[i + 1].t).getDate()).reverse();
  document.getElementById('tabla').innerHTML = `<table><thead><tr><th>Última lectura del día</th>${c.profundidades.map((p) => `<th>${p} cm</th>`).join('')}<th>Agua</th></tr></thead><tbody>${diarias.map((l) => `<tr><td>${fecha(l.t, corta)}</td>${l.humedad.map((h) => `<td>${num(h, 1)} %</td>`).join('')}<td>${num(l.agua)} %</td></tr>`).join('')}</tbody></table>`;
}

function descargar(c) {
  const f = (n) => n.toFixed(2).replace('.', ',');
  const filas = [['fecha', ...c.profundidades.map((p) => `humedad_${p}cm`)].join(';'), ...c.lecturas.map((l) => [fecha(l.t, { dateStyle: 'short', timeStyle: 'short' }), ...l.humedad.map(f)].join(';'))];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + filas.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `lecturas-simuladas-${c.id}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- Calendario ---------- */
function verCalendario() {
  if (!campo.cuarteles.length) { vista.innerHTML = `<h1>Calendario</h1><div class="separa">${SIN_CUARTELES}</div>`; return; }
  const dias = Array.from({ length: DIAS_PLAN }, (_, d) => dentroDe(d)), con = campo.cuarteles.filter((c) => c.plan), sin = campo.cuarteles.filter((c) => !c.plan);
  const t = campo.turnos, hoy = datos.claveDia(campo.ahora), bajos = con.filter((c) => c.plan.bajo.length);
  const total = con.flatMap((c) => c.plan.dias).filter(Boolean), porConfirmar = campo.lluvias.filter((l) => l.tipo === 'esperada' && l.dia < hoy).length;
  const celda = (c, d) => {
    const r = c.plan.dias[d], bajo = c.plan.bajo.includes(d);
    return `<td${bajo ? ' class="bajo"' : ''}>${r ? `<span class="riego" title="${turno(r)}, ${num(r.m3)} m³">${num(r.horas, r.horas < 10 ? 1 : 0)} h</span>` : ''}${bajo ? '<span class="oculto">Bajo el mínimo</span>' : ''}</td>`;
  };
  const agenda = (desde, hasta) => dias.slice(desde, hasta).map((fechaDe, k) => {
    const i = desde + k, r = con.filter((c) => c.plan.dias[i]).sort((a, b) => a.plan.dias[i].inicio - b.plan.dias[i].inicio), mm = campo.lluvia[i];
    return r.length || mm ? `<li><h2>${i < 2 ? mayus(cuando(i)) : mayus(fecha(fechaDe, { weekday: 'long', day: 'numeric' }))}</h2><ul>${mm ? `<li class="llueve">Lluvia esperada: ${num(mm, 1)} mm</li>` : ''}${r.map((c) => `<li><a href="#/cuartel/${c.id}"><b>${esc(c.nombre)}</b><span>${turno(c.plan.dias[i])}</span></a><span>${horas(c.plan.dias[i].horas)}</span></li>`).join('')}</ul></li>` : '';
  }).join('');
  vista.innerHTML = `<h1>Calendario</h1>
    <p class="bajada">${total.length} riegos en los próximos ${DIAS_PLAN} días, con ${num(total.reduce((a, r) => a + r.m3, 0))}&nbsp;m³ de agua.</p>
    ${bajos.length ? `<div class="alerta"><p><b>Los turnos no alcanzan para todos.</b> Quedarían con poca agua: ${bajos.map((c) => `${esc(c.nombre)} (${c.plan.bajo[0] ? `desde el ${fecha(dias[c.plan.bajo[0]], { weekday: 'long', day: 'numeric' })}` : 'desde hoy'})`).join(', ')}.</p><button type="button" class="sec" data-abrir="turnos">Cambiar los turnos</button></div>` : ''}
    <div class="desliza cal-ancho"><table class="cal"><thead><tr><th>Cuartel</th>${dias.map((d, i) => `<th${i ? '' : ' class="es-hoy"'}>${i ? fecha(d, { weekday: 'short' }) : 'Hoy'}<b>${d.getDate()}</b></th>`).join('')}</tr></thead>
      <tbody>${con.map((c) => `<tr><th><a href="#/cuartel/${c.id}">${esc(c.nombre)}</a></th>${dias.map((_, d) => celda(c, d)).join('')}</tr>`).join('')}
      ${campo.lluvia.some(Boolean) ? `<tr><th>Lluvia esperada</th>${campo.lluvia.map((mm) => `<td>${mm ? `${num(mm)} mm` : ''}</td>`).join('')}</tr>` : ''}</tbody></table></div>
    <div class="agenda"><ol>${agenda(0, 7) || '<li>No hay riegos en los próximos 7 días.</li>'}</ol>
      ${agenda(7, DIAS_PLAN) ? `<details class="fino" data-tema="semana2"${abiertos.has('semana2') ? ' open' : ''}><summary>Ver la semana siguiente</summary><ol>${agenda(7, DIAS_PLAN)}</ol></details>` : ''}</div>
    ${bajos.length ? '<p class="nota leyenda-bajo"><i></i>Día con menos agua que el mínimo</p>' : ''}
    ${sin.length ? `<p class="nota">Fuera del calendario por falta de señal: ${sin.map((c) => esc(c.nombre)).join(', ')}.</p>` : ''}
    <div class="temas">
    ${tema('turnos', 'Turnos', `${num(t.horasDia, t.horasDia % 1 ? 1 : 0)} ${t.horasDia === 1 ? 'hora' : 'horas'} al día desde las ${hora(t.inicio)}, ${t.simultaneos === 1 ? 'un cuartel' : `${t.simultaneos} cuarteles`} a la vez`, `
      <form data-form="turnos" class="linea">
        <label>Horas de riego al día<input name="horasDia" type="number" inputmode="decimal" min="1" max="24" step="0.5" value="${t.horasDia}" required></label>
        <label>Cuarteles a la vez<input name="simultaneos" type="number" inputmode="numeric" min="1" max="20" step="1" value="${t.simultaneos}" required></label>
        <label>Hora de inicio<input name="inicio" type="time" value="${hora(t.inicio)}" required></label><button>Guardar turnos</button></form>
      <p class="nota">El calendario atiende primero a los cuarteles más urgentes.</p>`)}
    ${tema('lluvia', 'Lluvia', porConfirmar ? `${porConfirmar} por confirmar` : 'Anotar lluvia caída o esperada', `
      <form data-form="lluvia" class="linea">
        <label>Fecha<input name="dia" type="date" min="${datos.claveDia(dentroDe(-29))}" max="${datos.claveDia(dentroDe(DIAS_PLAN - 1))}" value="${hoy}" required></label>
        <label>Cantidad (mm)<input name="mm" type="number" inputmode="decimal" min="0.5" max="200" step="0.5" required></label><button>Anotar lluvia</button></form>
      <p class="nota">Una fecha futura cuenta como lluvia esperada. Se aprovecha el ${num(LLUVIA_EFECTIVA * 100)} %, y solo donde moja el equipo.</p>
      ${campo.lluvias.length ? `<ul class="simple">${campo.lluvias.map((l) => { const vencida = l.tipo === 'esperada' && l.dia <= hoy; return `<li><span>${mayus(fechaDia(l.dia, { weekday: 'short', day: 'numeric', month: 'short' }))}, ${num(l.mm, 1)} mm<small>${l.tipo === 'caida' ? 'Caída' : l.dia < hoy ? 'Esperada, ¿cayó?' : 'Esperada'}</small></span><span>${vencida ? `<button type="button" class="enlace" data-confirmar="${esc(l.id)}">Sí cayó</button>` : ''}<button type="button" class="enlace" data-lluvia="${esc(l.id)}">Eliminar</button></span></li>`; }).join('')}</ul>` : ''}`)}
    </div>`;
}

/* ---------- Sensores y ajustes ---------- */
function verSensores() {
  if (!campo.cuarteles.length) { vista.innerHTML = `<h1>Sensores</h1><div class="separa">${SIN_CUARTELES}</div>`; return; }
  const problema = (c) => c.rec.estado === 'sin' ? 2 : c.nodo.bateria < 40 ? 1 : 0;
  const orden = [...campo.cuarteles].sort((a, b) => problema(b) - problema(a)), mal = orden.filter(problema).length;
  const barras = (s) => { const n = s > -90 ? 4 : s > -100 ? 3 : s > -115 ? 2 : 1; return `<svg class="barras" viewBox="0 0 20 16" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<rect x="${i * 5}" y="${11 - i * 3.4}" width="3.4" height="${5 + i * 3.4}" rx="1"${i < n ? '' : ' opacity=".25"'}/>`).join('')}</svg>`; };
  const pila = (b) => `<svg class="barras" viewBox="0 0 26 16" aria-hidden="true"><rect x="1" y="2" width="21" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="23" y="6" width="2.4" height="4" rx="1"/><rect x="3.4" y="4.4" width="${16.2 * b / 100}" height="7.2" rx="1.4"/></svg>`;
  vista.innerHTML = `<h1>${mal ? (mal === 1 ? 'Un sensor necesita revisión' : `${mal} sensores necesitan revisión`) : 'Todos los sensores funcionan'}</h1>
    <p class="bajada">Hay un sensor por cuartel, con sondas a 30, 60 y 90 cm.</p>
    <ul class="lista nodos">${orden.map((c) => { const p = problema(c), b = c.nodo.bateria, s = c.nodo.senal; return `<li><a href="#/cuartel/${c.id}">${icono(p === 2 ? 'sin' : p ? 'pronto' : 'bien')}
      <span class="quien"><b>${esc(c.nombre)}</b><small>${c.nodo.id}</small></span>
      <span class="que">${p === 2 ? `Sin señal desde ${edad(c.rec.edadHoras)}${b < 20 ? '. Cambiar la batería' : ''}` : p ? 'Cargar o cambiar la batería' : 'Funciona bien'}</span>
      <span class="aparato"><span>${pila(b)}<span class="oculto">Batería </span>${b} %</span><span title="${s} dBm">${barras(s)}${s > -100 ? 'Buena' : s > -115 ? 'Regular' : 'Débil'}<span class="oculto"> señal</span></span></span></a></li>`; }).join('')}</ul>`;
}

function verAjustes() {
  vista.innerHTML = `<h1>Ajustes</h1>
    <section class="angosta separa"><h2>Consumo por el clima</h2>
      <form data-form="eto" class="linea"><label>Evapotranspiración, ETo (mm al día)<input name="eto" type="number" inputmode="decimal" min="0.5" max="15" step="0.1" value="${campo.eto}" required></label><button>Guardar</button></form>
      <p class="nota">Sube con el calor, el sol y el viento. Más adelante puede venir de una estación meteorológica.</p></section>
    ${campo.cuarteles.some((c) => c.forma) ? '<section class="angosta"><h2>Usar mi propio campo</h2><p>Quite los cuarteles de ejemplo para cargar los suyos. Los que ya agregó se conservan.</p><button type="button" class="sec" data-ejemplos>Quitar cuarteles de ejemplo</button></section>' : ''}
    <section class="angosta"><h2>Empezar de nuevo</h2><p>Vuelve al campo de ejemplo y borra todo lo guardado en este dispositivo, incluidos sus cuarteles.</p>
      <button type="button" class="sec peligro" data-reiniciar>Reiniciar demostración</button></section>`;
}
function verNada() { vista.innerHTML = '<h1>No encontramos esta página</h1><p><a href="#/">Ver los cuarteles</a></p>'; }

/* ---------- Navegación y acciones ---------- */
const ruta = () => location.hash.replace(/^#\/?/, '').split('/');
async function mostrar() {
  await cargar();
  const [p, id] = ruta();
  ({ '': verCuarteles, cuartel: () => verCuartel(id), nuevo: verNuevo, calendario: verCalendario, sensores: verSensores, ajustes: verAjustes }[p] ?? verNada)();
  document.querySelectorAll('.barra nav a').forEach((a) => {
    const q = a.hash.slice(2);
    if (q === (p === 'cuartel' || p === 'nuevo' ? '' : p)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.title = `${vista.querySelector('h1').textContent} | Telemetría de riego`;
}
let reloj;
function avisar(texto, deshacer) {
  const m = document.getElementById('mensaje');
  m.textContent = texto;
  if (deshacer) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Deshacer'; b.onclick = deshacer; m.append(b); }
  clearTimeout(reloj); reloj = setTimeout(() => { m.textContent = ''; }, deshacer ? 9000 : 5000);
}
async function regado(id, h) {
  const r = await datos.registrarRiego(id, h);
  await mostrar();
  avisar(r.ok ? `Riego de ${horas(h)} anotado.` : NO_GUARDA, async () => terminar(await datos.eliminarRiego(r.id), 'Riego eliminado.'));
}
const NO_GUARDA = 'Aplicado, pero este navegador no permite guardarlo. Se perderá al cerrar.';
async function terminar(ok, texto) { await mostrar(); avisar(ok ? texto : NO_GUARDA); }
// Cambia de pantalla sin sumar un paso al historial, para que "atrás" no vuelva al formulario enviado.
async function ir(hash) { history.replaceState(null, '', hash); await mostrar(); scrollTo(0, 0); vista.focus({ preventScroll: true }); }

window.addEventListener('hashchange', async () => { await mostrar(); scrollTo(0, 0); vista.focus({ preventScroll: true }); });
vista.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, v = Object.fromEntries(new FormData(f)), id = ruta()[1];
  if (f.dataset.form === 'riego') await regado(id, +v.horas);
  if (f.dataset.form === 'calicata') await terminar(await datos.registrarCalicata(id, +v.prof, +v.medida), 'Calicata guardada. El sensor quedó corregido.');
  if (f.dataset.form === 'turnos') {
    const [h, m] = v.inicio.split(':');
    await terminar(await datos.guardarTurnos({ horasDia: +v.horasDia, simultaneos: +v.simultaneos, inicio: +h + m / 60 }), 'Turnos guardados. El calendario se actualizó.');
  }
  if (f.dataset.form === 'lluvia') await terminar(await datos.registrarLluvia(v.dia, +v.mm), 'Lluvia registrada. El calendario se actualizó.');
  if (f.dataset.form === 'eto') await terminar(await datos.guardarEto(+v.eto), 'Ajuste guardado.');
  if (f.dataset.form === 'cuartel') {
    for (const k in CAMPOS) v[k] = CAMPOS[k][1] === 'text' ? v[k].trim() : +v[k];
    const error = !v.nombre || !v.cultivo ? 'Escriba un nombre y un cultivo.' : v.cc - v.pmp < 2 ? 'La capacidad de campo debe superar la marchitez en al menos 2 puntos.' : '';
    f.querySelector('.error').textContent = error;
    if (error) return;
    if (id) return terminar(await datos.guardarParametros(id, v), 'Cambios guardados.');
    const nuevo = await datos.crearCuartel(v);
    await ir(`#/cuartel/${nuevo.id}`);
    avisar(nuevo.ok ? 'Cuartel agregado.' : NO_GUARDA);
  }
});
vista.addEventListener('change', (e) => {
  const f = e.target.closest('[data-form=cuartel]');
  const valores = f && { suelo: SUELOS, cultivo: CULTIVOS, riego: RIEGOS }[e.target.name]?.[e.target.value];
  if (valores) for (const k in valores) f.elements[k].value = valores[k];
});
vista.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const c = campo.cuarteles.find((x) => x.id === ruta()[1]);
  if (b.dataset.rango || b.dataset.grafica) {
    if (b.dataset.rango) rango = +b.dataset.rango; else grafica = b.dataset.grafica;
    b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    dibujar(c);
  }
  if (b.dataset.regado) await regado(b.dataset.regado, campo.cuarteles.find((x) => x.id === b.dataset.regado).plan.dias[0].horas);
  if (b.dataset.abrir) {
    const d = vista.querySelector(`[data-tema=${b.dataset.abrir}]`);
    d.open = true; d.scrollIntoView({ block: 'center' }); d.querySelector('input').focus({ preventScroll: true });
  }
  if ('csv' in b.dataset) descargar(c);
  if (b.dataset.quitar) await terminar(await datos.eliminarRiego(b.dataset.quitar), 'Riego eliminado.');
  if (b.dataset.lluvia) await terminar(await datos.eliminarLluvia(b.dataset.lluvia), 'Lluvia eliminada.');
  if (b.dataset.confirmar) await terminar(await datos.confirmarLluvia(b.dataset.confirmar), 'Lluvia confirmada.');
  if ('borrar' in b.dataset && confirm(`¿Borrar ${c.nombre} con sus riegos y calicatas? No se puede deshacer.`)) {
    const ok = await datos.borrarCuartel(c.id);
    await ir('#/'); avisar(ok ? 'Cuartel borrado.' : NO_GUARDA);
  }
  if ('ejemplos' in b.dataset && confirm('¿Quitar los cuarteles de ejemplo, con sus riegos y calicatas? Los suyos se conservan.')) await terminar(await datos.quitarEjemplos(), 'Cuarteles de ejemplo quitados.');
  if ('reiniciar' in b.dataset && confirm('¿Borrar todo lo guardado en este dispositivo, incluidos sus cuarteles, y volver al campo de ejemplo?')) await terminar(await datos.reiniciar(), 'Demostración reiniciada.');
});
// "toggle" e "invalid" no burbujean: se escuchan en la fase de captura.
vista.addEventListener('toggle', (e) => {
  const k = e.target.dataset.tema; if (!k) return;
  if (e.target.open) abiertos.add(k); else abiertos.delete(k);
  if (k === 'historial' && e.target.open) dibujar(campo.cuarteles.find((x) => x.id === ruta()[1]));
}, true);
vista.addEventListener('invalid', (e) => { const d = e.target.closest('details:not([open])'); if (d) d.open = true; }, true);
let ancho = innerWidth, espera;
addEventListener('resize', () => {
  if (innerWidth === ancho) return; ancho = innerWidth;
  clearTimeout(espera); espera = setTimeout(() => { const c = ruta()[0] === 'cuartel' && campo.cuarteles.find((x) => x.id === ruta()[1]); if (c) dibujar(c); }, 150);
});
// Nueva lectura cada hora, sin interrumpir a quien esté escribiendo.
setInterval(() => { if (Math.floor(Date.now() / HORA) !== Math.floor(campo.ahora / HORA) && !vista.querySelector('input:focus, select:focus')) mostrar(); }, 60000);
const red = () => { document.getElementById('red').hidden = navigator.onLine; };
addEventListener('online', red); addEventListener('offline', red); red();

mostrar();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Sin modo offline:', err));
