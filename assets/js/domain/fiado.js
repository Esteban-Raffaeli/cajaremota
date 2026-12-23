export const MVLBL = {
  venta: 'Compra fiada',
  saldo: 'Deuda anotada',
  pago: 'Pago',
};

export function signo(m) {
  return m.anul ? 0 : m.tipo === 'pago' ? -m.monto : m.monto;
}

export function saldoCliente(movs, cliId) {
  return Math.round((movs || []).reduce((a, m) => (m.cli === cliId ? a + signo(m) : a), 0));
}

export function mapaSaldos(movs) {
  const map = {};
  (movs || []).forEach(m => {
    map[m.cli] = (map[m.cli] || 0) + signo(m);
  });
  return map;
}

export function listarDeudores(clientes, movs) {
  const S = mapaSaldos(movs);
  return (clientes || [])
    .filter(c => !c.baja && S[c.id] > 0)
    .map(c => ({ ...c, debe: S[c.id] }))
    .sort((a, b) => b.debe - a.debe);
}
