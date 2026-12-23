import { DAY, sod } from '../core/formato.js';
import { METHODS } from './medios-pago.js';
import { costoItem } from './productos.js';

export function calcularResumenPeriodo(sales, from, to, sucFilter = 0) {
  const L = sales.filter(s => s.ts >= from && s.ts < to && (!sucFilter || s.suc === sucFilter));
  let v = 0;
  let c = 0;
  L.forEach(s => s.items.forEach(i => {
    v += i.price * i.qty;
    c += costoItem(i) * i.qty;
  }));
  return {
    L,
    v,
    c,
    g: v - c,
    n: L.length,
    cob: L.reduce((a, s) => a + s.total, 0),
  };
}

export function calcularSerieTemporal(sales, per, from, sucFilter = 0) {
  if (per === 1) {
    const H = Array.from({ length: 24 }, () => ({ v: 0, c: 0, g: 0 }));
    const L = sales.filter(s => s.ts >= from && (!sucFilter || s.suc === sucFilter));
    L.forEach(s => {
      const h = new Date(s.ts).getHours();
      s.items.forEach(i => {
        const vv = i.price * i.qty;
        const cc = costoItem(i) * i.qty;
        H[h].v += vv;
        H[h].c += cc;
        H[h].g += vv - cc;
      });
    });
    return H.slice(7, 24).map((x, idx) => ({ hora: idx + 7, ...x }));
  }

  return Array.from({ length: per }, (_, i) => {
    const d = from + i * DAY;
    return { d, ...calcularResumenPeriodo(sales, d, d + DAY, sucFilter) };
  });
}

export function agruparMediosPago(sales) {
  const byM = {};
  METHODS.forEach(m => {
    byM[m[0]] = 0;
  });
  sales.forEach(s => {
    byM[s.method] = (byM[s.method] || 0) + s.total;
  });
  return byM;
}

export function calcularRangoPeriodo(per, now = Date.now()) {
  const t0 = sod(now);
  const from = t0 - (per - 1) * DAY;
  return {
    now,
    t0,
    from,
    prevFrom: from - per * DAY,
    prevTo: now + 1 - per * DAY,
  };
}
