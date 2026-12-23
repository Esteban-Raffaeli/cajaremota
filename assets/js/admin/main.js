import { REAL_ADMIN } from '../core/env.js';
import { DAY, dias, esc, fd, fdh, fmt, ini, ym } from '../core/formato.js';
import { crearClienteApi } from '../core/http.js';
import { borrarClaves, guardarJson, guardarTexto, leerJson, leerTexto } from '../core/storage.js';
import { generarDatosDemoAdmin } from '../domain/seed.js';
import { $, $$, bajarBlob, registrarAcciones } from '../ui/dom.js';

const REAL = REAL_ADMIN;
const KEY = 'sv_admin_v1';
const AVISOS = 'sv_avisos';

const EST = {
  prueba: ['En prueba', '#2563c9'],
  activa: ['Activa', '#1f8a4c'],
  morosa: ['Pago pendiente', '#b86e00'],
  pausada: ['Pausada', '#a89580'],
  cancelada: ['Cancelada', '#e63b2e'],
};

let A = null;
if (REAL) {
  A = { cfg: { precio: 0, suc: 0, prueba: 30, gracia: 5 }, clientes: [], pagos: [], msgs: [], tickets: [], log: [], sinVerificar: 0 };
} else {
  A = leerJson(KEY, null);
  if (!A || !A.clientes) A = generarDatosDemoAdmin();
}

function guardar() {
  if (!REAL) guardarJson(KEY, A);
}

let ultimoLog = '';
function log(t) {
  ultimoLog = t;
  A.log.push({ ts: Date.now(), txt: t });
  guardar();
}

let TOKEN = leerTexto('cr_admin');
const apiPost = crearClienteApi({
  baseUrl: '../api/',
  getToken: () => TOKEN,
});

async function api(accion, datos = {}) {
  const j = await apiPost('admin.php', { accion, ...datos });
  if (j.status === 401 && accion !== 'entrar' && accion !== 'codigo') {
    TOKEN = null;
    borrarClaves(['cr_admin']);
    $('#app').hidden = true;
    $('#login').hidden = false;
    loginPaso(1);
    $('#lerr').textContent = j.error || 'Volvé a ingresar.';
  }
  return j;
}

async function cargar() {
  if (!REAL) return true;
  const j = await api('datos').catch(() => null);
  if (!j || !j.ok) {
    if (j && j.error) toast(j.error);
    return false;
  }
  A = j.A;
  return true;
}

async function srv(accion, datos, id) {
  if (!REAL) return;
  const j = await api(accion, { ...datos, txt: datos.txt ?? ultimoLog }).catch(() => ({ ok: false, error: 'No hay conexión con el servidor.' }));
  if (!j.ok) toast('⚠️ ' + (j.error || 'No se pudo guardar'));
  await cargar();
  refrescar(id);
  return j;
}

const datosCli = c => ({ id: c.id, estado: c.estado, vence: c.vence, motivo: c.motivo || '', notas: c.notas || '', auto: c.auto });
const cli = id => A.clientes.find(c => c.id === id);

function vencimientos() {
  const now = Date.now();
  A.clientes.forEach(c => {
    if ((c.estado === 'activa' || c.estado === 'prueba') && c.vence < now) c.estado = 'morosa';
  });
}

const IC = {
  resumen: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  clientes: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-4-5.6"/>',
  pagos: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  mensajes: '<path d="M4 4h16v12H8l-4 4z"/><path d="M8 9h8M8 12h5"/>',
  soporte: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.3 2.4c-.5.2-.8.6-.8 1.1v.5M12 16.5h.01"/>',
  actividad: '<path d="M12 8v4l3 2"/><circle cx="12" cy="12" r="9"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
};
const TIT = {
  resumen: 'Resumen',
  clientes: 'Clientes y suscripciones',
  pagos: 'Pagos',
  mensajes: 'Mensajes a clientes',
  soporte: 'Soporte',
  actividad: 'Actividad',
  ajustes: 'Ajustes',
};

let view = 'resumen';
let fEst = 'todas';
let q = '';
let pMes = 'todos';
let pEst = 'todos';
let tkSel = null;

function renderNav() {
  const ab = A.tickets.filter(t => t.estado === 'abierto').length;
  const mo = A.clientes.filter(c => c.estado === 'morosa').length;
  $('#nav').innerHTML = Object.keys(TIT).map(k => `<button class="nav ${view === k ? 'on' : ''}" onclick="go('${k}')"><svg viewBox="0 0 24 24">${IC[k]}</svg>${TIT[k]}${k === 'soporte' && ab ? `<b>${ab}</b>` : ''}${k === 'clientes' && mo ? `<b title="con pago pendiente">${mo}</b>` : ''}</button>`).join('');
  $('#fprecio').textContent = fmt(A.cfg.precio);
  $('#fsuc').textContent = fmt(A.cfg.suc);
}

function go(v) {
  view = v;
  $('#tt').textContent = TIT[v];
  render();
  scrollTo(0, 0);
}

function render() {
  vencimientos();
  renderNav();
  ({ resumen: vResumen, clientes: vClientes, pagos: vPagos, mensajes: vMensajes, soporte: vSoporte, actividad: vActividad, ajustes: vAjustes })[view]();
}

const pill = e => `<span class="pill p-${e}">${EST[e][0]}</span>`;
const abono = c => A.cfg.precio + (c.sucs - 1) * A.cfg.suc;

function vResumen() {
  const now = Date.now();
  const C = A.clientes;
  const by = k => C.filter(c => c.estado === k);
  const act = by('activa');
  const mrr = act.reduce((a, c) => a + abono(c), 0);
  const m0 = new Date();
  m0.setDate(1);
  m0.setHours(0, 0, 0, 0);
  const ok = A.pagos.filter(p => p.estado === 'aprobado');
  const mes = ok.filter(p => p.ts >= m0.getTime()).reduce((a, p) => a + p.monto, 0);
  const meses = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(m0);
    d.setMonth(d.getMonth() - 11 + i);
    const e = new Date(d);
    e.setMonth(e.getMonth() + 1);
    return { d, v: ok.filter(p => p.ts >= d && p.ts < e).reduce((a, p) => a + p.monto, 0) };
  });
  const mx = Math.max(1, ...meses.map(x => x.v));
  const prox = C.filter(c => (c.estado === 'activa' || c.estado === 'prueba') && c.vence - now < 8 * DAY).toSorted((a, b) => a.vence - b.vence);
  const altas = C.toSorted((a, b) => b.alta - a.alta).slice(0, 6);
  const pr = by('prueba');
  const mo = by('morosa');
  const conv = C.filter(c => now - c.alta > 30 * DAY);
  const convR = conv.length ? Math.round(conv.filter(c => c.estado !== 'cancelada').length / conv.length * 100) : 0;

  $('#view').innerHTML = `
 <div class="kpis">
  <div class="kpi hl"><small>Ingreso mensual (suscripciones activas)</small><b>${fmt(mrr)}</b><span>${act.length} clientes pagando</span></div>
  <div class="kpi"><small>Cobrado este mes</small><b>${fmt(mes)}</b><span>${ok.filter(p => p.ts >= m0.getTime()).length} pagos aprobados</span></div>
  <div class="kpi"><small>En prueba gratis</small><b>${pr.length}</b><span>${pr.filter(c => c.vence - now < 7 * DAY).length} terminan esta semana</span></div>
  <div class="kpi"><small>Con pago pendiente</small><b style="color:${mo.length ? 'var(--warn)' : 'inherit'}">${mo.length}</b><span>${fmt(mo.reduce((a, c) => a + abono(c), 0))} sin cobrar</span></div>
 </div>
 <div class="g2">
  <div class="panel"><h3>Lo que cobraste por mes<small>pagos aprobados con Mercado Pago</small></h3>
   <div class="cols">${meses.map(x => `<div title="${x.d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })}: ${fmt(x.v)}"><em>${x.v ? Math.round(x.v / 1000) + 'k' : ''}</em><i style="height:${x.v / mx * 100}%"></i><small>${x.d.toLocaleDateString('es-AR', { month: 'short' }).replace('.', '')}</small></div>`).join('')}</div></div>
  <div class="panel"><h3>Tus clientes<small>${C.length} cuentas</small></h3>
   <div class="stack">${Object.entries(EST).map(([k, [l, c]]) => `<i style="width:${by(k).length / (C.length || 1) * 100}%;background:${c}" title="${l}"></i>`).join('')}</div>
   <div class="legend">${Object.entries(EST).map(([k, [l, c]]) => `<span><i style="background:${c}"></i>${l}<b>${by(k).length}</b></span>`).join('')}</div>
   <p class="note" style="margin:18px 0 0">De los que ya pasaron el mes de prueba, <b style="color:var(--ink)">${convR}%</b> siguen con vos.</p></div>
 </div>
 <div class="g2b">
  <div class="panel"><h3>Vencen en los próximos 7 días<small>${prox.length}</small></h3><div class="list">${prox.map(c => `<div class="row click" onclick="verCli(${c.id})" style="cursor:pointer"><span class="av">${ini(c.local)}</span><span class="t"><b>${esc(c.local)}</b><small>${c.estado === 'prueba' ? 'Termina la prueba' : 'Renueva'} el ${fd(c.vence)} · ${c.auto ? 'pago automático' : 'sin pago automático'}</small></span>${pill(c.estado)}</div>`).join('') || '<p class="empty">Nada vence esta semana.</p>'}</div></div>
  <div class="panel"><h3>Últimas altas</h3><div class="list">${altas.map(c => `<div class="row" onclick="verCli(${c.id})" style="cursor:pointer"><span class="av">${ini(c.local)}</span><span class="t"><b>${esc(c.local)}</b><small>${esc(c.dueno)} · ${esc(c.ciudad)} · ${fd(c.alta)}</small></span>${pill(c.estado)}</div>`).join('')}</div></div>
 </div>`;
}

function setEstadoFiltro(k) {
  fEst = k;
  render();
}

function vClientes() {
  const qq = q.trim().toLowerCase();
  const L = A.clientes
    .filter(c => (fEst === 'todas' || c.estado === fEst) && (!qq || [c.local, c.dueno, c.mail, c.ciudad, c.cuit].join(' ').toLowerCase().includes(qq)))
    .toSorted((a, b) => a.vence - b.vence);
  const n = k => A.clientes.filter(c => k === 'todas' || c.estado === k).length;

  $('#view').innerHTML = `
 <div class="tbar"><input id="q" placeholder="Buscar por local, dueño, correo, ciudad o CUIT" value="${esc(q)}"><span class="sp muted">${L.length} de ${A.clientes.length}</span><button class="btn ghost sm" onclick="exportCli()">Descargar CSV</button></div>
 <div class="chips">${[['todas', 'Todas'], ...Object.entries(EST).map(([k, v]) => [k, v[0]])].map(([k, l]) => `<button class="chip ${fEst === k ? 'on' : ''}" onclick="setEstadoFiltro('${k}')">${l}<i>${n(k)}</i></button>`).join('')}</div>
 <div class="panel tw" style="padding:8px 16px"><table><thead><tr><th>Local</th><th>Dueño</th><th>Estado</th><th class="r">Abono</th><th>Vence / renueva</th><th>Pago automático</th><th>Último ingreso</th></tr></thead><tbody>
 ${L.map(c => {
    const d = dias(c.vence);
    return `<tr class="click" onclick="verCli(${c.id})"><td><b>${esc(c.local)}</b><small>${esc(c.ciudad)} · ${c.sucs} ${c.sucs > 1 ? 'sucursales' : 'sucursal'}</small></td><td>${esc(c.dueno)}<small>${esc(c.mail)}</small></td><td>${pill(c.estado)}</td><td class="r">${c.estado === 'cancelada' ? '<span class="muted">—</span>' : fmt(abono(c))}</td>
 <td>${fd(c.vence)}<small style="color:${d < 0 && c.estado !== 'cancelada' ? 'var(--ac)' : 'var(--mu)'}">${c.estado === 'cancelada' ? 'dada de baja' : d < 0 ? 'venció hace ' + (-d) + ' días' : d === 0 ? 'hoy' : 'en ' + d + ' días'}</small></td>
 <td>${c.auto ? '<span class="pill p-activa">Activado</span>' : '<span class="muted">No</span>'}</td><td class="muted">${fdh(c.ult)}</td></tr>`;
  }).join('') || '<tr><td colspan="7" class="empty">No hay clientes con ese filtro.</td></tr>'}
 </tbody></table></div>`;
  const i = $('#q');
  i.oninput = () => {
    q = i.value;
    vClientes();
    const n2 = $('#q');
    n2.focus();
    n2.setSelectionRange(q.length, q.length);
  };
}

function verCli(id) {
  const c = cli(id);
  if (!c) return;
  const P = A.pagos.filter(p => p.cli === id).toReversed();
  const tot = P.filter(p => p.estado === 'aprobado').reduce((a, p) => a + p.monto, 0);
  const d = dias(c.vence);
  const est = c.estado;
  $('#din').innerHTML = `<div class="dh"><span class="av">${ini(c.local)}</span><div><h2>${esc(c.local)}</h2><div style="margin-top:6px">${pill(est)} <span class="muted" style="font-size:14px">· cliente desde ${fd(c.alta)}</span></div></div><button class="x" onclick="cerrarDrawer()" aria-label="Cerrar">✕</button></div>
 <div class="panel"><h3>Suscripción</h3><div class="kv">
  <span>Plan</span><b>CajaRemota · ${c.sucs} ${c.sucs > 1 ? 'sucursales' : 'sucursal'}</b>
  <span>Abono</span><b>${fmt(abono(c))} por mes</b>
  <span>${est === 'prueba' ? 'Termina la prueba' : est === 'cancelada' ? 'Dada de baja' : 'Vence / renueva'}</span><b>${fd(c.vence)} <span class="muted" style="font-weight:400">${est === 'cancelada' ? '' : d < 0 ? '(venció hace ' + (-d) + ' días)' : '(en ' + d + ' días)'}</span></b>
  <span>Pago automático</span><b>${c.auto ? 'Activado en Mercado Pago' : 'No'}</b>
  ${c.motivo ? `<span>Motivo</span><b>${esc(c.motivo)}</b>` : ''}
  <span>Total pagado</span><b>${fmt(tot)}</b></div>
  <div class="acts" style="margin-top:18px">
   ${est !== 'cancelada' ? `<button class="btn sm" onclick="aplazar(${id})">⏳ Aplazar vencimiento</button>` : ''}
   ${est === 'morosa' || est === 'prueba' || est === 'activa' ? `<button class="btn sm" onclick="pagoManual(${id})">💵 Registrar pago</button>` : ''}
   ${est === 'activa' || est === 'morosa' || est === 'prueba' ? `<button class="btn sm ghost" onclick="pausar(${id})">⏸ Pausar</button>` : ''}
   ${est === 'pausada' || est === 'cancelada' ? `<button class="btn sm" onclick="reactivar(${id})">▶ Reactivar</button>` : ''}
   ${est !== 'cancelada' ? `<button class="btn sm danger" onclick="cancelar(${id})">Cancelar suscripción</button>` : ''}
  </div></div>
 <div class="panel sec"><h3>Datos del cliente</h3><div class="kv">
  <span>Dueño</span><b>${esc(c.dueno)}</b><span>Correo</span><b>${esc(c.mail)}</b><span>Teléfono</span><b>${esc(c.tel)}</b><span>CUIT</span><b>${esc(c.cuit)}</b><span>Rubro</span><b>${esc(c.rubro)}</b><span>Ciudad</span><b>${esc(c.ciudad)}</b><span>Último ingreso</span><b>${fdh(c.ult)}</b><span>Ventas por día</span><b>~${c.ventas}</b></div>
  <div class="acts" style="margin-top:16px"><button class="btn sm ghost" onclick="cerrarDrawer();escribirA(${id})">✉️ Enviarle un mensaje</button></div></div>
 <div class="panel sec"><h3>Pagos<small>${P.length}</small></h3>${P.length ? `<table><tbody>${P.map(p => `<tr><td>${fd(p.ts)}<small>${esc(p.medio)} · MP ${p.mp}</small></td><td><span class="pill p-${p.estado}">${p.estado[0].toUpperCase() + p.estado.slice(1)}</span></td><td class="r"><b>${fmt(p.monto)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="margin:0">Todavía no pagó: está en el mes de prueba.</p>'}</div>
 <div class="panel sec"><h3>Notas internas<small>solo las ves vos</small></h3><textarea id="nt" rows="3" placeholder="Ej: llamó para pedir más tiempo, paga el 10.">${esc(c.notas)}</textarea><div class="acts" style="margin-top:10px"><button class="btn sm" onclick="guardarNota(${id})">Guardar nota</button></div></div>
 <div class="panel sec" style="border-color:#f4c7c0"><h3 style="color:var(--ac)">Zona peligrosa</h3><p class="muted" style="margin:0 0 14px;font-size:14px">Eliminar la cuenta borra el usuario, sus productos y sus ventas. Los pagos quedan en tu registro.</p><button class="btn sm danger" onclick="eliminar(${id})">Eliminar cuenta</button></div>`;
  $('#drawer').classList.add('on');
}

const cerrarDrawer = () => $('#drawer').classList.remove('on');

function guardarNota(id) {
  cli(id).notas = $('#nt').value.trim();
  guardar();
  toast('Nota guardada');
  srv('cliente', { ...datosCli(cli(id)), txt: 'Guardaste una nota de ' + cli(id).local }, id);
}

const refrescar = id => {
  render();
  if (id && cli(id) && $('#drawer').classList.contains('on')) verCli(id);
};

function modal(h, w) {
  $('#mb').className = 'mb' + (w ? ' wide' : '');
  $('#mb').innerHTML = h;
  $('#modal').classList.add('on');
}

const cerrarModal = () => $('#modal').classList.remove('on');

let tt;
function toast(t) {
  const e = $('#toast');
  e.textContent = t;
  e.classList.add('on');
  clearTimeout(tt);
  tt = setTimeout(() => e.classList.remove('on'), 3000);
}

function aplazar(id) {
  const c = cli(id);
  let n = 7;
  modal(`<h2>Aplazar vencimiento</h2><p>${esc(c.local)} vence el <b>${fd(c.vence)}</b>. Le das más días sin cobrarle${c.estado === 'morosa' ? ' y vuelve a quedar activa' : ''}.</p>
 <div class="opts">${[3, 7, 15, 30].map(d => `<button data-d="${d}" class="${d === 7 ? 'on' : ''}">${d} días</button>`).join('')}</div>
 <label class="f">O elegí la nueva fecha<input id="ad" type="date"></label>
 <label class="f">Motivo <small>(queda en la actividad)</small><input id="am" placeholder="Ej: pidió unos días porque cobra a fin de mes"></label>
 <p class="note" id="anew"></p>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" id="aok">Aplazar</button></div>`);
  const base = Math.max(c.vence, c.estado === 'morosa' ? Date.now() : c.vence);
  const calc = () => {
    const v = $('#ad').value ? new Date($('#ad').value + 'T12:00').getTime() : base + n * DAY;
    $('#anew').innerHTML = 'Nuevo vencimiento: <b style="color:var(--ink)">' + fd(v) + '</b>';
    return v;
  };
  $$('.opts button').forEach(b => {
    b.onclick = () => {
      n = +b.dataset.d;
      $('#ad').value = '';
      $$('.opts button').forEach(x => x.classList.toggle('on', x === b));
      calc();
    };
  });
  $('#ad').oninput = () => {
    $$('.opts button').forEach(x => x.classList.remove('on'));
    calc();
  };
  calc();
  $('#aok').onclick = () => {
    const v = calc();
    if (v <= Date.now()) return toast('La fecha tiene que ser futura');
    c.vence = v;
    if (c.estado === 'morosa') c.estado = 'activa';
    const m = $('#am').value.trim();
    log(`Aplazaste ${esc(c.local)} hasta el ${fd(v)}${m ? ' · ' + esc(m) : ''}`);
    srv('cliente', datosCli(c), id);
    cerrarModal();
    toast('Vencimiento aplazado al ' + fd(v));
    refrescar(id);
  };
}

function pagoManual(id) {
  const c = cli(id);
  modal(`<h2>Registrar un pago</h2><p>Para cuando ${esc(c.local)} te paga por fuera de Mercado Pago (efectivo o transferencia). Se suma un mes a su suscripción.</p>
 <label class="f">Monto<input id="pm" type="number" value="${abono(c)}"></label><label class="f">Cómo pagó<select id="pmm"><option>Transferencia</option><option>Efectivo</option></select></label>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" id="pok">Registrar</button></div>`);
  $('#pok').onclick = () => {
    const m = +$('#pm').value;
    if (!(m > 0)) return toast('Poné el monto');
    const medio = $('#pmm').value + ' (manual)';
    A.pagos.push({ id: Math.max(0, ...A.pagos.map(p => p.id)) + 1, cli: id, local: c.local, ts: Date.now(), monto: m, medio, estado: 'aprobado', mp: '—' });
    c.vence = Math.max(c.vence, Date.now()) + 30 * DAY;
    c.estado = 'activa';
    log(`Registraste un pago de ${fmt(m)} de ${esc(c.local)}`);
    srv('pago', { id, monto: m, medio }, id);
    cerrarModal();
    toast('Pago registrado');
    refrescar(id);
  };
}

function pausar(id) {
  const c = cli(id);
  modal(`<h2>Pausar ${esc(c.local)}</h2><p>Mientras esté pausada no se le cobra y no puede entrar a la caja. Sus datos quedan guardados.</p><label class="f">Motivo<input id="pmo" placeholder="Ej: cerró por vacaciones"></label>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" id="pok">Pausar</button></div>`);
  $('#pok').onclick = () => {
    c.estado = 'pausada';
    c.auto = false;
    c.motivo = $('#pmo').value.trim() || 'Pausada por el administrador';
    log(`Pausaste ${esc(c.local)}`);
    srv('cliente', datosCli(c), id);
    cerrarModal();
    toast('Suscripción pausada');
    refrescar(id);
  };
}

function reactivar(id) {
  const c = cli(id);
  modal(`<h2>Reactivar ${esc(c.local)}</h2><p>Vuelve a poder usar el sistema. ¿Hasta cuándo queda habilitada?</p>
 <label class="radio"><input type="radio" name="rv" value="7" checked><span><b>7 días para que pague</b><small>Le llega el aviso de pago</small></span></label>
 <label class="radio"><input type="radio" name="rv" value="30"><span><b>30 días</b><small>Por ejemplo, si ya te pagó por fuera</small></span></label>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" id="pok">Reactivar</button></div>`);
  $('#pok').onclick = () => {
    const n = +$('input[name=rv]:checked').value;
    c.estado = 'activa';
    c.vence = Date.now() + n * DAY;
    delete c.motivo;
    log(`Reactivaste ${esc(c.local)} por ${n} días`);
    srv('cliente', datosCli(c), id);
    cerrarModal();
    toast('Cuenta reactivada');
    refrescar(id);
  };
}

function cancelar(id) {
  const c = cli(id);
  modal(`<h2>Cancelar la suscripción</h2><p>${esc(c.local)} · ${esc(c.dueno)}. Se apaga el pago automático en Mercado Pago y no se le vuelve a cobrar.</p>
 <label class="radio"><input type="radio" name="cw" value="fin" checked><span><b>Al terminar el período</b><small>Puede seguir usándolo hasta el ${fd(Math.max(c.vence, Date.now()))}</small></span></label>
 <label class="radio"><input type="radio" name="cw" value="ya"><span><b>Ahora mismo</b><small>Deja de poder entrar hoy</small></span></label>
 <label class="f">Motivo<select id="cm"><option>Lo pidió el cliente</option><option>Falta de pago</option><option>Cerró el local</option><option>Se pasó a otro sistema</option><option>Otro</option></select></label>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Volver</button><button class="btn pri" id="pok">Cancelar suscripción</button></div>`);
  $('#pok').onclick = () => {
    const ya = $('input[name=cw]:checked').value === 'ya';
    c.estado = 'cancelada';
    c.auto = false;
    c.motivo = $('#cm').value;
    c.vence = ya ? Date.now() : Math.max(c.vence, Date.now());
    log(`Cancelaste la suscripción de ${esc(c.local)} (${ya ? 'de inmediato' : 'al fin del período'}) · ${esc(c.motivo)}`);
    srv('cliente', datosCli(c), id);
    cerrarModal();
    toast('Suscripción cancelada');
    refrescar(id);
  };
}

function eliminar(id) {
  const c = cli(id);
  modal(`<h2>Eliminar la cuenta</h2><p>Se borran el usuario de ${esc(c.dueno)}, sus productos, ventas y empleados. <b>No se puede deshacer.</b> Los pagos quedan en tu registro.</p>
 <label class="f">Para confirmar, escribí <b>${esc(c.local)}</b><input id="ec" autocomplete="off"></label><div class="err" id="eerr"></div>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Volver</button><button class="btn pri" id="pok" disabled>Eliminar para siempre</button></div>`);
  $('#ec').oninput = () => { $('#pok').disabled = $('#ec').value.trim() !== c.local; };
  $('#pok').onclick = () => {
    A.clientes = A.clientes.filter(x => x.id !== id);
    A.pagos.forEach(p => { if (p.cli === id) p.borrado = true; });
    log(`Eliminaste la cuenta de ${esc(c.local)} (${esc(c.mail)})`);
    srv('eliminar', { id, confirmacion: c.local });
    cerrarModal();
    cerrarDrawer();
    toast('Cuenta eliminada');
    render();
  };
}

function exportCli() {
  const rows = [['Local', 'Dueño', 'Correo', 'Teléfono', 'CUIT', 'Ciudad', 'Estado', 'Vence', 'Abono', 'Pago automático']]
    .concat(A.clientes.map(c => [c.local, c.dueno, c.mail, c.tel, c.cuit, c.ciudad, EST[c.estado][0], fd(c.vence), abono(c), c.auto ? 'Sí' : 'No']));
  descargar('clientes.csv', rows);
}

function descargar(n, rows) {
  const csv = '\ufeff' + rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\n');
  bajarBlob(new Blob([csv], { type: 'text/csv' }), n);
  toast('Descargando ' + n);
}

function setPagoMes(v) { pMes = v; vPagos(); }
function setPagoEst(v) { pEst = v; vPagos(); }

function vPagos() {
  const ms = [...new Set(A.pagos.map(p => ym(p.ts)))].toSorted().toReversed();
  const L = A.pagos.filter(p => (pMes === 'todos' || ym(p.ts) === pMes) && (pEst === 'todos' || p.estado === pEst)).toReversed();
  const ap = L.filter(p => p.estado === 'aprobado');
  const re = L.filter(p => p.estado === 'rechazado');
  $('#view').innerHTML = `
 <div class="kpis"><div class="kpi hl"><small>Cobrado</small><b>${fmt(ap.reduce((a, p) => a + p.monto, 0))}</b><span>${ap.length} pagos aprobados</span></div>
  <div class="kpi"><small>Rechazados</small><b>${re.length}</b><span>${fmt(re.reduce((a, p) => a + p.monto, 0))} que no entraron</span></div>
  <div class="kpi"><small>Pago promedio</small><b>${fmt(ap.length ? ap.reduce((a, p) => a + p.monto, 0) / ap.length : 0)}</b><span>por cliente</span></div>
  <div class="kpi"><small>Comisión estimada de Mercado Pago</small><b>${fmt(ap.reduce((a, p) => a + p.monto, 0) * .0629)}</b><span>de ejemplo: revisá tu tarifa real</span></div></div>
 <div class="tbar"><select id="pm" onchange="setPagoMes(this.value)"><option value="todos">Todos los meses</option>${ms.map(m => `<option value="${m}" ${pMes === m ? 'selected' : ''}>${new Date(m + '-15').toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })}</option>`).join('')}</select>
 <select onchange="setPagoEst(this.value)">${[['todos', 'Todos los estados'], ['aprobado', 'Aprobados'], ['rechazado', 'Rechazados']].map(([k, l]) => `<option value="${k}" ${pEst === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
 <span class="sp muted">${L.length} pagos</span><button class="btn ghost sm" onclick="exportPag()">Descargar CSV</button></div>
 <div class="panel tw" style="padding:8px 16px"><table><thead><tr><th>Fecha</th><th>Cliente</th><th>Medio</th><th>N° de operación</th><th>Estado</th><th class="r">Monto</th></tr></thead><tbody>
 ${L.slice(0, 300).map(p => `<tr ${p.borrado ? '' : `class="click" onclick="verCli(${p.cli})"`}><td>${fdh(p.ts)}</td><td><b>${esc(p.local)}</b>${p.borrado ? '<small>cuenta eliminada</small>' : ''}</td><td>${esc(p.medio)}</td><td class="muted">${p.mp}</td><td><span class="pill p-${p.estado}">${p.estado[0].toUpperCase() + p.estado.slice(1)}</span></td><td class="r"><b>${fmt(p.monto)}</b></td></tr>`).join('') || '<tr><td colspan="6" class="empty">No hay pagos con ese filtro.</td></tr>'}
 </tbody></table></div>${L.length > 300 ? '<p class="muted">Se muestran los últimos 300.</p>' : ''}`;
}

const exportPag = () => descargar('pagos.csv', [['Fecha', 'Cliente', 'Medio', 'Operación MP', 'Estado', 'Monto']].concat(A.pagos.map(p => [fdh(p.ts), p.local, p.medio, p.mp, p.estado, p.monto])));

const GRUPOS = [
  ['todos', 'Todos los clientes', c => c.estado !== 'cancelada'],
  ['activa', 'Solo activos', c => c.estado === 'activa'],
  ['prueba', 'Solo en prueba', c => c.estado === 'prueba'],
  ['morosa', 'Con pago pendiente', c => c.estado === 'morosa'],
  ['uno', 'Un cliente', null],
];
const MTIPOS = [['📢', 'Novedad'], ['🛠️', 'Mantenimiento'], ['💳', 'Cobro'], ['⚠️', 'Importante']];
let comp = { g: 'todos', uno: null, t: 0, asunto: '', cuerpo: '', app: true, mail: true };

function escribirA(id) {
  comp.g = 'uno';
  comp.uno = id;
  go('mensajes');
}

function destinatarios() {
  if (comp.g === 'uno') return cli(comp.uno) ? [cli(comp.uno)] : [];
  return A.clientes.filter(GRUPOS.find(g => g[0] === comp.g)[2]);
}

function vMensajes() {
  const D = destinatarios();
  $('#view').innerHTML = `<div class="compose"><div class="panel"><h3>Nuevo mensaje</h3>
  <label class="f">Para<select id="mg">${GRUPOS.map(([k, l, f]) => `<option value="${k}" ${comp.g === k ? 'selected' : ''}>${l}${f ? ' (' + A.clientes.filter(f).length + ')' : ''}</option>`).join('')}</select></label>
  ${comp.g === 'uno' ? `<label class="f">Cliente<select id="mu">${A.clientes.toSorted((a, b) => a.local.localeCompare(b.local, 'es')).map(c => `<option value="${c.id}" ${comp.uno === c.id ? 'selected' : ''}>${esc(c.local)} · ${esc(c.dueno)}</option>`).join('')}</select></label>` : ''}
  <label class="f" style="margin-bottom:6px">Tipo</label><div class="opts">${MTIPOS.map(([e, l], i) => `<button data-t="${i}" class="${comp.t === i ? 'on' : ''}">${e} ${l}</button>`).join('')}</div>
  <label class="f">Asunto<input id="ma" maxlength="80" value="${esc(comp.asunto)}" placeholder="Ej: Mañana a la noche hacemos una mejora"></label>
  <label class="f">Mensaje<textarea id="mc" rows="6" maxlength="1500" placeholder="Escribí el mensaje para tus clientes">${esc(comp.cuerpo)}</textarea></label>
  <label class="check"><input type="checkbox" id="mapp" ${comp.app ? 'checked' : ''}>Aviso dentro de la app (abajo a la derecha, al entrar)</label>
  <label class="check"><input type="checkbox" id="mmail" ${comp.mail ? 'checked' : ''}>Correo a cada cliente</label>
  <div class="err" id="merr"></div>
  <button class="btn pri" style="width:100%;margin-top:8px" id="msend">Enviar a ${D.length} ${D.length === 1 ? 'cliente' : 'clientes'}</button></div>
 <div><div class="panel" style="margin-bottom:22px"><h3>Así lo ven en la app</h3><div class="prev"><div class="ncard"><span class="ic">${MTIPOS[comp.t][0]}</span><div><b>${esc(comp.asunto || 'Asunto del mensaje')}</b><p>${esc(comp.cuerpo || 'Acá va el texto de tu mensaje.')}</p></div></div></div></div>
  <div class="panel"><h3>Enviados<small>${A.msgs.length}</small></h3><div class="list">${A.msgs.toReversed().map(m => `<div class="row"><span class="av">${m.tipo.split(' ')[0]}</span><span class="t"><b>${esc(m.asunto)}</b><small>${fdh(m.ts)} · ${esc(m.para)} (${m.n}) · ${esc(m.canal)}</small></span></div>`).join('') || '<p class="empty">Todavía no mandaste mensajes.</p>'}</div></div></div></div>`;

  const sync = () => {
    comp.asunto = $('#ma').value;
    comp.cuerpo = $('#mc').value;
    comp.app = $('#mapp').checked;
    comp.mail = $('#mmail').checked;
  };
  $('#mg').onchange = e => {
    sync();
    comp.g = e.target.value;
    if (comp.g === 'uno' && !comp.uno) comp.uno = A.clientes[0]?.id;
    vMensajes();
  };
  if ($('#mu')) $('#mu').onchange = e => { sync(); comp.uno = +e.target.value; vMensajes(); };
  $$('.opts button').forEach(b => { b.onclick = () => { sync(); comp.t = +b.dataset.t; vMensajes(); }; });
  ['#ma', '#mc'].forEach(s => {
    $(s).oninput = () => {
      sync();
      $('.ncard b').textContent = comp.asunto || 'Asunto del mensaje';
      $('.ncard p').textContent = comp.cuerpo || 'Acá va el texto de tu mensaje.';
    };
  });
  ['#mapp', '#mmail'].forEach(s => { $(s).onchange = sync; });
  $('#msend').onclick = () => {
    sync();
    const err = t => { $('#merr').textContent = t; };
    if (!comp.asunto.trim()) return err('Poné un asunto.');
    if (comp.cuerpo.trim().length < 5) return err('Escribí el mensaje.');
    if (!comp.app && !comp.mail) return err('Elegí al menos una forma de enviarlo.');
    if (!D.length) return err('No hay clientes en ese grupo.');
    modal(`<h2>¿Enviar el mensaje?</h2><p>Le va a llegar a <b>${D.length} ${D.length === 1 ? 'cliente' : 'clientes'}</b> por ${[comp.app && 'aviso en la app', comp.mail && 'correo'].filter(Boolean).join(' y ')}. Una vez enviado no se puede borrar de los correos.</p>
  <div class="act"><button class="btn ghost" onclick="cerrarModal()">Volver</button><button class="btn pri" id="mok">Enviar</button></div>`);
    $('#mok').onclick = () => {
      const para = comp.g === 'uno' ? cli(comp.uno).local : GRUPOS.find(g => g[0] === comp.g)[1];
      const m = { id: Date.now(), ts: Date.now(), para, n: D.length, tipo: MTIPOS[comp.t].join(' '), asunto: comp.asunto.trim(), cuerpo: comp.cuerpo.trim(), canal: [comp.app && 'App', comp.mail && 'correo'].filter(Boolean).join(' y ').replace(/^./, c => c.toUpperCase()) };
      A.msgs.push(m);
      log(`Enviaste "${esc(m.asunto)}" a ${esc(para)} (${m.n})`);
      srv('mensaje', { ids: D.map(c => c.id), para, tipo: m.tipo, asunto: m.asunto, cuerpo: m.cuerpo, app: comp.app, mail: comp.mail, canal: m.canal }).then(j => {
        if (j && j.ok && j.fallidos) toast(`⚠️ ${j.fallidos} correos no salieron`);
      });
      if (comp.app) {
        const L = leerJson(AVISOS, []);
        L.push({ id: m.id, icon: MTIPOS[comp.t][0], title: m.asunto, text: m.cuerpo, ts: m.ts });
        guardarJson(AVISOS, L.slice(-20));
      }
      comp = { g: 'todos', uno: null, t: 0, asunto: '', cuerpo: '', app: true, mail: true };
      cerrarModal();
      toast('Mensaje enviado a ' + m.n + (m.n === 1 ? ' cliente' : ' clientes'));
      vMensajes();
    };
  };
}

function selTicket(id) {
  tkSel = id;
  vSoporte();
}

function vSoporte() {
  const T = A.tickets.toSorted((a, b) => (a.estado === 'abierto' ? 0 : 1) - (b.estado === 'abierto' ? 0 : 1) || b.ts - a.ts);
  if (!tkSel && T[0]) tkSel = T[0].id;
  const t = A.tickets.find(x => x.id === tkSel);
  const c = t && cli(t.cli);
  $('#view').innerHTML = `<div class="inbox"><div class="panel" style="padding:10px">${T.map(x => { const cc = cli(x.cli); return `<button class="tk ${x.id === tkSel ? 'on' : ''}" data-tk="${esc(x.id)}" onclick="selTicket(this.dataset.tk)"><span style="float:right">${x.estado === 'abierto' ? '<span class="pill p-morosa">Abierto</span>' : '<span class="pill p-activa">Respondido</span>'}</span><b>${esc(x.asunto)}</b><small>${esc(cc ? cc.local : 'Cuenta eliminada')} · ${x.tipo} · ${fdh(x.ts)}</small></button>`; }).join('') || '<p class="empty">No hay mensajes.</p>'}</div>
 ${t ? `<div class="panel"><h3>${esc(t.asunto)}<small>${t.id}</small></h3>
  <p class="muted" style="margin:-8px 0 14px;font-size:14px">${t.tipo} · ${fdh(t.ts)} · ${c ? `<a href="#" onclick="verCli(${c.id});return false" style="color:var(--ac);font-weight:700">${esc(c.local)}</a> · ${esc(c.mail)}` : 'cuenta eliminada'}</p>
  <div class="msgbody">${esc(t.msg)}</div>
  <p style="margin:16px 0 6px;font-weight:700;font-size:14px">Datos que mandó la app</p><pre class="datos">${esc(t.datos || '—')}</pre>
  ${t.resp ? `<p style="margin:16px 0 6px;font-weight:700;font-size:14px">Tu respuesta</p><div class="msgbody" style="background:#e2f1e6;border-color:#cde6d4">${esc(t.resp)}</div>` : ''}
  ${t.estado === 'abierto' ? `<label class="f" style="margin-top:18px">Responder por correo<textarea id="rp" rows="4" placeholder="Hola! Gracias por escribirnos…"></textarea></label><div class="acts"><button class="btn pri" data-tk="${esc(t.id)}" onclick="responder(this.dataset.tk)">Enviar respuesta</button><button class="btn ghost" data-tk="${esc(t.id)}" onclick="resolver(this.dataset.tk)">Marcar como resuelto</button></div>` : ''}
 </div>` : '<div></div>'}</div>`;
}

function responder(id) {
  const t = A.tickets.find(x => x.id === id);
  const r = $('#rp').value.trim();
  if (r.length < 3) return toast('Escribí la respuesta');
  t.resp = r;
  t.estado = 'respondido';
  log(`Respondiste la consulta ${id}`);
  srv('responder', { id, respuesta: r });
  toast('Respuesta enviada');
  render();
}

function resolver(id) {
  const t = A.tickets.find(x => x.id === id);
  t.estado = 'respondido';
  t.resp = t.resp || '(Marcado como resuelto sin respuesta)';
  log(`Marcaste como resuelta la consulta ${id}`);
  srv('resolver', { id });
  render();
}

function vActividad() {
  $('#view').innerHTML = `<div class="panel"><h3>Todo lo que hiciste en el panel<small>${A.log.length}</small></h3><div class="list">${A.log.toReversed().map(l => `<div class="row"><span class="av">🕑</span><span class="t"><b>${l.txt}</b><small>${fdh(l.ts)}</small></span></div>`).join('') || '<p class="empty">Sin actividad todavía.</p>'}</div></div>`;
}

function vAjustes() {
  $('#view').innerHTML = `<div class="g2b"><div class="panel"><h3>Precios del plan</h3>
  <label class="f">Abono mensual<input id="cp" type="number" value="${A.cfg.precio}"></label>
  <label class="f">Cada sucursal extra, por mes<input id="cs" type="number" value="${A.cfg.suc}"></label>
  <label class="f">Días de prueba gratis<input id="cd" type="number" value="${A.cfg.prueba}"></label>
  <label class="f">Días de gracia si no paga <small>(antes de bloquear la cuenta)</small><input id="cg" type="number" value="${A.cfg.gracia}"></label>
  <button class="btn pri" onclick="guardarCfg()">Guardar</button></div>
 ${REAL ? '<div class="panel"><h3>Cómo se usan</h3><p class="note" style="margin-top:0">Los días de prueba se aplican a las cuentas nuevas. Cuando a una cuenta se le termina la prueba o el mes pago, pasa a "Pago pendiente" y, después de los días de gracia, la caja se bloquea hasta que pague (sus datos quedan guardados). Los precios se van a usar con Mercado Pago.</p></div></div>' : '<div class="panel"><h3>Vista previa</h3><p class="note" style="margin-top:0">Los precios son de ejemplo. En la versión final, al cambiar el abono se actualiza el plan de pago automático en Mercado Pago y se les avisa a los clientes antes del próximo cobro.</p><button class="btn danger" onclick="confirmarReset()">Restaurar datos de ejemplo</button></div></div>'}`;
}

function guardarCfg() {
  const v = s => Math.max(0, +$(s).value || 0);
  Object.assign(A.cfg, { precio: v('#cp'), suc: v('#cs'), prueba: v('#cd'), gracia: v('#cg') });
  log(`Cambiaste los precios: abono ${fmt(A.cfg.precio)}, sucursal ${fmt(A.cfg.suc)}`);
  srv('ajustes', { ...A.cfg });
  toast('Ajustes guardados');
  render();
}

function confirmarReset() {
  modal('<h2>¿Restaurar los datos de ejemplo?</h2><p>Se pierde lo que cambiaste en esta vista previa.</p><div class="act"><button class="btn ghost" onclick="cerrarModal()">Volver</button><button class="btn pri" id="rok">Restaurar</button></div>');
  $('#rok').onclick = () => {
    A = generarDatosDemoAdmin();
    guardar();
    cerrarModal();
    toast('Datos restaurados');
    go('resumen');
  };
}

let lpaso = 1;
function loginPaso(n) {
  lpaso = n;
  $('#lpaso1').hidden = n !== 1;
  $('#lpaso2').hidden = n !== 2;
  $('#lbtn').textContent = n === 1 ? 'Mandarme el código' : 'Entrar';
  $('#lbtn').disabled = false;
  $('#lerr').textContent = '';
  setTimeout(() => (n === 1 ? $('#lm') : $('#lc')).focus(), 30);
}

$('#ldemo').hidden = REAL;
$('#lf').addEventListener('submit', async e => {
  e.preventDefault();
  const err = t => { $('#lerr').textContent = t; };
  const mail = $('#lm').value.trim().toLowerCase();
  if (lpaso === 1) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return err('Poné tu correo.');
    if (REAL) {
      $('#lbtn').disabled = true;
      $('#lbtn').textContent = 'Enviando…';
      const j = await api('codigo', { email: mail }).catch(() => null);
      if (!j || !j.ok) {
        loginPaso(1);
        return err((j && j.error) || 'No hay conexión.');
      }
    }
    $('#lmm').textContent = mail;
    return loginPaso(2);
  }
  const c = $('#lc').value.replace(/\D/g, '');
  if (c.length !== 6) return err('Escribí los 6 números.');
  if (!REAL) {
    if (c !== '123456') return err('El código no es correcto.');
    return entrarAdmin();
  }
  $('#lbtn').disabled = true;
  $('#lbtn').textContent = 'Entrando…';
  const j = await api('entrar', { email: mail, codigo: c }).catch(() => null);
  if (!j || !j.ok) {
    $('#lbtn').disabled = false;
    $('#lbtn').textContent = 'Entrar';
    return err((j && j.error) || 'No hay conexión.');
  }
  TOKEN = j.token;
  guardarTexto('cr_admin', TOKEN);
  entrarAdmin();
});

async function entrarAdmin() {
  if (REAL && !(await cargar())) {
    $('#login').hidden = false;
    $('#app').hidden = true;
    return;
  }
  $('#login').hidden = true;
  $('#app').hidden = false;
  $('#hoy').textContent = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  go('resumen');
}

async function salir() {
  if (REAL) {
    await api('salir').catch(() => {});
    TOKEN = null;
    borrarClaves(['cr_admin']);
  }
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#lc').value = '';
  loginPaso(1);
}

if (REAL && TOKEN) entrarAdmin();
$('#drawer').addEventListener('click', e => { if (e.target.id === 'drawer') cerrarDrawer(); });
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') cerrarModal(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if ($('#modal').classList.contains('on')) cerrarModal();
    else cerrarDrawer();
  }
});

registrarAcciones({
  go,
  render,
  salir,
  verCli,
  cerrarDrawer,
  guardarNota,
  cerrarModal,
  aplazar,
  pagoManual,
  pausar,
  reactivar,
  cancelar,
  eliminar,
  exportCli,
  exportPag,
  setEstadoFiltro,
  setPagoMes,
  setPagoEst,
  escribirA,
  selTicket,
  responder,
  resolver,
  guardarCfg,
  confirmarReset,
});

if (!REAL && location.hash === '#demo') entrarAdmin();
