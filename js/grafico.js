// Gráfico de líneas en SVG con cursor, teclado y tooltip.
const NS = 'http://www.w3.org/2000/svg';
const DIA = 864e5;
const fecha = (t, o) => new Date(t).toLocaleString('es-CL', o);

/**
 * series: [{ nombre, color, valores }] · tiempos: ms · referencias: [{ nombre, valor }]
 * marcas: [{ t, texto, lluvia }] riegos y lluvias, bajo el eje
 */
export function graficar(caja, { titulo, tiempos, series, min, max, referencias = [], marcas = [], decimales = 0 }) {
  const W = Math.max(280, caja.clientWidth), H = 230, iz = 44, de = 10, ar = 12, ab = 44;
  const t0 = tiempos[0], t1 = tiempos.at(-1);
  const x = (t) => iz + (t - t0) / (t1 - t0) * (W - iz - de);
  const y = (v) => ar + (max - v) / (max - min) * (H - ar - ab);
  const num = (v) => v.toFixed(decimales).replace('.', ',') + ' %';
  let s = '';
  const paso = (max - min) / 4;
  for (let i = 0; i <= 4; i++) {
    const v = min + paso * i;
    s += `<line class="${i ? 'rejilla' : 'eje'}" x1="${iz}" x2="${W - de}" y1="${y(v)}" y2="${y(v)}"/><text x="${iz - 8}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)} %</text>`;
  }
  const dias = (t1 - t0) / DIA, salto = Math.ceil(dias / ((W - iz) / 62));
  const d = new Date(t0); d.setHours(24, 0, 0, 0);
  for (; d.getTime() <= t1; d.setDate(d.getDate() + salto)) {
    const px = x(d.getTime());
    if (px > iz + 14 && px < W - 24) s += `<text x="${px}" y="${H - 8}" text-anchor="middle">${fecha(d, { day: 'numeric', month: 'short' })}</text>`;
  }
  for (const m of marcas) if (m.t >= t0 && m.t <= t1)
    s += `<path class="gota${m.lluvia ? ' lluvia' : ''}" d="M${x(m.t)} ${H - ab + 5}c3 4 4.5 6 4.5 8a4.5 4.5 0 0 1-9 0c0-2 1.5-4 4.5-8z"><title>${m.texto}</title></path>`;
  for (const r of referencias)
    s += `<line class="ref" x1="${iz}" x2="${W - de}" y1="${y(r.valor)}" y2="${y(r.valor)}"/>`;
  for (const q of series) {
    const p = q.valores.map((v, i) => `${i ? 'L' : 'M'}${x(tiempos[i]).toFixed(1)} ${y(Math.min(max, Math.max(min, v))).toFixed(1)}`).join('');
    if (series.length === 1) s += `<path d="${p}L${x(t1)} ${y(min)}L${iz} ${y(min)}Z" fill="${q.color}" opacity=".1"/>`;
    s += `<path d="${p}" fill="none" stroke="${q.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  for (const r of referencias)
    s += `<text class="refnom" x="${iz + 6}" y="${y(r.valor) + 15}">${r.nombre} ${num(r.valor)}</text>`;
  s += `<g class="cursor" visibility="hidden"><line y1="${ar}" y2="${H - ab}"/>${series.map((q) => `<circle r="4.5" fill="${q.color}"/>`).join('')}</g>`;

  const leyenda = series.length > 1 ? `<ul class="leyenda">${series.map((q) => `<li><i style="background:${q.color}"></i>${q.nombre}</li>`).join('')}</ul>` : '';
  caja.innerHTML = `${leyenda}<div class="lienzo"><svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="${titulo}. Use las flechas izquierda y derecha para recorrer las lecturas.">${s}</svg><div class="globo" hidden></div></div>`;
  const svg = caja.querySelector('svg'), cur = caja.querySelector('.cursor'), globo = caja.querySelector('.globo');
  let i = tiempos.length - 1;
  const mostrar = (k) => {
    i = Math.max(0, Math.min(tiempos.length - 1, k));
    const px = x(tiempos[i]);
    cur.setAttribute('visibility', 'visible');
    cur.firstChild.setAttribute('x1', px); cur.firstChild.setAttribute('x2', px);
    cur.querySelectorAll('circle').forEach((c, j) => { c.setAttribute('cx', px); c.setAttribute('cy', y(Math.min(max, Math.max(min, series[j].valores[i])))); });
    globo.innerHTML = `<b>${fecha(tiempos[i], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}</b>`
      + series.map((q) => `<span><i style="background:${q.color}"></i>${q.nombre}<strong>${num(q.valores[i])}</strong></span>`).join('')
      + referencias.map((r) => `<span><i class="raya"></i>${r.nombre}<strong>${num(r.valor)}</strong></span>`).join('');
    globo.hidden = false;
    const g = globo.offsetWidth;
    globo.style.left = `${px + 12 + g > W ? Math.max(0, px - g - 12) : px + 12}px`;
  };
  const ocultar = () => { cur.setAttribute('visibility', 'hidden'); globo.hidden = true; };
  const mover = (e) => mostrar(Math.round((e.clientX - svg.getBoundingClientRect().left - iz) / (W - iz - de) * (tiempos.length - 1)));
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
  svg.addEventListener('blur', ocultar);
  svg.addEventListener('keydown', (e) => {
    const k = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tiempos.length - 1 }[e.key];
    if (k !== undefined) { e.preventDefault(); mostrar(k); }
  });
}
