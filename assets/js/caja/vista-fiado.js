import { esc, fmt, hf, uid } from '../core/formato.js';
import { mapaSaldos, MVLBL, saldoCliente } from '../domain/fiado.js';
import { METHODS, MLBL } from '../domain/medios-pago.js';
import { $, $$, onEnter } from '../ui/dom.js';
import { cerrarModal, modal } from '../ui/modal.js';
import { toast } from '../ui/notificaciones.js';
import { son } from '../ui/sonidos.js';
import { guardar, quien, S } from './estado.js';
import { pedirAdmin } from './nube.js';
import { imprimirPago, nComp } from './tickets.js';

export const CL = () => S.D.clientes || (S.D.clientes = []);
export const MV = () => S.D.fiado || (S.D.fiado = []);
export const cliente = id => CL().find(c => c.id === id);
export const clisOrd = () => CL().filter(c => !c.baja).toSorted((a, b) => a.name.localeCompare(b.name, 'es'));

const enterOk = ok => onEnter($$('#mb input:not([type=checkbox])'), ok);

export function renderFiado() {
  const q = $('#clisearch').value.trim().toLowerCase();
  const sal = mapaSaldos(MV());
  const ult = {};
  const h = new Date();
  const mes = new Date(h.getFullYear(), h.getMonth(), 1).getTime();
  MV().forEach(m => {
    if (!m.anul && m.ts > (ult[m.cli] || 0)) ult[m.cli] = m.ts;
  });

  const T = clisOrd();
  const L = T.filter(c => !q || c.name.toLowerCase().includes(q) || (c.tel || '').includes(q))
    .toSorted((a, b) => (sal[b.id] || 0) - (sal[a.id] || 0));
  const deben = T.filter(c => (sal[c.id] || 0) > 0);

  $('#clikpi').innerHTML = `<div class="kpi hl"><small>Te deben en total</small><b>${fmt(deben.reduce((a, c) => a + sal[c.id], 0))}</b><span class="dl muted">${deben.length} ${deben.length === 1 ? 'cliente con deuda' : 'clientes con deuda'}</span></div>
 <div class="kpi"><small>Cobraste de deudas este mes</small><b>${fmt(MV().filter(m => m.tipo === 'pago' && !m.anul && m.ts >= mes).reduce((a, m) => a + m.monto, 0))}</b><span class="dl muted">en todas las sucursales</span></div>`;

  $('#clitable').innerHTML = '<tr><th>Cliente</th><th>Teléfono</th><th class="r">Debe</th><th class="r">Límite</th><th>Último movimiento</th><th></th></tr>'
    + L.slice(0, 300).map(c => {
      const s = sal[c.id] || 0;
      return `<tr><td><b>${esc(c.name)}</b></td><td class="muted">${esc(c.tel || '—')}</td><td class="r"><span class="pill ${s > 0 ? 'bad' : 'ok'}">${s > 0 ? fmt(s) : 'Al día'}</span></td><td class="r muted">${c.tope ? fmt(c.tope) : 'Sin límite'}</td><td class="muted">${ult[c.id] ? hf(ult[c.id]) : '—'}</td>
 <td class="r">${s > 0 ? `<button class="ib" onclick="cobrarDeuda('${c.id}')">💵 Cobrar</button> ` : ''}<button class="ib" onclick="verCliente('${c.id}')">Ver cuenta</button></td></tr>`;
    }).join('')
    + (L.length ? '' : `<tr><td colspan="6" style="text-align:center;padding:40px" class="muted">${T.length ? 'No hay clientes con ese nombre.' : 'Todavía no anotaste a nadie. Creá un cliente y, al cobrar, elegí «Fiado».'}</td></tr>`);
}

export function verCliente(id) {
  const c = cliente(id);
  const s = saldoCliente(MV(), id);
  const L = MV().filter(m => m.cli === id).toSorted((a, b) => b.ts - a.ts);
  const lk = S.role === 'own' ? '' : '🔒 ';
  modal(`<h2>${esc(c.name)}</h2><p>${c.tel ? 'Tel. ' + esc(c.tel) + ' · ' : ''}${c.tope ? 'Límite ' + fmt(c.tope) : 'Sin límite'}</p>
 <div class="due"><div><small>Debe</small><b>${fmt(Math.max(0, s))}</b></div><div class="bd">${L.length} ${L.length === 1 ? 'movimiento' : 'movimientos'}</div></div>
 <div class="tw" style="max-height:300px;overflow:auto"><table><tr><th>Fecha</th><th>Detalle</th><th class="r">Importe</th><th></th></tr>
 ${L.slice(0, 200).map(m => `<tr ${m.anul ? 'style="opacity:.5;text-decoration:line-through"' : ''}><td>${hf(m.ts)}</td><td>${MVLBL[m.tipo]}${m.tipo === 'pago' ? ' · ' + (MLBL[m.method] || '') : m.num ? ` · N° ${nComp(m)}` : ''}<br><small class="muted">${esc(m.user || '')}${m.nota ? ' · ' + esc(m.nota) : ''}${m.anul ? ' · anulado' : ''}</small></td><td class="r"><b style="color:${m.tipo === 'pago' ? 'var(--ok)' : 'inherit'}">${m.tipo === 'pago' ? '−' : '+'}${fmt(m.monto)}</b></td><td class="r">${m.anul ? '' : `<button class="ib" onclick="anularMovBtn('${m.id}')">${lk}Anular</button>`}</td></tr>`).join('') || '<tr><td colspan="4" class="muted" style="text-align:center;padding:24px">Sin movimientos todavía.</td></tr>'}</table></div>
 <div class="quick" style="margin-top:16px"><button onclick="anotarDeuda('${id}')">+ Anotar deuda del cuaderno</button><button onclick="editarCliBtn('${id}')">${lk}Editar</button><button onclick="borrarCliBtn('${id}')">${lk}Borrar</button></div>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cerrar</button>${s > 0 ? `<button class="btn pri" onclick="cobrarDeuda('${id}')">💵 Cobrar deuda</button>` : ''}</div>`, true);
}

export function anularMovBtn(id) {
  pedirAdmin('anular un movimiento', () => anularMov(id));
}

export function editarCliBtn(id) {
  pedirAdmin('editar clientes', () => formCliente(id));
}

export function borrarCliBtn(id) {
  pedirAdmin('borrar clientes', () => borrarCliente(id));
}

export function formCliente(id, alCrear, volver) {
  const c = id ? cliente(id) : { name: '', tel: '', tope: '' };
  const own = S.role === 'own' || !!id;
  modal(`<h2>${id ? 'Editar cliente' : 'Nuevo cliente'}</h2><p>Para anotarle lo que se lleva fiado y lo que va pagando.</p>
 <label class="f">Nombre<input id="cln" value="${esc(c.name)}" placeholder="Ej: Marta, la de la esquina" maxlength="60"></label>
 <div class="g2f"><label class="f">Teléfono <small>(opcional)</small><input id="clt" value="${esc(c.tel || '')}" maxlength="30"></label>
 ${own ? `<label class="f">Límite de deuda <small>(opcional)</small><input id="cll" type="number" min="0" value="${c.tope || ''}" placeholder="Sin límite"></label>` : ''}
 ${id ? '' : '<label class="f">Ya debe <small>(del cuaderno)</small><input id="cld" type="number" min="0" placeholder="$ 0"></label>'}</div>
 <div class="err" id="clerr"></div>
 <div class="act"><button class="btn ghost" id="clno">Cancelar</button><button class="btn pri" id="clok">${id ? 'Guardar cambios' : 'Crear cliente'}</button></div>`);
  $('#clno').onclick = volver || cerrarModal;
  const ok = () => {
    const name = $('#cln').value.trim().replace(/\s+/g, ' ');
    const now = Date.now();
    if (!name) return $('#clerr').textContent = 'Escribí el nombre.';
    if (CL().some(x => !x.baja && x.id !== id && x.name.toLowerCase() === name.toLowerCase())) {
      return $('#clerr').textContent = 'Ya hay un cliente con ese nombre. Agregale el apellido o un dato para distinguirlo.';
    }
    const d = { name, tel: $('#clt').value.trim(), upd: now };
    if (own) d.tope = Math.max(0, Math.round(+$('#cll').value || 0));
    let x = id ? cliente(id) : null;
    if (x) Object.assign(x, d);
    else {
      x = { id: uid(), tope: 0, ...d };
      CL().push(x);
      const deb = Math.round(+$('#cld').value || 0);
      if (deb > 0) MV().push({ id: uid(), cli: x.id, ts: now, tipo: 'saldo', monto: deb, suc: S.D.act, user: quien(), nota: 'Deuda anterior', upd: now });
    }
    guardar();
    toast(id ? 'Cliente actualizado' : 'Cliente creado: ' + name);
    if (alCrear) return alCrear(x);
    cerrarModal();
    S.onRender?.();
  };
  $('#clok').onclick = ok;
  enterOk(ok);
}

function borrarCliente(id) {
  const c = cliente(id);
  const s = saldoCliente(MV(), id);
  if (s) {
    return modal(`<h2>${esc(c.name)} todavía debe ${fmt(s)}</h2><p>Para borrarlo, primero cobrale la deuda o anulá los movimientos.</p><div class="act"><button class="btn pri" onclick="verCliente('${id}')">Volver a la cuenta</button></div>`);
  }
  modal(`<h2>¿Borrar a ${esc(c.name)}?</h2><p>Deja de aparecer en la lista. Está al día, así que no se pierde ninguna deuda.</p><div class="act"><button class="btn ghost" onclick="verCliente('${id}')">Cancelar</button><button class="btn pri" id="clb">Borrar</button></div>`);
  $('#clb').onclick = () => {
    Object.assign(cliente(id), { baja: true, upd: Date.now() });
    guardar();
    cerrarModal();
    S.onRender?.();
    toast('Cliente borrado');
  };
}

export function anotarDeuda(id) {
  modal(`<h2>Anotar deuda</h2><p>Para pasar lo que ${esc(cliente(id).name)} ya debía en el cuaderno. Las ventas nuevas se fían desde la caja.</p>
 <label class="f">Importe<input id="dm" type="number" min="1"></label><label class="f">Nota <small>(opcional)</small><input id="dn" maxlength="80" placeholder="Ej: Cuaderno de noviembre"></label>
 <div class="err" id="derr"></div><div class="act"><button class="btn ghost" onclick="verCliente('${id}')">Cancelar</button><button class="btn pri" id="dok">Anotar</button></div>`);
  const ok = () => {
    const m = Math.round(+$('#dm').value);
    if (!(m > 0)) return $('#derr').textContent = 'Poné un importe mayor a 0.';
    MV().push({ id: uid(), cli: id, ts: Date.now(), tipo: 'saldo', monto: m, suc: S.D.act, user: quien(), nota: $('#dn').value.trim(), upd: Date.now() });
    guardar();
    S.onRender?.();
    verCliente(id);
    toast('Deuda anotada');
  };
  $('#dok').onclick = ok;
  enterOk(ok);
}

export function cobrarDeuda(id) {
  const c = cliente(id);
  const s = saldoCliente(MV(), id);
  modal(`<h2>Cobrar deuda</h2><p>${esc(c.name)} debe <b>${fmt(s)}</b>.</p>
 <label class="f">¿Cuánto paga?<input id="pm" type="number" min="1" max="${s}"></label>
 <div class="quick"><button id="ptodo">Todo (${fmt(s)})</button><button id="pmit">La mitad</button></div>
 <label class="f">¿Cómo paga?<select id="pmet">${METHODS.filter(m => m[0] !== 'fiado').map(([k, l, ic]) => `<option value="${k}">${ic} ${l}</option>`).join('')}</select></label>
 <label class="chk"><input type="checkbox" id="pimp"><span>Imprimir comprobante del pago</span></label>
 <div class="err" id="perr"></div><div class="act"><button class="btn ghost" onclick="verCliente('${id}')">Cancelar</button><button class="btn pri" id="pok">Registrar pago</button></div>`);
  const inp = $('#pm');
  $('#ptodo').onclick = () => { inp.value = s; };
  $('#pmit').onclick = () => { inp.value = Math.round(s / 2); };
  const ok = () => {
    const m = Math.round(+inp.value);
    if (!(m > 0)) return $('#perr').textContent = 'Poné cuánto paga.';
    if (m > s) return $('#perr').textContent = `Debe ${fmt(s)}: no puede pagar más que eso.`;
    const mv = { id: uid(), cli: id, ts: Date.now(), tipo: 'pago', monto: m, method: $('#pmet').value, suc: S.D.act, user: quien(), upd: Date.now() };
    const imp = $('#pimp').checked;
    MV().push(mv);
    son('venta');
    guardar();
    cerrarModal();
    S.onRender?.();
    const r = saldoCliente(MV(), id);
    toast(`${c.name} pagó ${fmt(m)}. ${r > 0 ? 'Le queda ' + fmt(r) : 'Quedó al día'}`);
    if (imp) imprimirPago(mv, r, c.name);
  };
  $('#pok').onclick = ok;
  enterOk(ok);
}

function anularMov(id) {
  const m = MV().find(x => x.id === id);
  modal(`<h2>¿Anular este movimiento?</h2><p>${MVLBL[m.tipo]} de ${fmt(m.monto)} del ${hf(m.ts)}. ${m.tipo === 'pago' ? 'La deuda vuelve a subir.' : m.tipo === 'venta' ? 'Deja de sumar a la deuda, pero la venta sigue en Facturas.' : 'Deja de sumar a la deuda.'}</p>
 <div class="act"><button class="btn ghost" onclick="verCliente('${m.cli}')">Cancelar</button><button class="btn pri" id="anok">Anular</button></div>`);
  $('#anok').onclick = () => {
    Object.assign(MV().find(x => x.id === id), { anul: true, upd: Date.now() });
    guardar();
    S.onRender?.();
    verCliente(m.cli);
    toast('Movimiento anulado');
  };
}

export function fiadoCobro(total) {
  const L = clisOrd();
  const sal = mapaSaldos(MV());
  const c = S.pay.cli && cliente(S.pay.cli);
  const d = c ? (sal[c.id] || 0) : 0;
  const pasa = c && c.tope && d + total > c.tope;
  return `<label class="f" style="margin-bottom:10px">¿A quién le fiás?<select id="fcli" onchange="selectFiadoCli(this.value)"><option value="">${L.length ? 'Elegí el cliente…' : 'Todavía no hay clientes'}</option>${L.map(x => `<option value="${x.id}" ${S.pay.cli === x.id ? 'selected' : ''}>${esc(x.name)}${(sal[x.id] || 0) > 0 ? ' · debe ' + fmt(sal[x.id]) : ''}</option>`).join('')}</select></label>
 <div class="quick"><button onclick="clienteDesdeCobro()">+ Cliente nuevo</button></div>
 ${c ? `<div class="chg">${d > 0 ? `Debe ${fmt(d)}. ` : ''}Con esta venta queda debiendo <b>${fmt(d + total)}</b>${pasa ? `<br><b style="color:var(--ac)">Se pasa de su límite de ${fmt(c.tope)}${S.role === 'own' ? '' : ': hace falta la contraseña del dueño'}</b>` : ''}</div>` : ''}`;
}

export function selectFiadoCli(id) {
  S.pay.cli = id;
  S.onRenderCobro?.();
}

export function clienteDesdeCobro() {
  const p = S.pay;
  S.pay = null;
  const volver = c => {
    S.pay = p;
    if (c && c.id && c.upd) S.pay.cli = c.id;
    S.onRenderCobro?.();
  };
  formCliente(null, volver, () => volver());
}
