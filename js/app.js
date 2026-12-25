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
const estado = (e) => `<span class="estado e-${e}"><svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">${ESTADOS[e].icono}</svg>${ESTADOS[e].nombre}</span>`;

const hora = (h) => { const m = Math.round(h * 12) * 5; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const turno = (r) => `${hora(r.inicio)} a ${hora(r.inicio + r.horas)}${r.inicio + r.horas > 24 ? ' del día siguiente' : ''}`;
const cuando = (d) => d === 0 ? 'hoy' : d === 1 ? 'mañana' : `en ${d} días`;
const fechaDia = (dia, o) => fecha(`${dia}T12:00:00`, o);

let campo, rango = 14;

async function cargar() {
  campo = await datos.obtenerCampo();
  for (const c of campo.cuarteles) c.rec = recomendar(c, c.ultima, campo.eto, campo.ahora);
  const claves = Array.from({ length: DIAS_PLAN }, (_, d) => datos.claveDia(dentroDe(d)));
  campo.lluvia = claves.map((k) => campo.lluvias.filter((l) => l.tipo === 'esperada' && l.dia === k).reduce((a, l) => a + l.mm, 0));
  const con = campo.cuarteles.filter((c) => c.rec.estado !== 'sin');
  planificar(con.map((c) => ({ c, rec: c.rec })), campo.turnos, campo.lluvia, DIAS_PLAN).forEach((p, i) => { con[i].plan = p; });
}

function frase(c) {
  const r = c.rec;
  if (r.estado === 'sin') return `Última lectura ${edad(r.edadHoras)}`;
  const d = c.plan.dias.findIndex(Boolean);
  if (r.estado === 'regar') return d === 0 ? `${horas(c.plan.dias[0].horas)}, desde las ${hora(c.plan.dias[0].inicio)}` : c.plan.bajo.includes(0) ? 'Sin turno disponible hoy' : 'Se espera lluvia hoy';
  return d < 0 ? `Sin riegos en ${DIAS_PLAN} días` : `Próximo riego ${cuando(d)}`;
}

/* ---------- Cuarteles ---------- */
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
function plano() {
  const { alto, poligonos } = formas(campo.cuarteles);
  return `<svg class="plano" viewBox="0 0 600 ${alto}" role="group" aria-label="Plano de cuarteles">${campo.cuarteles.map((c, i) => {
    const forma = poligonos[i];
    const cx = forma.reduce((a, p) => a + p[0], 0) / 4, cy = forma.reduce((a, p) => a + p[1], 0) / 4;
    return `<a href="#/cuartel/${c.id}" class="e-${c.rec.estado}" aria-label="${esc(c.nombre)}: ${ESTADOS[c.rec.estado].nombre}">
      <polygon points="${forma.join(' ')}"/>
      <svg x="${cx - 15}" y="${cy - 48}" width="30" height="30" viewBox="0 0 16 16" fill="currentColor" class="ico">${ESTADOS[c.rec.estado].icono}</svg>
      <text x="${cx}" y="${cy + 10}" class="pn">${esc(c.nombre.length > 14 ? c.nombre.slice(0, 13) + '…' : c.nombre)}</text>
      <text x="${cx}" y="${cy + 34}">${c.rec.estado === 'sin' ? 'Sin datos' : `${num(c.rec.fraccion * 100)} % de agua`}</text></a>`;
  }).join('')}</svg>`;
}

const SIN_CUARTELES = '<section class="vacio"><h2>Todavía no hay cuarteles</h2><p>Agregue el primero con su cultivo, suelo y equipo de riego.</p><a class="boton" href="#/nuevo">Agregar cuartel</a></section>';
function verCuarteles() {
  if (!campo.cuarteles.length) { vista.innerHTML = `<h1>Cuarteles</h1><div class="separa">${SIN_CUARTELES}</div>`; return; }
  const orden = [...campo.cuarteles].sort((a, b) => ESTADOS[a.rec.estado].orden - ESTADOS[b.rec.estado].orden || (a.rec.dias ?? 0) - (b.rec.dias ?? 0));
  const hoy = orden.filter((c) => c.rec.estado === 'regar'), sin = orden.filter((c) => c.rec.estado === 'sin');
  const turnosHoy = campo.cuarteles.map((c) => c.plan?.dias[0]).filter(Boolean), total = turnosHoy.reduce((a, r) => a + r.m3, 0);
  vista.innerHTML = `
    <h1>${hoy.length ? `${hoy.length === 1 ? 'Un cuartel necesita' : `${hoy.length} cuarteles necesitan`} riego hoy` : 'Ningún cuartel necesita riego hoy'}</h1>
    <p class="bajada">${mayus(fecha(campo.ahora))}.${turnosHoy.length ? ` Turnos de hoy: ${turnosHoy.length}, con ${num(total)} m³.` : ''}${sin.length ? ` Sin lectura reciente: ${sin.map((c) => esc(c.nombre)).join(', ')}.` : ''}</p>
    <div class="panel-campo">
      ${plano()}
      <ul class="lista">${orden.map((c) => `<li><a href="#/cuartel/${c.id}">
        <span><b>${esc(c.nombre)}</b><small>${esc(c.cultivo)}, ${num(c.ha, 1)} ha</small></span>
        <span>${estado(c.rec.estado)}<small>${frase(c)}</small></span></a></li>`).join('')}</ul>
    </div>
    <p class="nota">El porcentaje es el agua útil que queda en la zona de raíces: 100 % es el suelo en capacidad de campo y 0 % es punto de marchitez. El plano es un esquema, no está a escala.</p>
    <a class="boton sec" href="#/nuevo">Agregar cuartel</a>`;
}

/* ---------- Detalle ---------- */
function recomendacion(c) {
  const r = c.rec;
  if (r.estado === 'sin') return `<h2>No hay una recomendación</h2><p>El sensor no envía datos desde el ${fecha(c.ultima.t, corta)}. Revise la batería y la señal de ${c.nodo.id}, o haga una calicata mientras tanto.</p>`;
  const d = c.plan.dias.findIndex(Boolean), prox = c.plan.dias[d], natural = Math.floor(r.dias);
  const cifras = prox ? `<dl class="cifras"><div><dt>Turno</dt><dd>${turno(prox)}</dd></div><div><dt>Lámina</dt><dd>${num(prox.bruta, 1)} mm</dd></div><div><dt>Volumen</dt><dd>${num(prox.m3)} m³</dd></div><div><dt>Consumo del cultivo</dt><dd>${num(r.etc, 1)} mm/día</dd></div></dl>` : '';
  const dia = prox && (d < 2 ? cuando(d) : `el ${fecha(dentroDe(d))}`);
  const nivel = `Queda ${num(r.fraccion * 100)} % del agua útil. El mínimo para este cultivo es ${num(r.umbral * 100)} %${r.estado === 'regar' && r.fraccion > r.umbral ? ' y se alcanzaría antes de un día' : ''}.`;
  let titulo = prox ? `Regar ${dia} ${horas(prox.horas)}` : `Sin riegos en los próximos ${DIAS_PLAN} días`, nota = '';
  if (r.estado === 'exceso' && d !== 0) {
    titulo = 'No regar por ahora';
    nota = ` Hay agua sobre la capacidad de campo.${prox ? ` Próximo riego estimado: ${dia}.` : ''}`;
  } else if (r.estado === 'regar' && d !== 0) {
    const falta = c.plan.bajo.includes(0);
    titulo = falta ? 'Necesita riego, pero hoy no hay turno' : 'Esperar la lluvia de hoy';
    nota = falta ? ` Los turnos de hoy están ocupados por cuarteles más urgentes.${prox ? ` Próximo turno: ${dia}.` : ''}` : ` Se esperan ${num(campo.lluvia[0], 1)} mm.`;
  } else if (d === 0 && r.estado === 'regar' && prox.horas < r.riego.horas - .1 && !campo.lluvia[0]) nota = ` El turno no alcanza para llenar el suelo, que necesita ${horas(r.riego.horas)}.`;
  else if (prox && d < natural) nota = ' El riego se adelanta para que alcancen los turnos.';
  else if (d > natural && campo.lluvia.slice(0, d + 1).some(Boolean)) nota = ' Considera la lluvia esperada.';
  return `<h2>${titulo}</h2><p>${nivel}${nota}</p>${cifras}`;
}

function perfil(c) {
  const h = c.ultima.humedad;
  return `<figure class="perfil"><figcaption>Perfil de suelo<small>${esc(c.suelo)}, lectura ${edad(c.rec.edadHoras)}</small></figcaption>
    ${c.profundidades.map((p, i) => {
      const f = Math.max(0, Math.min(1, (h[i] - c.pmp) / (c.cc - c.pmp)));
      return `<div class="capa capa${i}"><i style="width:${f * 100}%"></i><b>${p} cm</b><span>${num(h[i], 1)} %</span></div>`;
    }).join('')}
    <div class="escala"><span>Marchitez ${num(c.pmp)} %</span><span>Capacidad de campo ${num(c.cc)} %</span></div></figure>`;
}

const CAMPOS = {
  nombre: ['Nombre', 'text'], cultivo: ['Cultivo', 'text'], ha: ['Superficie (ha)', .1, 500, .1],
  cc: ['Capacidad de campo (% vol.)', 5, 60, .1], pmp: ['Marchitez permanente (% vol.)', 1, 45, .1], raiz: ['Profundidad de raíces (cm)', 20, 200, 1],
  agotamiento: ['Agotamiento permitido (%)', 10, 80, 1], mojado: ['Suelo mojado por el riego (%)', 10, 100, 1], kc: ['Coeficiente de cultivo (Kc)', .1, 1.5, .01],
  precipitacion: ['Precipitación del equipo (mm/h)', .1, 50, .1], eficiencia: ['Eficiencia de riego (%)', 30, 100, 1],
};

const opciones = (o, valor) => `<option value="">Elegir</option>${Object.keys(o).map((k) => `<option${k === valor ? ' selected' : ''}>${k}</option>`).join('')}`;
/** Formulario único para crear y editar. Al elegir suelo, cultivo o sistema se completan los valores referenciales. */
function formulario(c, boton) {
  const campoDe = (k) => {
    const [n, a, b, paso] = CAMPOS[k];
    const extra = k === 'cultivo' ? 'list="cultivos" ' : '';
    return `<label>${n}<input name="${k}" value="${esc(c[k] ?? '')}" required ${extra}${a === 'text' ? 'maxlength="40"' : `type="number" inputmode="decimal" min="${a}" max="${b}" step="${paso}"`}></label>`;
  };
  return `<form data-form="cuartel" class="rejilla-form">${campoDe('nombre')}${campoDe('ha')}${campoDe('cultivo')}
    <label>Tipo de suelo<select name="suelo" required>${opciones(SUELOS, c.suelo)}</select></label>
    <label>Sistema de riego<select name="riego" required>${opciones(RIEGOS, c.riego)}</select></label>
    ${campoDe('precipitacion')}
    <h3>Valores para el cálculo</h3><p class="ayuda">Al elegir cultivo, suelo o sistema se completan valores referenciales. Cámbielos si tiene un análisis de suelo o datos del equipo.</p>
    ${['cc', 'pmp', 'raiz', 'agotamiento', 'kc', 'mojado', 'eficiencia'].map(campoDe).join('')}
    <datalist id="cultivos">${Object.keys(CULTIVOS).map((k) => `<option value="${k}">`).join('')}</datalist>
    <p class="error" role="alert"></p><button>${boton}</button></form>`;
}
function verNuevo() {
  vista.innerHTML = `<a class="volver" href="#/">Volver a cuarteles</a><h1>Agregar cuartel</h1>
    <p class="bajada">Mientras no tenga un sensor instalado, el cuartel mostrará lecturas simuladas.</p>
    <section>${formulario({ nombre: `Cuartel ${campo.cuarteles.length + 1}` }, 'Agregar cuartel')}</section>`;
}

function verCuartel(id) {
  const c = campo.cuarteles.find((x) => x.id === id);
  if (!c) return verNada();
  vista.innerHTML = `
    <a class="volver" href="#/">Volver a cuarteles</a>
    <div class="titulo"><h1>${esc(c.nombre)}</h1>${estado(c.rec.estado)}</div>
    <p class="bajada">${esc(c.cultivo)}, ${num(c.ha, 1)} ha, ${c.nodo.id}</p>
    <div class="dos"><section class="reco">${recomendacion(c)}</section>${perfil(c)}</div>
    <section>
      <div class="cab"><h2>Historial de humedad</h2>
        <div class="rangos" role="group" aria-label="Período">${[7, 14, 30].map((d) => `<button type="button" data-rango="${d}" aria-pressed="${d === rango}">${d} días</button>`).join('')}</div></div>
      <h3>Agua útil en la zona de raíces</h3><div id="g-agua"></div>
      <h3>Humedad por profundidad</h3><div id="g-prof"></div>
      <p class="nota">Bajo el eje, las gotas llenas indican riegos y las gotas vacías, lluvia.</p>
      <details><summary>Ver lecturas diarias en tabla</summary><div class="desliza" id="tabla"></div></details>
      <button type="button" class="sec" data-csv>Descargar lecturas (CSV)</button>
    </section>
    <div class="dos">
      <section><h2>Registrar un riego</h2>
        <form data-form="riego"><p>Anote cuánto duró un riego que acaba de terminar.</p>
          <label>Duración (horas)<input name="horas" type="number" inputmode="decimal" min="1" max="48" step="1" required></label><button>Registrar riego</button></form>
        <h3>Últimos riegos</h3>
        <ul class="simple">${c.riegos.slice(0, 5).map((r) => `<li><span>${fecha(r.inicio, corta)}</span><span>${horas(r.horas)}${r.id ? ` <button type="button" class="enlace" data-quitar="${esc(r.id)}">Eliminar</button>` : ''}</span></li>`).join('')}</ul>
      </section>
      <section><h2>Calibrar con calicata</h2>
        ${c.rec.estado === 'sin' ? '<p>Se necesita una lectura reciente del sensor para comparar.</p>' : `
        <form data-form="calicata"><p>Ingrese la humedad medida en terreno. El sensor se corrige desde esa diferencia.</p>
          <label>Profundidad<select name="prof">${c.profundidades.map((p, i) => `<option value="${p}">${p} cm (sensor: ${num(c.ultima.humedad[i], 1)} %)</option>`).join('')}</select></label>
          <label>Humedad medida (% vol.)<input name="medida" type="number" inputmode="decimal" min="0" max="70" step="0.1" required></label><button>Guardar calicata</button></form>`}
        ${c.calicatas.length ? `<h3>Calicatas guardadas</h3><ul class="simple">${c.calicatas.slice(0, 5).map((k) => `<li><span>${fecha(k.t, corta)}, ${k.prof} cm</span><span>terreno ${num(k.medida, 1)} %, sensor ${num(k.sensor, 1)} %</span></li>`).join('')}</ul>` : ''}
      </section>
    </div>
    <section><details><summary>Parámetros de suelo, cultivo y equipo</summary>
      ${formulario(c, 'Guardar parámetros')}
      <button type="button" class="sec peligro" data-borrar>Borrar cuartel</button></details></section>`;
  dibujar(c);
}

function dibujar(c) {
  const ls = c.lecturas.filter((l) => l.t >= c.ultima.t - rango * DIA);
  const agua = ls.map((l) => recomendar(c, l, campo.eto, l.t).fraccion * 100);
  const tiempos = ls.map((l) => l.t), marcas = c.riegos.map((r) => ({ t: r.inicio, texto: `Riego ${fecha(r.inicio, corta)}, ${horas(r.horas)}` })).concat(campo.lluvias.filter((l) => l.tipo === 'caida').map((l) => ({ t: l.t, lluvia: true, texto: `Lluvia ${fechaDia(l.dia, { day: 'numeric', month: 'short' })}, ${num(l.mm, 1)} mm` })));
  graficar(document.getElementById('g-agua'), { titulo: 'Agua útil en la zona de raíces', tiempos, marcas, min: 0, max: 100, series: [{ nombre: 'Agua útil', color: 'var(--serie1)', valores: agua }], referencias: [{ nombre: 'Mínimo', valor: 100 - c.agotamiento }] });
  // Eje con cuatro pasos redondos que cubra todas las lecturas.
  const todas = ls.flatMap((l) => l.humedad), menor = Math.min(...todas), mayor = Math.max(...todas);
  const paso = [2, 5, 10, 20, 25].find((p) => Math.floor(menor / p) * p + 4 * p >= mayor) ?? 25;
  const min = Math.floor(menor / paso) * paso, max = min + 4 * paso;
  graficar(document.getElementById('g-prof'), { titulo: 'Humedad por profundidad', tiempos, marcas, min, max, decimales: 1, series: c.profundidades.map((p, i) => ({ nombre: `${p} cm`, color: `var(--serie${i + 1})`, valores: ls.map((l) => l.humedad[i]) })) });
  const diarias = ls.filter((l, i) => i === ls.length - 1 || new Date(l.t).getDate() !== new Date(ls[i + 1].t).getDate()).reverse();
  document.getElementById('tabla').innerHTML = `<table><thead><tr><th>Última lectura del día</th>${c.profundidades.map((p) => `<th>${p} cm</th>`).join('')}<th>Agua útil</th></tr></thead><tbody>${diarias.map((l) => `<tr><td>${fecha(l.t, corta)}</td>${l.humedad.map((h) => `<td>${num(h, 1)} %</td>`).join('')}<td>${num(recomendar(c, l, campo.eto, l.t).fraccion * 100)} %</td></tr>`).join('')}</tbody></table>`;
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
  const dias = Array.from({ length: DIAS_PLAN }, (_, d) => dentroDe(d)), con = campo.cuarteles.filter((c) => c.plan), sin = campo.cuarteles.filter((c) => !c.plan);
  const t = campo.turnos, m3 = con.reduce((a, c) => a + c.plan.dias.reduce((x, r) => x + (r?.m3 ?? 0), 0), 0);
  const suma = (d) => con.reduce((a, c) => a + (c.plan.dias[d]?.horas ?? 0), 0), llueve = campo.lluvia.some(Boolean);
  const bajos = con.filter((c) => c.plan.bajo.length), hoy = datos.claveDia(campo.ahora);
  const celda = (c, d) => {
    const r = c.plan.dias[d], bajo = c.plan.bajo.includes(d);
    return `<td${bajo ? ' class="bajo"' : ''}>${r ? `<span class="riego" title="${turno(r)}, ${num(r.m3)} m³">${num(r.horas, 1)} h<small>${hora(r.inicio)}</small></span>` : ''}${bajo ? '<span class="falta">Falta</span>' : ''}</td>`;
  };
  vista.innerHTML = `<h1>Calendario de riego</h1>
    ${!campo.cuarteles.length ? `<div class="separa">${SIN_CUARTELES}</div>` : `
    <p class="bajada">Próximos ${DIAS_PLAN} días, ${num(m3)} m³ en total, con ${num(t.horasDia, t.horasDia % 1 ? 1 : 0)} ${t.horasDia === 1 ? 'hora' : 'horas'} de riego al día y ${t.simultaneos === 1 ? 'un cuartel a la vez' : `${t.simultaneos} cuarteles a la vez`}. Se recalcula con cada lectura.</p>
    ${bajos.length ? `<p class="alerta"><b>Los turnos no alcanzan para todo.</b> Bajo el mínimo de agua: ${bajos.map((c) => `${esc(c.nombre)} (desde ${c.plan.bajo[0] ? `el ${fecha(dias[c.plan.bajo[0]], { weekday: 'long', day: 'numeric' })}` : 'hoy'})`).join(', ')}. Aumente las horas de riego o los cuarteles simultáneos.</p>` : ''}
    <div class="desliza cal-ancho"><table class="cal"><thead><tr><th>Cuartel</th>${dias.map((d, i) => `<th>${i ? fecha(d, { weekday: 'short' }) : 'Hoy'}<b>${d.getDate()}</b></th>`).join('')}</tr></thead>
      <tbody>${con.map((c) => `<tr><th><a href="#/cuartel/${c.id}">${esc(c.nombre)}</a></th>${dias.map((_, d) => celda(c, d)).join('')}</tr>`).join('')}
      ${llueve ? `<tr><th>Lluvia esperada</th>${campo.lluvia.map((mm) => `<td>${mm ? `${num(mm, 1)} mm` : ''}</td>`).join('')}</tr>` : ''}</tbody>
      <tfoot><tr><th>Horas de riego</th>${dias.map((_, d) => `<td>${suma(d) ? num(suma(d), 1) : ''}</td>`).join('')}</tr></tfoot></table></div>
    <ol class="cal-lista">${dias.map((d, i) => { const r = con.filter((c) => c.plan.dias[i]).sort((a, b) => a.plan.dias[i].inicio - b.plan.dias[i].inicio), mm = campo.lluvia[i]; return r.length || mm ? `<li><h2>${i ? mayus(fecha(d)) : 'Hoy'}</h2>${mm ? `<p>Lluvia esperada: ${num(mm, 1)} mm</p>` : ''}<ul class="simple">${r.map((c) => `<li><a href="#/cuartel/${c.id}">${esc(c.nombre)}</a><span>${turno(c.plan.dias[i])}<small>${horas(c.plan.dias[i].horas)}, ${num(c.plan.dias[i].m3)} m³</small></span></li>`).join('')}</ul></li>` : ''; }).join('')}</ol>
    ${sin.length ? `<p class="nota">Sin turno reservado por falta de lecturas recientes: ${sin.map((c) => esc(c.nombre)).join(', ')}.</p>` : ''}`}
    <div class="dos separa">
      <section><h2>Turnos de riego</h2>
        <form data-form="turnos"><p>Indique cuánto puede regar el campo. El calendario atiende primero lo más urgente.</p>
          <label>Horas de riego al día<input name="horasDia" type="number" inputmode="decimal" min="1" max="24" step="0.5" value="${t.horasDia}" required></label>
          <label>Cuarteles que se riegan a la vez<input name="simultaneos" type="number" inputmode="numeric" min="1" max="20" step="1" value="${t.simultaneos}" required></label>
          <label>Hora de inicio<input name="inicio" type="time" step="1800" value="${hora(t.inicio)}" required></label><button>Guardar turnos</button></form></section>
      <section><h2>Lluvia</h2>
        <form data-form="lluvia"><p>Una fecha futura se guarda como lluvia esperada y ajusta el calendario. Hoy o antes, como lluvia caída.</p>
          <label>Fecha<input name="dia" type="date" min="${datos.claveDia(dentroDe(-29))}" max="${datos.claveDia(dentroDe(DIAS_PLAN - 1))}" value="${hoy}" required></label>
          <label>Cantidad (mm)<input name="mm" type="number" inputmode="decimal" min="0.5" max="200" step="0.5" required></label><button>Registrar lluvia</button></form>
        ${campo.lluvias.length ? `<h3>Lluvias registradas</h3><ul class="simple">${campo.lluvias.map((l) => { const vencida = l.tipo === 'esperada' && l.dia <= hoy; return `<li><span>${mayus(fechaDia(l.dia, { weekday: 'short', day: 'numeric', month: 'short' }))}, ${num(l.mm, 1)} mm<small>${l.tipo === 'caida' ? 'Caída' : l.dia < hoy ? 'Esperada, sin confirmar' : 'Esperada'}</small></span><span>${vencida ? `<button type="button" class="enlace" data-confirmar="${esc(l.id)}">Sí cayó</button>` : ''}<button type="button" class="enlace" data-lluvia="${esc(l.id)}">Eliminar</button></span></li>`; }).join('')}</ul>` : ''}
        <p class="nota">Se aprovecha el ${num(LLUVIA_EFECTIVA * 100)} % de la lluvia, y solo en el suelo que moja el equipo.</p></section>
    </div>`;
}

/* ---------- Sensores y ajustes ---------- */
function verSensores() {
  const senal = (s) => s > -100 ? 'Buena' : s > -115 ? 'Regular' : 'Débil';
  vista.innerHTML = `<h1>Sensores</h1><p class="bajada">Un nodo por cuartel, con sondas a 30, 60 y 90 cm.</p>
    ${campo.cuarteles.length ? '' : SIN_CUARTELES}<ul class="nodos">${campo.cuarteles.map((c) => { const mal = c.rec.estado === 'sin', b = c.nodo.bateria; return `<li>
      <div><b>${c.nodo.id}</b><a href="#/cuartel/${c.id}">${esc(c.nombre)}</a></div>
      <dl><div><dt>Última lectura</dt><dd>${edad(c.rec.edadHoras)}${mal ? ' (sin comunicación)' : ''}</dd></div>
      <div><dt>Batería</dt><dd>${b} %${b < 20 ? ' (cambiar)' : b < 40 ? ' (baja)' : ''}</dd></div>
      <div><dt>Señal</dt><dd>${senal(c.nodo.senal)}, ${num(c.nodo.senal)} dBm</dd></div></dl></li>`; }).join('')}</ul>`;
}

function verAjustes() {
  vista.innerHTML = `<h1>Ajustes</h1>
    <section class="angosta"><h2>Evapotranspiración de referencia</h2>
      <form data-form="eto"><p>Consumo de agua por el clima (ETo). Más adelante puede venir de una estación meteorológica.</p>
      <label>ETo (mm/día)<input name="eto" type="number" inputmode="decimal" min="0.5" max="15" step="0.1" value="${campo.eto}" required></label><button>Guardar</button></form></section>
    <section class="angosta"><h2>Datos de demostración</h2><p>Para cargar un campo propio, quite los cuarteles de ejemplo. Los que usted agregó se conservan.</p>
      ${campo.cuarteles.some((c) => c.forma) ? '<button type="button" class="sec" data-ejemplos>Quitar cuarteles de ejemplo</button>' : '<p class="nota">Los cuarteles de ejemplo ya no están.</p>'}
      <h3>Empezar de nuevo</h3><p>Vuelve al campo de ejemplo y borra todo lo guardado en este dispositivo, incluidos sus cuarteles.</p>
      <button type="button" class="sec" data-reiniciar>Reiniciar demostración</button></section>`;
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
function avisar(texto) {
  const m = document.getElementById('mensaje');
  m.textContent = texto; clearTimeout(reloj); reloj = setTimeout(() => { m.textContent = ''; }, 5000);
}
const NO_GUARDA = 'Aplicado, pero este navegador no permite guardarlo. Se perderá al cerrar.';
async function terminar(ok, texto) { await mostrar(); avisar(ok ? texto : NO_GUARDA); }
// Cambia de pantalla sin sumar un paso al historial, para que "atrás" no vuelva al formulario enviado.
async function ir(hash) { history.replaceState(null, '', hash); await mostrar(); scrollTo(0, 0); vista.focus({ preventScroll: true }); }

window.addEventListener('hashchange', async () => { await mostrar(); scrollTo(0, 0); vista.focus({ preventScroll: true }); });
vista.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, v = Object.fromEntries(new FormData(f)), id = ruta()[1];
  if (f.dataset.form === 'riego') await terminar(await datos.registrarRiego(id, +v.horas), 'Riego registrado. La recomendación se actualizó.');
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
    if (id) return terminar(await datos.guardarParametros(id, v), 'Parámetros guardados.');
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
  if (b.dataset.rango) {
    rango = +b.dataset.rango;
    vista.querySelectorAll('[data-rango]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    dibujar(c);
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
let ancho = innerWidth, espera;
addEventListener('resize', () => {
  if (innerWidth === ancho) return; ancho = innerWidth;
  clearTimeout(espera); espera = setTimeout(() => { const c = ruta()[0] === 'cuartel' && campo.cuarteles.find((x) => x.id === ruta()[1]); if (c) dibujar(c); }, 150);
});
// Nueva lectura cada hora, sin interrumpir a quien esté escribiendo.
setInterval(() => { if (Math.floor(Date.now() / HORA) !== Math.floor(campo.ahora / HORA) && !vista.querySelector('input:focus, select:focus, details[open]')) mostrar(); }, 60000);
const red = () => { document.getElementById('red').hidden = navigator.onLine; };
addEventListener('online', red); addEventListener('offline', red); red();

mostrar();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Sin modo offline:', err));
