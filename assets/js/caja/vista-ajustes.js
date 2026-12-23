import { hashPw } from '../core/crypto.js';
import { REAL } from '../core/env.js';
import { DAY, esc, fmt, fmt2, horaMin, r3, sod } from '../core/formato.js';
import { guardarTexto } from '../core/storage.js';
import { CFGDEF, cobro, KEYDEF, MLBL } from '../domain/medios-pago.js';
import { nuevoIdProducto } from '../domain/productos.js';
import { generarDatosDemoCaja } from '../domain/seed.js';
import { $, bajarBlob } from '../ui/dom.js';
import { cerrarModal, modal } from '../ui/modal.js';
import { toast } from '../ui/notificaciones.js';
import { guardarSon, son, SON } from '../ui/sonidos.js';
import { aplicarTema, THEMES } from '../ui/temas.js';
import { CFG, diasPrueba, guardar, initCats, prod, S, SA } from './estado.js';
import { ajPlanReal, api, copiaAntes } from './nube.js';
import { nComp, ticketHTML } from './tickets.js';
import { cliente, CL } from './vista-fiado.js';
import { quitarProd, resultadoCambio } from './vista-productos.js';

export const AJ = [
  ['pagos', '💳', 'Medios de pago'],
  ['negocio', '🏪', 'Datos del negocio'],
  ['sucursales', '📍', 'Sucursales'],
  ['atajos', '⌨️', 'Atajos y lectora'],
  ['apariencia', '🎨', 'Apariencia y sonido'],
  ['seguridad', '🔒', 'Seguridad'],
  ['datos', '🗄️', 'Datos y copias'],
  ['plan', '⭐', 'Plan y pago'],
];

export function setAjTab(tab) {
  S.ajTab = tab;
  renderAjustes();
}

export function renderAjustes() {
  $('#ajnav').innerHTML = AJ.map(([k, ic, l]) => `<button class="${S.ajTab === k ? 'on' : ''}" onclick="setAjTab('${k}')"><span>${ic}</span>${l}</button>`).join('');
  ({
    pagos: ajPagos,
    negocio: ajNegocio,
    sucursales: ajSucs,
    atajos: ajAtajos,
    apariencia: ajTema,
    seguridad: ajSeg,
    plan: ajPlan,
    datos: ajDatos,
  })[S.ajTab]();
}

function ajPagos() {
  S.draft = structuredClone({ rec: CFG().rec, cuotas: CFG().cuotas, round: CFG().round });
  S.draft.ej = 10000;
  $('#ajc').innerHTML = `
 <div class="panel"><h3>Recargos por medio de pago</h3><p class="d">El porcentaje extra que se le suma al cliente según cómo paga. Se aplica en la caja y se detalla en el ticket.</p>
  <div class="g3f" style="grid-template-columns:repeat(4,1fr)">
   <div class="mcard"><b>💵 Efectivo</b><div class="muted" style="height:48px;display:flex;align-items:center">Sin recargo</div></div>
   ${[['debit', '💳 Débito'], ['qr', '📱 QR'], ['transfer', '🏦 Transferencia']].map(([k, l]) => `<div class="mcard"><b>${l}</b><div class="pct"><input type="number" min="0" max="200" step="0.1" value="${S.draft.rec[k] || 0}" oninput="setDraftRec('${k}', this.value)"></div></div>`).join('')}
  </div></div>
 <div class="panel"><h3>💳 Tarjeta de crédito: cuotas</h3><p class="d">Definí en cuántas cuotas se puede pagar y cuánto se recarga en cada caso. La tabla muestra cómo queda con un monto de ejemplo.</p>
  <div class="tbar" style="margin-bottom:10px"><label class="f" style="margin:0;max-width:220px">Monto de ejemplo<input type="number" min="0" value="${S.draft.ej}" oninput="setDraftEj(this.value)"></label>
  <label class="f" style="margin:0;max-width:280px">Redondear el total cobrado<select onchange="setDraftRound(this.value)">${[[0, 'No redondear'], [10, 'Hacia arriba, a $10'], [50, 'Hacia arriba, a $50'], [100, 'Hacia arriba, a $100'], [500, 'Hacia arriba, a $500']].map(([v, l]) => `<option value="${v}" ${S.draft.round === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
  <div class="tw"><table class="cuotas" id="cuotas"></table></div>
  <button class="btn ghost sm" style="margin-top:14px" onclick="agregarCuota()">+ Agregar cuotas</button>
 </div>
 <div class="panel"><h3>📒 Fiado</h3><p class="d">Las ventas que el cliente se lleva y paga después. Se anotan en su cuenta, en la sección Fiado.</p>
  <label class="f" style="max-width:420px;margin:0">¿Quién puede fiar?<select onchange="setFiadoCfg(this.value)">${[['si', 'El empleado, hasta el límite de cada cliente'], ['clave', 'El empleado, siempre con la contraseña del dueño'], ['no', 'Nadie: no mostrar Fiado al cobrar']].map(([v, l]) => `<option value="${v}" ${(CFG().fiado || 'si') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
 <div class="save"><button class="btn ghost" onclick="renderAjustes()">Descartar cambios</button><button class="btn pri" onclick="guardarPagos()">Guardar cambios</button></div>`;
  dibCuotas();
}

export function setDraftRec(k, v) { S.draft.rec[k] = +v || 0; }
export function setDraftEj(v) { S.draft.ej = +v || 0; prevPagos(); }
export function setDraftRound(v) { S.draft.round = +v; prevPagos(); }
export function setFiadoCfg(v) { S.D.cfg.fiado = v; guardar(); toast('Guardado'); }
export function agregarCuota() { S.draft.cuotas.push({ n: Math.max(0, ...S.draft.cuotas.map(c => c.n)) + 3, r: 0 }); dibCuotas(); }
export function setCuotaN(i, v) { S.draft.cuotas[i].n = Math.max(1, +v || 1); prevPagos(); }
export function setCuotaR(i, v) { S.draft.cuotas[i].r = +v || 0; prevPagos(); }
export function quitarCuota(i) { S.draft.cuotas.splice(i, 1); dibCuotas(); }

function dibCuotas() {
  $('#cuotas').innerHTML = '<tr><th>Cuotas</th><th>Recargo</th><th class="r">Total a cobrar</th><th class="r">Valor de cada cuota</th><th class="r">Extra que paga el cliente</th><th></th></tr>'
    + S.draft.cuotas.map((c, i) => `<tr><td><input type="number" min="1" max="36" value="${c.n}" oninput="setCuotaN(${i}, this.value)"></td><td><div class="pct" style="max-width:110px"><input type="number" min="0" step="0.1" value="${c.r}" oninput="setCuotaR(${i}, this.value)"></div></td>
 <td class="r" id="ct${i}"></td><td class="r" id="cc${i}"></td><td class="r" id="ce${i}"></td><td class="r"><button class="lnk" onclick="quitarCuota(${i})">quitar</button></td></tr>`).join('');
  prevPagos();
}

function prevPagos() {
  S.draft.cuotas.forEach((c, i) => {
    const x = cobro(S.draft.ej, 'credit', c.n, S.draft);
    $('#ct' + i).innerHTML = `<b>${fmt(x.total)}</b>`;
    $('#cc' + i).textContent = (c.n > 1 ? c.n + ' × ' : '') + fmt2(x.cuota);
    $('#ce' + i).textContent = x.rec ? '+' + fmt(x.rec) : '—';
  });
}

export function guardarPagos() {
  const ns = S.draft.cuotas.map(c => c.n);
  if (new Set(ns).size !== ns.length) return toast('Hay dos filas con la misma cantidad de cuotas', true);
  Object.assign(S.D.cfg, { rec: S.draft.rec, cuotas: S.draft.cuotas.toSorted((a, b) => a.n - b.n), round: S.draft.round });
  guardar();
  toast('Recargos guardados');
  renderAjustes();
}

function ajNegocio() {
  const b = S.D.biz;
  const last = SA().at(-1) || S.D.sales.at(-1);
  $('#ajc').innerHTML = `<div class="panel"><h3>Datos del negocio</h3><p class="d">Aparecen en los tickets y facturas de todas las sucursales.</p>
  <div class="g2f"><label class="f">Nombre del negocio<input id="bn" value="${esc(b.name)}"></label><label class="f">CUIT<input id="bc" value="${esc(b.cuit)}"></label></div>
  <div class="g2f"><label class="f">Dirección fiscal<input id="ba" value="${esc(b.addr)}"></label><label class="f">Teléfono<input id="bt" value="${esc(b.tel)}"></label></div>
  <label class="f">Mensaje al pie del ticket<input id="bf" value="${esc(b.foot)}"></label>
  <div class="save"><button class="btn pri" onclick="guardarNegocio()">Guardar cambios</button></div></div>
  ${last ? `<div class="panel"><h3>Así sale el ticket</h3><div style="max-width:420px">${ticketHTML(last)}</div></div>` : ''}`;
}

export function guardarNegocio() {
  Object.assign(S.D.biz, {
    name: $('#bn').value.trim() || S.D.biz.name,
    cuit: $('#bc').value.trim(),
    addr: $('#ba').value.trim(),
    tel: $('#bt').value.trim(),
    foot: $('#bf').value.trim(),
  });
  guardar();
  toast('Datos guardados');
  renderAjustes();
}

function ajSucs() {
  const t0 = sod(Date.now());
  $('#ajc').innerHTML = `<div class="panel"><h3>Sucursales <small>${S.D.sucs.length} ${S.D.sucs.length === 1 ? 'local' : 'locales'}</small></h3><p class="d">Cada sucursal tiene sus propios productos, stock, caja y facturas. En el panel las ves juntas o por separado.</p>
  <div class="sucs">${S.D.sucs.map(s => {
    const hoy = S.D.sales.filter(x => x.suc === s.id && x.ts >= t0);
    const np = S.D.prods.filter(p => p.suc === s.id).length;
    return `<div class="suc ${s.id === S.D.act ? 'cur' : ''}"><span class="ic">📍</span>
   <div><b>${esc(s.name)}</b>${s.id === S.D.act ? ' <span class="pill ok">Activa</span>' : ''}<small>${esc(s.addr || 'Sin dirección')} · Punto de venta ${String(s.pv).padStart(4, '0')} · Empleado: ${esc(s.emp)}</small><small>${np} productos · hoy ${hoy.length} ventas por ${fmt(hoy.reduce((a, x) => a + x.total, 0))}</small></div>
   <div class="bt">${s.id !== S.D.act ? `<button class="ib" onclick="cambiarSuc(${s.id})">Usar esta</button>` : ''}<button class="ib" onclick="formSuc(${s.id})">Editar</button>${S.D.sucs.length > 1 ? `<button class="ib" onclick="borrarSuc(${s.id})">Borrar</button>` : ''}</div></div>`;
  }).join('')}</div>
  <button class="btn pri" style="margin-top:20px" onclick="formSuc()">+ Agregar sucursal</button>
  <p class="foot">Cada sucursal adicional suma ${S.PLAN && S.PLAN.suc > 0 ? fmt(S.PLAN.suc) : '$7.000'} por mes a tu plan.</p></div>`;
}

export function formSuc(id) {
  const s = id ? S.D.sucs.find(x => x.id === id) : { name: '', addr: '', pv: Math.max(0, ...S.D.sucs.map(x => x.pv)) + 1, emp: '' };
  modal(`<h2>${id ? 'Editar sucursal' : 'Nueva sucursal'}</h2><p>${id ? 'Cambiá los datos de la sucursal.' : 'Sumá otro local a tu cuenta.'}</p>
 <label class="f">Nombre<input id="sn" value="${esc(s.name)}" placeholder="Ej: Sucursal Centro"></label>
 <label class="f">Dirección<input id="sa" value="${esc(s.addr)}" placeholder="Calle y número"></label>
 <div class="g2f"><label class="f">Punto de venta<input id="sp" type="number" min="1" value="${s.pv}"></label><label class="f">Empleado de la caja<input id="se" value="${esc(s.emp)}" placeholder="Nombre"></label></div>
 ${id ? '' : `<label class="f">Productos iniciales<select id="sc"><option value="0">Empezar sin productos</option>${S.D.sucs.map(x => `<option value="${x.id}">Copiar los de ${esc(x.name)} (con stock en 0)</option>`).join('')}</select></label>`}
 <div class="err" id="serr"></div>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" onclick="guardarSuc(${id || 0})">${id ? 'Guardar' : 'Crear sucursal'}</button></div>`);
}

export function guardarSuc(id) {
  const d = { name: $('#sn').value.trim(), addr: $('#sa').value.trim(), pv: +$('#sp').value || 1, emp: $('#se').value.trim() || 'Empleado' };
  if (!d.name) return $('#serr').textContent = 'Poné un nombre.';
  if (S.D.sucs.some(x => x.pv === d.pv && x.id !== id)) return $('#serr').textContent = 'Ese punto de venta ya lo usa otra sucursal.';
  if (id) Object.assign(S.D.sucs.find(x => x.id === id), d);
  else {
    const nid = Math.max(0, ...S.D.sucs.map(x => x.id)) + 1;
    const cp = +$('#sc').value;
    S.D.sucs.push({ id: nid, ...d });
    S.D.num[nid] = 1;
    S.D.lastClose[nid] = 0;
    if (cp) {
      let pid = nuevoIdProducto(S.D.prods);
      S.D.prods.filter(p => p.suc === cp).forEach(p => S.D.prods.push({ ...p, id: ++pid, suc: nid, stock: 0, upd: Date.now() }));
    }
  }
  guardar();
  cerrarModal();
  S.onRender?.();
  toast(id ? 'Sucursal actualizada' : 'Sucursal creada');
}

export function borrarSuc(id) {
  const s = S.D.sucs.find(x => x.id === id);
  modal(`<h2>¿Borrar ${esc(s.name)}?</h2><p>Se borran sus productos y su stock. Las ventas y cierres quedan en el historial. Esto no se puede deshacer.</p>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" onclick="okBorrarSuc(${id})">Borrar sucursal</button></div>`);
}

export function okBorrarSuc(id) {
  S.D.sucs = S.D.sucs.filter(x => x.id !== id);
  S.D.borrados = [...(Array.isArray(S.D.borrados) ? S.D.borrados : []), ...S.D.prods.filter(p => p.suc === id).map(p => ({ id: p.id, ts: Date.now() }))];
  S.D.prods = S.D.prods.filter(p => p.suc !== id);
  if (S.D.act === id) {
    S.D.act = S.D.sucs[0].id;
    S.cart = [];
  }
  if (S.psuc === id) S.psuc = 0;
  guardar();
  cerrarModal();
  S.onRender?.();
  toast('Sucursal borrada');
}

function ajAtajos() {
  const k = CFG().keys;
  $('#ajc').innerHTML = `<div class="panel"><h3>Lectora de códigos</h3>
  <label class="switch"><input type="checkbox" ${CFG().autoScan ? 'checked' : ''} onchange="setCfgBool('autoScan', this.checked, true)"><span><b>Agregar al carrito apenas se lee el código</b><small>No hace falta apretar Enter: cuando la lectora termina de escribir el código, el producto entra solo.</small></span></label>
  <label class="switch"><input type="checkbox" ${CFG().ticket ? 'checked' : ''} onchange="setCfgBool('ticket', this.checked, false)"><span><b>Imprimir factura por defecto</b><small>F10 y Enter finalizan la venta imprimiendo. Si lo apagás, finalizan sin imprimir y muestran "Venta finalizada".</small></span></label></div>
 <div class="panel"><h3>Atajos de teclado</h3><p class="d">Asigná una tecla a cada función para trabajar sin mouse. Usá teclas F (F1 a F12) o combinaciones con Ctrl o Alt, así no se cruzan con la lectora.</p>
  ${KEYDEF.map(([a, l]) => `<div class="krow"><span>${l}</span><span>${k[a] ? `<kbd>${esc(k[a])}</kbd>` : '<span class="muted">Sin tecla</span>'}</span><span style="display:flex;gap:8px"><button class="ib" onclick="capturar('${a}')">Cambiar</button>${k[a] ? `<button class="ib" onclick="quitarAtajo('${a}')">Quitar</button>` : ''}</span></div>`).join('')}
  <div class="save"><button class="btn ghost" onclick="restablecerAtajos()">Restablecer atajos</button></div></div>`;
}

export function setCfgBool(key, checked, withToast) {
  S.D.cfg[key] = checked;
  guardar();
  if (withToast) toast(checked ? 'Agregado automático activado' : 'Ahora hay que apretar Enter');
}

export function quitarAtajo(a) {
  S.D.cfg.keys[a] = '';
  guardar();
  renderAjustes();
  S.onRenderTop?.();
}

export function restablecerAtajos() {
  S.D.cfg.keys = CFGDEF().keys;
  guardar();
  renderAjustes();
  S.onRenderTop?.();
  toast('Atajos restablecidos');
}

export function capturar(a) {
  const l = KEYDEF.find(x => x[0] === a)[1];
  modal(`<h2>Nueva tecla</h2><p>Para: <b>${l}</b></p><div class="capture">Presioná la tecla o combinación…</div><div class="err" id="caerr"></div>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button></div>`);
  S.capture = a;
}

function ajTema() {
  $('#ajc').innerHTML = `<div class="panel"><h3>Paleta de colores</h3><p class="d">Se aplica a toda la app, en todas las sucursales.</p>
 <div class="themes">${Object.entries(THEMES).map(([k, t]) => `<button class="th ${CFG().theme === k ? 'on' : ''}" onclick="elegirTema('${k}')"><div class="sw"><i style="background:${t.bg}"></i><i style="background:${t.side}"></i><i style="background:${t.ac}"></i><i style="background:${t.soft}"></i></div><b>${t.n}</b>${CFG().theme === k ? ' ✓' : ''}</button>`).join('')}</div></div>
 <div class="panel"><h3>🔊 Sonidos</h3><p class="d">Al escanear, cobrar, si algo sale mal y al tocar los botones. Vale solo para esta compu.</p>
  <label class="f" style="max-width:320px">Volumen<select id="svol" onchange="cambiarVolumen(this.value)">${[[0, 'Sin sonido'], [.2, 'Bajo'], [.5, 'Medio'], [1, 'Alto']].map(([v, l]) => `<option value="${v}" ${SON.v === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <label class="switch"><input type="checkbox" id="sclic" ${SON.clic ? 'checked' : ''} onchange="cambiarSonClic(this.checked)"><span><b>Sonido en cada botón</b><small>Si lo apagás, quedan solo los de escanear, cobrar y error.</small></span></label>
  <div class="quick"><button onclick="probarSon('sumar')">▶ Producto</button><button onclick="probarSon('venta')">▶ Venta</button><button onclick="probarSon('error')">▶ Error</button></div></div>`;
}

export function elegirTema(k) { S.D.cfg.theme = k; aplicarTema(k); guardar(); renderAjustes(); }
export function cambiarVolumen(v) { SON.v = +v; guardarSon(); son('sumar'); }
export function cambiarSonClic(c) { SON.clic = c; guardarSon(); }
export function probarSon(k) { son(k); }

function ajSeg() {
  $('#ajc').innerHTML = `<div class="panel"><h3>Contraseña de administrador</h3><p class="d">La piden el ingreso del dueño y los permisos para editar o borrar productos.</p>
  <label class="f">Contraseña actual<input id="p0" type="password"></label>
  <div class="g2f"><label class="f">Nueva contraseña<input id="p1" type="password" placeholder="6 o más, con un número y # o *"></label><label class="f">Repetir la nueva<input id="p2" type="password"></label></div>
  <div class="err" id="perr"></div>
  <div class="save"><button class="btn pri" onclick="cambiarPw()">Cambiar contraseña</button></div></div>
 <div class="panel"><h3>Sesión</h3><p class="d">Cerrá la sesión del dueño para dejar la caja lista para un empleado.</p><div><button class="btn danger" onclick="salir()">Cerrar sesión</button>${REAL ? ' <button class="btn ghost" onclick="salirCuenta()">Salir de la cuenta en esta compu</button>' : ''}</div></div>`;
}

export async function cambiarPw() {
  const e = m => { $('#perr').textContent = m; };
  const a = $('#p0').value;
  const b = $('#p1').value;
  if (REAL) {
    if (b.length < 6 || !/\d/.test(b)) return e('La nueva tiene que tener 6 o más caracteres y un número.');
    if (b !== $('#p2').value) return e('Las contraseñas nuevas no coinciden.');
    if (!S.online) return e('Para cambiar la contraseña necesitás internet.');
    let j;
    try { j = await api('cuenta.php', { accion: 'cambiar_clave', actual: a, nueva: b }); } catch { return e('No hay conexión.'); }
    if (!j.ok) return e(j.error);
    try { guardarTexto('cr_pwh', await hashPw(b)); } catch {}
    toast('Contraseña cambiada');
    return renderAjustes();
  }
  if (a !== S.D.pw) return e('La contraseña actual no es correcta.');
  if (b.length < 6 || !/\d/.test(b) || !/[#*]/.test(b)) return e('La nueva tiene que tener 6 o más caracteres, un número y # o *.');
  if (b !== $('#p2').value) return e('Las contraseñas nuevas no coinciden.');
  S.D.pw = b;
  guardar();
  toast('Contraseña cambiada');
  renderAjustes();
}

function ajPlan() {
  if (REAL) return ajPlanReal();
  const ap = !!CFG().autopay;
  const fin = new Date(Date.now() + 30 * DAY).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
  $('#ajc').innerHTML = `<div class="panel"><h3>Tu plan <small><span class="pill ok">Prueba gratis · quedan ${diasPrueba()} días</span></small></h3>
  <div class="mrow"><span>Plan</span><b>CajaRemota</b></div>
  <div class="mrow"><span>Sucursales</span><b>${S.D.sucs.length}</b></div>
  <div class="mrow"><span>Funciona con</span><b>Tu lectora de códigos y tu impresora de tickets</b></div>
  <div class="mrow"><span>Abono mensual</span><b class="muted">$11.000</b></div>
  <div class="steps3"><div class="on"><i>1</i><b>Hoy</b><small>Prueba gratis de 30 días, con todo habilitado.</small></div>
   <div><i>2</i><b>${fin}</b><small>Primer pago con Mercado Pago. Con ese pago la cuenta queda habilitada.</small></div>
   <div><i>3</i><b>Cada mes</b><small>Se renueva solo si dejás activado el pago automático.</small></div></div></div>
 <div class="panel"><h3><span class="mp">Mercado Pago</span> Pago del abono</h3><p class="d">Pagás con tarjeta, dinero en cuenta o efectivo desde Mercado Pago. CajaRemota no guarda los datos de tu tarjeta.</p>
  <label class="switch"><input type="checkbox" ${ap ? 'checked' : ''} onchange="toggleDemoAuto(this.checked)"><span><b>Pago automático con Mercado Pago</b><small>El abono se cobra solo cada mes y la cuenta se renueva sin que hagas nada. Lo cancelás cuando quieras.</small></span></label>
  <div class="note" style="margin:10px 0 18px">${ap ? `Próximo cobro automático: <b>${fin}</b> · $11.000` : 'Sin pago automático: te avisamos unos días antes de que termine la prueba para que pagues.'}</div>
  <button class="btn mpbtn" onclick="pagarMP()">Pagar con Mercado Pago</button></div>
 <div class="panel"><h3>Historial de pagos</h3><p class="muted">Todavía no hay pagos: estás en el mes de prueba.</p>
  <div class="save">${REAL ? '' : '<button class="btn ghost" onclick="restaurarDemo()">Restaurar datos de ejemplo</button>'}</div></div>`;
}

export function toggleDemoAuto(checked) {
  S.D.cfg.autopay = checked;
  guardar();
  ajPlan();
  toast(checked ? 'Pago automático activado' : 'Pago automático desactivado');
}

export function restaurarDemo() {
  S.D = generarDatosDemoCaja();
  initCats();
  guardar();
  S.cart = [];
  S.psuc = 0;
  S.pcat = 'Todas';
  aplicarTema(S.D.cfg.theme);
  S.onRender?.();
  toast('Datos de ejemplo restaurados');
}

export function pagarMP() {
  modal(`<div class="mic">💳</div><h2>Pagar con Mercado Pago</h2><p>En la versión final este botón abre el pago seguro de Mercado Pago. Cuando el pago se acredita, la cuenta queda habilitada${CFG().autopay ? ' y queda programado el cobro automático de cada mes' : ''}.</p>
 <div class="mrow"><span>Abono mensual</span><b>$11.000</b></div><div class="act"><button class="btn pri" onclick="cerrarModal()">Entendido</button></div>`);
}

function ajDatos() {
  const ns = S.D.sales.length;
  const ni = S.D.sales.reduce((a, s) => a + s.items.length, 0);
  const np = S.D.prods.length;
  const first = S.D.sales[0]?.ts || Date.now();
  const dias = Math.max(1, Math.round((Date.now() - first) / DAY));
  const porDia = ns / dias;
  const porVenta = 0.25 + 0.12 * (ni / Math.max(1, ns));
  const kb = ns * porVenta + np * 0.3;
  const anual = porDia * 365 * porVenta;
  const keep = CFG().keep || 12;
  const fk = k => (k < 1024 ? Math.round(k) + ' KB' : (k / 1024).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' MB');
  setTimeout(pintarCopias);
  $('#ajc').innerHTML = `<div class="panel"><h3>🛟 Copias de seguridad</h3><p class="d">Se hace una copia sola por día y otra antes de cada cambio grande. Se guardan 30 días. Si borraste o cambiaste productos por error, los recuperás desde acá.</p>
  <div id="copias"><p class="muted">Cargando…</p></div>
  <button class="btn ghost" style="margin-top:18px" onclick="hacerCopia(this)">Hacer una copia ahora</button></div>
 <div class="panel"><h3>Espacio que usa tu cuenta</h3><p class="d">Las facturas no se guardan como archivos: se arman en el momento con los datos de la venta. Por eso ocupan muy poco.</p>
  <div class="kpis" style="grid-template-columns:repeat(3,1fr);margin:0"><div class="kpi"><small>Productos</small><b>${np.toLocaleString('es-AR')}</b><span class="dl muted">en ${S.D.sucs.length} sucursales</span></div>
  <div class="kpi"><small>Ventas guardadas</small><b>${ns.toLocaleString('es-AR')}</b><span class="dl muted">${Math.round(porDia)} por día en promedio</span></div>
  <div class="kpi"><small>Espacio aproximado</small><b>${fk(kb)}</b><span class="dl muted">≈ ${fk(anual)} por año a este ritmo</span></div></div></div>
 <div class="panel"><h3>Limpieza automática</h3><p class="d">Una vez por mes el sistema borra el detalle de las ventas más viejas. Antes guarda un resumen por día y por producto, así el panel y la rentabilidad siguen funcionando.</p>
  <label class="f" style="max-width:420px">Guardar el detalle de cada venta durante<select onchange="setKeepMeses(this.value)">${[6, 12, 24, 60].map(m => `<option value="${m}" ${keep === m ? 'selected' : ''}>${m < 24 ? m + ' meses' : m / 12 + ' años'}</option>`).join('')}</select></label>
  <div class="note" style="margin:0 0 18px">Antes de que se borre, descargá una copia y guardala. Consultá con tu contador cuánto tiempo tenés que conservar los comprobantes.</div>
  <button class="btn ghost" onclick="exportar()">⬇️ Descargar copia de las ventas (Excel)</button></div>`;
}

export function setKeepMeses(v) {
  S.D.cfg.keep = +v;
  guardar();
  toast('Guardado');
}

async function pintarCopias() {
  let L;
  let e = '';
  if (!REAL) {
    L = S.copiasDemo.map(c => {
      const d = JSON.parse(c.c);
      return { ...c, productos: d.prods.length, ventas: d.sales.length };
    });
  } else if (!S.online) {
    e = 'Sin internet: las copias están guardadas en el servidor. Probá cuando vuelva la conexión.';
  } else {
    try {
      const j = await api('copias.php');
      if (j.ok) L = j.copias;
      else e = j.error || 'No pudimos traer las copias.';
    } catch {
      e = 'No pudimos traer las copias. Probá de nuevo.';
    }
  }
  const b = $('#copias');
  if (!b) return;
  if (e) {
    b.innerHTML = `<p class="muted">${esc(e)}</p>`;
    return;
  }
  const V = S.verTodasCop ? L : L.slice(0, 7);
  b.innerHTML = V.map(c => `<div class="mrow"><span><b>${new Date(c.ts).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}</b> · ${horaMin(c.ts)}<br><small class="muted">${c.tipo === 'diaria' ? 'Automática' : esc(c.motivo || 'Hecha a mano')} · ${c.productos} productos · ${c.ventas} ventas</small></span><button class="ib" onclick="recuperar('${c.id}')">Recuperar…</button></div>`).join('')
    || '<p class="muted">Todavía no hay copias. La primera se hace sola, o hacé una ahora.</p>';
  if (L.length > V.length) {
    b.innerHTML += `<button class="lnk" style="margin-top:12px" onclick="verMasCopias()">Ver las ${L.length} copias</button>`;
  }
}

export function verMasCopias() {
  S.verTodasCop = true;
  pintarCopias();
}

export async function hacerCopia(b) {
  b.disabled = true;
  const ok = await copiaAntes('Hecha a mano');
  b.disabled = false;
  toast(ok ? 'Copia guardada' : 'No se pudo hacer la copia. Revisá la conexión.', !ok);
  pintarCopias();
}

export async function recuperar(id) {
  let X;
  let ts;
  if (REAL) {
    toast('Abriendo la copia…');
    let j = null;
    try { j = await api('copias.php', { accion: 'ver', id: +id }); } catch {}
    if (!j || !j.ok) return toast((j && j.error) || 'No pudimos abrir la copia.', true);
    X = j.contenido;
    ts = j.ts;
  } else {
    const c = S.copiasDemo.find(x => x.id === id);
    X = JSON.parse(c.c);
    ts = c.ts;
  }

  const CK = ['price', 'cost', 'name', 'code', 'sec', 'min', 'unit'];
  const hay = new Map(S.D.prods.map(p => [p.id, p]));
  const cods = new Set(S.D.prods.map(p => p.suc + '|' + p.code));
  const sucs = new Set(S.D.sucs.map(s => s.id));
  const ks = s => s.suc + '|' + s.num + '|' + s.ts;
  const ya = new Set((X.sales || []).map(ks));
  const v = {};
  S.D.sales.forEach(s => {
    if (!ya.has(ks(s))) {
      s.items.forEach(i => {
        const k = s.suc + '|' + i.code;
        v[k] = (v[k] || 0) + i.qty;
      });
    }
  });
  const stkCalc = p => r3(p.stock - (v[p.suc + '|' + p.code] || 0));
  const bor = X.prods.filter(p => sucs.has(p.suc) && !hay.has(p.id) && !cods.has(p.suc + '|' + p.code));
  const cam = X.prods.filter(p => {
    const a = hay.get(p.id);
    return a && (CK.some(k => (a[k] ?? null) !== (p[k] ?? null)) || r3(a.stock) !== stkCalc(p));
  });
  const cl = (X.clientes || []).filter(c => {
    const a = cliente(c.id);
    return !c.baja && (!a || a.baja);
  });
  const nom = L => esc(L.slice(0, 5).map(p => p.name).join(', ')) + (L.length > 5 ? '…' : '');

  modal(`<h2>Recuperar la copia</h2><p>Del ${new Date(ts).toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>
 <label class="switch"><input type="checkbox" id="r1" ${bor.length ? 'checked' : 'disabled'}><span><b>Traer los productos borrados (${bor.length})</b><small>${bor.length ? nom(bor) : 'No falta ninguno de los que había ese día.'}</small></span></label>
 <label class="switch"><input type="checkbox" id="r2" ${cam.length ? '' : 'disabled'}><span><b>Volver atrás los productos que cambiaron (${cam.length})</b><small>${cam.length ? nom(cam) + '. ' : ''}Precio, costo, nombre, categoría y stock como estaban ese día. Al stock le descontamos lo que vendiste después; si entró mercadería, revisalo.</small></span></label>
 ${cl.length ? `<label class="switch"><input type="checkbox" id="r3" checked><span><b>Traer los clientes borrados (${cl.length})</b><small>${nom(cl)}</small></span></label>` : ''}
 <div class="note" style="margin-top:14px">Las ventas, los cierres y el fiado no se tocan. Los productos que cargaste después de esa copia quedan.</div>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" id="rok">Recuperar</button></div>`, true);

  const K = ['#r1', '#r2', '#r3'];
  const est = () => { $('#rok').disabled = !K.some(k => $(k) && $(k).checked); };
  K.forEach(k => { if ($(k)) $(k).onchange = est; });
  est();

  $('#rok').onclick = async () => {
    const [a, b, c] = K.map(k => !!($(k) && $(k).checked));
    $('#rok').disabled = true;
    $('#rok').textContent = 'Recuperando…';
    await copiaAntes('Antes de recuperar una copia');
    const now = Date.now();
    const U = { nuevos: [], prev: [] };
    const cat = p => {
      if (!S.D.cats.some(x => x.name === p.sec)) {
        S.D.cats.push((X.cats || []).find(x => x.name === p.sec) || { name: p.sec, em: '📦' });
      }
    };
    if (a) {
      bor.forEach(p => {
        if (prod(p.id)) return;
        cat(p);
        S.D.prods.push({ ...p, stock: stkCalc(p), upd: now, costTs: now });
        U.nuevos.push(p.id);
      });
    }
    if (b) {
      cam.forEach(p => {
        const x = prod(p.id);
        if (!x) return;
        U.prev.push({ ...x });
        cat(p);
        Object.assign(x, p, { stock: stkCalc(p), upd: now, costTs: now });
      });
    }
    if (c) {
      cl.forEach(k => {
        const x = cliente(k.id);
        if (x) Object.assign(x, { baja: false, upd: now });
        else CL().push({ ...k, upd: now });
      });
    }
    guardar();
    S.onRender?.();
    resultadoCambio('Copia recuperada', `Productos traídos: ${a ? bor.length : 0}. Vueltos atrás: ${b ? cam.length : 0}.${c ? ` Clientes traídos: ${cl.length}.` : ''}`, U);
  };
}

export function exportar() {
  const rows = [['Comprobante', 'Fecha', 'Sucursal', 'Cajero', 'Producto', 'Cantidad', 'Precio', 'Subtotal venta', 'Recargo', 'Total venta', 'Medio de pago', 'Cuotas']];
  S.D.sales.forEach(s => s.items.forEach(i => rows.push([
    nComp(s),
    new Date(s.ts).toLocaleString('es-AR'),
    sucName(s.suc),
    s.user,
    i.name,
    String(i.qty).replace('.', ','),
    i.price,
    s.sub,
    s.rec || 0,
    s.total,
    MLBL[s.method],
    s.n || '',
  ])));
  const csv = '\ufeff' + rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\r\n');
  bajarBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'cajaremota-ventas.csv');
  toast('Copia descargada');
}
