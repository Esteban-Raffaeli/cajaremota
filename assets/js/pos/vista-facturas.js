import { DAY, esc, fmt, fmtCantidad, hf, sod } from '../core/formato.js';
import { METHODS, MLBL } from '../domain/medios-pago.js';
import { $, $$ } from '../ui/dom.js';
import { modal } from '../ui/modal.js';
import { S, SA, sucName } from './estado.js';
import { imprimir, nComp, ticketHTML } from './tickets.js';

const REVTXT = {
  precio: 'Se cobró menos que el precio de lista sin tu contraseña.',
  fiado: 'Se fió por encima del límite, o sin la contraseña que pediste en Ajustes.',
  producto: 'Incluye un producto que no está en tu lista.',
  cliente: 'Se fió a un cliente que no está anotado: esa deuda no se sumó a ninguna cuenta.',
};

export function verRevisar(from, to, suc) {
  const L = S.D.sales.filter(s => s.rev && s.ts >= from && s.ts <= to && (!suc || s.suc === suc)).toReversed();
  modal(`<h2>🔎 Ventas para revisar</h2><p>Se guardaron igual, pero necesitaban tu contraseña y el servidor no la recibió. También puede pasar si el descuento se autorizó sin internet.</p>
 <div class="tw" style="max-height:360px;overflow:auto"><table><tr><th>Fecha</th><th>Cajero</th><th>Motivo</th><th class="r">Total</th><th></th></tr>
 ${L.slice(0, 200).map(s => `<tr><td>${hf(s.ts)}</td><td>${esc(s.user)}</td><td>${s.rev.map(r => REVTXT[r] || '').join('<br>')}</td><td class="r"><b>${fmt(s.total)}</b></td><td class="r"><button class="ib" onclick="verComp(${+s.id})">Ver</button></td></tr>`).join('')}</table></div>
 <div class="act"><button class="btn pri" onclick="cerrarModal()">Listo</button></div>`, true);
}

export function verCambios(from, to, suc) {
  const L = [];
  S.D.sales.forEach(s => {
    if (s.ts >= from && s.ts <= to && (!suc || s.suc === suc)) {
      s.items.forEach(i => {
        if (i.orig != null) L.push({ s, i });
      });
    }
  });
  L.reverse();
  const dif = L.reduce((a, x) => a + (x.i.price - x.i.orig) * x.i.qty, 0);
  modal(`<h2>🏷️ Precios cambiados en la venta</h2><p>${L.length} ${L.length === 1 ? 'cambio' : 'cambios'} en el período · diferencia total ${dif < 0 ? '−' : '+'}${fmt(Math.abs(dif))} contra el precio de lista.</p>
 <div class="tw" style="max-height:360px;overflow:auto"><table><tr><th>Fecha</th><th>Cajero</th><th>Producto</th><th class="r">Lista</th><th class="r">Cobrado</th><th>Motivo</th><th></th></tr>
 ${L.map(({ s, i }) => `<tr><td>${hf(s.ts)}</td><td>${esc(s.user)}</td><td>${esc(i.name)}${i.unit === 'kg' ? ' · ' + fmtCantidad(i.qty, 'kg') : i.qty > 1 ? ' ×' + i.qty : ''}</td><td class="r muted"><s>${fmt(i.orig)}</s></td><td class="r"><b>${fmt(i.price)}</b></td><td class="muted">${esc(i.mot || '')}</td><td class="r"><button class="ib" onclick="verComp(${s.id})">Ver</button></td></tr>`).join('')}</table></div>
 <div class="act"><button class="btn pri" onclick="cerrarModal()">Listo</button></div>`, true);
}

export function verComp(id) {
  const s = S.D.sales.find(x => x.id === id);
  if (!s) return;
  const ch = s.items.filter(i => i.orig != null);
  modal(`<h2>Comprobante N° ${nComp(s)}</h2><p>${hf(s.ts)} · ${esc(sucName(s.suc))}</p>${s.rev && S.role === 'own' ? `<div class="alert" style="margin-bottom:12px">🔎 <span><b>Para revisar</b><br><small>${s.rev.map(r => REVTXT[r] || '').join('<br>')}</small></span></div>` : ''}${ch.length && S.role === 'own' ? `<div class="alert" style="margin-bottom:12px;background:#fdf0d8;border-color:#f3dcae">🏷️ <span><b>${esc(s.user)} cambió ${ch.length === 1 ? 'un precio' : ch.length + ' precios'}</b><br><small class="muted">${ch.map(i => `${esc(i.name)}: ${fmt(i.orig)} → ${fmt(i.price)} (${esc(i.mot || 'sin motivo')})`).join('<br>')}</small></span></div>` : ''}${ticketHTML(s)}
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cerrar</button><button class="btn pri" onclick="imprimirPorId(${id})">🖨️ Imprimir</button></div>`);
}

export function imprimirPorId(id) {
  const s = S.D.sales.find(x => x.id === id);
  if (s) imprimir([s]);
}

export function renderFact() {
  const own = S.role === 'own';
  const per = own ? +$('#fper').value : 1;
  const q = $('#fsearch').value.trim().toLowerCase();
  const m = $('#fmet').value;
  const from = per ? sod(Date.now()) - (per - 1) * DAY : 0;

  $('#fper').hidden = !own;
  if ($('#fmet').options.length < 2) {
    $('#fmet').innerHTML += METHODS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
  }

  const L = SA()
    .filter(s => s.ts >= from && (!m || s.method === m) && (!q || nComp(s).includes(q) || (s.cliN || '').toLowerCase().includes(q) || s.items.some(i => i.name.toLowerCase().includes(q))))
    .toReversed();
  const V = L.slice(0, 150);
  S.fsel = new Set([...S.fsel].filter(id => L.some(s => s.id === id)));

  $('#ftable').innerHTML = `<tr><th style="width:36px"><input type="checkbox" onchange="selTodas(this.checked)" ${V.length && V.every(s => S.fsel.has(s.id)) ? 'checked' : ''}></th><th>Comprobante</th><th>Fecha y hora</th><th>Cajero</th><th>Productos</th><th>Medio de pago</th><th class="r">Total</th><th></th></tr>`
    + V.map(s => `<tr><td><input type="checkbox" data-id="${s.id}" ${S.fsel.has(s.id) ? 'checked' : ''} onchange="selF(${s.id},this.checked)"></td><td><b>${nComp(s)}</b></td><td>${hf(s.ts)}</td><td>${esc(s.user)}</td><td class="muted">${s.items.length} · ${esc(s.items[0].name)}${s.items.length > 1 ? '…' : ''}</td>
 <td>${MLBL[s.method]}${s.cliN ? ' · ' + esc(s.cliN) : ''}${s.n > 1 ? ' · ' + s.n + ' cuotas' : ''}</td><td class="r"><b>${fmt(s.total)}</b></td><td class="r"><button class="ib" onclick="verComp(${s.id})">Ver</button> <button class="ib" onclick="imprimirPorId(${s.id})">🖨️ Imprimir</button></td></tr>`).join('')
    + (V.length ? '' : '<tr><td colspan="8" style="text-align:center;padding:40px" class="muted">No hay comprobantes con ese filtro.</td></tr>');

  $('#fnote').textContent = `${L.length} comprobantes · ${fmt(L.reduce((a, s) => a + s.total, 0))} en total · ${sucName(S.D.act)}`
    + (L.length > 150 ? ' · se muestran los 150 más recientes' : '')
    + (own ? '' : ' · como empleado ves los de hoy');
  $('#fprint').disabled = !S.fsel.size;
  $('#fprint').textContent = S.fsel.size ? `🖨️ Imprimir seleccionadas (${S.fsel.size})` : 'Imprimir seleccionadas';
}

export function selF(id, on) {
  if (on) S.fsel.add(id);
  else S.fsel.delete(id);
  renderFact();
}

export function selTodas(on) {
  $$('#ftable input[data-id]').forEach(c => {
    const id = +c.dataset.id;
    if (on) S.fsel.add(id);
    else S.fsel.delete(id);
  });
  renderFact();
}

export function imprimirSel() {
  imprimir(S.D.sales.filter(s => S.fsel.has(s.id)));
}
