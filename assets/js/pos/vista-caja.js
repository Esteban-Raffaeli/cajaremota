import { esc, fmt, fmt2, fmtCantidad, r3 } from '../core/formato.js';
import { saldoCliente } from '../domain/fiado.js';
import { cobro, mediosHabilitados, MLBL } from '../domain/medios-pago.js';
import { sinCosto } from '../domain/productos.js';
import { $, $$, onEnter } from '../ui/dom.js';
import { cerrarModal, modal, modalOn } from '../ui/modal.js';
import { notify } from '../ui/notificaciones.js';
import { son } from '../ui/sonidos.js';
import {
  avisoReponer,
  CFG,
  guardar,
  nichoActual,
  PA,
  prod,
  quien,
  S,
  sucName,
} from './estado.js';
import { pedirAdmin, renderRed } from './nube.js';
import { imprimir, nComp } from './tickets.js';
import { fiadoCobro } from './vista-fiado.js';

const MOTIVOS = [
  'Promoción u oferta',
  'El precio de la góndola es otro',
  'Producto con falla o por vencer',
  'Cliente habitual',
  'Otro',
];

const cpr = c => (c.pr != null ? c.pr : prod(c.id).price);
export const sinCambio = c => { c.pr = null; c.mot = null; };
const subtotal = () => Math.round(S.cart.reduce((a, c) => a + cpr(c) * c.qty, 0));

export function cambiarPrecio(i) {
  const c = S.cart[i];
  const p = prod(c.id);
  const u = nichoActual().unidadDe(p.unit);
  const cambiado = c.pr != null;
  modal(`<h2>${p.em || '📦'} ${esc(p.name)}</h2><p>Precio de lista: <b>${fmt(p.price)}</b>${u.sufijoPrecio || ' c/u'}. El precio nuevo vale solo para esta venta.${S.role === 'own' ? '' : ' <b>Para bajarlo (descuento) hace falta la contraseña del dueño.</b>'}</p>
 <label class="f">Precio para esta venta ($${u.sufijoPrecio ? ' por ' + u.codigo : ' c/u'})<input id="npr" type="number" min="0" step="1" value="${cpr(c)}"></label>
 <div class="quick">${[5, 10, 15, 20].map(d => `<button data-v="${Math.round(p.price * (1 - d / 100))}">−${d}%</button>`).join('')}</div>
 <label class="f">Motivo<select id="nmot">${MOTIVOS.map(m => `<option ${c.mot === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
 <label class="chk"><input type="checkbox" id="nfix"><span>Usar este precio también en las próximas ventas${S.role === 'own' ? '' : '<br><small class="muted">Pide la contraseña del dueño</small>'}</span></label>
 <div class="err" id="nerr"></div>
 <div class="act">${cambiado ? '<button class="btn ghost" id="nori">Volver al precio de lista</button>' : ''}<button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" id="nok">Aplicar precio</button></div>`);

  const inp = $('#npr');
  setTimeout(() => { inp.focus(); inp.select(); }, 30);
  $$('.quick button').forEach(b => { b.onclick = () => { inp.value = b.dataset.v; }; });
  if (cambiado) {
    $('#nori').onclick = () => {
      sinCambio(c);
      cerrarModal();
      renderCart();
    };
  }
  const ok = () => {
    const v = Math.round(+inp.value);
    if (inp.value === '' || !(v >= 0)) return $('#nerr').textContent = 'Poné un precio válido.';
    if (v === p.price) {
      sinCambio(c);
      cerrarModal();
      return renderCart();
    }
    const mot = $('#nmot').value;
    if ($('#nfix').checked) {
      return pedirAdmin('cambiar el precio de un producto', () => {
        const viejo = p.price;
        p.price = v;
        p.upd = Date.now();
        S.cart.forEach(x => { if (x.id === p.id) sinCambio(x); });
        guardar();
        cerrarModal();
        renderCart();
        notify({ icon: '🏷️', title: 'Precio actualizado', text: `${p.name}: ${fmt(viejo)} → ${fmt(v)} para todas las ventas.`, ttl: 4000 });
      });
    }
    const aplicar = () => {
      c.pr = v;
      c.mot = mot;
      cerrarModal();
      renderCart();
    };
    if (S.role !== 'own' && v < p.price) {
      return pedirAdmin('hacer un descuento', () => { c.aut = 1; aplicar(); }, true);
    }
    aplicar();
  };
  $('#nok').onclick = ok;
  onEnter(inp, ok);
}

export function renderCaja() {
  renderCart();
  renderHints();
}

function renderHints() {
  const k = CFG().keys;
  const h = [['scan', 'Buscar / escanear'], ['cobrar', 'Cobrar'], ['confirm', 'Confirmar venta'], ['reprint', 'Reimprimir último ticket']].filter(x => k[x[0]]);
  $('#keyhints').innerHTML = h.map(([a, l]) => `<div><span>${l}</span><kbd>${esc(k[a])}</kbd></div>`).join('');
  $('#scanstate').hidden = !CFG().autoScan;
}

function doneHTML() {
  const s = S.done.s;
  return `<div class="donecard"><span class="tick"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><div><h2>Venta finalizada</h2><p>N° ${nComp(s)} · ${fmt(s.total)} · ${MLBL[s.method]}${s.cliN ? ' a ' + esc(s.cliN) : ''}${s.n > 1 ? ' en ' + s.n + ' cuotas' : ''} · ${S.done.print ? 'imprimiendo factura…' : 'sin imprimir'}</p></div>${s.vuelto ? `<div class="vu"><small>Vuelto</small><b>${fmt(s.vuelto)}</b></div>` : ''}</div>`;
}

export function renderCart() {
  if (S.cart.length) S.done = null;
  const n = S.cart.length;
  const units = S.cart.reduce((a, c) => a + (nichoActual().esFraccionable(prod(c.id).unit) ? 1 : c.qty), 0);
  $('#cartwrap').innerHTML = n ? `<div class="panel cartlist">${S.cart.map((c, i) => {
    const p = prod(c.id);
    const u = nichoActual().unidadDe(p.unit);
    return `<div class="line">
   <div class="nm"><b>${p.em || '📦'} ${esc(p.name)}</b><small>${esc(p.code)} · ${c.pr != null ? `<s>${fmt(p.price)}</s> <span class="prc">${fmt(c.pr)}</span>` : fmt(p.price)}${u.sufijoPrecio || ' c/u'} · <button class="lnk" onclick="cambiarPrecio(${i})">${c.pr != null ? 'precio cambiado' : 'cambiar precio'}</button></small></div>
   <div class="qty">${u.esFraccionable ? `<span>${fmtCantidad(c.qty, p.unit)}</span><button class="lnk" onclick="pesar(${p.id},${i})">cambiar</button>` : `<button onclick="cant(${i},-1)">−</button><b>${c.qty}</b><button onclick="cant(${i},1)">+</button>`}<button class="lnk" onclick="quitar(${i})">quitar</button></div>
   <span class="pr">${fmt(cpr(c) * c.qty)}</span></div>`;
  }).join('')}</div>`
    : (S.done && Date.now() - S.done.t < 4400 ? doneHTML() : '<div class="cartempty"><span>🛒</span>El carrito está vacío. Escaneá un producto o escribí su nombre.</div>');

  $('#cunits').textContent = n ? units + (units === 1 ? ' producto' : ' productos') : '';
  $('#subt').textContent = fmt(subtotal());
  $('#total').textContent = fmt(subtotal());
  $('#cobrar').disabled = !n;
}

export function agregar(id) {
  const p = prod(id);
  if (!p) return;
  if (nichoActual().esFraccionable(p.unit)) return pesar(id);
  const c = S.cart.find(x => x.id === id);
  if (c) c.qty++;
  else S.cart.push({ id, qty: 1 });
  son('sumar');
  renderCart();
}

export function pesar(id, idx) {
  const p = prod(id);
  const u = nichoActual().unidadDe(p.unit);
  const cur = idx != null ? S.cart[idx].qty : '';
  const unitLabel = u.codigo === 'kg' ? 'Peso (kg)' : `Cantidad (${u.codigo})`;
  const unitDesc = u.codigo === 'kg' ? 'por kilo. Poné el peso de la balanza o el importe que pide el cliente.' : `por ${u.etiqueta.toLowerCase()}. Poné la cantidad o el importe que pide el cliente.`;
  const atajos = u.atajosCantidad.length ? u.atajosCantidad : [0.5, 1, 2, 5];

  modal(`<h2>${p.em || '📦'} ${esc(p.name)}</h2><p>${fmt(p.price)} ${unitDesc}</p>
 <div class="g2f"><label class="f">${unitLabel}<input id="kgv" type="number" step="${u.paso}" min="0" value="${cur}"></label>
 <label class="f">o importe ($)<input id="kgp" type="number" min="0" value="${cur ? Math.round(cur * p.price) : ''}"></label></div>
 <div class="quick">${atajos.map(v => `<button data-v="${v}">${fmtCantidad(v, p.unit)}</button>`).join('')}</div>
 <div class="err" id="kerr"></div>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" id="kok">${idx != null ? 'Guardar' : 'Agregar'}</button></div>`);

  const v = $('#kgv');
  const i = $('#kgp');
  v.oninput = () => { i.value = v.value ? Math.round(v.value * p.price) : ''; };
  i.oninput = () => { v.value = i.value ? r3(i.value / p.price) : ''; };
  $$('.quick button').forEach(b => {
    b.onclick = () => { v.value = b.dataset.v; v.oninput(); };
  });
  const ok = () => {
    const q = r3(+v.value);
    if (!(q > 0)) return $('#kerr').textContent = 'Poné una cantidad mayor a 0.';
    if (idx != null) {
      S.cart[idx].qty = q;
    } else {
      const c = S.cart.find(x => x.id === id);
      if (c) c.qty = r3(c.qty + q);
      else S.cart.push({ id, qty: q });
    }
    son('sumar');
    cerrarModal();
    renderCart();
  };
  $('#kok').onclick = ok;
  onEnter([v, i], ok);
}

export function cant(i, d) {
  S.cart[i].qty += d;
  if (S.cart[i].qty <= 0) S.cart.splice(i, 1);
  renderCart();
}

export function quitar(i) {
  S.cart.splice(i, 1);
  renderCart();
}

export function vaciar() {
  S.cart = [];
  renderCart();
}

/* ---- Escáner ---- */
let sIdx = 0;
let kt = [];
let scanTO = null;

function matches(q) {
  const clean = q.trim().toLowerCase();
  if (!clean) return [];
  return PA().filter(p => p.code.includes(clean) || p.name.toLowerCase().includes(clean)).slice(0, 7);
}

export function scanInput() {
  const v = $('#scan').value.trim();
  const now = performance.now();
  kt.push(now);
  if (kt.length > 40) kt.shift();
  clearTimeout(scanTO);

  if (CFG().autoScan && v) {
    const ex = PA().find(p => p.code === v);
    if (ex && /^\d+$/.test(v)) {
      $('#sugg').hidden = true;
      scanTO = setTimeout(() => {
        if ($('#scan').value.trim() === v) procesar(v);
      }, 45);
      return;
    }
    const L = kt.slice(-v.length);
    const rapido = L.length >= 6 && (L.at(-1) - L[0]) / (L.length - 1) < 35;
    if (/^\d{6,}$/.test(v) && rapido) {
      $('#sugg').hidden = true;
      scanTO = setTimeout(() => {
        if ($('#scan').value.trim() === v) procesar(v);
      }, 120);
      return;
    }
  }
  sugerir();
}

export function sugerir() {
  const v = $('#scan').value;
  const m = matches(v);
  const box = $('#sugg');
  sIdx = 0;
  if (!m.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.innerHTML = m.map((p, i) => {
    const u = nichoActual().unidadDe(p.unit);
    return `<button class="${i === 0 ? 'on' : ''} ${p.stock <= p.min ? 'low' : ''}" onmousedown="event.preventDefault();elegir(${p.id})">${p.em || '📦'} ${esc(p.name)}<span class="st">· ${p.stock <= p.min ? 'Quedan' : 'Stock'} ${fmtCantidad(p.stock, p.unit)}</span><b>${fmt(p.price)}${u.sufijoPrecio}</b></button>`;
  }).join('');
}

export function elegir(id) {
  $('#scan').value = '';
  kt = [];
  $('#sugg').hidden = true;
  agregar(id);
}

function procesar(v) {
  const ex = PA().find(p => p.code === v);
  if (ex) return elegir(ex.id);
  $('#scan').value = '';
  kt = [];
  $('#sugg').hidden = true;
  son('error');
  modal(`<div class="mic">🔎</div><h2>Producto no encontrado</h2><p>No hay ningún producto con el código <b>${esc(v)}</b> en ${esc(sucName(S.D.act))}. ¿Querés cargarlo ahora?</p>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">No</button><button class="btn pri" id="notfound-add">Cargar producto</button></div>`);
  $('#notfound-add').onclick = () => S.onFormProd?.(null, v, true);
}

export function scanKey(e) {
  const box = $('#sugg');
  const bs = $$('#sugg button');
  if (!box.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault();
    sIdx = (sIdx + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length;
    bs.forEach((b, i) => b.classList.toggle('on', i === sIdx));
    return;
  }
  if (e.key === 'Escape') {
    box.hidden = true;
    return;
  }
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  clearTimeout(scanTO);
  const v = $('#scan').value.trim();
  if (!v) return;
  if (PA().find(p => p.code === v)) return procesar(v);
  const m = matches(v);
  if (m.length && !box.hidden) return elegir(m[sIdx].id);
  procesar(v);
}

/* ---- Cobro ---- */
export function abrirCobro() {
  if (!S.cart.length || modalOn()) return;
  S.pay = { m: 'cash', n: (CFG().cuotas[0] || { n: 1 }).n, cash: '', tk: CFG().ticket };
  renderCobro();
}

function tagRec(m) {
  const c = CFG();
  if (m === 'cash') return 'Sin recargo';
  if (m === 'fiado') return 'Queda anotado';
  if (m === 'credit') return c.cuotas.length ? 'Elegí cuotas' : '—';
  const r = c.rec[m] || 0;
  return r ? '+' + r + '%' : 'Sin recargo';
}

export function renderCobro() {
  const c = cobro(subtotal(), S.pay.m, S.pay.n, CFG());
  const k = CFG().keys;
  const medios = mediosHabilitados(CFG());
  modal(`<h2>Cobrar</h2>
 <div class="due"><div><small>Total a cobrar</small><b>${fmt(c.total)}</b></div>
  <div class="bd">Subtotal ${fmt(c.sub)}<br>${c.pct ? `Recargo ${MLBL[S.pay.m]} ${c.pct}%: +${fmt(c.rec)}` : 'Sin recargo'}${c.n > 1 ? `<br><b style="font-size:15px;color:#fff;letter-spacing:0">${c.n} cuotas de ${fmt2(c.cuota)}</b>` : ''}</div></div>
 <div class="pm" style="grid-template-columns:repeat(${medios.length},1fr)">${medios.map(([m, l, ic]) => `<button class="${S.pay.m === m ? 'on' : ''}" onclick="setM('${m}')" ${!S.online && m === 'qr' ? 'disabled title="Necesita internet"' : ''}><span>${ic}</span>${l}<small>${!S.online && m === 'qr' ? 'Necesita internet' : tagRec(m)}</small>${k['m_' + m] ? `<kbd>${esc(k['m_' + m])}</kbd>` : ''}</button>`).join('')}</div>
 ${S.pay.m === 'credit' ? `<div class="cq">${CFG().cuotas.map(q => { const x = cobro(subtotal(), 'credit', q.n, CFG()); return `<button class="${S.pay.n === q.n ? 'on' : ''}" onclick="payCuota(${q.n})"><b>${q.n} ${q.n > 1 ? 'cuotas' : 'pago'}</b><small>${q.n > 1 ? q.n + ' × ' + fmt2(x.cuota) + ' · ' : ''}${q.r ? '+' + q.r + '%' : 'sin recargo'}<br>Total ${fmt(x.total)}</small></button>`; }).join('')}</div>` : ''}
 ${S.pay.m === 'fiado' ? fiadoCobro(c.total) : ''}
 ${S.pay.m === 'cash' ? `<label class="f">¿Con cuánto paga?<input id="cash" type="number" min="0" value="${S.pay.cash}" placeholder="${c.total}" oninput="payCashInput(this.value)"></label>
 <div class="quick"><button onclick="setCash(${c.total})">Justo</button>${[1000, 2000, 5000, 10000, 20000, 50000].filter(v => v >= c.total).slice(0, 4).map(v => `<button onclick="setCash(${v})">${fmt(v)}</button>`).join('')}</div><div class="chg" id="chg"></div>` : ''}
 <div class="fin">
  <button class="btn ${CFG().ticket ? 'ghost' : 'pri'} conf" onclick="confirmar(false)"><span>✓ Finalizar venta ${!CFG().ticket && k.confirm ? `<kbd>${esc(k.confirm)}</kbd>` : ''}</span><small>sin imprimir</small></button>
  <button class="btn ${CFG().ticket ? 'pri' : 'ghost'} conf" onclick="confirmar(true)"><span>🖨️ Imprimir factura ${CFG().ticket && k.confirm ? `<kbd>${esc(k.confirm)}</kbd>` : ''}</span><small>y finalizar venta</small></button>
 </div><button class="lnk back" onclick="cerrarModal()">Volver al carrito</button>`, true);

  if (S.pay.m === 'cash') vuelto();
  if (S.pay.m === 'fiado') {
    $$('.conf').forEach(b => { b.disabled = !S.pay.cli; });
    setTimeout(() => $('#fcli') && $('#fcli').focus(), 30);
  }
  $('#mb').onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && e.target.tagName !== 'BUTTON' && !$('.conf').disabled) {
      e.preventDefault();
      confirmar();
    }
  };
}

export function setM(m) {
  if ((!S.online && m === 'qr') || (m === 'fiado' && CFG().fiado === 'no')) return;
  S.pay.m = m;
  if (m === 'credit' && !CFG().cuotas.find(q => q.n === S.pay.n)) {
    S.pay.n = (CFG().cuotas[0] || { n: 1 }).n;
  }
  renderCobro();
}

export function payCuota(n) {
  S.pay.n = n;
  renderCobro();
}

export function payCashInput(val) {
  S.pay.cash = val;
  vuelto();
}

export function setCash(v) {
  $('#cash').value = v;
  S.pay.cash = v;
  vuelto();
}

function vuelto() {
  const t = cobro(subtotal(), S.pay.m, S.pay.n, CFG()).total;
  const v = S.pay.cash === '' ? t : +S.pay.cash;
  $('#chg').innerHTML = v >= t
    ? `Vuelto: <b style="color:var(--ok);font-size:22px">${fmt(v - t)}</b>`
    : `Faltan <b style="color:var(--ac)">${fmt(t - v)}</b>`;
  $$('.conf').forEach(b => { b.disabled = v < t; });
}

export function confirmar(print) {
  if (!S.pay || $('.conf')?.disabled) return;
  if (typeof print !== 'boolean') print = CFG().ticket;
  const cli = S.pay.m === 'fiado' ? (S.D.clientes || []).find(x => x.id === S.pay.cli) : null;
  if (S.pay.m === 'fiado') {
    if (!cli) return;
    const t = cobro(subtotal(), 'fiado', 0, CFG()).total;
    const sal = saldoCliente(S.D.fiado, cli.id);
    if (S.role !== 'own' && !S.pay.okd && (CFG().fiado === 'clave' || (cli.tope && sal + t > cli.tope))) {
      const p = S.pay;
      S.pay = null;
      return pedirAdmin(
        cli.tope && sal + t > cli.tope ? 'fiar por encima del límite' : 'fiar',
        () => {
          S.pay = p;
          S.pay.okd = true;
          confirmar(print);
        },
        true
      );
    }
  }

  const it = S.cart.map(c => {
    const p = prod(c.id);
    const o = { code: p.code, name: p.name, sec: p.sec, unit: p.unit, qty: c.qty, price: cpr(c), cost: sinCosto(p) ? null : p.cost };
    if (c.pr != null) {
      o.orig = p.price;
      o.mot = c.mot;
    }
    return o;
  });
  const c = cobro(subtotal(), S.pay.m, S.pay.n, CFG());
  const su = S.D.sucs.find(s => s.id === S.D.act);
  S.D.num[S.D.act] = S.D.num[S.D.act] || 1;
  const sale = {
    id: S.D.sales.reduce((a, s) => Math.max(a, s.id), 0) + 1,
    suc: S.D.act,
    num: S.D.num[S.D.act]++,
    ts: Date.now(),
    items: it,
    ...c,
    method: S.pay.m,
    user: quien(),
  };
  if (S.pay.m === 'cash') {
    sale.paga = S.pay.cash === '' ? sale.total : +S.pay.cash;
    sale.vuelto = sale.paga - sale.total;
  }
  if (cli) {
    sale.cli = cli.id;
    sale.cliN = cli.name;
    S.D.fiado = S.D.fiado || [];
    S.D.fiado.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      cli: cli.id,
      ts: sale.ts,
      tipo: 'venta',
      monto: sale.total,
      num: sale.num,
      suc: S.D.act,
      user: sale.user,
      upd: sale.ts,
    });
    sale.debe = saldoCliente(S.D.fiado, cli.id);
  }

  const bajos = [];
  S.cart.forEach(ci => {
    const p = prod(ci.id);
    const was = p.stock <= p.min;
    p.stock = r3(p.stock - ci.qty);
    if (!was && p.stock <= p.min) bajos.push(p);
  });

  son('venta');
  S.D.sales.push(sale);
  if (!S.online) {
    S.D.pend = S.D.pend || [];
    S.D.pend.push(sale.id);
  }
  guardar();
  S.cart = [];
  cerrarModal();
  renderRed();
  S.done = { s: sale, print, t: Date.now() };
  renderCart();
  setTimeout(() => {
    if (!S.cart.length && S.done && Date.now() - S.done.t >= 4400) renderCart();
  }, 4500);
  if (print) imprimir([sale]);
  bajos.forEach((p, i) => setTimeout(() => avisoReponer(p), 400 + i * 250));
}
