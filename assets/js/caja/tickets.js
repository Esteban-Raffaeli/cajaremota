import { esc, fmt, fmt2, fmtCantidad } from '../core/formato.js';
import { MLBL } from '../domain/medios-pago.js';
import { $ } from '../ui/dom.js';
import { S, sucName } from './estado.js';

export const nComp = s => String((S.D.sucs.find(x => x.id === s.suc) || { pv: s.suc }).pv).padStart(4, '0')
  + '-' + String(s.num).padStart(8, '0');

export function ticketHTML(s) {
  const b = S.D.biz;
  return `<div class="tk"><div class="c"><b>${esc(b.name.toUpperCase())}</b><br>${esc(sucName(s.suc))}<br>${esc(b.addr)}<br>CUIT ${esc(b.cuit)}${b.tel ? ' · Tel ' + esc(b.tel) : ''}</div><hr>
 <div class="rw"><span>Comprobante</span><span>N° ${nComp(s)}</span></div><div class="rw"><span>${new Date(s.ts).toLocaleString('es-AR')}</span><span>Cajero: ${esc(s.user)}</span></div><hr>
 ${s.items.map(i => `<div>${esc(i.name)}</div><div class="rw"><span>&nbsp; ${fmtCantidad(i.qty, i.unit)} x ${fmt(i.price)}</span><span>${fmt(i.price * i.qty)}</span></div>`).join('')}<hr>
 <div class="rw"><span>Subtotal</span><span>${fmt(s.sub)}</span></div>
 ${s.rec ? `<div class="rw"><span>Recargo ${MLBL[s.method]} ${s.pct}%</span><span>${fmt(s.rec)}</span></div>` : ''}
 <div class="rw" style="font-size:1.15em"><b>TOTAL</b><b>${fmt(s.total)}</b></div>
 <div class="rw"><span>${MLBL[s.method]}${s.n > 1 ? ' · ' + s.n + ' cuotas de ' + fmt2(s.cuota) : ''}</span><span>${s.paga ? fmt(s.paga) : ''}</span></div>
 ${s.cliN ? `<div class="rw"><span>A cuenta de</span><span>${esc(s.cliN)}</span></div><div class="rw"><span>Debe en total</span><span>${fmt(s.debe)}</span></div>` : ''}
 ${s.vuelto ? `<div class="rw"><span>Vuelto</span><span>${fmt(s.vuelto)}</span></div>` : ''}<hr>
 <div class="c">${esc(b.foot)}</div><div class="c s">Documento no válido como factura</div></div>`;
}

export function imprimir(list) {
  $('#print').innerHTML = list.map(ticketHTML).join('<div class="pb"></div>');
  setTimeout(() => window.print(), 60);
}

export function imprimirPago(m, queda, nombreCliente) {
  const b = S.D.biz;
  $('#print').innerHTML = `<div class="tk"><div class="c"><b>${esc(b.name.toUpperCase())}</b><br>${esc(sucName(m.suc))}</div><hr><div class="c"><b>PAGO DE CUENTA</b></div>
 <div class="rw"><span>${new Date(m.ts).toLocaleString('es-AR')}</span><span>${esc(m.user)}</span></div><div class="rw"><span>Cliente</span><span>${esc(nombreCliente)}</span></div><hr>
 <div class="rw" style="font-size:1.15em"><b>PAGÓ</b><b>${fmt(m.monto)}</b></div><div class="rw"><span>${MLBL[m.method]}</span><span></span></div><div class="rw"><span>Saldo que queda</span><span>${fmt(queda)}</span></div><hr><div class="c s">Documento no válido como factura</div></div>`;
  setTimeout(() => window.print(), 60);
}
