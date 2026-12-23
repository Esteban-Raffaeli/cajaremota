import { hashPw } from '../core/crypto.js';
import { REAL } from '../core/env.js';
import { DAY, esc, fCorta, fFecha, fmt2 } from '../core/formato.js';
import { crearClienteApi } from '../core/http.js';
import { borrarClaves, guardarJson, guardarTexto, leerTexto } from '../core/storage.js';
import { $, $$, onEnter } from '../ui/dom.js';
import { cerrarModal, modal, modalOn } from '../ui/modal.js';
import { notify, toast } from '../ui/notificaciones.js';
import { son } from '../ui/sonidos.js';
import { aplicarTema } from '../ui/temas.js';
import {
  CFG,
  cerrarCuentaLocal,
  copiaLocal,
  diasPrueba,
  guardar,
  guardarLocalSolo,
  guardarSesion,
  hayPropios,
  initCats,
  localVacio,
  pendientes,
  S,
  sinCostos,
  uid,
} from './estado.js';

export const api = crearClienteApi({
  baseUrl: 'api/',
  getToken: () => S.TOKEN,
  getDuenoHeader: ruta => (S.DUE && ruta !== 'cuenta.php' ? S.DUE.t : null),
});

function acc(h) {
  $('#acard').innerHTML = `<span class="logo">${$('#login .logo').innerHTML}</span>` + h;
  $('#login').hidden = true;
  $('#app').hidden = true;
  $('#acceso').hidden = false;
  const f = $('#acard input');
  if (f) setTimeout(() => f.focus(), 30);
  onEnter($$('#acard input'), () => $('#acard .btn.pri')?.click());
}

const accErr = m => {
  const e = $('#acerr');
  if (e) e.textContent = m || '';
};

function accBoton(on, txt) {
  const b = $('#acard .btn.pri');
  if (b) {
    b.disabled = on;
    if (txt) b.textContent = txt;
  }
}

export function mostrarAcceso(msg) {
  acc(`<h1>Ingresá a tu caja</h1><p>Con el usuario o correo y la contraseña que elegiste al crear tu cuenta.</p>
 <label class="f">Usuario o correo<input id="au" autocomplete="username" value="${esc(S.accEstado.usuario || '')}"></label>
 <label class="f">Contraseña<input id="ac" type="password" autocomplete="current-password"></label>
 <div class="err" id="acerr">${esc(msg || '')}</div>
 <button class="btn pri" onclick="ingresar()">Ingresar</button>
 <div class="alinks"><button onclick="olvido()">¿Olvidaste tu contraseña?</button><a href="index.html#registro">Crear cuenta gratis</a></div><p class="muted" style="text-align:center;font-size:12px;margin-top:14px"><a href="terminos.html" target="_blank" style="color:inherit">Términos</a> · <a href="privacidad.html" target="_blank" style="color:inherit">Privacidad</a></p>`);
}

export function mostrarBloqueo(msg, estado) {
  if (S.D && S.D._neg && (leerTexto('cr_sucio') === '1' || pendientes())) {
    S.listo = true;
    subir();
  }
  const titulo = estado === 'pausada'
    ? 'Tu cuenta está pausada'
    : estado === 'cancelada'
      ? 'Tu suscripción está cancelada'
      : 'Tu período terminó';
  acc(`<h1>${titulo}</h1><p>${esc(msg || '')}</p>
 <p style="margin-top:6px">Tus productos y ventas están guardados. ${estado === 'pausada' ? 'Escribinos y la reactivamos enseguida.' : 'Pagá el abono y la caja se habilita al instante.'}</p>
 <div class="err" id="acerr"></div>
 ${estado === 'pausada' ? '' : '<button class="btn pri mpbtn" onclick="pagarMes(this)">Pagar con Mercado Pago</button>'}
 <a class="btn ${estado === 'pausada' ? 'pri' : 'ghost'}" href="index.html#ayuda" style="display:flex;align-items:center;justify-content:center;text-decoration:none;margin-top:10px">Escribir a soporte</a>
 <div class="alinks"><button onclick="arranque()">Ya pagué, volver a intentar</button><button onclick="salirCuenta()">Salir de la cuenta</button></div>`);
}

export function mostrarCargando(t) {
  acc(`<div class="acarga"><i></i>${esc(t || 'Cargando tu local…')}</div>`);
}

export async function ingresar() {
  const u = $('#au').value.trim();
  const p = $('#ac').value;
  S.accEstado.usuario = u;
  if (!u || !p) return accErr('Completá tu usuario y tu contraseña.');
  accErr();
  accBoton(true, 'Ingresando…');
  let j;
  try {
    j = await api('cuenta.php', { accion: 'ingresar', usuario: u, clave: p });
  } catch {
    accBoton(false, 'Ingresar');
    return accErr('No hay conexión. Para ingresar la primera vez necesitás internet.');
  }
  if (j.ok) {
    guardarSesion(j);
    try { guardarTexto('cr_pwh', await hashPw(p)); } catch {}
    return arranque();
  }
  accBoton(false, 'Ingresar');
  if (j.verificar) {
    S.accEstado = { usuario: u, email: j.email, clave: p };
    return pedirCodigo();
  }
  accErr(j.error || 'No pudimos ingresar.');
}

export function pedirCodigo() {
  acc(`<h1>Activá tu cuenta</h1><p>Te mandamos un código de 6 números a <b>${esc(S.accEstado.email)}</b>. Si no lo ves, mirá en Spam.</p>
 <label class="f">Código<input id="acod" class="acodigo" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></label>
 <div class="err" id="acerr"></div><button class="btn pri" onclick="verificarCodigo()">Activar y entrar</button>
 <div class="alinks"><button onclick="reenviarCodigo(this)">Reenviar código</button><button onclick="mostrarAcceso()">← Volver</button></div>`);
}

export async function verificarCodigo() {
  const c = $('#acod').value.replace(/\D/g, '');
  if (c.length !== 6) return accErr('Escribí los 6 números.');
  accBoton(true, 'Activando…');
  let j;
  try {
    j = await api('cuenta.php', { accion: 'verificar', email: S.accEstado.email, codigo: c });
  } catch {
    accBoton(false, 'Activar y entrar');
    return accErr('No hay conexión.');
  }
  if (!j.ok) {
    accBoton(false, 'Activar y entrar');
    return accErr(j.error);
  }
  guardarSesion(j);
  if (S.accEstado.clave) {
    try { guardarTexto('cr_pwh', await hashPw(S.accEstado.clave)); } catch {}
  }
  S.accEstado = {};
  arranque();
}

export async function reenviarCodigo(b) {
  b.disabled = true;
  b.textContent = 'Enviando…';
  try { await api('cuenta.php', { accion: 'reenviar', email: S.accEstado.email }); } catch {}
  b.textContent = 'Código reenviado';
  setTimeout(() => { b.disabled = false; b.textContent = 'Reenviar código'; }, 30000);
}

export function olvido() {
  acc(`<h1>Recuperá tu contraseña</h1><p>Escribí el correo de tu cuenta y te mandamos un código para elegir una nueva.</p>
 <label class="f">Correo<input id="aem" type="email" autocomplete="email"></label>
 <div class="err" id="acerr"></div><button class="btn pri" onclick="pedirRecuperar()">Mandarme el código</button>
 <div class="alinks"><button onclick="mostrarAcceso()">← Volver</button></div>`);
}

export async function pedirRecuperar() {
  const e = $('#aem').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return accErr('Poné un correo válido.');
  accBoton(true, 'Enviando…');
  let j;
  try { j = await api('cuenta.php', { accion: 'recuperar', email: e }); } catch {
    accBoton(false, 'Mandarme el código');
    return accErr('No hay conexión.');
  }
  if (!j.ok) {
    accBoton(false, 'Mandarme el código');
    return accErr(j.error);
  }
  S.accEstado = { email: e };
  acc(`<h1>Elegí tu nueva contraseña</h1><p>Si <b>${esc(e)}</b> tiene una cuenta, te llegó un código de 6 números. Mirá también en Spam.</p>
 <label class="f">Código<input id="acod" class="acodigo" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></label>
 <label class="f">Contraseña nueva<input id="an1" type="password" autocomplete="new-password" placeholder="6 o más, con un número"></label>
 <label class="f">Repetir contraseña<input id="an2" type="password" autocomplete="new-password"></label>
 <div class="err" id="acerr"></div><button class="btn pri" onclick="restablecer()">Cambiar y entrar</button>
 <div class="alinks"><button onclick="mostrarAcceso()">← Volver</button></div>`);
}

export async function restablecer() {
  const c = $('#acod').value.replace(/\D/g, '');
  const a = $('#an1').value;
  if (c.length !== 6) return accErr('Escribí los 6 números del código.');
  if (a.length < 6 || !/\d/.test(a)) return accErr('La contraseña tiene que tener 6 o más caracteres y un número.');
  if (a !== $('#an2').value) return accErr('Las contraseñas no coinciden.');
  accBoton(true, 'Guardando…');
  let j;
  try {
    j = await api('cuenta.php', { accion: 'restablecer', email: S.accEstado.email, codigo: c, clave: a });
  } catch {
    accBoton(false, 'Cambiar y entrar');
    return accErr('No hay conexión.');
  }
  if (!j.ok) {
    accBoton(false, 'Cambiar y entrar');
    return accErr(j.error);
  }
  guardarSesion(j);
  try { guardarTexto('cr_pwh', await hashPw(a)); } catch {}
  S.accEstado = {};
  arranque();
}

export async function salirCuenta() {
  if (pendientes() && !confirm('Hay ventas sin subir porque no hay internet. Si salís ahora se pierden. ¿Salir igual?')) return;
  try { await api('cuenta.php', { accion: 'salir' }); } catch {}
  cerrarCuentaLocal();
  borrarClaves([S.KEY]);
  location.reload();
}

/* ================= Plan y Mercado Pago ================= */
export async function cargarPlan() {
  let j = null;
  try { j = await api('pagar.php', { accion: 'estado' }); } catch {}
  if (j && j.ok) {
    S.PLAN = j;
    pintarPlanLateral();
  }
  return j;
}

export function pintarPlanLateral() {
  if (!REAL) return;
  const t = $('.trial');
  if (!t) return;
  const est = (S.PLAN && S.PLAN.estado) || (S.CUENTA && S.CUENTA.estado) || 'prueba';
  const v = (S.PLAN && S.PLAN.vence) || (S.CUENTA && S.CUENTA.vence) || 0;
  const auto = S.PLAN && S.PLAN.auto;
  const dias = v ? Math.max(0, Math.ceil((v - Date.now()) / DAY)) : 0;
  const lbl = 'Plan CajaRemota · ' + S.D.sucs.length + (S.D.sucs.length > 1 ? ' sucursales' : ' sucursal');
  let h;
  if (est === 'prueba') h = `<b>Prueba gratis</b> · te quedan <b id="tdias">${dias} ${dias === 1 ? 'día' : 'días'}</b><div class="bar"><i style="width:${Math.max(4, 100 - dias / 30 * 100)}%"></i></div>`;
  else if (est === 'activa') h = `<b>Plan activo</b> · hasta el <b>${v ? fCorta(v) : '—'}</b><div class="bar"><i style="width:${Math.max(4, 100 - dias / 30 * 100)}%;background:#3ddc84"></i></div>`;
  else if (est === 'morosa') h = `<b style="color:#ffb4ab">Pago pendiente</b> · venció el <b>${v ? fCorta(v) : '—'}</b><div class="bar"><i style="width:100%"></i></div>`;
  else h = `<b>Cuenta ${esc(est)}</b><div class="bar"><i style="width:100%"></i></div>`;
  t.innerHTML = h + `<span id="planlbl">${lbl}${auto ? ' · débito automático' : ''}</span>`
    + (auto && est === 'activa' ? '' : `<button class="btn mpbtn" style="width:100%;margin-top:12px;padding:9px" onclick="abrirPlan()">${est === 'morosa' ? 'Pagar ahora' : 'Pagar o ver mi plan'}</button>`);
}

export function abrirPlan() {
  if (S.role === 'own') {
    S.ajTab = 'plan';
    S.onGo?.('ajustes');
  } else {
    toast('El pago lo hace el dueño: entrá como Dueño → Ajustes → Plan y pago');
  }
}

function errPago(m) {
  if (!$('#acceso').hidden && $('#acerr')) return accErr(m);
  toast(m, true);
}

export async function pagarMes(b) {
  if (b) {
    b.disabled = true;
    b.textContent = 'Abriendo Mercado Pago…';
  }
  if (hayPropios()) await subir();
  let j = null;
  try { j = await api('pagar.php', { accion: 'link' }); } catch {}
  if (j && j.ok && j.url) {
    location.href = j.url;
    return;
  }
  if (b) {
    b.disabled = false;
    b.textContent = 'Pagar 1 mes';
  }
  errPago((j && j.error) || 'No hay conexión. Para pagar necesitás internet.');
}

export function adherirAuto() {
  const P = S.PLAN || {};
  modal(`<div class="mic">🔁</div><h2>Débito automático</h2>
 <p>Adherís una tarjeta en Mercado Pago y el abono de <b>${P.monto ? fmt2(P.monto) : 'cada mes'}</b> se cobra solo todos los meses. Lo podés cancelar cuando quieras desde acá o desde Mercado Pago.</p>
 ${P.vence && P.vence > Date.now() ? `<p>El primer cobro es el <b>${fFecha(P.vence)}</b>, cuando termina ${P.estado === 'prueba' ? 'tu prueba gratis' : 'el mes que ya pagaste'}.</p>` : ''}
 <label class="f">Correo de tu cuenta de Mercado Pago<input id="mpmail" type="email" value="${esc(P.email || '')}" autocomplete="email"></label>
 <p class="muted" style="font-size:13px;margin-top:6px">Tiene que ser el correo con el que entrás a Mercado Pago; si no, Mercado Pago no te deja adherir.</p>
 <div class="err" id="mperr" style="color:var(--ac);min-height:18px"></div>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn mpbtn" id="mpok" onclick="confirmarAuto(this)">Continuar en Mercado Pago</button></div>`);
}

export async function confirmarAuto(b) {
  const m = $('#mpmail').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) return $('#mperr').textContent = 'Poné un correo válido.';
  b.disabled = true;
  b.textContent = 'Abriendo Mercado Pago…';
  let j = null;
  try { j = await api('pagar.php', { accion: 'adherir', email: m }); } catch {}
  if (j && j.ok && j.url) {
    location.href = j.url;
    return;
  }
  b.disabled = false;
  b.textContent = 'Continuar en Mercado Pago';
  $('#mperr').textContent = (j && j.error) || 'No hay conexión.';
}

export function cancelarAuto() {
  modal(`<div class="mic">⏹️</div><h2>¿Cancelar el débito automático?</h2><p>No se te va a cobrar más solo. Tu caja sigue habilitada hasta la fecha que ya pagaste y después vas a tener que pagar a mano cada mes.</p>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Volver</button><button class="btn pri" onclick="confirmarCancelarAuto(this)">Cancelar débito automático</button></div>`);
}

export async function confirmarCancelarAuto(b) {
  b.disabled = true;
  let j = null;
  try { j = await api('pagar.php', { accion: 'cancelar_auto' }); } catch {}
  cerrarModal();
  if (j && j.ok) {
    toast('Débito automático cancelado');
    ajPlanReal();
  } else {
    toast((j && j.error) || 'No hay conexión.', true);
  }
}

export function ajPlanReal() {
  $('#ajc').innerHTML = '<div class="panel"><h3>Tu plan</h3><p class="muted">Cargando…</p></div>';
  cargarPlan().then(j => {
    if (S.view !== 'ajustes' || S.ajTab !== 'plan') return;
    if (!j || !j.ok) {
      $('#ajc').innerHTML = `<div class="panel"><h3>Tu plan</h3><p class="muted">${esc((j && j.error) || 'No hay conexión. Para ver tu plan y pagar necesitás internet.')}</p></div>`;
      return;
    }
    const P = j;
    const E = {
      prueba: ['ok', 'Prueba gratis'],
      activa: ['ok', 'Activa'],
      morosa: ['bad', 'Pago pendiente'],
      pausada: ['bad', 'Pausada'],
      cancelada: ['bad', 'Cancelada'],
    }[P.estado] || ['', P.estado];
    const dias = P.vence ? Math.ceil((P.vence - Date.now()) / DAY) : 0;
    const vtxt = !P.vence ? '—' : P.estado === 'morosa'
      ? `Venció el ${fFecha(P.vence)}${dias + P.gracia > 0 ? ` · la caja se bloquea en ${Math.max(1, dias + P.gracia)} ${dias + P.gracia === 1 ? 'día' : 'días'}` : ''}`
      : `${fFecha(P.vence)}${dias > 0 ? ` (faltan ${dias} ${dias === 1 ? 'día' : 'días'})` : ''}`;
    const extra = P.sucursales > 1 && P.suc > 0
      ? `<small class="muted" style="display:block;font-weight:500">${fmt2(P.precio)} + ${P.sucursales - 1} ${P.sucursales === 2 ? 'sucursal extra' : 'sucursales extra'} × ${fmt2(P.suc)}</small>`
      : '';
    $('#ajc').innerHTML = `<div class="panel"><h3>Tu plan <small><span class="pill ${E[0]}">${E[1]}</span></small></h3>
  <div class="mrow"><span>${P.estado === 'prueba' ? 'Prueba gratis hasta' : P.estado === 'morosa' ? 'Vencimiento' : 'Habilitada hasta'}</span><b>${vtxt}</b></div>
  <div class="mrow"><span>Sucursales</span><b>${P.sucursales}</b></div>
  <div class="mrow"><span>Abono mensual</span><b>${P.monto > 0 ? fmt2(P.monto) : '<span class="muted">A definir</span>'}${extra}</b></div>
  <div class="mrow"><span>Débito automático</span><b>${P.auto ? '✅ Activado' : 'No'}</b></div></div>
  <div class="panel"><h3><span class="mp">Mercado Pago</span> Pagar el abono</h3>
  ${!P.mp ? '<p class="d">Los pagos online se habilitan en estos días. Mientras tanto, escribinos desde <b>Soporte</b> y te pasamos cómo pagar.</p>'
    : P.monto <= 0 ? '<p class="d">El precio del abono todavía no está definido. Escribinos desde <b>Soporte</b>.</p>'
      : `<p class="d">Pagás seguro en Mercado Pago: CajaRemota nunca ve los datos de tu tarjeta. Cada pago suma 30 días a tu vencimiento${P.estado === 'prueba' ? ', sin perder los días de prueba que te quedan' : ''}.</p>
   <div class="mrow" style="align-items:center"><span><b style="color:var(--ink)">Pagar 1 mes</b><br><small class="muted">Dinero en cuenta, débito, crédito o efectivo (Rapipago / Pago Fácil)</small></span><button class="btn mpbtn" onclick="pagarMes(this)">Pagar 1 mes</button></div>
   <div class="mrow" style="align-items:center"><span><b style="color:var(--ink)">Débito automático</b><br><small class="muted">${P.auto ? 'Se cobra solo cada mes con tu tarjeta.' : 'Con tarjeta: se cobra solo cada mes y no te tenés que acordar.'}</small></span>
   ${P.auto ? '<button class="btn ghost" onclick="cancelarAuto()">Cancelar</button>' : '<button class="btn ghost" onclick="adherirAuto()">Activar</button>'}</div>`}</div>
  <div class="panel"><h3>Historial de pagos</h3>${P.pagos.length ? P.pagos.map(p => `<div class="mrow"><span>${fFecha(p.ts)}<br><small class="muted">${esc(p.medio || '')}</small></span><b>${fmt2(p.monto)}${p.estado !== 'aprobado' ? ` <span class="pill bad">${esc(p.estado)}</span>` : ''}</b></div>`).join('') : '<p class="muted">Todavía no hay pagos.</p>'}</div>
  <p class="muted" style="font-size:13px">Al pagar aceptás los <a href="terminos.html" target="_blank" style="color:inherit;text-decoration:underline">Términos y condiciones</a>. Los tickets de la caja son comprobantes internos, no facturas de ARCA. Podés pedir la baja o el arrepentimiento desde Soporte.</p>`;
  });
}

function mostrarAvisoPago() {
  if (!S.avisoPago) return;
  const { tipo, v } = S.avisoPago;
  S.avisoPago = null;
  const hasta = v && v.vence ? fFecha(v.vence) : '';
  if (tipo === 'auto') {
    if (v && (v.auto || v.adhesion === 'authorized')) {
      notify({ icon: '🔁', title: 'Débito automático activado', text: 'El abono se va a cobrar solo cada mes. Te mandamos el comprobante por correo con cada cobro.', ttl: 9000 });
    } else {
      notify({ icon: '🔁', title: 'Débito automático', text: 'Si completaste la adhesión en Mercado Pago, en unos minutos aparece activada en Ajustes → Plan y pago.', ttl: 9000 });
    }
    return;
  }
  if (v && v.acreditado) {
    notify({ icon: '✅', title: '¡Pago acreditado!', text: `Gracias. Tu caja queda habilitada hasta el ${hasta}. Te mandamos el comprobante por correo.`, ttl: 10000 });
    return;
  }
  if (tipo === 'error') {
    notify({ kind: 'bad', icon: '!', title: 'El pago no se completó', text: 'No se cobró nada. Podés intentarlo de nuevo desde Ajustes → Plan y pago.', ttl: 9000 });
    return;
  }
  notify({ kind: 'warn', icon: '⏳', title: 'Pago en proceso', text: 'Si pagaste en efectivo (Rapipago / Pago Fácil) se acredita cuando Mercado Pago lo confirma, hasta 2 días hábiles. Te avisamos por correo.', ttl: 10000 });
}

/* ================= Arranque y sincronización ================= */
export async function arranque() {
  if (!REAL) return;
  $('#login').hidden = true;
  $('#app').hidden = true;
  if (!S.TOKEN) return mostrarAcceso();

  const qs = new URLSearchParams(location.search);
  if (qs.get('pago')) {
    const pid = qs.get('payment_id') || qs.get('collection_id') || '';
    const aid = qs.get('preapproval_id') || '';
    const tipo = qs.get('pago');
    try { history.replaceState(null, '', location.pathname); } catch {}
    mostrarCargando('Confirmando tu pago…');
    let v = null;
    if (pid || aid) {
      try { v = await api('pagar.php', { accion: 'verificar', payment_id: pid, preapproval_id: aid }); } catch {}
    }
    S.avisoPago = { tipo, v };
  }

  mostrarCargando();
  let j = null;
  try { j = await api('datos.php'); } catch {}
  if (!j) {
    if (S.D && S.D._neg) {
      S.online = false;
      return terminarArranque();
    }
    return mostrarAcceso('No hay conexión. La primera vez que entrás en esta compu necesitás internet.');
  }
  if (j.status === 401 || j.status === 403) {
    cerrarCuentaLocal();
    return mostrarAcceso(j.error);
  }
  if (j.status === 402) {
    mostrarBloqueo(j.error, j.estado);
    return mostrarAvisoPago();
  }
  if (!j.ok) return mostrarAcceso(j.error || 'No pudimos cargar tus datos.');

  try {
    const c = await api('cuenta.php', { accion: 'yo' });
    if (c.ok) {
      S.CUENTA = c.cuenta;
      guardarJson('cr_cuenta', S.CUENTA);
      if (Array.isArray(c.avisos)) guardarJson('sv_avisos', c.avisos);
    }
  } catch {}

  const nid = S.CUENTA && S.CUENTA.negocio_id;
  const c = j.contenido;
  const mio = S.D && S.D._neg === nid;
  const sucio = leerTexto('cr_sucio') === '1';

  if (mio && (sucio || pendientes())) {
    // Mantiene cambios locales para unirlos al subir
  } else if (!c || c._nuevo) {
    S.D = localVacio(c || {});
    S.VER = j.version;
    S.D._nuevo = true;
  } else {
    const act = mio ? S.D.act : 1;
    S.D = c;
    S.D.act = S.D.sucs.some(s => s.id === act) ? act : S.D.sucs[0].id;
    S.VER = j.version;
  }
  S.D._neg = nid;
  guardarLocalSolo();
  guardarTexto('cr_ver', S.VER);
  terminarArranque();
  if (S.D._nuevo || (mio && (sucio || pendientes()))) {
    delete S.D._nuevo;
    subir();
  }
}

function terminarArranque() {
  S.listo = true;
  initCats();
  aplicarTema(CFG().theme);
  S.onInitLogin?.();
  $('#acceso').hidden = true;
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#lsalir').hidden = false;
  $$('.demo-note').forEach(n => { n.hidden = true; });
  const t = $('#tdias');
  if (t) {
    t.textContent = diasPrueba() + (diasPrueba() === 1 ? ' día' : ' días');
    const b = $('.trial .bar i');
    if (b) b.style.width = Math.max(4, 100 - diasPrueba() / 30 * 100) + '%';
  }
  pintarPlanLateral();
  if (S.online) cargarPlan();
  mostrarAvisoPago();
}

export function programarSubida() {
  clearTimeout(S.subT);
  S.subT = setTimeout(subir, 1500);
}

export async function subir() {
  if (!REAL || !S.listo || !S.TOKEN) return;
  if (S.role === 'own' && !S.DUE) return pedirReclave();
  if (S.subiendo) {
    S.otraVez = true;
    return;
  }
  if (!S.online) return renderRed();

  S.subiendo = true;
  const n = pendientes();
  let j = null;
  try { j = await api('datos.php', { contenido: S.D, version: S.VER }); } catch {}

  if (j && j.ok) {
    if (!(j.contenido && S.otraVez)) S.VER = j.version;
    if (j.contenido && !S.otraVez) {
      const act = S.D.act;
      const neg = S.D._neg;
      S.D = j.contenido;
      S.D.act = act;
      S.D._neg = neg;
    }
    if (!S.otraVez) borrarClaves(['cr_sucio']);
    S.D.pend = [];
    guardarLocalSolo();
    guardarTexto('cr_ver', S.VER);
    if (j.contenido && S.role && !modalOn()) S.onRender?.();
    if (n) notify({ icon: '☁️', title: 'Ventas subidas', text: `Se subieron ${n} ${n === 1 ? 'venta guardada' : 'ventas guardadas'} sin internet.`, ttl: 4500 });
  } else if (j && j.dueno_vencido) {
    S.DUE = null;
    if (S.role === 'own') setTimeout(pedirReclave);
    else S.otraVez = true;
  } else if (j && j.status === 401) {
    cerrarCuentaLocal();
    mostrarAcceso('Tu sesión venció. Volvé a ingresar.');
  } else {
    clearTimeout(S.subT);
    S.subT = setTimeout(subir, 30000);
  }

  S.subiendo = false;
  renderRed();
  if (S.otraVez) {
    S.otraVez = false;
    subir();
  } else {
    revisarDuenio();
  }
}

export async function traerCambios() {
  if (!REAL || !S.listo || !S.TOKEN || !S.online || S.subiendo || document.hidden || hayPropios() || (S.role === 'own' && !S.DUE)) return;
  let j = null;
  try {
    const q = S.VER > 0 ? `?desde_version=${S.VER}` : '';
    j = await api('datos.php' + q);
  } catch {
    return;
  }
  if (!j || !j.ok || j.sin_cambios || !j.contenido || j.contenido._nuevo || !j.contenido.sucs || j.version === S.VER) return;
  if (S.subiendo || hayPropios()) return;

  const act = S.D.act;
  const neg = S.D._neg;
  S.D = j.contenido;
  S.D.act = S.D.sucs.some(s => s.id === act) ? act : S.D.sucs[0].id;
  S.D._neg = neg;
  S.D.pend = [];
  S.VER = j.version;
  guardarLocalSolo();
  guardarTexto('cr_ver', S.VER);
  S.cart = S.cart.filter(c => S.D.prods.some(p => p.id === c.id));
  if (S.role && !modalOn()) S.onRender?.();
}

export async function claveDuenio(p, modo, sinRed = false) {
  if (!REAL) return p === S.D.pw;
  if (S.online) {
    if (hayPropios()) await subir();
    try {
      const j = await api('cuenta.php', { accion: 'clave', clave: p, modo });
      if (j.ok) {
        S.DUE = j.dueno ? { t: j.dueno, modo, ts: Date.now() } : null;
        try { guardarTexto('cr_pwh', await hashPw(p)); } catch {}
        return S.DUE ? true : null;
      }
      if (j.status && j.status < 500) return false;
    } catch {}
  }
  if (!sinRed) return null;
  const h = leerTexto('cr_pwh');
  return !!h && h === await hashPw(p);
}

export async function traerTodo() {
  let j = null;
  try { j = await api('datos.php'); } catch {}
  if (!j || !j.ok || !j.contenido || !j.contenido.sucs) {
    S.DUE = null;
    return false;
  }
  const act = S.D.act;
  const neg = S.D._neg;
  S.D = j.contenido;
  S.D.act = S.D.sucs.some(s => s.id === act) ? act : S.D.sucs[0].id;
  S.D._neg = neg;
  S.D.pend = [];
  S.VER = j.version;
  guardarLocalSolo();
  guardarTexto('cr_ver', S.VER);
  return true;
}

export function revisarDuenio() {
  if (!REAL || !S.DUE || S.role === 'own' || S.subiendo || hayPropios()) return;
  if (S.DUE.modo === 'accion' && Date.now() - S.DUE.ts < 36e5 && (modalOn() || S.cart.some(c => c.pr != null && c.aut))) return;
  S.DUE = null;
  api('cuenta.php', { accion: 'soltar' }).catch(() => {});
  sinCostos(S.D);
  guardarLocalSolo();
}

export function pedirReclave() {
  if ($('#rcl') && modalOn()) return;
  modal(`<div class="mic">👑</div><h2>Escribí de nuevo tu contraseña</h2><p>Por seguridad, el ingreso del dueño vence. Si salís sin escribirla, los últimos cambios no se guardan.</p>
 <input id="rcl" type="password" placeholder="Contraseña"><div class="err" id="aerr" style="margin-top:8px"></div>
 <div class="act"><button class="btn ghost" onclick="salir()">Salir</button><button class="btn pri" id="rok2">Seguir</button></div>`);
  const ok = async () => {
    const p = $('#rcl').value;
    let j = null;
    try { j = await api('cuenta.php', { accion: 'clave', clave: p, modo: 'entrar' }); } catch {}
    if (!j || !j.ok) {
      son('error');
      return $('#aerr').textContent = j && j.status < 500 ? 'Contraseña incorrecta.' : 'No hay conexión. Probá de nuevo.';
    }
    S.DUE = { t: j.dueno, modo: 'entrar', ts: Date.now() };
    cerrarModal();
    subir();
  };
  $('#rok2').onclick = ok;
  onEnter($('#rcl'), ok);
}

export function pedirAdmin(accion, cb, sinRed = false) {
  if (S.role === 'own') return cb();
  modal(`<div class="mic">🔒</div><h2>Necesitás la contraseña del dueño</h2><p>Los empleados pueden cargar productos nuevos, pero para ${accion} hace falta la contraseña de administrador.</p>
 <input id="apw" type="password" placeholder="Contraseña del dueño">
 <div class="err" id="aerr" style="margin-top:8px"></div>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" id="aok">Desbloquear</button></div>`);
  const ok = async () => {
    const r = await claveDuenio($('#apw').value, 'accion', sinRed);
    if (!r) {
      son('error');
      if ($('#aerr')) {
        $('#aerr').textContent = r === null
          ? 'Para eso hace falta internet. Probá cuando vuelva la conexión.'
          : 'Contraseña incorrecta.';
      }
      return;
    }
    cerrarModal();
    cb();
  };
  $('#aok').onclick = ok;
  onEnter($('#apw'), ok);
}

/* ================= Red offline ================= */
export function renderRed() {
  const b = $('#offbar');
  if (!b) return;
  const n = pendientes();
  b.hidden = S.online && !n;
  b.className = 'offbar' + (S.online ? ' sync' : '');
  b.innerHTML = S.online
    ? `<span class="dot"></span><b>Volvió internet</b><span>Subiendo ${n} ${n === 1 ? 'venta' : 'ventas'}…</span>`
    : `<span class="dot"></span><b>Sin internet</b><span>Podés seguir vendiendo: las ventas se guardan en esta compu y se suben solas cuando vuelva la conexión.</span>${n ? `<span class="pn">${n} por subir</span>` : ''}`;
}

export function sincronizar() {
  if (REAL) return subir();
  const n = pendientes();
  if (!S.online || !n) return renderRed();
  renderRed();
  setTimeout(() => {
    if (!S.online) return;
    S.D.pend = [];
    guardar();
    renderRed();
    notify({ icon: '☁️', title: 'Ventas subidas', text: `Se subieron ${n} ${n === 1 ? 'venta guardada' : 'ventas guardadas'} sin internet.`, ttl: 4500 });
    if (S.view === 'fact') S.onRender?.();
  }, 1600);
}

export function setOnline(v) {
  if (S.online === v) return;
  S.online = v;
  renderRed();
  if (!v) {
    notify({ key: 'off', kind: 'warn', icon: '📡', title: 'Se cortó internet', text: 'La caja sigue funcionando. El cobro con QR queda pausado hasta que vuelva.', ttl: 5000 });
  } else {
    sincronizar();
  }
  if (S.pay) {
    if (!v && S.pay.m === 'qr') S.pay.m = 'cash';
    S.onRenderCobro?.();
  }
}

export async function copiaAntes(motivo) {
  if (!REAL) {
    S.copiasDemo.unshift({ id: uid(), tipo: 'manual', motivo, ts: Date.now(), c: JSON.stringify(S.D) });
    S.copiasDemo.length = Math.min(S.copiasDemo.length, 5);
    return true;
  }
  if (!S.online) return false;
  try {
    if (hayPropios()) await subir();
    return !!(await api('copias.php', { accion: 'crear', motivo })).ok;
  } catch {
    return false;
  }
}

export function iniciarSync() {
  S.programarSubida = programarSubida;
  S.sincronizar = sincronizar;
  S.onRenderRed = renderRed;
  S.onMostrarAcceso = mostrarAcceso;

  setInterval(traerCambios, 20000);
  setInterval(revisarDuenio, 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) traerCambios();
  });
  addEventListener('offline', () => setOnline(false));
  addEventListener('online', () => setOnline(true));
  addEventListener('beforeunload', e => {
    if (REAL && S.DUE && hayPropios()) e.preventDefault();
  });
}
