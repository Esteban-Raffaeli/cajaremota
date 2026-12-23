import { REAL } from '../core/env.js';
import { r3 } from '../core/formato.js';
import { leerJson, leerTexto, guardarJson, guardarTexto, borrarClaves } from '../core/storage.js';
import { CFGDEF } from '../domain/medios-pago.js';
import { formatearStock } from '../domain/productos.js';
import { generarDatosDemoCaja, SEED } from '../domain/seed.js';
import { nicheRegistry } from '../nichos/registro.js';
import { notify } from '../ui/notificaciones.js';

export const CATEM = ['🛒', '🚬', '🍬', '🥤', '🍺', '🍟', '🍗', '🥩', '🧀', '🥛', '🍞', '🍝', '🍎', '🧴', '🧻', '🧼', '🐶', '🎁', '🔋', '📦'];
export const CATDEF = { Bebidas: '🥤', Golosinas: '🍬', Snacks: '🍟', Almacén: '🛒', Cigarrillos: '🚬', Pollería: '🍗' };

export const S = {
  KEY: REAL ? 'cr_local' : 'sv_demo_v2',
  D: null,
  TOKEN: leerTexto('cr_token'),
  VER: +leerTexto('cr_ver', '0') || 0,
  CUENTA: leerJson('cr_cuenta', null),
  DUE: null,
  PLAN: null,
  avisoPago: null,
  listo: !REAL,
  online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  role: null,
  view: 'caja',
  cart: [],
  pay: null,
  capture: null,
  done: null,
  period: 7,
  psuc: 0,
  topBy: 'gan',
  ajTab: 'pagos',
  pcat: 'Todas',
  fsel: new Set(),
  accEstado: {},
  copiasDemo: [],
  verTodasCop: false,
  IMP: null,
  AUM: null,
  draft: null,
  sop: { tipo: 'error', img: null, sending: false },
  ERRLOG: [],
  subT: null,
  subiendo: false,
  otraVez: false,
  // Callbacks registrados por main.js para desacoplar nube/estado de las vistas
  programarSubida: null,
  sincronizar: null,
  onRender: null,
  onGo: null,
  onInitLogin: null,
  onRenderProd: null,
  onRenderFact: null,
  onRenderCierre: null,
  onRenderPanel: null,
  onRenderFiado: null,
  onRenderAjustes: null,
  onRenderSoporte: null,
  onRenderCobro: null,
  onAbrirCobro: null,
  onConfirmar: null,
  onSetM: null,
  onVaciar: null,
  onImprimir: null,
  onFormProd: null,
  onPedirReclave: null,
  onRenderRed: null,
  onMostrarAcceso: null,
  onEntrar: null,
};

export function sinCostos(X) {
  (X.prods || []).forEach(p => {
    delete p.cost;
    delete p.costTs;
  });
  (X.sales || []).forEach(s => (s.items || []).forEach(i => {
    delete i.cost;
  }));
  return X;
}

export function localVacio(ini = {}) {
  const P = [];
  if (ini.productos) {
    SEED.forEach((a, i) => P.push({
      id: i + 1,
      suc: 1,
      code: a[0],
      name: a[1],
      sec: a[2],
      unit: a[3],
      price: a[4],
      cost: a[5],
      stock: a[6],
      min: a[7],
      em: a[8],
      w: a[9],
    }));
  }
  const tipo = ini.tipo || (S.CUENTA && S.CUENTA.tipo) || 'Kiosco';
  return {
    biz: {
      name: ini.local || (S.CUENTA && S.CUENTA.negocio) || 'Mi local',
      cuit: '',
      addr: '',
      tel: ini.tel || '',
      foot: '¡Gracias por su compra!',
    },
    pw: null,
    sucs: [{ id: 1, name: 'Casa central', addr: '', pv: 1, emp: 'Empleado' }],
    act: 1,
    prods: P,
    cats: ini.productos ? undefined : nicheRegistry.categoriasIniciales(tipo),
    sales: [],
    cierres: [],
    lastClose: { 1: 0 },
    num: { 1: 1 },
    cfg: CFGDEF(),
  };
}

export function inicializarEstado() {
  let stored = leerJson(S.KEY, null);
  if (REAL && stored && stored.sucs) sinCostos(stored);
  if (!stored || !stored.sucs) {
    stored = REAL ? localVacio({}) : generarDatosDemoCaja();
    S.D = stored;
    if (!REAL) guardarLocalSolo();
  } else {
    S.D = stored;
  }
  if (!REAL) {
    S.copiasDemo = [{ id: 'd1', tipo: 'diaria', motivo: '', ts: new Date().setHours(0, 0, 0, 0), c: JSON.stringify(S.D) }];
  }
}

export function copiaLocal() {
  return JSON.stringify(S.D, REAL ? (k, v) => (k === 'cost' || k === 'costTs' ? undefined : v) : undefined);
}

export function guardarLocalSolo() {
  try {
    localStorage.setItem(S.KEY, copiaLocal());
  } catch {}
}

export function guardar() {
  guardarLocalSolo();
  if (REAL && S.listo) {
    guardarTexto('cr_sucio', '1');
    S.programarSubida?.();
  }
}

export function guardarSesion(j) {
  S.TOKEN = j.token;
  S.CUENTA = j.cuenta;
  guardarTexto('cr_token', S.TOKEN);
  guardarJson('cr_cuenta', S.CUENTA);
}

export function cerrarCuentaLocal() {
  S.TOKEN = null;
  S.CUENTA = null;
  S.DUE = null;
  S.listo = false;
  borrarClaves(['cr_token', 'cr_cuenta', 'cr_pwh', 'cr_ver', 'cr_sucio']);
}

export const CFG = () => S.D.cfg;
export const prod = id => S.D.prods.find(p => p.id === id);
export const sucName = id => (S.D.sucs.find(s => s.id === id) || { name: '(sucursal borrada)' }).name;
export const PA = () => S.D.prods.filter(p => p.suc === S.D.act);
export const SA = () => S.D.sales.filter(s => s.suc === S.D.act);
export const quien = () => (S.role === 'own' ? 'Dueño' : S.D.sucs.find(s => s.id === S.D.act)?.emp || 'Empleado');
export const pendientes = () => (S.D?.pend || []).length;
export const hayPropios = () => pendientes() > 0 || leerTexto('cr_sucio') === '1';
export const diasPrueba = () => (S.CUENTA && S.CUENTA.dias_prueba != null ? S.CUENTA.dias_prueba : 30);

export function nichoActual() {
  return nicheRegistry.resolverPorTipo(S.CUENTA?.tipo || 'Kiosco');
}

export function initCats() {
  if (!S.D.cats) {
    S.D.cats = [...new Set(S.D.prods.map(p => p.sec))].map(n => ({ name: n, em: CATDEF[n] || '📦' }));
    guardar();
  }
}

export const catsOrd = () => (S.D.cats || []).toSorted((a, b) => a.name.localeCompare(b.name, 'es'));
export const catEm = n => (S.D.cats.find(c => c.name === n) || { em: '📦' }).em;
export const normCat = n => n.trim().replace(/\s+/g, ' ').replace(/^./, c => c.toUpperCase());

export function crearCat(name, em) {
  const clean = normCat(name);
  if (!clean) return null;
  const ex = S.D.cats.find(c => c.name.toLowerCase() === clean.toLowerCase());
  if (ex) return ex;
  const c = { name: clean, em: em || '📦' };
  S.D.cats.push(c);
  guardar();
  return c;
}

export const stk = p => formatearStock(p);

export function verReponer() {
  S.pcat = 'rep';
  S.onGo?.('prod');
}

export function avisoReponer(p) {
  const u = nichoActual().unidadDe(p.unit);
  notify({
    key: 'rep' + p.id,
    kind: 'warn',
    icon: '📦',
    title: 'Hay que reponer: ' + p.name,
    text: `Quedan ${stk(p)} · tu mínimo es ${r3(p.min)}${u.sufijoPrecio.replace(' /', ' ')} · ${sucName(p.suc)}`,
    act: 'Ver lo que falta reponer',
    onAct: verReponer,
    ttl: 0,
  });
}

export function avisosAdmin() {
  const L = leerJson('sv_avisos', []);
  S.D.vistos = S.D.vistos || [];
  L.filter(m => !S.D.vistos.includes(m.id)).forEach(m => notify({
    key: 'adm' + m.id,
    kind: '',
    icon: m.icon || '📢',
    title: m.title,
    text: m.text,
    ttl: 0,
    act: 'Entendido',
    onAct: () => {
      S.D.vistos.push(m.id);
      guardar();
    },
  }));
}

export function avisosInicio() {
  avisosAdmin();
  S.onRenderRed?.();
  S.sincronizar?.();
  const b = PA().filter(p => p.stock <= p.min);
  if (!b.length) return;
  if (b.length <= 2) {
    b.forEach(avisoReponer);
    return;
  }
  notify({
    kind: 'warn',
    icon: '📦',
    title: b.length + ' productos para reponer en ' + sucName(S.D.act),
    text: b.slice(0, 3).map(p => p.name).join(', ') + (b.length > 3 ? ' y más' : ''),
    act: 'Ver lo que falta reponer',
    onAct: verReponer,
    ttl: 0,
  });
}
