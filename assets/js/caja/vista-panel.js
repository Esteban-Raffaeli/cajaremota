import { REAL } from '../core/env.js';
import { esc, fmt, r3 } from '../core/formato.js';
import { agruparMediosPago, calcularRangoPeriodo, calcularResumenPeriodo, calcularSerieTemporal } from '../domain/estadisticas.js';
import { mapaSaldos } from '../domain/fiado.js';
import { METHODS, MLBL } from '../domain/medios-pago.js';
import { costoItem, sinCosto } from '../domain/productos.js';
import { $ } from '../ui/dom.js';
import { S, sucName } from './estado.js';
import { clisOrd, MV } from './vista-fiado.js';

function delta(a, b) {
  if (!b) return '';
  const p = Math.round((a - b) / b * 100);
  return `<span class="dl ${p >= 0 ? 'up' : 'dn'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p)}% vs. período anterior</span>`;
}

export function setPeriod(p) {
  S.period = p;
  renderPanel();
}

export function setPsuc(id) {
  S.psuc = +id;
  renderPanel();
}

export function setTopBy(by) {
  S.topBy = by;
  renderPanel();
}

export function renderPanel() {
  const { now, from, prevFrom, prevTo } = calcularRangoPeriodo(S.period);
  const A = calcularResumenPeriodo(S.D.sales, from, now + 1, S.psuc);
  const B = calcularResumenPeriodo(S.D.sales, prevFrom, prevTo, S.psuc);
  const marg = A.v ? A.g / A.v : 0;

  let colsH = '';
  let xl = '';
  const serie = calcularSerieTemporal(S.D.sales, S.period, from, S.psuc);
  const mx = Math.max(1, ...serie.map(x => x.v));

  if (S.period === 1) {
    colsH = serie.map(x => `<div class="col" title="${x.hora} h · Ventas ${fmt(x.v)} · Ganancia ${fmt(x.v - x.c)}"><i class="g" style="height:${(x.v - x.c) / mx * 100}%"></i><i class="c" style="height:${x.c / mx * 100}%"></i></div>`).join('');
    xl = serie.map((x, i) => `<span>${(i + 7) % 3 === 0 ? x.hora + 'h' : ''}</span>`).join('');
  } else {
    colsH = serie.map(x => `<div class="col" title="${new Date(x.d).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' })} · Ventas ${fmt(x.v)} · Ganancia ${fmt(x.g)}"><i class="g" style="height:${x.g / mx * 100}%"></i><i class="c" style="height:${x.c / mx * 100}%"></i></div>`).join('');
    xl = serie.map((x, i) => `<span>${S.period === 7 || i % 5 === 0 || i === S.period - 1 ? new Date(x.d).toLocaleDateString('es-AR', S.period === 7 ? { weekday: 'short' } : { day: 'numeric', month: 'numeric' }) : ''}</span>`).join('');
  }

  const byP = {};
  A.L.forEach(s => s.items.forEach(i => {
    const o = byP[i.name] = byP[i.name] || { name: i.name, unit: i.unit, q: 0, v: 0, g: 0 };
    o.q += i.qty;
    o.v += i.price * i.qty;
    o.g += (i.price - costoItem(i)) * i.qty;
  }));
  const PR = Object.values(byP);
  const top = PR.toSorted((a, b) => (S.topBy === 'q' ? b.q - a.q : b.g - a.g)).slice(0, 8);
  const tmx = Math.max(1, ...top.map(x => (S.topBy === 'q' ? x.q : x.g)));

  const byS = {};
  A.L.forEach(s => s.items.forEach(i => {
    const o = byS[i.sec] = byS[i.sec] || { v: 0 };
    o.v += i.price * i.qty;
  }));
  const SE = Object.entries(byS).toSorted((a, b) => b[1].v - a[1].v);
  const smx = Math.max(1, ...SE.map(x => x[1].v));

  const byM = agruparMediosPago(A.L);
  const COL = ['var(--ac)', 'var(--ink)', '#c77d00', 'var(--tan)', '#2f8f4e', '#5b6bb5'];
  const tm = Object.values(byM).reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  const arcs = METHODS.map(([k], i) => {
    const f = byM[k] / tm;
    const s = `<circle r="15.9" cx="20" cy="20" fill="none" stroke="${COL[i]}" stroke-width="6" stroke-dasharray="${f * 100} ${100 - f * 100}" stroke-dashoffset="${25 - acc * 100}"><title>${MLBL[k]}: ${fmt(byM[k])}</title></circle>`;
    acc += f;
    return s;
  }).join('');

  const recT = A.L.reduce((a, s) => a + (s.rec || 0), 0);
  const HH = Array(24).fill(0);
  A.L.forEach(s => HH[new Date(s.ts).getHours()]++);
  const hr = HH.slice(8, 24);
  const hmx = Math.max(1, ...hr);
  const pk = hr.indexOf(Math.max(...hr)) + 8;
  const bajos = S.D.prods.filter(p => p.stock <= p.min && (!S.psuc || p.suc === S.psuc));
  const comp = S.D.sucs.map(su => {
    const r = calcularResumenPeriodo(S.D.sales, from, now + 1, su.id);
    return { su, v: r.v, g: r.g };
  });
  const cmx = Math.max(1, ...comp.map(x => x.v));

  const revN = S.D.sales.filter(s => s.rev && s.ts >= from && s.ts <= now && (!S.psuc || s.suc === S.psuc)).length;
  let chN = 0;
  let chD = 0;
  S.D.sales.forEach(s => {
    if (s.ts >= from && s.ts <= now && (!S.psuc || s.suc === S.psuc)) {
      s.items.forEach(i => {
        if (i.orig != null) {
          chN++;
          chD += (i.price - i.orig) * i.qty;
        }
      });
    }
  });
  const sal = mapaSaldos(MV());
  const Q = clisOrd().filter(c => (sal[c.id] || 0) > 0).toSorted((a, b) => sal[b.id] - sal[a.id]);
  const sc = S.D.prods.filter(p => sinCosto(p) && (!S.psuc || p.suc === S.psuc));

  $('#v-panel').innerHTML = `
 <div class="tbar"><div class="seg">${[[1, 'Hoy'], [7, '7 días'], [30, '30 días']].map(([v, l]) => `<button class="${S.period === v ? 'on' : ''}" onclick="setPeriod(${v})">${l}</button>`).join('')}</div>
 <select style="max-width:260px" onchange="setPsuc(this.value)"><option value="0">Todas las sucursales</option>${S.D.sucs.map(s => `<option value="${s.id}" ${S.psuc === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
 <span class="muted sp" style="font-size:13.5px">${REAL ? '' : 'Datos de ejemplo'}</span><a class="btn" href="dueno.html" style="text-decoration:none">📱 Ver en el celular</a></div>
 ${revN ? `<div class="alert" style="margin-bottom:18px">🔎 <span><b>${revN} ${revN > 1 ? 'ventas' : 'venta'} para revisar</b> <small>se hicieron sin tu contraseña.</small></span><b><button class="ib" onclick="verRevisar(${from},${now},${S.psuc || 0})">Ver detalle →</button></b></div>` : ''}
 ${chN ? `<div class="alert" style="margin-bottom:18px;background:#fdf0d8;border-color:#f3dcae">🏷️ <span><b>${chN} ${chN > 1 ? 'precios cambiados' : 'precio cambiado'} en la venta</b> <small class="muted">en este período · ${chD < 0 ? 'cobraste ' + fmt(-chD) + ' menos' : 'cobraste ' + fmt(chD) + ' más'} que el precio de lista.</small></span><b><button class="ib" onclick="verCambios(${from},${now},${S.psuc || 0})">Ver detalle →</button></b></div>` : ''}
 ${Q.length ? `<div class="alert" style="margin-bottom:18px">📒 <span><b>Te deben ${fmt(Q.reduce((a, c) => a + sal[c.id], 0))}</b> <small class="muted">${Q.length} ${Q.length > 1 ? 'clientes' : 'cliente'}: ${esc(Q.slice(0, 3).map(c => c.name).join(', '))}${Q.length > 3 ? '…' : ''}</small></span><b><button class="ib" onclick="go('fiado')">Ver fiado →</button></b></div>` : ''}
 ${sc.length ? `<div class="alert" style="margin-bottom:18px;background:#fdf0d8;border-color:#f3dcae">💲 <span><b>${sc.length} ${sc.length > 1 ? 'productos' : 'producto'} sin costo</b> <small class="muted">(${esc(sc.slice(0, 3).map(p => p.name).join(', '))}). Hasta que cargues el costo, esas ventas no suman a la ganancia.</small></span><b><button class="ib" onclick="go('prod')">Cargar costos →</button></b></div>` : ''}
 <div class="kpis">
  <div class="kpi"><small>Ventas</small><b>${fmt(A.v)}</b>${delta(A.v, B.v)}</div>
  <div class="kpi hl"><small>Ganancia</small><b>${fmt(A.g)}</b>${delta(A.g, B.g)}</div>
  <div class="kpi"><small>Margen de ganancia</small><b>${Math.round(marg * 100)}%</b><span class="dl muted">de cada $100 te quedan $${Math.round(marg * 100)}</span></div>
  <div class="kpi"><small>Tickets · promedio</small><b>${A.n}</b><span class="dl muted">${fmt(A.n ? A.v / A.n : 0)} por venta</span></div>
 </div>
 <div class="g2">
  <div class="panel"><h3>${S.period === 1 ? 'Ventas por hora' : 'Ventas por día'}<small>pasá el mouse para ver el detalle</small></h3>
   <div class="cols">${colsH}</div><div class="xl">${xl}</div>
   <div class="leg"><span><i style="background:var(--ac)"></i>Ganancia</span><span><i style="background:var(--tan)"></i>Costo de la mercadería</span></div></div>
  <div class="panel"><h3>Medios de pago<small>recargos cobrados: ${fmt(recT)}</small></h3><div class="donut"><svg viewBox="0 0 40 40" width="180" height="180">${arcs}<text x="20" y="19" text-anchor="middle" font-size="3.6" fill="var(--mu)">Vendido</text><text x="20" y="24" text-anchor="middle" font-size="3.4" font-weight="800" fill="var(--ink)">${fmt(tm)}</text></svg>
   <ul>${METHODS.map(([k, l], i) => `<li><i style="background:${COL[i]}"></i>${l}<b>${Math.round(byM[k] / tm * 100)}%</b></li>`).join('')}</ul></div></div>
 </div>
 ${!S.psuc && S.D.sucs.length > 1 ? `<div class="panel" style="margin-bottom:22px"><h3>Comparar sucursales</h3><div class="hb">${comp.map(x => `<div class="r" style="grid-template-columns:200px 1fr 130px 230px"><span>📍 ${esc(x.su.name)}</span><span class="tr"><i style="width:${x.v / cmx * 100}%"></i></span><span class="v">${fmt(x.v)}</span><span class="v" style="color:var(--ok)">${fmt(x.g)} de ganancia</span></div>`).join('')}</div></div>` : ''}
 <div class="g2b">
  <div class="panel"><h3>Lo que más ${S.topBy === 'q' ? 'se vende' : 'te hace ganar'}<span class="tabs"><button class="${S.topBy === 'gan' ? 'on' : ''}" onclick="setTopBy('gan')">Ganancia</button><button class="${S.topBy === 'q' ? 'on' : ''}" onclick="setTopBy('q')">Cantidad</button></span></h3>
   <div class="hb">${top.map(x => { const v = S.topBy === 'q' ? x.q : x.g; return `<div class="r"><span title="${esc(x.name)}">${esc(x.name)}</span><span class="tr"><i style="width:${v / tmx * 100}%"></i></span><span class="v">${S.topBy === 'q' ? (x.unit === 'kg' ? Math.round(x.q) + ' kg' : x.q + ' u.') : fmt(x.g)}</span></div>`; }).join('') || '<p class="muted">Sin ventas en este período.</p>'}</div></div>
  <div class="panel"><h3>Ventas por categoría</h3>
   <div class="hb">${SE.map(([k, o]) => `<div class="r"><span>${esc(k)}</span><span class="tr"><i style="width:${o.v / smx * 100}%;background:var(--ink)"></i></span><span class="v">${fmt(o.v)}</span></div>`).join('')}</div>
   ${S.period > 1 ? `<h3 style="margin-top:26px">Horarios con más clientes<small>pico: ${pk} a ${pk + 1} h</small></h3>
   <div class="cols" style="height:100px">${hr.map((n, i) => `<div class="col one ${i + 8 === pk ? 'pk' : ''}" title="${i + 8} h · ${n} ventas"><i style="height:${n / hmx * 100}%"></i></div>`).join('')}</div>
   <div class="xl">${hr.map((n, i) => `<span>${(i + 8) % 2 === 0 ? i + 8 : ''}</span>`).join('')}</div>` : ''}
  </div>
 </div>
 <div class="g2">
  <div class="panel tw"><h3>Rentabilidad por producto</h3><table>
   <tr><th>Producto</th><th class="r">Vendido</th><th class="r">Ventas</th><th class="r">Ganancia</th><th class="r">Margen</th></tr>
   ${PR.toSorted((a, b) => b.g - a.g).map(x => { const m = x.v ? x.g / x.v : 0; return `<tr><td>${esc(x.name)}</td><td class="r">${x.unit === 'kg' ? (Math.round(x.q * 10) / 10).toLocaleString('es-AR') + ' kg' : x.q}</td><td class="r">${fmt(x.v)}</td><td class="r"><b>${fmt(x.g)}</b></td><td class="r"><span class="pill ${m < .2 ? 'bad' : 'ok'}">${Math.round(m * 100)}%</span></td></tr>`; }).join('')}</table></div>
  <div class="panel"><h3>⚠️ Para reponer <small>${bajos.length} productos</small></h3>
   ${bajos.slice(0, 8).map(p => `<div class="alert">${p.em} ${esc(p.name)}${!S.psuc ? ` <small class="muted">· ${esc(sucName(p.suc))}</small>` : ''}<b style="color:var(--ac)">${p.unit === 'kg' ? r3(p.stock) + ' kg' : p.stock + ' u.'}</b></div>`).join('') || '<p class="muted">Todo con stock 👌</p>'}
   <h3 style="margin-top:26px">Últimos cierres de caja</h3>
   ${S.D.cierres.filter(h => !S.psuc || h.suc === S.psuc).slice(-4).toReversed().map(h => { const df = h.contado - h.esperado; return `<div class="alert">N° ${h.id} · ${new Date(h.ts).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' })} <small class="muted">${esc(sucName(h.suc))}</small><b><span class="pill ${df < 0 ? 'bad' : 'ok'}">${df === 0 ? 'Justa' : (df > 0 ? '+' : '−') + fmt(Math.abs(df))}</span></b></div>`; }).join('')}
  </div>
 </div>`;
}
