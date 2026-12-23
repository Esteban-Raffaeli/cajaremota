export const METHODS = [
  ['cash', 'Efectivo', '💵'],
  ['debit', 'Débito', '💳'],
  ['credit', 'Crédito', '💳'],
  ['qr', 'QR', '📱'],
  ['transfer', 'Transferencia', '🏦'],
  ['fiado', 'Fiado', '📒'],
];

export const MLBL = Object.fromEntries(METHODS.map(m => [m[0], m[1]]));

export const KEYDEF = [
  ['scan', 'Ir a la caja y al buscador', 'F2'],
  ['cobrar', 'Abrir el cobro', 'F4'],
  ['m_cash', 'Cobro: Efectivo', 'F5'],
  ['m_debit', 'Cobro: Débito', 'F6'],
  ['m_credit', 'Cobro: Crédito', 'F7'],
  ['m_qr', 'Cobro: QR', 'F8'],
  ['m_transfer', 'Cobro: Transferencia', 'F9'],
  ['m_fiado', 'Cobro: Fiado', 'Ctrl+D'],
  ['confirm', 'Confirmar la venta', 'F10'],
  ['reprint', 'Reimprimir el último ticket', 'F3'],
  ['vaciar', 'Vaciar el carrito', 'Ctrl+Delete'],
  ['v_prod', 'Ir a Productos', 'Ctrl+P'],
  ['v_fact', 'Ir a Facturas', 'Ctrl+F'],
  ['v_cierre', 'Ir a Cierre de caja', 'Ctrl+K'],
  ['v_fiado', 'Ir a Fiado', 'Ctrl+I'],
];

export function CFGDEF() {
  return {
    rec: { debit: 0, qr: 6, transfer: 0 },
    cuotas: [{ n: 1, r: 10 }, { n: 3, r: 20 }, { n: 6, r: 35 }, { n: 12, r: 60 }],
    round: 100,
    autoScan: true,
    ticket: true,
    theme: 'tomate',
    plan: 'imp',
    keys: Object.fromEntries(KEYDEF.map(k => [k[0], k[2]])),
  };
}

export function cobro(sub, m, n, cfg) {
  const pct = m === 'credit'
    ? ((cfg.cuotas.find(c => c.n === n) || { r: 0 }).r)
    : (m === 'cash' ? 0 : (cfg.rec[m] || 0));
  let tot = sub * (1 + pct / 100);
  if (pct && cfg.round) {
    tot = Math.ceil(tot / cfg.round) * cfg.round;
  }
  tot = Math.round(tot);
  return {
    sub,
    pct,
    rec: tot - sub,
    total: tot,
    n: m === 'credit' ? n : 0,
    cuota: m === 'credit' && n ? tot / n : 0,
  };
}

export function mediosHabilitados(cfg) {
  return METHODS.filter(m => m[0] !== 'fiado' || cfg.fiado !== 'no');
}
