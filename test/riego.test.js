import test from 'node:test';
import assert from 'node:assert/strict';
import { espesores, balance, aplicar, recomendar, proyectar } from '../js/riego.js';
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
test('la proyección riega el mismo día que anuncia la recomendación', () => {
  for (const h of [15, 23, 25, 28, 30]) {
    const r = recomendar(c, { t: 0, humedad: [h, h, h] }, 5, 0);
    assert.equal(proyectar(c, r, 14).findIndex(Boolean), Math.floor(r.dias + 1e-9), `humedad ${h}`);
  }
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
