import { REAL } from '../core/env.js';
import { DAY, esc, fmt, hace, hm, r3, sod } from '../core/formato.js';
import { crearClienteApi } from '../core/http.js';
import { esAppInstalada, esIOS, esWebViewInApp, registrarServiceWorker } from '../core/pwa.js';
import { borrarClaves, guardarJson, guardarTexto, leerJson, leerTexto } from '../core/storage.js';
import { mkCierre } from '../domain/cierres.js';
import { agruparMediosPago, calcularRangoPeriodo, calcularResumenPeriodo, calcularSerieTemporal } from '../domain/estadisticas.js';
import { listarDeudores } from '../domain/fiado.js';
import { cobro, METHODS, MLBL } from '../domain/medios-pago.js';
import { costoItem, formatearStock, sinCosto } from '../domain/productos.js';
import { generarDatosDemoCaja, pickW, rng } from '../domain/seed.js';
import { $ } from '../ui/dom.js';

const KEY = 'sv_demo_v2';
let TOKEN = leerTexto('crd_token');
let CUENTA = leerJson('crd_cuenta', null);
let VER = 0;
let ULT = 0;
let online = true;
let poll = null;
let D = null;

const api = crearClienteApi({
  baseUrl: 'api/',
  getToken: () => TOKEN,
});

const noInst = () => leerTexto('crd_noinst');

if (REAL) {
  const c = leerJson('crd_datos', null);
  if (c && c.D && c.D.sucs) {
    D = c.D;
    VER = c.v || 0;
    ULT = c.t || 0;
  }
} else {
  D = leerJson(KEY, null);
  if (!D || !D.sucs) D = generarDatosDemoCaja();
}

function guardarProdsDemo() {
  const X = leerJson(KEY, null);
  if (!X || !X.prods) return;
  X.prods = D.prods;
  X.sales.forEach(s => s.items.forEach(i => {
    if (i.cost == null) {
      const p = D.prods.find(x => x.suc === s.suc && x.code === i.code);
      if (p && !sinCosto(p)) i.cost = p.cost;
    }
  }));
  guardarJson(KEY, X);
}

let tab = 'inicio';
let suc = 0;
let per = 1;
let q = '';
let lastNew = 0;
let smode = 'rep';

const SU = () => D.sucs.filter(s => !suc || s.id === suc);
const sucName = id => (D.sucs.find(s => s.id === id) || { name: '—' }).name;
const emOf = s => (D.prods.find(p => p.code === s.items[0]?.code) || { em: '🧾' }).em;
const nComp = s => String((D.sucs.find(x => x.id === s.suc) || { pv: s.suc }).pv).padStart(4, '0') + '-' + String(s.num).padStart(8, '0');
const bajos = () => D.prods.filter(p => p.stock <= p.min && (!suc || p.suc === suc));
const stk = p => formatearStock(p);

const ICO = {
  inicio: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  ventas: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  stock: '<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/>',
  cajas: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>',
};

function renderNav() {
  const nb = bajos().length;
  $('#nav').innerHTML = [['inicio', 'Inicio'], ['ventas', 'Ventas'], ['stock', 'Stock'], ['cajas', 'Cajas']]
    .map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}" aria-label="${l}"><svg viewBox="0 0 24 24">${ICO[k]}</svg>${l}${k === 'stock' && nb ? `<span class="bd">${nb}</span>` : ''}</button>`)
    .join('');
}

function renderChips() {
  $('#chips').innerHTML = [{ id: 0, name: 'Todas' }, ...D.sucs]
    .map(s => `<button class="chip ${suc === s.id ? 'on' : ''}" data-suc="${s.id}">${s.id ? '📍 ' : ''}${esc(s.name)}</button>`)
    .join('');
}

function render() {
  renderChips();
  renderNav();
  ({ inicio: vInicio, ventas: vVentas, stock: vStock, cajas: vCajas })[tab]();
}

function vInicio() {
  const { now, from, prevFrom, prevTo } = calcularRangoPeriodo(per);
  const A = calcularResumenPeriodo(D.sales, from, now + 1, suc);
  const B = calcularResumenPeriodo(D.sales, prevFrom, prevTo, suc);
  const dp = B.v ? Math.round((A.v - B.v) / B.v * 100) : 0;
  const lbl = { 1: 'hoy', 7: 'en 7 días', 30: 'en 30 días' }[per];
  const cmp = { 1: 'vs. ayer a esta hora', 7: 'vs. 7 días anteriores', 30: 'vs. 30 días anteriores' }[per];

  const serie = calcularSerieTemporal(D.sales, per, from, suc);
  const mx = Math.max(1, ...serie.map(x => x.v));
  let cols = '';
  let xl = '';
  if (per === 1) {
    const ch = new Date().getHours();
    cols = serie.map(x => `<i class="${x.hora === ch ? 'now' : ''}" style="height:${x.v / mx * 100}%" title="${x.hora} h · ${fmt(x.v)}"></i>`).join('');
    xl = serie.map((x, i) => `<span>${(i + 7) % 3 === 0 ? x.hora + 'h' : ''}</span>`).join('');
  } else {
    cols = serie.map((x, i) => `<i class="${i === per - 1 ? 'now' : ''}" style="height:${x.v / mx * 100}%"></i>`).join('');
    xl = serie.map((x, i) => `<span>${per === 7 || i % 6 === 0 || i === per - 1 ? new Date(x.d).toLocaleDateString('es-AR', per === 7 ? { weekday: 'narrow' } : { day: 'numeric' }) : ''}</span>`).join('');
  }

  const sucs = D.sucs.map(su => {
    const x = calcularResumenPeriodo(D.sales, from, now + 1, su.id);
    const ult = D.sales.filter(s => s.suc === su.id).at(-1);
    return { su, ...x, ult };
  });
  const smx = Math.max(1, ...sucs.map(x => x.v));

  const byP = {};
  A.L.forEach(s => s.items.forEach(i => {
    const o = byP[i.code] = byP[i.code] || { name: i.name, code: i.code, g: 0, q: 0, unit: i.unit };
    o.g += (i.price - costoItem(i)) * i.qty;
    o.q += i.qty;
  }));
  const top = Object.values(byP).toSorted((a, b) => b.g - a.g).slice(0, 5);
  const tmx = Math.max(1, ...top.map(x => x.g));
  const byM = agruparMediosPago(A.L);
  const tm = A.cob || 1;
  const nb = bajos();
  const sc = D.prods.filter(p => sinCosto(p) && (!suc || p.suc === suc));
  const Q = listarDeudores(D.clientes, D.fiado);

  $('#main').innerHTML = `
 ${!esAppInstalada() && !noInst() ? '<button class="inst" data-instalar="1"><span class="em">📲</span><span><b>Instalala en tu celular</b><small>Abrila con un toque, como una app</small></span><span class="x" data-noinst="1" aria-label="Ocultar">×</span></button>' : ''}
 <div class="seg">${[[1, 'Hoy'], [7, '7 días'], [30, '30 días']].map(([v, l]) => `<button class="${per === v ? 'on' : ''}" data-per="${v}">${l}</button>`).join('')}</div>
 <div class="card hero"><small>Vendiste ${lbl}${suc ? ' en ' + esc(sucName(suc)) : ''}</small><div class="big" id="bigv">${fmt(A.v)}</div>
  ${B.v ? `<span class="dl">${dp >= 0 ? '▲' : '▼'} ${Math.abs(dp)}% ${cmp}</span>` : ''}
  <div class="hgrid"><div><b>${fmt(A.g)}</b><span>Ganancia</span></div><div><b>${A.n}</b><span>Ventas</span></div><div><b>${fmt(A.n ? A.v / A.n : 0)}</b><span>Promedio</span></div></div></div>
 ${nb.length ? `<button class="alertbox" data-tab="stock"><span class="em" style="background:#fff">📦</span><span><b>${nb.length} productos para reponer</b><small>${esc(nb.slice(0, 2).map(p => p.name).join(', '))}${nb.length > 2 ? '…' : ''}</small></span><span class="go">Ver →</span></button>` : ''}
 ${sc.length ? `<button class="alertbox" data-costos="1"><span class="em" style="background:#fff">💲</span><span><b>${sc.length} sin costo cargado</b><small>Esas ventas no suman ganancia todavía</small></span><span class="go">Cargar →</span></button>` : ''}
 ${Q.length ? `<button class="alertbox" data-fiado="1"><span class="em" style="background:#fff">📒</span><span><b>Te deben ${fmt(Q.reduce((a, c) => a + c.debe, 0))}</b><small>${Q.length} ${Q.length > 1 ? 'clientes' : 'cliente'} con fiado</small></span><span class="go">Ver →</span></button>` : ''}
 <h2>${per === 1 ? 'Ventas por hora' : 'Ventas por día'}</h2>
 <div class="card"><div class="cols">${cols}</div><div class="xl">${xl}</div></div>
 ${!suc && D.sucs.length > 1 ? `<h2>Sucursales<small>${lbl}</small></h2><div class="card">${sucs.map(x => { const ab = !!(x.ult && x.ult.ts > (D.lastClose[x.su.id] || 0)); return `<div class="suc"><h3>📍 ${esc(x.su.name)}</h3><span class="v">${fmt(x.v)}</span><p>${ab ? '<span class="st"><i></i>Caja abierta</span>' : '<span class="st" style="color:var(--mu)"><i></i>Caja cerrada</span>'} · ${esc(x.su.emp || '')}${x.ult ? ' · última venta ' + hace(x.ult.ts) : ''}</p><span class="g">+${fmt(x.g)}</span><div class="bar"><i style="width:${x.v / smx * 100}%"></i></div></div>`; }).join('')}</div>` : ''}
 <h2>Lo que más te hace ganar</h2>
 <div class="card hb">${top.map(x => `<div class="r2"><span>${(D.prods.find(p => p.code === x.code) || { em: '' }).em} ${esc(x.name)} <small style="color:var(--mu)">· ${x.unit === 'kg' ? r3(x.q) + ' kg' : x.q + ' u.'}</small></span><b>${fmt(x.g)}</b><span class="tr"><i style="width:${x.g / tmx * 100}%"></i></span></div>`).join('') || '<p style="color:var(--mu);margin:0">Todavía no hay ventas.</p>'}</div>
 <h2>Cómo te pagan</h2>
 <div class="card hb">${METHODS.map(([k, l]) => `<div class="r2"><span>${l}</span><b>${fmt(byM[k])} <small style="color:var(--mu);font-weight:600">${Math.round(byM[k] / tm * 100)}%</small></b><span class="tr"><i style="width:${byM[k] / tm * 100}%;background:var(--ink)"></i></span></div>`).join('')}</div>
 <p class="note">${REAL ? (online ? 'Se actualiza solo cada vez que se cobra en cualquier caja.' : 'Sin conexión') + (ULT ? ' · Datos de las ' + hm(ULT) : '') : 'Datos de ejemplo. En tu cuenta se actualiza solo cada vez que se cobra en cualquier caja.'}</p>`;
}

function saleRow(s, nw) {
  return `<button class="row ${nw ? 'new' : ''}" data-sale="${s.id}"><span class="em">${emOf(s)}</span><span class="t"><b>${esc(s.items.map(i => i.name).join(', '))}</b><small>${hm(s.ts)} · ${esc(sucName(s.suc))} · ${MLBL[s.method]}${s.n > 1 ? ' en ' + s.n + ' cuotas' : ''}</small></span><span class="r">${fmt(s.total)}<small>${esc(s.user || '')}</small></span></button>`;
}

function vVentas() {
  const t0 = sod(Date.now());
  const L = D.sales.filter(s => s.ts >= t0 && (!suc || s.suc === suc)).toReversed();
  const tot = L.reduce((a, s) => a + s.total, 0);
  $('#main').innerHTML = `<h2 style="margin-top:4px">Ventas de hoy<small>${L.length} ventas · ${fmt(tot)}</small></h2>
 <div class="card" style="padding:4px 14px" id="vlist">${L.slice(0, 80).map((s, i) => saleRow(s, s.id === lastNew && i === 0)).join('') || '<p style="color:var(--mu)">Todavía no hubo ventas hoy.</p>'}</div>
 ${L.length > 80 ? '<p class="note">Se muestran las últimas 80.</p>' : ''}`;
}

function vStock() {
  if (smode === 'cos' && !q.trim()) return vCostos();
  const nb = bajos();
  const qq = q.trim().toLowerCase();
  const all = qq ? D.prods.filter(p => (!suc || p.suc === suc) && (p.name.toLowerCase().includes(qq) || p.code.includes(qq))).slice(0, 40) : [];
  const prow = p => `<div class="row" data-prod="${p.id}" role="button" tabindex="0"><span class="em">${p.em}</span><span class="t"><b>${esc(p.name)}</b><small>${esc(sucName(p.suc))} · mínimo ${p.unit === 'kg' ? p.min + ' kg' : p.min + ' u.'}</small></span><span class="r"><span class="pill ${p.stock <= p.min ? (p.stock <= p.min / 2 ? 'bad' : 'warn') : ''}">${stk(p)}</span></span></div>`;
  $('#main').innerHTML = `${segS()}<input class="search" id="q" placeholder="Buscar un producto o código" value="${esc(q)}" autocomplete="off">
 ${qq ? `<div class="card" style="padding:4px 14px">${all.map(prow).join('') || '<p style="color:var(--mu)">No encontré ese producto.</p>'}</div>`
    : `<h2 style="margin-top:4px">⚠️ Para reponer<small>${nb.length} productos</small></h2>
 <div class="card" style="padding:4px 14px">${nb.toSorted((a, b) => a.stock / a.min - b.stock / b.min).map(prow).join('') || '<p style="color:var(--mu)">Todo con stock 👌</p>'}</div>
 <p class="note">Te avisamos acá apenas un producto llega a su stock mínimo.</p>`}`;
  const i = $('#q');
  i.oninput = () => {
    q = i.value;
    const pos = i.selectionStart;
    vStock();
    const n = $('#q');
    n.focus();
    n.setSelectionRange(pos, pos);
  };
}

const segS = () => `<div class="seg">${[['rep', 'Para reponer'], ['cos', 'Costos y ganancia']].map(([k, l]) => `<button class="${smode === k ? 'on' : ''}" data-smode="${k}">${l}</button>`).join('')}</div>`;

function vCostos() {
  const L = D.prods.filter(p => !suc || p.suc === suc)
    .map(p => ({ p, m: sinCosto(p) ? null : (p.price - p.cost) / p.price }))
    .toSorted((a, b) => (a.m ?? -1) - (b.m ?? -1));
  const sc = L.filter(x => x.m == null).length;
  $('#main').innerHTML = `${segS()}<input class="search" id="q" placeholder="Buscar un producto o código" value="" autocomplete="off">
 <div class="card" style="margin-bottom:6px;font-size:14px;color:var(--mu)">🔒 Los costos solo los ves vos. Tocá un producto para cargar lo que te sale y ver cuánto ganás.${sc ? ` <b style="color:var(--ac)">${sc} sin costo.</b>` : ''}</div>
 <h2>Productos<small>de menor a mayor margen</small></h2>
 <div class="card" style="padding:4px 14px">${L.map(({ p, m }) => `<button class="row" data-prod="${p.id}"><span class="em">${p.em}</span><span class="t"><b>${esc(p.name)}</b><small>${esc(sucName(p.suc))} · vendés a ${fmt(p.price)}${p.unit === 'kg' ? '/kg' : ''}</small></span><span class="r">${m == null ? '<span class="pill bad">Sin costo</span>' : `<span class="pill ${m < .2 ? 'warn' : ''}">${Math.round(m * 100)}%</span><small>ganás ${fmt(p.price - p.cost)}</small>`}</span></button>`).join('')}</div>`;
  const i = $('#q');
  i.oninput = () => {
    q = i.value;
    vStock();
    const n = $('#q');
    n.focus();
    n.setSelectionRange(q.length, q.length);
  };
}

function verProd(id) {
  const p = D.prods.find(x => x.id === id);
  if (!p) return;
  sheet(`<div style="display:flex;gap:12px;align-items:center;margin-bottom:14px"><span class="em">${p.em}</span><div><h2 style="margin:0;font-size:19px">${esc(p.name)}</h2><small style="color:var(--mu)">${esc(sucName(p.suc))} · stock ${stk(p)}</small></div></div>
 <div class="card"><div class="kv"><span>Precio de venta</span><b>${fmt(p.price)}${p.unit === 'kg' ? ' /kg' : ''}</b></div>
 <label for="pc" style="display:block;font-weight:700;font-size:14px;margin:12px 0 6px">Lo que te cuesta ${p.unit === 'kg' ? 'el kilo' : 'cada uno'} 🔒</label>
 <input id="pc" class="search" type="number" inputmode="decimal" min="0" value="${p.cost ?? ''}" placeholder="Ej: ${Math.round(p.price * .65)}" style="margin:0">
 <div id="pm" style="margin-top:12px"></div></div>
 <button class="btn" style="background:var(--ac)" id="pok">Guardar costo</button>`);
  const c = $('#pc');
  const pm = () => {
    const v = c.value === '' ? null : +c.value;
    $('#pm').innerHTML = v == null
      ? '<small style="color:var(--mu)">Cargalo para ver la ganancia real.</small>'
      : v > p.price
        ? '<b style="color:var(--ac)">Ojo: el costo es mayor que el precio, vendés a pérdida.</b>'
        : `<div class="kv"><span>Ganás por ${p.unit === 'kg' ? 'kilo' : 'unidad'}</span><b style="color:var(--ok)">${fmt(p.price - v)}</b></div><div class="kv"><span>Margen</span><b>${Math.round((p.price - v) / p.price * 100)}%</b></div>`;
  };
  c.oninput = pm;
  pm();
  $('#pok').onclick = () => {
    if (c.value === '') return toast('Escribí el costo');
    const v = +c.value;
    if (!(v >= 0) || v > p.price) return toast('Revisá el costo: no puede ser mayor que el precio');
    const nuevo = sinCosto(p);
    p.cost = v;
    p.costTs = Date.now();
    D.sales.forEach(s => {
      if (s.suc === p.suc) s.items.forEach(i => { if (i.code === p.code && i.cost == null) i.cost = v; });
    });
    if (REAL) subirCosto(p.id, v, p.costTs);
    else guardarProdsDemo();
    $('#sheet').classList.remove('on');
    render();
    toast(`💲 <span>Costo guardado: <b>${esc(p.name)}</b>${nuevo ? ' · ya se suma a la ganancia' : ''}</span>`);
  };
}

function vCajas() {
  const now = Date.now();
  const abiertas = SU().map(su => {
    const from = D.lastClose[su.id] || 0;
    const L = D.sales.filter(s => s.suc === su.id && s.ts > from);
    const c = mkCierre(L, su.id, from, now, null, '', 0, 0, D.fiado);
    return { su, from, c };
  });
  const ci = D.cierres.filter(h => !suc || h.suc === suc).slice(-10).toReversed();
  $('#main').innerHTML = `<h2 style="margin-top:4px">Cajas abiertas ahora</h2>
 ${abiertas.map(x => `<div class="card" style="margin-bottom:10px"><div class="suc"><h3>📍 ${esc(x.su.name)}</h3><span class="pill">Abierta</span><p>Desde ${x.from ? new Date(x.from).toLocaleString('es-AR', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '—'} · ${esc(x.su.emp || '')}</p></div>
  <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:12px"><div><small style="color:var(--mu)">Efectivo que debería haber</small><div class="big2">${fmt(x.c.esperado)}</div></div><div style="text-align:right"><small style="color:var(--mu)">Vendido en total</small><div style="font-weight:800;font-size:18px">${fmt(x.c.total)}</div><small style="color:var(--mu)">${x.c.n} ventas</small></div></div></div>`).join('')}
 <h2>Últimos cierres<small>¿faltó o sobró plata?</small></h2>
 <div class="card" style="padding:4px 14px">${ci.map(h => { const df = h.contado - h.esperado; return `<button class="row" data-cierre="${h.id}"><span class="em">${df < 0 ? '⚠️' : '✅'}</span><span class="t"><b>${new Date(h.ts).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' })}</b><small>${esc(sucName(h.suc))} · ${esc(h.user || '')} · ${h.n} ventas</small></span><span class="r"><span class="pill ${df < 0 ? 'bad' : ''}">${df === 0 ? 'Justa' : (df > 0 ? '+' : '−') + fmt(Math.abs(df))}</span><small>${fmt(h.total)}</small></span></button>`; }).join('')}</div>`;
}

function sheet(h) {
  $('#sin').innerHTML = '<div class="grab"></div>' + h + '<button class="btn" data-close>Cerrar</button>';
  $('#sheet').classList.add('on');
}

function verVenta(id) {
  const s = D.sales.find(x => x.id === id);
  if (!s) return;
  sheet(`<h2 style="margin:0 0 4px;font-size:20px">${fmt(s.total)}</h2><p style="color:var(--mu);margin:0 0 12px">N° ${nComp(s)} · ${new Date(s.ts).toLocaleString('es-AR', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
 <div class="card">${s.items.map(i => `<div class="kv"><span>${esc(i.name)} <small style="color:var(--mu)">× ${i.unit === 'kg' ? r3(i.qty) + ' kg' : i.qty}</small></span><b>${fmt(i.price * i.qty)}</b></div>`).join('')}
 ${s.rec ? `<div class="kv"><span>Recargo ${s.pct}%</span><b>${fmt(s.rec)}</b></div>` : ''}<div class="kv"><span>Ganancia</span><b style="color:var(--ok)">${fmt(s.items.reduce((a, i) => a + (i.price - costoItem(i)) * i.qty, 0))}${s.items.some(i => i.cost == null) ? ' <small style="color:var(--warn)">(falta un costo)</small>' : ''}</b></div></div>
 <p style="color:var(--mu);font-size:14px;margin:12px 0 0">${esc(sucName(s.suc))} · cobró ${esc(s.user || '')} · ${MLBL[s.method]}${s.cliN ? ' a ' + esc(s.cliN) : ''}${s.n > 1 ? ' en ' + s.n + ' cuotas' : ''}</p>`);
}

function verFiado() {
  const Q = listarDeudores(D.clientes, D.fiado);
  sheet(`<h2 style="margin:0 0 4px;font-size:20px">Te deben ${fmt(Q.reduce((a, c) => a + c.debe, 0))}</h2><p style="color:var(--mu);margin:0 0 12px">Los pagos se anotan desde la caja, en Fiado.</p>
 <div class="card">${Q.map(c => `<div class="kv"><span>${esc(c.name)}${c.tel ? ` <small style="color:var(--mu)">${esc(c.tel)}</small>` : ''}</span><b>${fmt(c.debe)}</b></div>`).join('')}</div>`);
}

function verCierre(id) {
  const h = D.cierres.find(x => x.id === id);
  if (!h) return;
  const df = h.contado - h.esperado;
  sheet(`<h2 style="margin:0 0 4px;font-size:20px">Cierre N° ${h.id}</h2><p style="color:var(--mu);margin:0 0 12px">${esc(sucName(h.suc))} · ${new Date(h.ts).toLocaleString('es-AR', { weekday: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · ${esc(h.user || '')}</p>
 <div class="card">${METHODS.map(([k, l]) => `<div class="kv"><span>${l}</span><b>${fmt(h.by[k] || 0)}</b></div>`).join('')}${h.fcob ? `<div class="kv"><span>Cobros de deudas <small style="color:var(--mu)">${fmt(h.fcash)} en efectivo</small></span><b>${fmt(h.fcob)}</b></div>` : ''}<div class="kv"><span><b>Total vendido</b></span><b>${fmt(h.total)}</b></div></div>
 <div class="card" style="margin-top:10px"><div class="kv"><span>Efectivo esperado</span><b>${fmt(h.esperado)}</b></div><div class="kv"><span>Efectivo contado</span><b>${fmt(h.contado)}</b></div><div class="kv"><span>Diferencia</span><b style="color:${df < 0 ? 'var(--ac)' : 'var(--ok)'}">${df === 0 ? 'Justa' : (df > 0 ? 'Sobró ' : 'Faltó ') + fmt(Math.abs(df))}</b></div></div>`);
}

let tt = null;
function toast(h) {
  const t = $('#toast');
  t.innerHTML = h;
  t.classList.add('on');
  clearTimeout(tt);
  tt = setTimeout(() => t.classList.remove('on'), 3200);
}

const LR = rng(Date.now() % 1e6);
function ventaSimulada() {
  const su = pickW(D.sucs, s => (s.id === 1 ? 2 : 1), LR);
  const PS = D.prods.filter(p => p.suc === su.id && p.stock > 0);
  if (!PS.length) return;
  const kk = 1 + Math.floor(LR() * LR() * 3);
  const it = [];
  for (let j = 0; j < kk; j++) {
    const p = pickW(PS, x => x.w, LR);
    if (it.find(x => x.code === p.code)) continue;
    const qn = p.unit === 'kg' ? Math.round((0.5 + LR() * 1.5) * 4) / 4 : 1 + Math.floor(LR() * LR() * 2);
    it.push({ code: p.code, name: p.name, sec: p.sec, unit: p.unit, qty: qn, price: p.price, cost: sinCosto(p) ? null : p.cost });
    const was = p.stock > p.min;
    p.stock = p.unit === 'kg' ? r3(Math.max(0, p.stock - qn)) : Math.max(0, p.stock - qn);
    if (was && p.stock <= p.min) setTimeout(() => toast(`📦 <span>Hay que reponer <b>${esc(p.name)}</b> en ${esc(su.name)}</span>`), 3400);
  }
  const m = pickW([['cash', 40], ['debit', 20], ['transfer', 18], ['qr', 14], ['credit', 8]], x => x[1], LR)[0];
  const cn = m === 'credit' ? 3 : 0;
  const sub = Math.round(it.reduce((a, i) => a + i.price * i.qty, 0));
  D.num[su.id] = (D.num[su.id] || 1) + 1;
  const s = { id: Math.max(0, ...D.sales.map(x => x.id)) + 1, suc: su.id, num: D.num[su.id], ts: Date.now(), items: it, ...cobro(sub, m, cn, D.cfg), method: m, user: su.emp || '' };
  D.sales.push(s);
  lastNew = s.id;
  if (!$('#sheet').classList.contains('on') && !(tab === 'stock' && q)) render();
  if (!suc || suc === su.id) toast(`🧾 <span>Nueva venta <b>${fmt(s.total)}</b> · ${esc(su.name)}</span>`);
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-tab],[data-suc],[data-per],[data-sale],[data-cierre],[data-close],[data-smode],[data-prod],[data-costos],[data-fiado]');
  if (e.target.id === 'sheet') return $('#sheet').classList.remove('on');
  const x = e.target.closest('[data-instalar],[data-menu],[data-salir],[data-noinst],[data-recargar]');
  if (x) {
    const d = x.dataset;
    if (d.noinst) {
      e.stopPropagation();
      guardarTexto('crd_noinst', '1');
      return render();
    }
    if (d.instalar) return instalar();
    if (d.menu) return menu();
    if (d.salir) return salir();
    if (d.recargar) {
      $('#sheet').classList.remove('on');
      return traer(true);
    }
  }
  if (!b) return;
  const d = b.dataset;
  if (d.close !== undefined) return $('#sheet').classList.remove('on');
  if (d.tab) {
    if (d.tab === 'stock' && tab !== 'stock') smode = 'rep';
    tab = d.tab;
    q = '';
    render();
    scrollTo(0, 0);
  } else if (d.suc !== undefined) {
    suc = +d.suc;
    render();
  } else if (d.per) {
    per = +d.per;
    render();
  } else if (d.sale) verVenta(+d.sale);
  else if (d.cierre) verCierre(+d.cierre);
  else if (d.smode) { smode = d.smode; q = ''; render(); }
  else if (d.prod) verProd(+d.prod);
  else if (d.fiado) verFiado();
  else if (d.costos) { tab = 'stock'; smode = 'cos'; q = ''; render(); scrollTo(0, 0); }
});

function abrirApp() {
  $('#login').hidden = true;
  $('#app').hidden = false;
  $('#biz').innerHTML = esc(D.biz?.name || 'CajaRemota') + '<small>Vista del dueño</small>';
  render();
}

$('#lf').addEventListener('submit', e => {
  e.preventDefault();
  if (REAL) return ingresar();
  if ($('#pw').value !== (D.pw || '1234#')) return $('#lerr').textContent = 'Contraseña incorrecta.';
  abrirApp();
  setInterval(ventaSimulada, 9000);
});
if (!REAL && location.hash === '#demo') {
  $('#pw').value = D.pw || '1234#';
  $('#lf').requestSubmit();
}

function guardarCache() {
  guardarJson('crd_datos', { D, v: VER, t: ULT });
}

function prepararDatos(X) {
  const pc = {};
  (X.prods || []).forEach(p => { if (!sinCosto(p)) pc[p.suc + '|' + p.code] = p.cost; });
  (X.sales || []).forEach(s => (s.items || []).forEach(i => { if (i.cost == null && pc[s.suc + '|' + i.code] != null) i.cost = pc[s.suc + '|' + i.code]; }));
  X.cierres = X.cierres || [];
  X.lastClose = X.lastClose || {};
  X.num = X.num || {};
  X.sales = X.sales || [];
  X.prods = X.prods || [];
  return X;
}

function pantallaLogin(msg) {
  clearInterval(poll);
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#sheet').classList.remove('on');
  $('#lusr').hidden = false;
  $('#llnk').hidden = false;
  $('#lnote').hidden = true;
  $('#lpwl').textContent = 'Contraseña';
  $('#pw').placeholder = '';
  $('#login h1').textContent = 'Tu negocio en el bolsillo';
  const m = $('#lmsg');
  m.hidden = !msg;
  m.textContent = msg || '';
  $('#lerr').textContent = '';
  $('#linst').hidden = esAppInstalada();
  if (CUENTA && CUENTA.usuario && !$('#lu').value) $('#lu').value = CUENTA.usuario;
}

async function ingresar() {
  const u = $('#lu').value.trim();
  const p = $('#pw').value;
  const b = $('#lbtn');
  if (!u || !p) return $('#lerr').textContent = 'Completá tu usuario y tu contraseña.';
  $('#lerr').textContent = '';
  b.disabled = true;
  b.textContent = 'Entrando…';
  let j;
  try {
    j = await api('cuenta.php', { accion: 'ingresar', usuario: u, clave: p, vista: 'dueno' });
  } catch {
    j = { ok: false, error: 'No hay conexión. Revisá internet y probá de nuevo.' };
  }
  b.disabled = false;
  b.textContent = 'Entrar';
  if (!j.ok) {
    return $('#lerr').textContent = j.verificar
      ? 'Falta activar tu cuenta: entrá primero desde la compu de la caja.'
      : (j.error || 'No pudimos ingresar.');
  }
  TOKEN = j.token;
  CUENTA = j.cuenta;
  $('#pw').value = '';
  guardarTexto('crd_token', TOKEN);
  guardarJson('crd_cuenta', CUENTA);
  D = null;
  VER = 0;
  arrancar();
}

function vivo(on) {
  online = on;
  const l = $('#live');
  if (!l) return;
  l.classList.toggle('off', !on);
  l.innerHTML = '<i></i>' + (on ? 'En vivo' : 'Sin conexión');
}

const kv = s => s.suc + '|' + s.num + '|' + s.ts;

async function traer(aviso) {
  let j = null;
  try {
    const query = D && VER > 0 ? `?desde_version=${VER}` : '';
    j = await api('datos.php' + query);
  } catch {}
  if (!j) {
    vivo(false);
    if (aviso) toast('📡 <span>Sin conexión. Mostrando lo último que se vio.</span>');
    return false;
  }
  if (j.status === 401 || j.status === 403) {
    salirLocal();
    pantallaLogin('Tu sesión se cerró. Ingresá de nuevo.');
    return false;
  }
  if (j.status === 402) {
    D = null;
    pantallaLogin(j.error || 'Tu cuenta está bloqueada. Escribinos a soporte.');
    return false;
  }
  if (!j.ok) {
    vivo(false);
    return false;
  }
  if (j.rol === 'caja') {
    salirLocal();
    pantallaLogin('Mejoramos la seguridad de tu cuenta. Ingresá de nuevo, es una sola vez.');
    return false;
  }
  vivo(true);
  ULT = Date.now();
  if (j.sin_cambios || (D && j.version === VER)) {
    guardarCache();
    if (!$('#app').hidden && tab === 'inicio' && !$('#sheet').classList.contains('on')) render();
    return true;
  }
  if (!j.contenido || j.contenido._nuevo || !j.contenido.sucs) {
    D = null;
    VER = j.version;
    $('#app').hidden = true;
    $('#login').hidden = false;
    pantallaLogin('Tu local todavía no tiene datos. Abrí la caja en la compu del local y empezá a vender: acá vas a ver todo en vivo.');
    return false;
  }
  const antes = D ? new Set(D.sales.map(kv)) : null;
  const bajosAntes = D ? new Set(bajos().map(p => p.id)) : null;
  D = prepararDatos(j.contenido);
  VER = j.version;
  guardarCache();
  if (!D.sucs.some(s => s.id === suc)) suc = 0;
  if ($('#app').hidden) {
    abrirApp();
    return true;
  }
  const nuevas = antes ? D.sales.filter(s => !antes.has(kv(s))) : [];
  if (nuevas.length) lastNew = nuevas.at(-1).id;
  if (!$('#sheet').classList.contains('on') && !(tab === 'stock' && q)) render();
  if (nuevas.length) {
    const s = nuevas.at(-1);
    if (!suc || suc === s.suc) {
      toast(nuevas.length === 1
        ? `🧾 <span>Nueva venta <b>${fmt(s.total)}</b> · ${esc(sucName(s.suc))}</span>`
        : `🧾 <span><b>${nuevas.length} ventas nuevas</b> · ${fmt(nuevas.reduce((a, x) => a + x.total, 0))}</span>`);
    }
  }
  const nb = bajos().filter(p => !bajosAntes.has(p.id));
  if (nb.length) setTimeout(() => toast(`📦 <span>Hay que reponer <b>${esc(nb[0].name)}</b>${nb.length > 1 ? ' y ' + (nb.length - 1) + ' más' : ''}</span>`), 3400);
  return true;
}

async function arrancar() {
  if (!TOKEN) return pantallaLogin();
  if (D) {
    abrirApp();
    vivo(false);
  } else {
    $('#login').hidden = false;
    $('#lf').hidden = true;
    $('#login h1').textContent = 'Cargando tu negocio…';
  }
  await traer();
  $('#lf').hidden = false;
  clearInterval(poll);
  poll = setInterval(() => { if (!document.hidden) traer(); }, 15000);
}

document.addEventListener('visibilitychange', () => {
  if (REAL && TOKEN && !document.hidden) traer();
});

async function subirCosto(id, v, ts) {
  let j = null;
  try { j = await api('datos.php'); } catch {}
  if (!j || !j.ok || !j.contenido) return toast('📡 <span>No se pudo guardar el costo. Revisá la conexión y probá de nuevo.</span>');
  const X = j.contenido;
  const p = (X.prods || []).find(x => x.id === id);
  if (!p) return toast('Ese producto ya no existe en la caja.');
  p.cost = v;
  p.costTs = ts;
  (X.sales || []).forEach(s => { if (s.suc === p.suc) s.items.forEach(i => { if (i.code === p.code && i.cost == null) i.cost = v; }); });
  let r = null;
  try { r = await api('datos.php', { contenido: X, version: j.version }); } catch {}
  if (!r || !r.ok) return toast('📡 <span>No se pudo guardar el costo. Probá de nuevo.</span>');
  D = prepararDatos(r.contenido || X);
  VER = r.version;
  ULT = Date.now();
  guardarCache();
  render();
}

function salirLocal() {
  TOKEN = null;
  D = null;
  VER = 0;
  clearInterval(poll);
  borrarClaves(['crd_token', 'crd_datos']);
}

async function salir() {
  if (!confirm('¿Salir de tu cuenta en este celular?')) return;
  try { await api('cuenta.php', { accion: 'salir' }); } catch {}
  salirLocal();
  pantallaLogin();
}

function menu() {
  sheet(`<h2 style="margin-top:6px">${esc(D?.biz?.name || 'Tu negocio')}</h2>
 ${REAL && CUENTA ? `<div class="kv"><span>Cuenta</span><b>${esc(CUENTA.usuario || CUENTA.email || '')}</b></div>` : ''}
 <div class="kv"><span>Datos</span><b>${REAL ? (online ? 'En vivo' : 'Sin conexión') + (ULT ? ' · ' + hm(ULT) : '') : 'De ejemplo'}</b></div>
 ${esAppInstalada() ? '' : '<button class="btn" style="background:var(--ac)" data-instalar="1">📲 Instalar en el celular</button>'}
 ${REAL ? '<button class="btn" style="background:var(--soft);color:var(--ink)" data-recargar="1">Actualizar ahora</button><button class="btn" style="background:var(--soft);color:var(--ac)" data-salir="1">Salir de la cuenta</button>' : ''}`);
}

let pedidoInst = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  pedidoInst = e;
  if (!$('#login').hidden) $('#linst').hidden = false;
});
window.addEventListener('appinstalled', () => {
  pedidoInst = null;
  $('#linst').hidden = true;
  toast('📲 <span>Listo: ya la tenés en tu celular</span>');
  if (!$('#app').hidden) render();
});

async function instalar() {
  if (pedidoInst) {
    const p = pedidoInst;
    pedidoInst = null;
    p.prompt();
    try { await p.userChoice; } catch {}
    return;
  }
  const enApp = esWebViewInApp();
  sheet(`<h2 style="margin-top:6px">📲 Instalala en tu celular</h2>
 ${enApp ? `<p>Primero abrila en ${esIOS() ? '<b>Safari</b>' : '<b>Chrome</b>'}: tocá el menú <b>⋯</b> de arriba y elegí <b>Abrir en el navegador</b>. Después seguí estos pasos.</p>` : ''}
 ${esIOS()
    ? '<ol class="pasos"><li>Abrí <b>cajaremota.com/celular</b> en <b>Safari</b>.</li><li>Tocá el botón <b>Compartir</b> <span style="font-size:18px">⎋</span> (el cuadrado con la flecha para arriba).</li><li>Bajá y tocá <b>Agregar a inicio</b>.</li><li>Tocá <b>Agregar</b>. Te queda el ícono rojo de CajaRemota en la pantalla.</li></ol>'
    : '<ol class="pasos"><li>Abrí <b>cajaremota.com/celular</b> en <b>Chrome</b>.</li><li>Tocá el menú <b>⋮</b> de arriba a la derecha.</li><li>Tocá <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>.</li><li>Confirmá. Te queda el ícono rojo de CajaRemota en la pantalla.</li></ol>'}
 <p class="note" style="margin-top:10px">Ocupa casi nada, se actualiza sola y abre aunque no tengas señal (con lo último que se vio).</p>`);
}

registrarServiceWorker('sw.js');
if (REAL) {
  $('#lnote').hidden = true;
  $('#lusr').hidden = false;
  $('#llnk').hidden = false;
  $('#lpwl').textContent = 'Contraseña';
  $('#pw').placeholder = '';
  arrancar();
} else {
  $('#linst').hidden = esAppInstalada();
}
