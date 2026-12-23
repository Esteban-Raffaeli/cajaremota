import { esc, fmt, hf } from '../core/formato.js';
import { mkCierre } from '../domain/cierres.js';
import { METHODS } from '../domain/medios-pago.js';
import { $ } from '../ui/dom.js';
import { modal } from '../ui/modal.js';
import { son } from '../ui/sonidos.js';
import { guardar, quien, S, SA, sucName } from './estado.js';

export function turno() {
  const from = S.D.lastClose[S.D.act] || 0;
  const L = SA().filter(s => s.ts > from);
  return { L, from, c: mkCierre(L, S.D.act, from, Date.now(), 0, '', 0, 0, S.D.fiado) };
}

export function renderCierre() {
  const own = S.role === 'own';
  const { c, from } = turno();
  const hist = S.D.cierres.filter(x => x.suc === S.D.act).slice(-8).toReversed();
  $('#v-cierre').innerHTML = `<div class="cc">
 <div class="panel"><h3>Turno actual <small>${esc(sucName(S.D.act))} · desde ${from ? hf(from) : 'el inicio'}</small></h3>
  <div class="big">${c.n} <span style="font-size:18px;font-weight:600;color:var(--mu)">${c.n === 1 ? 'venta' : 'ventas'}</span></div>
  ${own ? METHODS.filter(([k]) => k !== 'fiado' || c.by.fiado).map(([k, l]) => `<div class="mrow"><span>${k === 'fiado' ? 'Fiado (a cobrar)' : l}</span><b>${fmt(c.by[k])}</b></div>`).join('')
    + `<div class="mrow" style="border:0"><b>Total del turno</b><b style="font-size:22px">${fmt(c.total)}</b></div>`
    + (c.fcob ? `<div class="mrow" style="border:0;padding-top:0"><span>📒 Cobraste deudas<br><small class="muted">${fmt(c.fcash)} en efectivo, que tienen que estar en la caja</small></span><b>${fmt(c.fcob)}</b></div>` : '')
    : '<div class="note">Contá el efectivo que hay en la caja y anotalo. El sistema lo compara con las ventas y el dueño ve el resultado.</div>'}
  <label class="f" style="margin-top:12px">Efectivo contado en la caja<input id="cont" type="number" min="0" placeholder="$ 0"></label>
  <div class="err" id="cerr"></div>
  <button class="btn pri" style="width:100%;height:56px" onclick="cerrarCaja()" ${c.n || c.fcob ? '' : 'disabled'}>Cerrar caja</button>
 </div>
 <div class="panel"><h3>Cierres anteriores ${own ? '' : '<small>los montos los ve el dueño</small>'}</h3>
  ${hist.map(h => {
    const df = h.contado - h.esperado;
    return `<div class="mrow"><span>N° ${h.id} · ${hf(h.ts)}<br><small class="muted">${h.n} ventas · ${esc(h.user)}</small></span>${own ? `<span style="text-align:right"><b>${fmt(h.total)}</b><br><span class="pill ${df < 0 ? 'bad' : df > 0 ? '' : 'ok'}">${df === 0 ? 'Caja justa' : (df > 0 ? 'Sobran ' : 'Faltan ') + fmt(Math.abs(df))}</span></span>` : '<span class="pill ok">Cerrada ✓</span>'}</div>`;
  }).join('') || '<p class="muted">Todavía no hay cierres.</p>'}
 </div></div>`;
}

export function cerrarCaja() {
  const v = $('#cont').value;
  if (v === '') return $('#cerr').textContent = 'Anotá cuánto efectivo contaste (si no hay, poné 0).';
  const { L, from } = turno();
  const now = Date.now();
  const c = mkCierre(L, S.D.act, from, now, +v, quien(), (S.D.cierres.at(-1)?.id || 0) + 1, 0, S.D.fiado);
  son('venta');
  S.D.cierres.push(c);
  S.D.lastClose[S.D.act] = now;
  guardar();
  const df = c.contado - c.esperado;
  modal(`<div class="mic">✅</div><h2>Caja cerrada · N° ${c.id}</h2><p>${c.n} ventas en el turno. ${S.role === 'own' ? '' : 'El resumen con los montos quedó guardado para el dueño.'}</p>
 ${S.role === 'own' ? `<div class="mrow"><span>Efectivo esperado</span><b>${fmt(c.esperado)}</b></div><div class="mrow"><span>Efectivo contado</span><b>${fmt(c.contado)}</b></div><div class="mrow"><span>Diferencia</span><b style="color:${df < 0 ? 'var(--ac)' : 'var(--ok)'}">${df === 0 ? 'Caja justa' : (df > 0 ? '+' : '−') + fmt(Math.abs(df))}</b></div>` : ''}
 <div class="act"><button class="btn pri" onclick="cerrarModal();renderCierre()">Listo</button></div>`);
}
