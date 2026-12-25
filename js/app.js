import { recomendar, proyectar } from './riego.js';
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

let campo, rango = 14;

async function cargar() {
  campo = await datos.obtenerCampo();
  for (const c of campo.cuarteles) {
    c.rec = recomendar(c, c.ultima, campo.eto, campo.ahora);
    c.plan = proyectar(c, c.rec, DIAS_PLAN);
  }
}

function frase(c) {
  const r = c.rec;
  if (r.estado === 'sin') return `Última lectura ${edad(r.edadHoras)}`;
  if (r.estado === 'regar') return `${horas(r.riego.horas)} de riego`;
  const d = Math.floor(r.dias);
  return `Próximo riego ${d === 1 ? 'mañana' : `en ${d} días`}`;
}

/* ---------- Cuarteles ---------- */
function plano() {
  return `<svg class="plano" viewBox="0 0 600 400" role="group" aria-label="Plano de cuarteles">${campo.cuarteles.map((c) => {
    const cx = c.forma.reduce((a, p) => a + p[0], 0) / 4, cy = c.forma.reduce((a, p) => a + p[1], 0) / 4;
    return `<a href="#/cuartel/${c.id}" class="e-${c.rec.estado}" aria-label="${esc(c.nombre)}: ${ESTADOS[c.rec.estado].nombre}">
      <polygon points="${c.forma.join(' ')}"/>
      <svg x="${cx - 15}" y="${cy - 48}" width="30" height="30" viewBox="0 0 16 16" fill="currentColor" class="ico">${ESTADOS[c.rec.estado].icono}</svg>
      <text x="${cx}" y="${cy + 10}" class="pn">${esc(c.nombre.length > 14 ? c.nombre.slice(0, 13) + '…' : c.nombre)}</text>
      <text x="${cx}" y="${cy + 34}">${c.rec.estado === 'sin' ? 'Sin datos' : `${num(c.rec.fraccion * 100)} % de agua`}</text></a>`;
  }).join('')}</svg>`;
}

function verCuarteles() {
  const orden = [...campo.cuarteles].sort((a, b) => ESTADOS[a.rec.estado].orden - ESTADOS[b.rec.estado].orden || (a.rec.dias ?? 0) - (b.rec.dias ?? 0));
  const hoy = orden.filter((c) => c.rec.estado === 'regar'), sin = orden.filter((c) => c.rec.estado === 'sin');
  const total = hoy.reduce((a, c) => a + c.rec.riego.m3, 0);
  vista.innerHTML = `
    <h1>${hoy.length ? `${hoy.length === 1 ? 'Un cuartel necesita' : `${hoy.length} cuarteles necesitan`} riego hoy` : 'Ningún cuartel necesita riego hoy'}</h1>
    <p class="bajada">${mayus(fecha(campo.ahora))}.${hoy.length ? ` Agua necesaria: ${num(total)} m³.` : ''}${sin.length ? ` Sin lectura reciente: ${sin.map((c) => esc(c.nombre)).join(', ')}.` : ''}</p>
    <div class="panel-campo">
      ${plano()}
      <ul class="lista">${orden.map((c) => `<li><a href="#/cuartel/${c.id}">
        <span><b>${esc(c.nombre)}</b><small>${esc(c.cultivo)}, ${num(c.ha, 1)} ha</small></span>
        <span>${estado(c.rec.estado)}<small>${frase(c)}</small></span></a></li>`).join('')}</ul>
    </div>
    <p class="nota">El porcentaje es el agua útil que queda en la zona de raíces: 100 % es el suelo en capacidad de campo y 0 % es punto de marchitez.</p>`;
}

/* ---------- Detalle ---------- */
function recomendacion(c) {
  const r = c.rec;
  if (r.estado === 'sin') return `<h2>No hay una recomendación</h2><p>El sensor no envía datos desde el ${fecha(c.ultima.t, corta)}. Revise la batería y la señal de ${c.nodo.id}, o haga una calicata mientras tanto.</p>`;
  const d = Math.floor(r.dias), dia = fecha(dentroDe(d));
  const cifras = (q, extra) => `<dl class="cifras"><div><dt>Tiempo de riego</dt><dd>${horas(q.horas)}</dd></div><div><dt>Lámina</dt><dd>${num(q.bruta, 1)} mm</dd></div><div><dt>Volumen</dt><dd>${num(q.m3)} m³</dd></div>${extra}</dl>`;
  const consumo = `<div><dt>Consumo del cultivo</dt><dd>${num(r.etc, 1)} mm/día</dd></div>`;
  if (r.estado === 'regar') return `<h2>Regar hoy ${horas(r.riego.horas)}</h2><p>Queda ${num(r.fraccion * 100)} % del agua útil y el mínimo para este cultivo es ${num(r.umbral * 100)} %.</p>${cifras(r.riego, consumo)}`;
  const prox = c.plan.find(Boolean);
  const texto = r.estado === 'exceso'
    ? 'Hay agua sobre la capacidad de campo. No conviene regar hasta que el suelo drene.'
    : `Queda ${num(r.fraccion * 100)} % del agua útil. El mínimo para este cultivo es ${num(r.umbral * 100)} %.`;
  return `<h2>${r.estado === 'exceso' ? 'No regar por ahora' : `Regar ${d === 1 ? 'mañana' : `el ${dia}`}`}</h2><p>${texto}${r.estado === 'exceso' ? ` Próximo riego estimado: ${dia}.` : ''}</p>${prox ? cifras(prox, consumo) : ''}`;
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
      <p class="nota">Las gotas bajo el eje indican riegos.</p>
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
      <form data-form="params" class="rejilla-form">${Object.entries(CAMPOS).map(([k, [n, a, b, s]]) => `<label>${n}<input name="${k}" value="${esc(c[k])}" required ${a === 'text' ? 'maxlength="40"' : `type="number" inputmode="decimal" min="${a}" max="${b}" step="${s}"`}></label>`).join('')}
      <p class="error" role="alert"></p><button>Guardar parámetros</button></form></details></section>`;
  dibujar(c);
}

function dibujar(c) {
  const ls = c.lecturas.filter((l) => l.t >= c.ultima.t - rango * DIA);
  const agua = ls.map((l) => recomendar(c, l, campo.eto, l.t).fraccion * 100);
  const tiempos = ls.map((l) => l.t), marcas = c.riegos.map((r) => ({ t: r.inicio, texto: `Riego ${fecha(r.inicio, corta)}, ${horas(r.horas)}` }));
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
  const m3 = con.reduce((a, c) => a + c.plan.reduce((x, r) => x + (r?.m3 ?? 0), 0), 0);
  const suma = (d) => con.reduce((a, c) => a + (c.plan[d]?.horas ?? 0), 0);
  vista.innerHTML = `<h1>Calendario de riego</h1>
    <p class="bajada">Próximos ${DIAS_PLAN} días, ${num(m3)} m³ en total. Se recalcula con cada lectura; supone ${num(campo.eto, 1)} mm/día de evapotranspiración y que no llueve.</p>
    <div class="desliza cal-ancho"><table class="cal"><thead><tr><th>Cuartel</th>${dias.map((d, i) => `<th>${i ? fecha(d, { weekday: 'short' }) : 'Hoy'}<b>${d.getDate()}</b></th>`).join('')}</tr></thead>
      <tbody>${con.map((c) => `<tr><th><a href="#/cuartel/${c.id}">${esc(c.nombre)}</a></th>${c.plan.map((r) => `<td>${r ? `<span class="riego" title="${num(r.m3)} m³">${num(r.horas, 1)} h</span>` : ''}</td>`).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr><th>Horas del día</th>${dias.map((_, d) => `<td>${suma(d) ? num(suma(d), 1) : ''}</td>`).join('')}</tr></tfoot></table></div>
    <ol class="cal-lista">${dias.map((d, i) => { const r = con.filter((c) => c.plan[i]); return r.length ? `<li><h2>${i ? mayus(fecha(d)) : 'Hoy'}</h2><ul class="simple">${r.map((c) => `<li><a href="#/cuartel/${c.id}">${esc(c.nombre)}</a><span>${horas(c.plan[i].horas)}, ${num(c.plan[i].m3)} m³</span></li>`).join('')}</ul></li>` : ''; }).join('')}</ol>
    ${sin.length ? `<p class="nota">Fuera del calendario por falta de lecturas recientes: ${sin.map((c) => esc(c.nombre)).join(', ')}.</p>` : ''}`;
}

/* ---------- Sensores y ajustes ---------- */
function verSensores() {
  const senal = (s) => s > -100 ? 'Buena' : s > -115 ? 'Regular' : 'Débil';
  vista.innerHTML = `<h1>Sensores</h1><p class="bajada">Un nodo por cuartel, con sondas a 30, 60 y 90 cm.</p>
    <ul class="nodos">${campo.cuarteles.map((c) => { const mal = c.rec.estado === 'sin', b = c.nodo.bateria; return `<li>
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
    <section class="angosta"><h2>Datos de demostración</h2><p>Vuelve al campo de ejemplo. Borra los riegos, las calicatas y los parámetros guardados en este dispositivo.</p>
      <button type="button" class="sec" data-reiniciar>Reiniciar demostración</button></section>`;
}
function verNada() { vista.innerHTML = '<h1>No encontramos esta página</h1><p><a href="#/">Ver los cuarteles</a></p>'; }

/* ---------- Navegación y acciones ---------- */
const ruta = () => location.hash.replace(/^#\/?/, '').split('/');
async function mostrar() {
  await cargar();
  const [p, id] = ruta();
  ({ '': verCuarteles, cuartel: () => verCuartel(id), calendario: verCalendario, sensores: verSensores, ajustes: verAjustes }[p] ?? verNada)();
  document.querySelectorAll('.barra nav a').forEach((a) => {
    const q = a.hash.slice(2);
    if (q === (p === 'cuartel' ? '' : p)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.title = `${vista.querySelector('h1').textContent} | Telemetría de riego`;
}
let reloj;
function avisar(texto) {
  const m = document.getElementById('mensaje');
  m.textContent = texto; clearTimeout(reloj); reloj = setTimeout(() => { m.textContent = ''; }, 5000);
}
async function terminar(ok, texto) { await mostrar(); avisar(ok ? texto : 'Aplicado, pero este navegador no permite guardarlo. Se perderá al cerrar.'); }

window.addEventListener('hashchange', async () => { await mostrar(); scrollTo(0, 0); vista.focus({ preventScroll: true }); });
vista.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, v = Object.fromEntries(new FormData(f)), id = ruta()[1];
  if (f.dataset.form === 'riego') await terminar(await datos.registrarRiego(id, +v.horas), 'Riego registrado. La recomendación se actualizó.');
  if (f.dataset.form === 'calicata') await terminar(await datos.registrarCalicata(id, +v.prof, +v.medida), 'Calicata guardada. El sensor quedó corregido.');
  if (f.dataset.form === 'eto') await terminar(await datos.guardarEto(+v.eto), 'Ajuste guardado.');
  if (f.dataset.form === 'params') {
    for (const k in v) v[k] = CAMPOS[k][1] === 'text' ? v[k].trim() : +v[k];
    const error = !v.nombre || !v.cultivo ? 'Escriba un nombre y un cultivo.' : v.cc - v.pmp < 2 ? 'La capacidad de campo debe superar la marchitez en al menos 2 puntos.' : '';
    f.querySelector('.error').textContent = error;
    if (!error) await terminar(await datos.guardarParametros(id, v), 'Parámetros guardados.');
  }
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
  if ('reiniciar' in b.dataset && confirm('¿Borrar los riegos, calicatas y parámetros guardados en este dispositivo?')) await terminar(await datos.reiniciar(), 'Demostración reiniciada.');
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
