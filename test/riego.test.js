import test from 'node:test';
import assert from 'node:assert/strict';
import { espesores, balance, aplicar, recomendar, planificar, aporteLluvia, usada } from '../js/riego.js';
import { secar, acierto } from '../js/estimacion.js';
import { CUARTELES, simular, DIA } from '../js/simulador.js';

const c = { profundidades: [30, 60, 90], raiz: 100, cc: 30, pmp: 10, mojado: 50, agotamiento: 40, kc: 1, eficiencia: 90, precipitacion: 2, ha: 1 };
const cerca = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

test('los espesores cubren exactamente la zona de raíces', () => {
  assert.deepEqual(espesores([30, 60, 90], 100), [45, 30, 25]);
  assert.deepEqual(espesores([30, 60, 90], 40), [40, 0, 0]);
});
test('balance en capacidad de campo, a media agua y en marchitez', () => {
  cerca(balance(c, [30, 30, 30]).capacidad, 100); // 20 % x 1000 mm x 50 %
  cerca(balance(c, [30, 30, 30]).fraccion, 1);
  cerca(balance(c, [20, 20, 20]).fraccion, .5);
  cerca(balance(c, [5, 5, 5]).fraccion, 0);
});
test('una capa saturada no esconde otra seca', () => cerca(balance(c, [40, 20, 30]).deficit, 15));
test('conversión de lámina a horas y m3', () => {
  const r = aplicar(c, 18);
  cerca(r.bruta, 20); cerca(r.horas, 10); cerca(r.m3, 200);
});
test('estados', () => {
  const e = (h, t = 0) => recomendar(c, { t, humedad: [h, h, h] }, 5, 36e5).estado;
  assert.equal(e(20), 'regar'); assert.equal(e(24), 'pronto'); assert.equal(e(29), 'bien'); assert.equal(e(33), 'exceso');
  assert.equal(e(29, -10 * 36e5), 'sin');
  assert.equal(recomendar(c, undefined, 5, 0).estado, 'sin');
});
const libre = { horasDia: 24, simultaneos: 9, inicio: 6 };
const item = (h, q = c) => ({ c: q, rec: recomendar(q, { t: 0, humedad: [h, h, h] }, 5, 0) });
test('sin límite de turnos, riega el mismo día que anuncia la recomendación', () => {
  for (const h of [15, 23, 25, 28, 30]) {
    const x = item(h);
    assert.equal(planificar([x], libre, [], 14)[0].dias.findIndex(Boolean), Math.floor(x.rec.dias + 1e-9), `humedad ${h}`);
  }
});
test('nunca supera las horas del día ni los cuarteles simultáneos', () => {
  for (const [horasDia, simultaneos] of [[6, 1], [10, 2], [20, 2], [24, 3]]) {
    const plan = planificar([22, 23, 24, 26, 29].map((h) => item(h)), { horasDia, simultaneos, inicio: 6 }, [], 14);
    for (let d = 0; d < 14; d++) {
      const rs = plan.map((p) => p.dias[d]).filter(Boolean);
      for (const r of rs) {
        assert.ok(r.inicio >= 6 && r.inicio + r.horas <= 6 + horasDia + 1e-6);
        assert.ok(rs.filter((o) => o.inicio <= r.inicio + 1e-9 && o.inicio + o.horas > r.inicio + 1e-6).length <= simultaneos);
      }
    }
  }
});
test('riega primero lo más urgente y avisa cuando los turnos no alcanzan', () => {
  const plan = planificar([item(24), item(20)], { horasDia: 4, simultaneos: 1, inicio: 6 }, [], 14);
  assert.ok(plan[1].dias[0]); assert.equal(plan[0].dias[0], null);
  assert.ok(plan.some((p) => p.bajo.length));
  assert.ok(planificar([item(29)], libre, [], 14)[0].bajo.length === 0);
});
test('adelanta un riego cuando dos cuarteles chocan', () => {
  const chico = { ...c, precipitacion: 3 };
  const plan = planificar([item(24.5, chico), item(24.5, chico)], { horasDia: 20, simultaneos: 1, inicio: 6 }, [], 6);
  assert.ok(plan.every((p) => !p.bajo.length));
});
test('la lluvia esperada atrasa el riego', () => {
  cerca(aporteLluvia(c, 25), 10); // 80 % efectiva sobre 50 % de suelo mojado
  const x = item(24); // 10 mm sobre el mínimo, 2 días
  assert.equal(planificar([x], libre, [], 14)[0].dias.findIndex(Boolean), 2);
  assert.equal(planificar([x], libre, [0, 25], 14)[0].dias.findIndex(Boolean), 4);
});
test('la demo muestra los cinco estados', () => {
  // Varias horas del día, porque el momento de abrirla cambia el consumo.
  for (let h = 0; h < 24; h += 3) {
    const ahora = new Date(2026, 11, 25, h).getTime();
    const estados = CUARTELES.map((q) => recomendar(q, simular(q, { ancla: ahora, ahora }).lecturas.at(-1), 5.5, ahora));
    if (h % 6 === 0) console.log(h, estados.map((r) => `${r.estado} ${r.dias?.toFixed(1)} ${r.riego?.horas.toFixed(1)}h`).join(' | '));
    assert.equal(new Set(estados.map((r) => r.estado)).size, 5, `a las ${h} h`);
  }
});
test('registrar un riego sube la humedad', () => {
  const ahora = Date.now(), q = CUARTELES[0];
  const a = simular(q, { ancla: ahora, ahora }).lecturas.at(-1);
  const b = simular(q, { ancla: ahora, ahora, riegosUsuario: [{ inicio: ahora - DIA / 2, horas: 10 }] }).lecturas.at(-1);
  assert.ok(b.humedad[0] > a.humedad[0] + 2);
});
test('la lluvia caída sube la humedad', () => {
  const ahora = Date.now(), q = CUARTELES[0];
  const a = simular(q, { ancla: ahora, ahora }).lecturas.at(-1);
  const b = simular(q, { ancla: ahora, ahora, lluvias: [{ t: ahora - DIA / 2, mm: 30 }] }).lecturas.at(-1);
  assert.ok(b.humedad[0] > a.humedad[0] + 1);
});
test('un cuartel nuevo se simula con cualquier suelo sin agotarse', () => {
  const ahora = Date.now();
  for (const s of [{ cc: 12, pmp: 5 }, { cc: 27, pmp: 13 }, { cc: 37, pmp: 22 }]) {
    const q = { ...c, ...s, id: 'c7', raiz: 80, sim: { sesgo: [0, 0, 0] } };
    const { lecturas, riegos } = simular(q, { ancla: ahora, ahora });
    assert.ok(riegos.length > 0);
    assert.ok(lecturas.every((l) => balance(q, l.humedad).fraccion > .45));
  }
});

/* Estimación sin sensores */
const { estimar, humedadAlTacto } = await import('../js/estimacion.js');
const { unir, enHora } = await import('../js/clima.js');
const H = 36e5, seco = () => ({ eto: 0, lluvia: 0 }), parejo = () => ({ eto: 5 / 24, lluvia: 0 });
const frac = (l) => balance(c, l.at(-1).humedad).fraccion;
test('estimación: parte llena y baja exactamente lo que consume el cultivo', () => {
  const l = estimar(c, { desde: 0, ahora: 4 * DIA, clima: parejo });
  assert.equal(l.length, 97); cerca(frac(l), .8); // 20 mm de 100
});
test('estimación: bajo el mínimo el consumo se frena y nunca pasa de marchitez', () => {
  const l = estimar(c, { desde: 0, ahora: 60 * DIA, clima: parejo });
  assert.ok(frac(l) > 0 && frac(l) < .2);
  assert.ok(l.at(-1).humedad.every((h) => h >= c.pmp - 1e-9));
});
test('estimación: riego y lluvia suman, sin pasar de la capacidad', () => {
  const base = { desde: 0, ahora: 8 * DIA, clima: parejo }, sin = frac(estimar(c, base));
  cerca(frac(estimar(c, { ...base, riegos: [{ inicio: 7 * DIA, horas: 5.5 }] })), sin + 5.5 * 1.8 / 100);
  const llueve = (t) => ({ eto: 5 / 24, lluvia: t === 7 * DIA ? 10 : 0 });
  cerca(frac(estimar(c, { ...base, clima: llueve })), sin + 4 / 100); // 10 x 80 % x 50 %
  cerca(frac(estimar(c, { ...base, clima: seco, riegos: [{ inicio: DIA, horas: 40 }] })), 1);
});
test('estimación: la calicata manda, y un riego anotado después se suma', () => {
  const t = 5 * DIA + 10, cal = [30, 60, 90].map((prof) => ({ t, prof, medida: humedadAlTacto(c, .38) })), base = { desde: 0, ahora: 5 * DIA + H / 2, clima: parejo, calicatas: cal };
  cerca(frac(estimar(c, base)), .38);
  cerca(frac(estimar(c, { ...base, riegos: [{ inicio: 5 * DIA - 10 * H, horas: 10, anotado: t + 5 }] })), .38 + .18);
  cerca(frac(estimar(c, { ...base, riegos: [{ inicio: 4 * DIA, horas: 10, anotado: t + 5, atrasado: true }] })), .38);
});
test('estimación: con raíces cortas el consumo sale solo de la zona de raíces', () => {
  const corto = { ...c, raiz: 40 }, l = estimar(corto, { desde: 0, ahora: 2 * DIA, clima: parejo });
  cerca(balance(corto, l.at(-1).humedad).deficit, 10);
});
test('clima: la serie nueva reemplaza el pronóstico y conserva lo antiguo', () => {
  const u = unir({ desde: 0, eto: [1, 1, 1], lluvia: [0, 0, 9], visto: 1 }, { desde: 2 * H, eto: [2, 2], lluvia: [3, null], visto: 2 });
  assert.deepEqual(u.eto, [1, 1, 2, 2]); assert.equal(enHora(u, 2 * H).lluvia, 3); assert.equal(enHora(u, 3 * H).lluvia, null); assert.equal(enHora(u, 9 * H).eto, null);
  assert.equal(unir({ desde: 0, eto: [1], lluvia: [0] }, { desde: 3 * H, eto: [2], lluvia: [0] }, 2).desde, 2 * H);
});
test('calendario: usa el consumo de cada día si hay pronóstico', () => {
  const rec = recomendar(c, { t: 0, humedad: [28, 28, 28] }, 5, 0);
  const d = (etcs) => planificar([{ c, rec: { ...rec, etcs } }], libre, [], 14)[0].dias.findIndex(Boolean);
  assert.ok(d(Array(14).fill(10)) < d(Array(14).fill(4)));
});
test('sin regar: baja cada día lo que consume el cultivo y nunca pasa la marchitez', () => {
  const l = secar(c, [30, 30, 30], Array(40).fill({ eto: 5, lluvia: 0 }));
  cerca(l[0].fraccion, 1); cerca(l[4].fraccion, .8); // 4 días x 5 mm de 100 mm
  l.slice(1).forEach((d, i) => assert.ok(d.fraccion <= l[i].fraccion && d.humedad.every((h) => h >= c.pmp - 1e-9)));
  assert.ok(secar(c, [20, 20, 20], [{ eto: 5, lluvia: 30 }])[1].fraccion > .5);
});
test('sin regar: cruza el mínimo el mismo día que anuncia la recomendación', () => {
  for (const h of [23, 25, 28, 30]) {
    const rec = recomendar(c, { t: 0, humedad: [h, h, h] }, 5, 0), cae = secar(c, [h, h, h], Array(14).fill({ eto: 5, lluvia: 0 })).findIndex((d) => d.fraccion < rec.umbral - 1e-9);
    assert.equal(cae, Math.floor(rec.dias + 1e-9) + 1, `humedad ${h}`);
  }
});
test('acierto: error promedio y tendencia en agua útil', () => {
  const a = acierto(c, [{ t: 1, medida: 20, sensor: 24 }, { t: 1, medida: 20, sensor: 22 }, { t: 2, medida: 25, sensor: 23 }]);
  assert.equal(a.veces, 2); cerca(a.error, .4 / 3); cerca(a.sesgo, .2 / 3); assert.equal(acierto(c, []).error, null);
});
test('agua usada: horas a milímetros y m3', () => {
  const u = usada({ ...c, ha: 3 }, [{ horas: 4 }, { horas: 6 }]);
  assert.equal(u.veces, 2); cerca(u.mm, 20); cerca(u.m3, 600);
});
