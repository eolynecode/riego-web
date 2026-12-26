import { recomendar, planificar, usada, LLUVIA_EFECTIVA } from './riego.js';
import { SUELOS, CULTIVOS, RIEGOS } from './referencias.js';
import { TACTO, humedadAlTacto, secar, util, acierto } from './estimacion.js';
import { corte, escena, pintar, altura } from './calicata.js';
import { buscarLugar, cercano } from './clima.js';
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
const PC = matchMedia('(min-width: 961px)');
const abiertos = new Set(['historial', ...(PC.matches ? ['riegos', 'calicatas', 'turnos', 'lluvia'] : [])]); // secciones desplegadas

async function cargar() {
  campo = await datos.obtenerCampo(DIAS_PLAN);
  for (const c of campo.cuarteles) {
    c.rec = recomendar(c, c.ultima, campo.eto, campo.ahora);
    c.rec.etcs = campo.pronostico.map((d) => d.eto * c.kc);
    c.seca = c.rec.estado === 'sin' ? null : secar(c, c.ultima.humedad, campo.pronostico.slice(0, DIAS_SECA));
    // Justo después de regar es normal que el suelo esté sobre su capacidad: no es una alerta.
    c.recien = c.riegos.some((r) => r.id && campo.ahora - (r.inicio + r.horas * HORA) < DIA);
    if (c.recien && c.rec.estado === 'exceso') c.rec.estado = 'bien';
  }
  campo.lluvia = campo.pronostico.map((d) => d.lluvia);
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
const botonRegado = (c) => `<button type="button" data-regado="${c.id}" aria-label="Ya regué ${esc(c.nombre)}">Ya lo regué</button>`;
/** Abre WhatsApp con el mensaje escrito. La persona elige a quién mandarlo y lo envía. */
function whatsapp(texto, titulo, lineas, cs) {
  const m = [`*${titulo}*`, ...lineas, ...(cs.some((c) => c.ejemplo) ? ['', 'Es una prueba con datos simulados: no regar.'] : [])].join('\n');
  return `<a class="mandar" href="https://wa.me/?text=${esc(encodeURIComponent(m))}" target="_blank" rel="noopener">${texto}</a>`;
}
const lineaRiego = (c, d) => `${c.nombre}: ${turno(c.plan.dias[d])} (${horas(c.plan.dias[d].horas)})`;
const riegosDel = (d) => campo.cuarteles.filter((c) => c.plan?.dias[d]).sort((a, b) => a.plan.dias[d].inicio - b.plan.dias[d].inicio);

/** De dónde sale la estimación y cuándo conviene confirmarla en terreno. */
const DIAS_CONFIANZA = 10;
function respaldo(c) {
  const cal = c.calicatas[0], t = Math.max(cal?.t ?? 0, c.desde), dias = Math.floor((campo.ahora - t) / DIA);
  return { dias, dudoso: dias >= DIAS_CONFIANZA, texto: cal && cal.t >= c.desde ? `Corregido con la calicata del ${fecha(cal.t, { day: 'numeric', month: 'long' })}` : `Calculado desde el riego completo del ${fecha(c.desde, { day: 'numeric', month: 'long' })}` };
}
/** Sección plegable. Recuerda si estaba abierta al redibujar la pantalla. */
const tema = (clave, titulo, resumen, cuerpo) => `<details class="tema" data-tema="${clave}"${abiertos.has(clave) ? ' open' : ''}><summary><h2>${titulo}</h2><small>${resumen}</small></summary><div class="cuerpo">${cuerpo}</div></details>`;

/* ---------- Mi campo ---------- */
/** El campo cortado: una estaca por cuartel, con el color de su estado, y debajo el agua de cada capa. */
function terreno() {
  const n = campo.cuarteles.length, porFila = PC.matches ? 6 : 3, cols = n <= porFila ? n : n === 4 ? 2 : PC.matches ? Math.ceil(n / Math.ceil(n / porFila)) : porFila;
  return `<ul class="terreno" style="--cols:${cols}">${campo.cuarteles.map((c) => {
    const e = c.rec.estado, d = proximo(c), v = aspecto(c);
    const texto = e === 'sin' ? 'Sin señal' : d === 0 ? 'Regar hoy' : e === 'regar' ? 'Falta agua' : e === 'exceso' ? 'Muy húmedo' : d < 0 ? 'Bien' : `Regar ${cuando(d)}`;
    return `<li><a href="#/cuartel/${c.id}" class="e-${v}"><span class="estaca"><svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">${ESTADOS[v].icono}</svg><b>${esc(c.nombre)}</b><span>${texto}</span></span>${corte(c, e === 'sin' ? null : c.ultima.humedad, cols < 3 ? 720 / cols : 240)}</a></li>`;
  }).join('')}</ul>`;
}

/* Tabla de cuarteles, solo en pantallas grandes. En el celular se muestra la lista. */
const tabla = { texto: '', estado: '', orden: 'urgencia', baja: false };
const COLUMNAS = {
  nombre: ['Cuartel', (c) => c.nombre], cultivo: ['Cultivo', (c) => c.cultivo], ha: ['Superficie', (c) => c.ha],
  urgencia: ['Estado', (c) => ESTADOS[aspecto(c)].orden * 1e3 + (c.rec.dias ?? 0)], agua: ['Agua', (c) => c.rec.fraccion ?? -1],
  riego: ['Próximo riego', (c) => proximo(c) < 0 ? 99 : proximo(c)],
};
const LAPIZ = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z"/></svg>';
const BASURA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/></svg>';
function filas() {
  const limpio = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), q = limpio(tabla.texto.trim()), valor = COLUMNAS[tabla.orden][1];
  const cs = campo.cuarteles.filter((c) => (!tabla.estado || aspecto(c) === tabla.estado) && limpio(`${c.nombre} ${c.cultivo} ${c.suelo}`).includes(q))
    .sort((a, b) => { const x = valor(a), y = valor(b); return (typeof x === 'string' ? x.localeCompare(y, 'es', { numeric: true }) : x - y) * (tabla.baja ? -1 : 1); });
  if (!cs.length) return '<tr><td colspan="7" class="nada">Ningún cuartel coincide con la búsqueda.</td></tr>';
  return cs.map((c) => {
    const v = aspecto(c), d = proximo(c), x = c.plan?.dias[d];
    return `<tr><th scope="row"><a href="#/cuartel/${c.id}">${esc(c.nombre)}</a><small>${c.estimado ? 'Estimado' : c.nodo.id}</small></th>
      <td>${esc(c.cultivo)}</td><td class="n">${num(c.ha, 1)} ha</td>
      <td><span class="etiqueta e-${v}"><svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">${ESTADOS[v].icono}</svg>${v === 'regar' && d !== 0 ? 'Falta agua' : v === 'sin' ? 'Sin señal' : ESTADOS[v].nombre}</span></td>
      <td>${v === 'sin' ? '<small>Sin lectura</small>' : `<span class="cuanto">${nivel(c)}<span>${num(c.rec.fraccion * 100)} %</span></span>`}</td>
      <td>${x ? `${d < 2 ? mayus(cuando(d)) : mayus(fecha(dentroDe(d), { weekday: 'short', day: 'numeric', month: 'short' }))}<small>${turno(x)}</small>` : '<small>Sin fecha</small>'}</td>
      <td class="botones"><a class="cuadro" href="#/editar/${c.id}" title="Editar" aria-label="Editar ${esc(c.nombre)}">${LAPIZ}</a><button type="button" class="cuadro peligro" data-borrar="${c.id}" title="Borrar" aria-label="Borrar ${esc(c.nombre)}">${BASURA}</button></td></tr>`;
  }).join('');
}
const cabecera = () => Object.entries(COLUMNAS).map(([k, [n]]) => `<th scope="col" aria-sort="${tabla.orden !== k ? 'none' : tabla.baja ? 'descending' : 'ascending'}"${k === 'ha' ? ' class="n"' : ''}><button type="button" data-orden="${k}">${n}</button></th>`).join('') + '<th scope="col"><span class="oculto">Acciones</span></th>';
function verTabla() {
  const hay = Object.keys(ESTADOS).filter((e) => campo.cuarteles.some((c) => aspecto(c) === e));
  if (!hay.includes(tabla.estado)) tabla.estado = '';
  return `<div class="gestion solo-pc"><div class="filtros"><input type="search" data-buscar placeholder="Buscar por nombre, cultivo o suelo" aria-label="Buscar cuarteles" value="${esc(tabla.texto)}">
    <select data-estado aria-label="Filtrar por estado"><option value="">Todos los estados</option>${hay.map((e) => `<option value="${e}"${e === tabla.estado ? ' selected' : ''}>${e === 'sin' ? 'Sin señal' : ESTADOS[e].nombre} (${campo.cuarteles.filter((c) => aspecto(c) === e).length})</option>`).join('')}</select></div>
    <div class="desliza"><table class="cuarteles"><thead><tr>${cabecera()}</tr></thead><tbody>${filas()}</tbody></table></div></div>`;
}

const SIN_CUARTELES = '<section class="vacio"><h2>Todavía no hay cuarteles</h2><p>Agregue el primero. No necesita sensores: basta con saber qué cultivo tiene, su tipo de suelo, cómo lo riega y cuándo lo regó.</p><a class="boton" href="#/nuevo">Agregar cuartel</a></section>';
const FALTA_LUGAR = '<div class="alerta separa"><p><b>Falta indicar dónde está el campo.</b> Con la ubicación, la app usa el clima real y no un consumo fijo.</p><a class="boton sec" href="#/ajustes">Indicar ubicación</a></div>';
function verCuarteles() {
  if (!campo.cuarteles.length) { vista.innerHTML = `<h1>Mi campo</h1><div class="separa">${SIN_CUARTELES}</div>`; return; }
  const orden = [...campo.cuarteles].sort((a, b) => ESTADOS[aspecto(a)].orden - ESTADOS[aspecto(b)].orden || (a.rec.dias ?? 0) - (b.rec.dias ?? 0));
  const hoy = orden.filter((c) => proximo(c) === 0).sort((a, b) => a.plan.dias[0].inicio - b.plan.dias[0].inicio);
  const pendientes = orden.filter((c) => c.rec.estado === 'regar' && proximo(c) !== 0), sinTurno = pendientes.filter((c) => c.plan.bajo.includes(0));
  const sig = orden.filter((c) => proximo(c) > 0).sort((a, b) => proximo(a) - proximo(b))[0];
  const nombres = (cs) => cs.map((c) => esc(c.nombre)).join(', ');
  const titulo = hoy.length === 1 ? `Hoy toca regar ${esc(hoy[0].nombre)}` : hoy.length ? `Hoy toca regar ${hoy.length} cuarteles` : sinTurno.length ? 'Falta riego y hoy no hay turnos' : pendientes.length ? 'Hoy conviene esperar la lluvia' : 'Hoy no hay que regar';
  vista.innerHTML = `
    <div class="hoy"><div><h1>${titulo}</h1><p>${mayus(fecha(campo.ahora))}</p>
        ${!hoy.length && sig ? `<p class="grande">El próximo riego es ${cuando(proximo(sig))}, en ${esc(sig.nombre)}.</p>` : ''}
        ${sinTurno.length ? `<p>Sin turno disponible: ${nombres(sinTurno)}. <a href="#/calendario">Cambiar los turnos</a></p>` : ''}</div>
      ${hoy.length ? `<div><ul class="turnos">${hoy.map((c) => `<li><a href="#/cuartel/${c.id}"><b>${hoy.length > 1 ? esc(c.nombre) : horas(c.plan.dias[0].horas)}</b><span>${turno(c.plan.dias[0])}</span></a>${botonRegado(c)}</li>`).join('')}</ul>${whatsapp('Mandar por WhatsApp', `Riego de hoy, ${fecha(campo.ahora)}`, hoy.map((c) => lineaRiego(c, 0)), hoy)}</div>` : ''}
    </div>
    ${terreno()}
    <p class="nota clave">Cada punto azul es agua que las raíces pueden usar, desde la superficie hasta 110 cm.</p>
    ${campo.lugar || !campo.cuarteles.some((c) => c.estimado) ? '' : FALTA_LUGAR}
    <div class="cab"><h2>Todos los cuarteles</h2><a class="boton sec" href="#/nuevo">Agregar cuartel</a></div>
    ${verTabla()}
    <ul class="lista solo-movil">${orden.map((c) => `<li><a href="#/cuartel/${c.id}">${icono(aspecto(c))}
      <span class="quien"><b>${esc(c.nombre)}</b><small>${esc(c.cultivo)}${c.estimado ? ', estimado' : ''}</small></span>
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
    ${prox ? `<div class="botonera">${d === 0 ? botonRegado(c) : ''}${whatsapp('Mandar por WhatsApp', `Riego de ${c.nombre}`, [`${mayus(fecha(dentroDe(d)))}, ${turno(prox)}`, `Duración: ${horas(prox.horas)}`], [c])}</div>` : ''}`;
}

const DIAS_SECA = 10;
/** La calicata digital y, debajo, "¿Y si no riego?". */
function perfil(c) {
  const sin = c.rec.estado === 'sin', caida = sin ? -1 : c.seca.findIndex((d) => d.fraccion < c.rec.umbral);
  return `<figure class="calicata"><div class="hoyo${sin ? ' mudo' : ''}">${escena(c)}<i class="regla"></i>
      <ul class="marcas">${c.profundidades.map((p, i) => `<li style="top:${altura(p)}%"><span>${p} cm</span>${sin ? '' : `<b data-valor="${i}"></b>`}</li>`).join('')}</ul></div>
    <figcaption class="nota">${sin ? 'El dibujo volverá a mostrar el agua cuando llegue una lectura.' : `<span class="clave">Agua que queda en cada capa. 100 % es suelo lleno. ${c.estimado ? `Estimado sin sensor. ${respaldo(c).texto}.` : `Lectura de ${edad(c.rec.edadHoras)}.`}</span>`}</figcaption></figure>
    ${sin ? '' : `<div class="sequia"><h2>¿Y si no riego?</h2>
      <p>${caida < 0 ? `El agua sigue sobre el mínimo los próximos ${DIAS_SECA} días.` : caida === 0 ? 'Ya está bajo el mínimo: cada día sin riego, la planta sufre más.' : `Baja del mínimo ${caida === 1 ? 'mañana' : `en ${caida} días, el ${fecha(dentroDe(caida))}`}.`}</p>
      <div class="corre"><input type="range" data-dias min="0" max="${DIAS_SECA}" step="1" value="0" aria-label="Días sin regar" style="--corte:${caida < 0 ? 100 : caida / DIAS_SECA * 100}%"><button type="button" class="sec" data-ver>Ver secarse</button>
      <div class="extremos" aria-hidden="true"><span>Hoy</span><span>En ${DIAS_SECA} días</span></div></div>
      <p class="dia" data-dia></p></div>`}`;
}
/** Muestra el suelo tal como quedaría después de esos días sin riego. */
function verDia(c, dias) {
  const caja = vista.querySelector('.hoyo'), f = c.seca[dias], mm = dias ? campo.lluvia[dias - 1] : 0, barra = vista.querySelector('[data-dias]');
  pintar(caja, c, f.humedad);
  caja.classList.toggle('llueve', mm > 0);
  caja.querySelectorAll('[data-valor]').forEach((b, i) => { b.textContent = `${num(util(c, f.humedad[i]) * 100)} %`; });
  const bajo = f.fraccion < c.rec.umbral, texto = `${dias ? `${mayus(cuando(dias))}, ${fecha(dentroDe(dias), { weekday: 'long', day: 'numeric' })}` : 'Hoy'}: ${dias ? 'quedaría' : 'queda'} ${num(f.fraccion * 100)} % de agua${bajo ? `, bajo el mínimo de ${num(c.rec.umbral * 100)} %` : ''}.${mm ? ` Cuenta ${num(mm, 1)} mm de lluvia esperada.` : ''}`;
  vista.querySelector('[data-dia]').textContent = texto;
  barra.value = dias; barra.setAttribute('aria-valuetext', texto);
}
let pase;
function verSecarse(c) {
  clearInterval(pase);
  const barra = vista.querySelector('[data-dias]');
  let d = 0; verDia(c, 0);
  pase = setInterval(() => { if (!barra.isConnected || d >= DIAS_SECA) return clearInterval(pase); verDia(c, ++d); }, 550);
}

/** "¿Qué tan bien le acertamos?", en palabras. */
function resumenAcierto(c) {
  const a = acierto(c, c.calicatas);
  if (!a.medidas) return '';
  const tendencia = a.veces < 3 || Math.abs(a.sesgo) < .05 ? '' : a.sesgo > 0 ? ' Suele marcar más agua de la que hay.' : ' Suele marcar menos agua de la que hay.';
  return `<b>La app se equivocó en ${num(a.error * 100)} puntos de 100, en promedio.</b>${tendencia} ${a.veces < 3 ? `Con ${a.veces === 1 ? 'una calicata' : 'dos calicatas'} todavía es poco para confiar en este número.` : `Son ${a.veces} calicatas.`}`;
}
const LEYENDA_PAR = '<p class="leyenda-par"><span><i></i>Lo que había en terreno</span><span><u></u>Lo que decía la app</span></p>';
function comparaciones(c) {
  const fechas = [...new Set(c.calicatas.map((k) => k.t))].slice(0, 4);
  return `<p class="acierto">${resumenAcierto(c)}</p>${LEYENDA_PAR}<div class="pares-lista">${fechas.map((t) => `<h3>${mayus(fecha(t, corta))}</h3><ul>${c.calicatas.filter((k) => k.t === t).sort((a, b) => a.prof - b.prof).map((k) => {
    const real = util(c, k.medida) * 100, app = util(c, k.sensor) * 100;
    return `<li><span>${k.prof} cm</span><span class="par" aria-hidden="true"><i style="left:${real}%"></i><u style="left:${app}%"></u></span><span>Terreno ${num(real)} %, app ${num(app)} %</span></li>`;
  }).join('')}</ul>`).join('')}</div>`;
}

const CAMPOS = {
  nombre: ['Nombre', 'text'], cultivo: ['Cultivo', 'text'], ha: ['Superficie (ha)', .1, 500, .1],
  cc: ['Capacidad de campo (% vol.)', 5, 60, .1], pmp: ['Marchitez permanente (% vol.)', 1, 45, .1], raiz: ['Profundidad de raíces (cm)', 20, 200, 1],
  agotamiento: ['Agotamiento permitido (%)', 10, 80, 1], mojado: ['Suelo mojado por el riego (%)', 10, 100, 1], kc: ['Coeficiente de cultivo (Kc)', .1, 1.5, .01],
  precipitacion: ['Precipitación del equipo (mm/h)', .1, 50, .1], eficiencia: ['Eficiencia de riego (%)', 30, 100, 1],
};

const opciones = (o, valor) => `<option value="">Elegir</option>${Object.keys(o).map((k) => `<option${k === valor ? ' selected' : ''}>${k}</option>`).join('')}`;
/** Formulario único para crear y editar. Lo básico a la vista; lo técnico se completa solo y queda plegado. */
function formulario(c, boton, nuevo) {
  const campoDe = (k) => {
    const [n, a, b, paso] = CAMPOS[k];
    const extra = k === 'cultivo' ? 'list="cultivos" ' : '';
    return `<label>${n}<input name="${k}" value="${esc(c[k] ?? '')}" required ${extra}${a === 'text' ? 'maxlength="40"' : `type="number" inputmode="decimal" min="${a}" max="${b}" step="${paso}"`}></label>`;
  };
  return `<form data-form="cuartel"><div class="rejilla-form">${campoDe('nombre')}${campoDe('ha')}${campoDe('cultivo')}
    <label>Tipo de suelo<select name="suelo" required>${opciones(SUELOS, c.suelo)}</select></label>
    <label>Sistema de riego<select name="riego" required>${opciones(RIEGOS, c.riego)}</select></label>
    ${nuevo ? `<label>Último riego completo<input name="lleno" type="date" min="${datos.claveDia(dentroDe(-60))}" max="${datos.claveDia(dentroDe(0))}" required></label>` : ''}</div>
    ${nuevo ? '<p class="nota">Es el último riego, o lluvia grande, que dejó el suelo bien mojado hasta las raíces. Si no está seguro, ponga la fecha más probable y después corrija con una calicata.</p>' : ''}
    <details class="fino"><summary>Valores técnicos</summary><p>Se completan solos al elegir cultivo, suelo y sistema. Cámbielos si tiene un análisis de suelo o los datos del equipo.</p>
    <div class="rejilla-form">${['precipitacion', 'eficiencia', 'mojado', 'cc', 'pmp', 'raiz', 'agotamiento', 'kc'].map(campoDe).join('')}</div></details>
    <datalist id="cultivos">${Object.keys(CULTIVOS).map((k) => `<option value="${k}">`).join('')}</datalist>
    <p class="error" role="alert"></p><button>${boton}</button></form>`;
}
/** Elegir dónde está el campo: por nombre o con la ubicación del dispositivo. */
function ubicacion(cambiar) {
  const l = campo.lugar;
  if (l && !cambiar) return `<section class="angosta" data-lugar><h2>Ubicación del campo</h2><p><b>${esc(l.nombre)}</b>${l.detalle ? `, ${esc(l.detalle)}` : ''}</p><button type="button" class="sec" data-cambiar>Cambiar ubicación</button></section>`;
  return `<section class="angosta" data-lugar><h2>¿Dónde está el campo?</h2><p>Con la ubicación, la app trae el calor, el viento y la lluvia de la zona para calcular cuánta agua pierde el suelo.</p>
    <form data-form="lugar" class="linea"><label>Pueblo o ciudad más cercana<input name="texto" minlength="2" maxlength="60" autocomplete="off" required></label><button>Buscar</button></form>
    <div class="lugares" aria-live="polite"></div>
    <button type="button" class="enlace" data-gps>Usar la ubicación de este dispositivo</button>
    <p class="nota">Se envía a Open-Meteo solo lo que busque y una ubicación aproximada, con un margen cercano a 1 km.</p></section>`;
}
async function elegirLugar(lugar) {
  const ok = await datos.guardarLugar(lugar);
  await cargar();
  const caja = vista.querySelector('[data-lugar]'), sigue = ruta()[0] === 'nuevo';
  if (sigue && caja) caja.outerHTML = ubicacion(); else await mostrar(); // sin borrar lo que ya se escribió
  avisar(ok ? `Ubicación guardada: ${lugar.nombre}.` : NO_GUARDA);
  await refrescarClima();
}

function verNuevo() {
  vista.innerHTML = `<a class="volver" href="#/">Mi campo</a><h1>Agregar cuartel</h1>
    <p class="bajada">No necesita sensores. La app estima el agua con el clima, sus riegos y sus calicatas.</p>
    ${campo.lugar ? '' : ubicacion()}
    <section class="angosta">${campo.lugar ? '' : '<h2>Datos del cuartel</h2>'}${formulario({ nombre: `Cuartel ${campo.cuarteles.length + 1}` }, 'Agregar cuartel', true)}</section>`;
}

/** Sin sensor se responde al tacto, por profundidad; quien tenga un medidor puede escribir el valor. */
function calicata(c) {
  if (c.rec.estado === 'sin') return '<p>Se necesita una lectura reciente del sensor para comparar.</p>';
  return `<p>Haga un hoyo junto a las plantas y apriete un puñado de tierra de cada profundidad. ${c.estimado ? 'La estimación seguirá desde lo que encuentre.' : 'El sensor se corrige con la diferencia.'}</p>
    <form data-form="calicata"><div class="rejilla-form">${c.profundidades.map((p) => `<label>A ${p} cm<select name="t${p}"><option value="">No la revisé</option>${TACTO.map(([n], i) => `<option value="${i}">${n}</option>`).join('')}</select></label>`).join('')}</div>
      <details class="fino"><summary>Tengo un medidor de humedad</summary><div class="rejilla-form">${c.profundidades.map((p) => `<label>Humedad a ${p} cm (% vol.)<input name="m${p}" type="number" inputmode="decimal" min="0" max="70" step="0.1"></label>`).join('')}</div></details>
      <p class="error" role="alert"></p><button>Guardar calicata</button></form>`;
}

function verEditar(id) {
  const c = campo.cuarteles.find((x) => x.id === id);
  if (!c) return verNada();
  vista.innerHTML = `<a class="volver" href="#/cuartel/${c.id}">${esc(c.nombre)}</a><h1>Editar ${esc(c.nombre)}</h1><p class="bajada">Los cambios actualizan la recomendación y el calendario.</p>
    <section class="ancha">${formulario(c, 'Guardar cambios')}</section>`;
  vista.querySelector('.fino').open = true;
}

const boton = (atributo, valor, texto, activo) => `<button type="button" data-${atributo}="${valor}" aria-pressed="${activo}">${texto}</button>`;
function verCuartel(id) {
  const c = campo.cuarteles.find((x) => x.id === id);
  if (!c) return verNada();
  const ultimo = c.riegos[0], cal = c.calicatas[0];
  vista.innerHTML = `
    <div class="cab arriba"><a class="volver" href="#/">Mi campo</a><div class="acciones solo-pc"><a class="boton sec" href="#/editar/${c.id}">Editar datos</a><button type="button" class="sec peligro" data-borrar="${c.id}">Borrar</button></div></div>
    <div class="ficha"><div class="reco">${recomendacion(c)}</div>${perfil(c)}</div>
    ${c.estimado && !campo.lugar ? FALTA_LUGAR : ''}
    ${c.estimado && respaldo(c).dudoso ? `<div class="alerta separa"><p><b>Conviene confirmar con una calicata.</b> Van ${respaldo(c).dias} días sin comparar la estimación con el terreno.</p><button type="button" class="sec" data-abrir="calicatas">Anotar calicata</button></div>` : ''}
    <div class="temas detalle"><div class="col">
    ${tema('historial', 'Historial', 'Cómo ha cambiado el agua', `
      <div class="cab"><div class="rangos" role="group" aria-label="Qué mostrar">${boton('grafica', 'agua', 'Agua disponible', grafica === 'agua')}${boton('grafica', 'prof', 'Por profundidad', grafica === 'prof')}</div>
        <div class="rangos" role="group" aria-label="Período">${[7, 14, 30].map((d) => boton('rango', d, `${d} días`, d === rango)).join('')}</div></div>
      <div id="grafico"></div>
      <p class="nota">Gota llena: riego. Gota vacía: lluvia.</p>
      <details class="fino"><summary>Ver en tabla o descargar</summary><div class="desliza" id="tabla"></div><button type="button" class="sec" data-csv>Descargar para Excel (CSV)</button></details>`)}
    ${tema('datos', 'Datos del cuartel', `${esc(c.cultivo)}, ${num(c.ha, 1)} ha, suelo ${esc(c.suelo).toLowerCase()}`, `
      <p>Consumo estimado del cultivo: ${num(c.rec.etc, 1)} mm al día.</p>
      ${formulario(c, 'Guardar cambios')}
      <button type="button" class="enlace peligro" data-borrar="${c.id}">Borrar este cuartel</button>`)}
    </div><div class="col">
    ${tema('riegos', 'Riegos', ultimo ? `Último: ${fecha(ultimo.inicio, { day: 'numeric', month: 'long' })}, ${horas(ultimo.horas)}` : 'Todavía no hay riegos', `
      <form data-form="riego" class="linea"><label>Horas de riego<input name="horas" type="number" inputmode="decimal" min="0.5" max="48" step="0.5" required></label>
        <label>Día<input name="dia" type="date" min="${datos.claveDia(dentroDe(-29))}" max="${datos.claveDia(dentroDe(0))}" value="${datos.claveDia(campo.ahora)}" required></label><button>Registrar riego</button></form>
      ${c.estimado ? '<p class="nota">Anote todos los riegos: la estimación depende de ellos.</p>' : ''}
      <ul class="simple">${c.riegos.slice(0, 5).map((r) => `<li><span>${mayus(fecha(r.inicio, { weekday: 'short', ...corta }))}</span><span>${horas(r.horas)}${r.id ? ` <button type="button" class="enlace" data-quitar="${esc(r.id)}">Eliminar</button>` : ''}</span></li>`).join('')}</ul>`)}
    ${tema('calicatas', 'Calicatas', cal ? `Última: ${fecha(cal.t, { day: 'numeric', month: 'long' })}` : c.estimado ? 'Confirme la estimación en terreno' : 'Compare el sensor con el terreno', `
      ${calicata(c)}
      ${c.calicatas.length ? comparaciones(c) : ''}`)}
    </div>
    </div>`;
  if (c.seca) verDia(c, 0);
  dibujar(c);
}

function dibujar(c) {
  const caja = document.getElementById('grafico');
  if (!caja?.clientWidth) return; // sección plegada: se dibuja al abrirla
  const ls = c.lecturas.filter((l) => l.t >= c.ultima.t - rango * DIA), tiempos = ls.map((l) => l.t);
  const marcas = c.riegos.map((r) => ({ t: r.inicio, texto: `Riego ${fecha(r.inicio, corta)}, ${horas(r.horas)}` })).concat([...campo.lluvias.filter((l) => l.tipo === 'caida' && l.mm), ...(c.estimado ? campo.lluviasClima : [])].map((l) => ({ t: l.t, lluvia: true, texto: `Lluvia ${fechaDia(l.dia, { day: 'numeric', month: 'short' })}, ${num(l.mm, 1)} mm` })));
  const agua = ls.map((l) => recomendar(c, l, campo.eto, l.t).fraccion * 100);
  if (ls.length < 6) { caja.innerHTML = '<p>El gráfico aparecerá cuando haya algunas horas de datos.</p>'; }
  else if (grafica === 'agua') graficar(caja, { titulo: 'Agua disponible para las raíces', tiempos, marcas, min: 0, max: 100, series: [{ nombre: 'Agua', color: 'var(--serie1)', valores: agua }], referencias: [{ nombre: 'Mínimo', valor: 100 - c.agotamiento }] });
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
  a.download = `${c.estimado ? 'estimacion' : 'lecturas-simuladas'}-${c.id}.csv`; a.click();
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
  const semana = dias.slice(0, 7).flatMap((f, d) => riegosDel(d).length ? ['', mayus(fecha(f, { weekday: 'long', day: 'numeric' })), ...riegosDel(d).map((c) => lineaRiego(c, d))] : []);
  vista.innerHTML = `<h1>Calendario</h1>
    <p class="bajada">${total.length} riegos en los próximos ${DIAS_PLAN} días, con ${num(total.reduce((a, r) => a + r.m3, 0))}&nbsp;m³ de agua.</p>
    ${bajos.length ? `<div class="alerta"><p><b>Los turnos no alcanzan para todos.</b> Quedarían con poca agua: ${bajos.map((c) => `${esc(c.nombre)} (${c.plan.bajo[0] ? `desde el ${fecha(dias[c.plan.bajo[0]], { weekday: 'long', day: 'numeric' })}` : 'desde hoy'})`).join(', ')}.</p><button type="button" class="sec" data-abrir="turnos">Cambiar los turnos</button></div>` : ''}
    ${semana.length ? `<p>${whatsapp('Mandar la semana por WhatsApp', 'Riegos de los próximos 7 días', semana, con)}</p>` : ''}
    <div class="desliza cal-ancho"><table class="cal"><thead><tr><th>Cuartel</th>${dias.map((d, i) => `<th${i ? '' : ' class="es-hoy"'}>${i ? fecha(d, { weekday: 'short' }) : 'Hoy'}<b>${d.getDate()}</b></th>`).join('')}</tr></thead>
      <tbody>${con.map((c) => `<tr><th><a href="#/cuartel/${c.id}">${esc(c.nombre)}</a></th>${dias.map((_, d) => celda(c, d)).join('')}</tr>`).join('')}
      ${campo.lluvia.some(Boolean) ? `<tr><th>Lluvia esperada</th>${campo.lluvia.map((mm) => `<td>${mm ? `${num(mm)} mm` : ''}</td>`).join('')}</tr>` : ''}</tbody></table></div>
    <div class="agenda"><ol>${agenda(0, 7) || '<li>No hay riegos en los próximos 7 días.</li>'}</ol>
      ${agenda(7, DIAS_PLAN) ? `<details class="fino" data-tema="semana2"${abiertos.has('semana2') ? ' open' : ''}><summary>Ver la semana siguiente</summary><ol>${agenda(7, DIAS_PLAN)}</ol></details>` : ''}</div>
    ${bajos.length ? '<p class="nota leyenda-bajo"><i></i>Día con menos agua que el mínimo</p>' : ''}
    ${sin.length ? `<p class="nota">Fuera del calendario por falta de señal: ${sin.map((c) => esc(c.nombre)).join(', ')}.</p>` : ''}
    <div class="temas pares">
    ${tema('turnos', 'Turnos', `${num(t.horasDia, t.horasDia % 1 ? 1 : 0)} ${t.horasDia === 1 ? 'hora' : 'horas'} al día desde las ${hora(t.inicio)}, ${t.simultaneos === 1 ? 'un cuartel' : `${t.simultaneos} cuarteles`} a la vez`, `
      <form data-form="turnos" class="linea">
        <label>Horas de riego al día<input name="horasDia" type="number" inputmode="decimal" min="1" max="24" step="0.5" value="${t.horasDia}" required></label>
        <label>Cuarteles a la vez<input name="simultaneos" type="number" inputmode="numeric" min="1" max="20" step="1" value="${t.simultaneos}" required></label>
        <label>Hora de inicio<input name="inicio" type="time" value="${hora(t.inicio)}" required></label><button>Guardar turnos</button></form>
      <p class="nota">El calendario atiende primero a los cuarteles más urgentes.</p>`)}
    ${tema('lluvia', 'Lluvia', porConfirmar ? `${porConfirmar} por confirmar` : campo.lugar ? 'Se toma del clima. Anote aquí si midió otra' : 'Anotar lluvia caída o esperada', `
      <form data-form="lluvia" class="linea">
        <label>Fecha<input name="dia" type="date" min="${datos.claveDia(dentroDe(-29))}" max="${datos.claveDia(dentroDe(DIAS_PLAN - 1))}" value="${hoy}" required></label>
        <label>Cantidad (mm)<input name="mm" type="number" inputmode="decimal" min="0" max="200" step="0.5" required></label><button>Anotar lluvia</button></form>
      <p class="nota">${campo.lugar ? 'La lluvia de la zona ya se considera sola. Lo que anote aquí la reemplaza ese día; ponga 0 si no llovió.' : 'Una fecha futura cuenta como lluvia esperada.'} Se aprovecha el ${num(LLUVIA_EFECTIVA * 100)} %, y solo donde moja el equipo.</p>
      ${campo.lluvias.length ? `<ul class="simple">${campo.lluvias.map((l) => { const vencida = l.tipo === 'esperada' && l.dia <= hoy; return `<li><span>${mayus(fechaDia(l.dia, { weekday: 'short', day: 'numeric', month: 'short' }))}, ${num(l.mm, 1)} mm<small>${l.tipo === 'caida' ? 'Caída' : l.dia < hoy ? 'Esperada, ¿cayó?' : 'Esperada'}</small></span><span>${vencida ? `<button type="button" class="enlace" data-confirmar="${esc(l.id)}">Sí cayó</button>` : ''}<button type="button" class="enlace" data-lluvia="${esc(l.id)}">Eliminar</button></span></li>`; }).join('')}</ul>` : ''}`)}
    </div>`;
}

/* ---------- Resumen: agua usada y aciertos ---------- */
let mes = '';
function verResumen() {
  if (!campo.cuarteles.length) { vista.innerHTML = `<h1>Resumen</h1><div class="separa">${SIN_CUARTELES}</div>`; return; }
  const de = (t) => datos.claveDia(t).slice(0, 7), actual = de(campo.ahora), nombre = (m) => fecha(`${m}-15T12:00:00`, { month: 'long' });
  const meses = [...new Set([actual, ...campo.cuarteles.flatMap((c) => c.riegos.map((r) => de(r.inicio)))])].sort().slice(-6);
  if (!meses.includes(mes)) mes = actual;
  const usos = campo.cuarteles.map((c) => ({ c, ...usada(c, c.riegos.filter((r) => de(r.inicio) === mes)) })).sort((a, b) => b.m3 - a.m3), mayor = Math.max(1, ...usos.map((u) => u.m3));
  const primero = Math.min(...campo.cuarteles.map((c) => c.lecturas[0].t)), parcial = de(primero) === mes && new Date(primero).getDate() > 1;
  const con = campo.cuarteles.filter((c) => c.calicatas.length);
  vista.innerHTML = `<h1>Resumen</h1><div class="temas pares"><section><h2>Agua usada</h2>
      <div class="rangos" role="group" aria-label="Mes">${meses.map((m) => boton('mes', m, mayus(nombre(m)), m === mes)).join('')}</div>
      <p class="total">${num(usos.reduce((a, u) => a + u.m3, 0))} m³</p>
      <p class="bajada">En ${nombre(mes)}${mes === actual ? ', hasta hoy' : ''}${parcial ? `. Hay registros desde el ${fecha(primero, { day: 'numeric', month: 'long' })}` : ''}.</p>
      <ul class="usos">${usos.map(({ c, veces, horas: h, mm, m3 }) => `<li><a href="#/cuartel/${c.id}">${esc(c.nombre)}</a><span class="tubo" style="width:${m3 / mayor * 100}%" aria-hidden="true"></span><strong>${num(m3)} m³</strong><small>${veces ? `${veces} ${veces === 1 ? 'riego' : 'riegos'}, ${horas(h)}, ${num(mm)} mm` : 'Sin riegos anotados'}</small></li>`).join('')}</ul>
      <p class="nota">Se calcula con las horas de cada riego y la precipitación del equipo; no viene de un medidor. Para comparar cuarteles de distinto tamaño, mire los milímetros.</p></section>
    <section><h2>¿Qué tan bien le acertamos?</h2>
      <p>Cada calicata muestra si la app decía la verdad. ${con.length ? 'Mientras más anote, más se puede confiar.' : 'Todavía no hay ninguna anotada.'}</p>
      ${con.length ? `<ul class="simple">${con.map((c) => `<li><span><a href="#/cuartel/${c.id}">${esc(c.nombre)}</a><small>${resumenAcierto(c)}</small></span></li>`).join('')}</ul>` : `<p>Elija un cuartel, haga un hoyo y anote cómo está la tierra. Aquí verá la diferencia con lo que decía la app.</p><a class="boton sec" href="#/cuartel/${campo.cuarteles.find((c) => c.rec.estado !== 'sin')?.id ?? campo.cuarteles[0].id}">Anotar una calicata</a>`}
      ${con.some((c) => c.ejemplo) ? '<p class="nota">En los cuarteles de ejemplo el sensor es simulado: su acierto no dice nada de un campo real.</p>' : ''}</section></div>`;
}

/* ---------- Sensores y ajustes ---------- */
function verSensores() {
  if (!campo.cuarteles.length) { vista.innerHTML = `<h1>Sensores</h1><div class="separa">${SIN_CUARTELES}</div>`; return; }
  const con = campo.cuarteles.filter((c) => c.nodo), sin = campo.cuarteles.filter((c) => !c.nodo);
  const problema = (c) => c.rec.estado === 'sin' ? 2 : c.nodo.bateria < 40 ? 1 : 0;
  const orden = [...con].sort((a, b) => problema(b) - problema(a)), mal = orden.filter(problema).length;
  const barras = (s) => { const n = s > -90 ? 4 : s > -100 ? 3 : s > -115 ? 2 : 1; return `<svg class="barras" viewBox="0 0 20 16" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<rect x="${i * 5}" y="${11 - i * 3.4}" width="3.4" height="${5 + i * 3.4}" rx="1"${i < n ? '' : ' opacity=".25"'}/>`).join('')}</svg>`; };
  const pila = (b) => `<svg class="barras" viewBox="0 0 26 16" aria-hidden="true"><rect x="1" y="2" width="21" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="23" y="6" width="2.4" height="4" rx="1"/><rect x="3.4" y="4.4" width="${16.2 * b / 100}" height="7.2" rx="1.4"/></svg>`;
  vista.innerHTML = `<h1>${!con.length ? 'Sin sensores por ahora' : mal ? (mal === 1 ? 'Un sensor necesita revisión' : `${mal} sensores necesitan revisión`) : 'Todos los sensores funcionan'}</h1>
    <p class="bajada">${con.length ? 'Cada sensor mide a 30, 60 y 90 cm.' : 'La app funciona igual: estima el agua con el clima, sus riegos y sus calicatas.'}</p>
    ${con.length ? `<div class="titulos solo-pc" aria-hidden="true"><span></span><span>Cuartel</span><span>Estado</span><span>Batería</span><span>Señal</span></div><ul class="lista nodos">${orden.map((c) => { const p = problema(c), b = c.nodo.bateria, s = c.nodo.senal; return `<li><a href="#/cuartel/${c.id}">${icono(p === 2 ? 'sin' : p ? 'pronto' : 'bien')}
      <span class="quien"><b>${esc(c.nombre)}</b><small>${c.nodo.id}</small></span>
      <span class="que">${p === 2 ? `Sin señal desde ${edad(c.rec.edadHoras)}${b < 20 ? '. Cambiar la batería' : ''}` : p ? 'Cargar o cambiar la batería' : 'Funciona bien'}</span>
      <span class="aparato"><span>${pila(b)}<span class="oculto">Batería </span>${b} %</span><span title="${s} dBm">${barras(s)}${s > -100 ? 'Buena' : s > -115 ? 'Regular' : 'Débil'}<span class="oculto"> señal</span></span></span></a></li>`; }).join('')}</ul>` : ''}
    ${sin.length ? `${con.length ? '<div class="cab"><h2>Cuarteles sin sensor</h2></div>' : ''}<ul class="lista nodos">${sin.map((c) => { const q = respaldo(c); return `<li><a href="#/cuartel/${c.id}">${icono(q.dudoso ? 'pronto' : 'bien')}
      <span class="quien"><b>${esc(c.nombre)}</b><small>Estimado</small></span><span class="que">${q.dudoso ? 'Conviene una calicata' : 'Estimación al día'}</span><span class="cuanto">${q.texto}</span></a></li>`; }).join('')}</ul>` : ''}`;
}

function verAjustes() {
  vista.innerHTML = `<h1>Ajustes</h1><div class="ajustes">
    <div class="separa">${ubicacion()}</div>
    ${campo.lugar ? '' : `<section class="angosta"><h2>Consumo por el clima</h2>
      <form data-form="eto" class="linea"><label>Evapotranspiración, ETo (mm al día)<input name="eto" type="number" inputmode="decimal" min="0.5" max="15" step="0.1" value="${campo.etoManual}" required></label><button>Guardar</button></form>
      <p class="nota">Se usa mientras no indique la ubicación. Sube con el calor, el sol y el viento.</p></section>`}
    ${campo.cuarteles.some((c) => c.ejemplo) ? '<section class="angosta"><h2>Usar mi propio campo</h2><p>Quite los cuarteles de ejemplo para cargar los suyos. Los que ya agregó se conservan.</p><button type="button" class="sec" data-ejemplos>Quitar cuarteles de ejemplo</button></section>' : ''}
    <section class="angosta"><h2>Empezar de nuevo</h2><p>Vuelve al campo de ejemplo y borra todo lo guardado en este dispositivo, incluidos sus cuarteles.</p>
      <button type="button" class="sec peligro" data-reiniciar>Reiniciar demostración</button></section></div>`;
}
function verNada() { vista.innerHTML = '<h1>No encontramos esta página</h1><p><a href="#/">Ver los cuarteles</a></p>'; }

/* ---------- Clima ---------- */
let climaCaido = false;
function pie() {
  const hayEjemplos = campo.cuarteles.some((c) => c.ejemplo), mm = campo.pronostico[0], visto = (campo.ahora - campo.climaVisto) / HORA;
  document.getElementById('demo').textContent = hayEjemplos ? 'Demo con datos simulados' : 'Prototipo';
  document.getElementById('advertencia').textContent = hayEjemplos ? 'Es un prototipo con datos simulados. No lo use para decidir riegos reales.' : 'Es un prototipo y sus valores son estimaciones. Confirme en terreno antes de regar.';
  document.getElementById('clima').innerHTML = !campo.lugar ? '' : !campo.climaVisto ? (climaCaido ? 'No se pudo traer el clima. Se reintentará al volver la conexión.' : 'Trayendo el clima…')
    : `Clima de ${esc(campo.lugar.nombre)}, ${edad(visto)}: hoy se evaporan ${num(mm.eto, 1)} mm${mm.lluvia ? ` y se esperan ${num(mm.lluvia, 1)} mm de lluvia` : ''}. Datos de <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> (<a href="https://creativecommons.org/licenses/by/4.0/deed.es" target="_blank" rel="noopener">CC BY 4.0</a>), sumados por día.${climaCaido ? ' No se pudo actualizar.' : ''}`;
}
/** Trae el clima en segundo plano. No redibuja si alguien está escribiendo. */
async function refrescarClima() {
  let hay = false;
  try { hay = await datos.actualizarClima(); if (hay) climaCaido = false; } catch (err) { climaCaido = true; console.warn('Sin clima:', err.message); }
  if (hay && !['nuevo', 'editar'].includes(ruta()[0]) && !vista.querySelector('input:focus, select:focus')) await mostrar();
  else { if (hay) await cargar(); pie(); }
}

/* ---------- Navegación y acciones ---------- */
const ruta = () => location.hash.replace(/^#\/?/, '').split('/');
async function mostrar() {
  await cargar();
  const [p, id] = ruta();
  ({ '': verCuarteles, cuartel: () => verCuartel(id), editar: () => verEditar(id), nuevo: verNuevo, calendario: verCalendario, resumen: verResumen, sensores: verSensores, ajustes: verAjustes }[p] ?? verNada)();
  document.querySelectorAll('.barra nav a').forEach((a) => {
    const q = a.hash.slice(2);
    if (q === (['cuartel', 'nuevo', 'editar'].includes(p) ? '' : p)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  pie();
  document.title = `${vista.querySelector('h1').textContent} | Telemetría de riego`;
}
let reloj;
function avisar(texto, deshacer) {
  const m = document.getElementById('mensaje');
  m.textContent = texto;
  if (deshacer) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Deshacer'; b.onclick = deshacer; m.append(b); }
  clearTimeout(reloj); reloj = setTimeout(() => { m.textContent = ''; }, deshacer ? 9000 : 5000);
}
async function regado(id, h, dia) {
  const r = await datos.registrarRiego(id, h, dia);
  await mostrar();
  const c = campo.cuarteles.find((x) => x.id === id), fin = c.riegos.find((x) => x.id === r.id).inicio + h * HORA;
  const incluido = !c.estimado || !dia || dia === datos.claveDia(campo.ahora) ? '' : fin <= (c.calicatas[0]?.t ?? 0) ? ' La calicata posterior ya lo incluye.' : fin <= c.desde ? ' Es anterior al inicio de la estimación.' : '';
  avisar(r.ok ? `Riego de ${horas(h)} anotado.${incluido}` : NO_GUARDA, async () => terminar(await datos.eliminarRiego(r.id), 'Riego eliminado.'));
}
const NO_GUARDA = 'Aplicado, pero este navegador no permite guardarlo. Se perderá al cerrar.';
async function terminar(ok, texto) { await mostrar(); avisar(ok ? texto : NO_GUARDA); }
// Cambia de pantalla sin sumar un paso al historial, para que "atrás" no vuelva al formulario enviado.
async function ir(hash) { history.replaceState(null, '', hash); await mostrar(); scrollTo(0, 0); vista.focus({ preventScroll: true }); }

window.addEventListener('hashchange', async () => { await mostrar(); scrollTo(0, 0); vista.focus({ preventScroll: true }); });
vista.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, v = Object.fromEntries(new FormData(f)), id = ruta()[1];
  if (f.dataset.form === 'riego') await regado(id, +v.horas, v.dia);
  if (f.dataset.form === 'calicata') {
    const c = campo.cuarteles.find((x) => x.id === id);
    const medidas = c.profundidades.map((prof) => ({ prof, medida: v[`m${prof}`] ? +v[`m${prof}`] : v[`t${prof}`] ? humedadAlTacto(c, TACTO[v[`t${prof}`]][1]) : null })).filter((m) => m.medida !== null);
    f.querySelector('.error').textContent = medidas.length ? '' : 'Indique cómo está la tierra en al menos una profundidad.';
    if (!medidas.length) return;
    await terminar(await datos.registrarCalicata(id, medidas), c.estimado ? 'Calicata guardada. La estimación se corrigió.' : 'Calicata guardada. El sensor quedó corregido.');
  }
  if (f.dataset.form === 'lugar') {
    const caja = vista.querySelector('.lugares');
    caja.innerHTML = '<p>Buscando…</p>';
    try {
      const lugares = await buscarLugar(v.texto.trim());
      caja.innerHTML = lugares.length ? '<p>Elija el suyo:</p>' : '<p>No encontramos ese lugar. Pruebe con la ciudad más cercana.</p>';
      for (const l of lugares) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'sec'; b.textContent = [l.nombre, l.detalle].filter(Boolean).join(', '); b.onclick = () => elegirLugar(l);
        caja.append(b);
      }
    } catch { caja.innerHTML = '<p class="error">No se pudo buscar. Revise la conexión e intente de nuevo.</p>'; }
  }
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
    if (id) {
      const ok = await datos.guardarParametros(id, v);
      if (ruta()[0] === 'editar') await ir(`#/cuartel/${id}`);
      return terminar(ok, 'Cambios guardados.');
    }
    const nuevo = await datos.crearCuartel(v);
    refrescarClima();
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
  if (b.dataset.orden) {
    tabla.baja = tabla.orden === b.dataset.orden && !tabla.baja; tabla.orden = b.dataset.orden;
    vista.querySelector('.cuarteles thead tr').innerHTML = cabecera(); vista.querySelector('.cuarteles tbody').innerHTML = filas();
    vista.querySelector(`[data-orden=${tabla.orden}]`).focus();
  }
  if (b.dataset.mes) { mes = b.dataset.mes; verResumen(); vista.querySelector(`[data-mes="${mes}"]`).focus(); }
  if ('ver' in b.dataset) verSecarse(c);
  if (b.dataset.regado) await regado(b.dataset.regado, campo.cuarteles.find((x) => x.id === b.dataset.regado).plan.dias[0].horas);
  if (b.dataset.abrir) {
    const d = vista.querySelector(`[data-tema=${b.dataset.abrir}]`);
    d.open = true; d.scrollIntoView({ block: 'center' }); d.querySelector('input, select').focus({ preventScroll: true });
  }
  if ('csv' in b.dataset) descargar(c);
  if ('cambiar' in b.dataset) { b.closest('[data-lugar]').outerHTML = ubicacion(true); vista.querySelector('[data-lugar] input').focus(); }
  if ('gps' in b.dataset) {
    if (!navigator.geolocation) return avisar('Este dispositivo no entrega su ubicación. Busque por nombre.');
    b.disabled = true;
    navigator.geolocation.getCurrentPosition(({ coords }) => elegirLugar({ nombre: 'su campo', detalle: 'ubicación del dispositivo', ...cercano(coords.latitude, coords.longitude) }),
      () => { b.disabled = false; avisar('No se pudo obtener la ubicación. Busque por nombre.'); }, { timeout: 15000, maximumAge: 6e5 });
  }
  if (b.dataset.quitar) await terminar(await datos.eliminarRiego(b.dataset.quitar), 'Riego eliminado.');
  if (b.dataset.lluvia) await terminar(await datos.eliminarLluvia(b.dataset.lluvia), 'Lluvia eliminada.');
  if (b.dataset.confirmar) await terminar(await datos.confirmarLluvia(b.dataset.confirmar), 'Lluvia confirmada.');
  const aBorrar = b.dataset.borrar && campo.cuarteles.find((x) => x.id === b.dataset.borrar);
  if (aBorrar && confirm(`¿Borrar ${aBorrar.nombre} con sus riegos y calicatas? No se puede deshacer.`)) {
    const ok = await datos.borrarCuartel(aBorrar.id);
    await ir('#/'); avisar(ok ? 'Cuartel borrado.' : NO_GUARDA);
  }
  if ('ejemplos' in b.dataset && confirm('¿Quitar los cuarteles de ejemplo, con sus riegos y calicatas? Los suyos se conservan.')) await terminar(await datos.quitarEjemplos(), 'Cuarteles de ejemplo quitados.');
  if ('reiniciar' in b.dataset && confirm('¿Borrar todo lo guardado en este dispositivo, incluidos sus cuarteles, y volver al campo de ejemplo?')) await terminar(await datos.reiniciar(), 'Demostración reiniciada.');
});
vista.addEventListener('input', (e) => {
  if ('dias' in e.target.dataset) { clearInterval(pase); return verDia(campo.cuarteles.find((x) => x.id === ruta()[1]), +e.target.value); }
  if ('buscar' in e.target.dataset) tabla.texto = e.target.value; else if ('estado' in e.target.dataset) tabla.estado = e.target.value; else return;
  vista.querySelector('.cuarteles tbody').innerHTML = filas();
});
// "toggle" e "invalid" no burbujean: se escuchan en la fase de captura.
vista.addEventListener('toggle', (e) => {
  const k = e.target.dataset.tema; if (!k) return;
  if (e.target.open) abiertos.add(k); else abiertos.delete(k);
  if (k === 'historial' && e.target.open) dibujar(campo.cuarteles.find((x) => x.id === ruta()[1]));
}, true);
vista.addEventListener('invalid', (e) => { const d = e.target.closest('details:not([open])'); if (d) d.open = true; }, true);
PC.addEventListener('change', () => { if (!ruta()[0]) mostrar(); }); // otra cantidad de estacas por fila
let ancho = innerWidth, espera;
addEventListener('resize', () => {
  if (innerWidth === ancho) return; ancho = innerWidth;
  clearTimeout(espera); espera = setTimeout(() => { const c = ruta()[0] === 'cuartel' && campo.cuarteles.find((x) => x.id === ruta()[1]); if (c) dibujar(c); }, 150);
});
// Nueva lectura cada hora, sin interrumpir a quien esté escribiendo.
setInterval(() => { if (Math.floor(Date.now() / HORA) !== Math.floor(campo.ahora / HORA) && !vista.querySelector('input:focus, select:focus')) mostrar().then(refrescarClima); }, 60000);
const red = () => { document.getElementById('red').hidden = navigator.onLine; };
addEventListener('online', () => { red(); datos.reintentarClima(); refrescarClima(); }); addEventListener('offline', red); red();

mostrar().then(refrescarClima);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Sin modo offline:', err));
