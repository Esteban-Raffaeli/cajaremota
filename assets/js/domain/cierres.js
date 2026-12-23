import { METHODS } from './medios-pago.js';

export function mkCierre(L, suc, from, to, contado, user, id, diff, movs) {
  const by = {};
  METHODS.forEach(m => {
    by[m[0]] = 0;
  });
  L.forEach(s => {
    by[s.method] = (by[s.method] || 0) + s.total;
  });

  let fcob = 0;
  let fcash = 0;
  (movs || []).forEach(m => {
    if (m.tipo === 'pago' && !m.anul && m.suc === suc && m.ts > from && m.ts <= to) {
      fcob += m.monto;
      if (m.method === 'cash') fcash += m.monto;
    }
  });

  const esperado = by.cash + fcash;
  return {
    id,
    suc,
    ts: to,
    from,
    n: L.length,
    total: L.reduce((a, s) => a + s.total, 0),
    by,
    fcob,
    fcash,
    esperado,
    contado: contado ?? esperado + (diff || 0),
    user,
  };
}
