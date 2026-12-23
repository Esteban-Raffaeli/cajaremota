import { REAL } from '../core/env.js';
import { esc } from '../core/formato.js';
import { registrarServiceWorker } from '../core/pwa.js';
import { $, $$, onEnter, registrarAcciones } from '../ui/dom.js';
import { cerrarModal, configurarModal, modal } from '../ui/modal.js';
import { toast } from '../ui/notificaciones.js';
import { activarSonidoClics, son } from '../ui/sonidos.js';
import { aplicarTema } from '../ui/temas.js';
import {
  avisoReponer,
  avisosInicio,
  CFG,
  guardar,
  hayPropios,
  inicializarEstado,
  initCats,
  PA,
  S,
  SA,
  sucName,
} from './estado.js';
import {
  abrirPlan,
  adherirAuto,
  arranque,
  cancelarAuto,
  claveDuenio,
  confirmarAuto,
  confirmarCancelarAuto,
  iniciarSync,
  ingresar,
  mostrarAcceso,
  olvido,
  pagarMes,
  pedirAdmin,
  pedirRecuperar,
  reenviarCodigo,
  restablecer,
  revisarDuenio,
  salirCuenta,
  subir,
  traerTodo,
  verificarCodigo,
  ajPlanReal,
} from './nube.js';
import { registrarTecladoGlobal } from './teclado.js';
import {
  cambiarPw,
  cambiarSonClic,
  cambiarVolumen,
  capturar,
  elegirTema,
  exportar,
  formSuc,
  guardarNegocio,
  guardarPagos,
  guardarSuc,
  hacerCopia,
  okBorrarSuc,
  pagarMP,
  probarSon,
  quitarAtajo,
  quitarCuota,
  recuperar,
  renderAjustes,
  restablecerAtajos,
  restaurarDemo,
  setAjTab,
  setCfgBool,
  setCuotaN,
  setCuotaR,
  setDraftEj,
  setDraftRec,
  setDraftRound,
  setFiadoCfg,
  setKeepMeses,
  toggleDemoAuto,
  verMasCopias,
  agregarCuota,
  borrarSuc,
} from './vista-ajustes.js';
import {
  abrirCobro,
  agregar,
  cambiarPrecio,
  cant,
  confirmar,
  elegir,
  payCashInput,
  payCuota,
  pesar,
  quitar,
  renderCaja,
  renderCart,
  renderCobro,
  scanInput,
  scanKey,
  setCash,
  setM,
  sugerir,
  vaciar,
} from './vista-caja.js';
import { cerrarCaja, renderCierre } from './vista-cierre.js';
import { imprimirPorId, imprimirSel, renderFact, selF, selTodas, verCambios, verComp, verRevisar } from './vista-facturas.js';
import {
  anotarDeuda,
  anularMovBtn,
  borrarCliBtn,
  clienteDesdeCobro,
  cobrarDeuda,
  editarCliBtn,
  formCliente,
  renderFiado,
  selectFiadoCli,
  verCliente,
} from './vista-fiado.js';
import { renderPanel, setPeriod, setPsuc, setTopBy } from './vista-panel.js';
import {
  aplicarImp,
  aumentar,
  bajarPlantilla,
  bajarProductos,
  borrarCatBtn,
  borrarProdBtn,
  catSel,
  editarCatBtn,
  editarProdBtn,
  formCat,
  formProd,
  gestionCats,
  guardarProd,
  impCfg,
  impMap,
  importar,
  listaAum,
  renderProd,
  setPcat,
  toggleAum,
} from './vista-productos.js';
import { enviarSoporte, initErrorLog, quitarSopImg, renderSoporte, setSopTipo, sopImg } from './vista-soporte.js';

const TIT = {
  caja: 'Caja',
  prod: 'Productos',
  fact: 'Facturas',
  cierre: 'Cierre de caja',
  fiado: 'Fiado',
  panel: 'Panel del dueño',
  ajustes: 'Ajustes',
  soporte: 'Soporte',
};

function initLogin() {
  $('#lname').textContent = S.D.biz.name;
  $('#lsuc').innerHTML = S.D.sucs.map(s => `<option value="${s.id}" ${s.id === S.D.act ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  const upd = () => {
    const s = S.D.sucs.find(x => x.id === +$('#lsuc').value);
    $('#lemp').textContent = (s ? s.emp : '') + ' · Empleado';
  };
  $('#lsuc').onchange = upd;
  upd();
}

function pedirDuenio() {
  modal(`<div class="mic">👑</div><h2>Ingreso del dueño</h2><p>Escribí la contraseña de administrador.</p>
 <input id="apw" type="password" placeholder="Contraseña">
 <div class="err" id="aerr" style="margin-top:8px"></div>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" id="own-ok">Entrar</button></div>`);
  $('#own-ok').onclick = okDuenio;
  onEnter($('#apw'), okDuenio);
}

async function okDuenio() {
  const ok = await claveDuenio($('#apw').value, 'entrar');
  const e = m => {
    son('error');
    if ($('#aerr')) $('#aerr').textContent = m;
  };
  if (ok === null) return e('Para entrar como dueño hace falta internet. Mientras tanto, podés vender entrando como empleado.');
  if (!ok) return e('Contraseña incorrecta.');
  if (REAL && !await traerTodo()) return e('No pudimos traer los datos. Probá de nuevo.');
  cerrarModal();
  entrar('own');
}

function entrar(r) {
  S.role = r;
  S.D.act = +$('#lsuc').value || S.D.act;
  guardar();
  $('#login').hidden = true;
  $('#app').hidden = false;
  $$('.own').forEach(b => { b.hidden = r !== 'own'; });
  go(r === 'own' ? 'panel' : 'caja');
  setTimeout(avisosInicio, 700);
}

function salir() {
  S.role = null;
  S.cart = [];
  cerrarModal();
  $('#app').hidden = true;
  $('#login').hidden = false;
  initLogin();
  if (REAL) {
    (async () => {
      if (hayPropios()) await subir();
      revisarDuenio();
    })();
  }
}

function cambiarSuc(id) {
  if (S.cart.length && !confirm('Cambiar de sucursal vacía el carrito. ¿Seguir?')) return renderTop();
  S.D.act = id;
  S.cart = [];
  guardar();
  render();
  toast('Sucursal activa: ' + sucName(id));
}

function renderTop() {
  const own = S.role === 'own';
  const su = S.D.sucs.find(s => s.id === S.D.act);
  $('#topsuc').hidden = !own;
  $('#succhip').hidden = own;
  $('#topsuc').innerHTML = S.D.sucs.map(s => `<option value="${s.id}" ${s.id === S.D.act ? 'selected' : ''}>📍 ${esc(s.name)}</option>`).join('');
  $('#succhip').textContent = '📍 ' + (su ? su.name : '');
  $('#rolechip').className = 'chip' + (own ? ' own' : '');
  $('#rolechip').textContent = own ? '👑 Dueño' : '🧑‍💼 ' + (su ? su.emp : '') + ' · Empleado';
  $$('kbd[data-k]').forEach(k => {
    const v = CFG().keys[k.dataset.k];
    k.textContent = v || '';
    k.hidden = !v;
  });
  $('#planlbl').textContent = 'Plan CajaRemota · ' + S.D.sucs.length + (S.D.sucs.length > 1 ? ' sucursales' : ' sucursal');
}

function go(v) {
  if ((v === 'panel' || v === 'ajustes') && S.role !== 'own') return;
  S.view = v;
  $$('.view').forEach(e => { e.hidden = e.id !== 'v-' + v; });
  $$('.nav').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('#title').textContent = TIT[v];
  render();
  if (v === 'caja') setTimeout(() => $('#scan').focus(), 20);
}

function render() {
  renderTop();
  ({
    caja: renderCaja,
    prod: renderProd,
    fact: renderFact,
    cierre: renderCierre,
    fiado: renderFiado,
    panel: renderPanel,
    ajustes: renderAjustes,
    soporte: renderSoporte,
  })[S.view]();
}

/* ---- Arranque ---- */
inicializarEstado();
aplicarTema(CFG().theme);
initCats();
initErrorLog();
configurarModal(() => {
  S.pay = null;
  S.capture = null;
  if (S.view === 'caja' && S.role) $('#scan').focus();
});
activarSonidoClics();
iniciarSync();
registrarTecladoGlobal();
registrarServiceWorker('sw.js');

S.onRender = render;
S.onRenderTop = renderTop;
S.onGo = go;
S.onInitLogin = initLogin;
S.onRenderAjustes = renderAjustes;
S.onRenderCobro = renderCobro;
S.onAbrirCobro = abrirCobro;
S.onConfirmar = confirmar;
S.onSetM = setM;
S.onVaciar = vaciar;
S.onScanInput = scanInput;
S.onFormProd = formProd;
S.onEntrar = entrar;

registrarAcciones({
  entrar,
  pedirDuenio,
  salir,
  salirCuenta,
  cambiarSuc,
  go,
  render,
  cerrarModal,
  // Caja
  scanInput,
  scanKey,
  elegir,
  abrirCobro,
  vaciar,
  cambiarPrecio,
  pesar,
  cant,
  quitar,
  setM,
  payCuota,
  payCashInput,
  setCash,
  confirmar,
  // Productos y categorías
  renderProd,
  setPcat,
  formCat,
  gestionCats,
  editarCatBtn,
  borrarCatBtn,
  catSel,
  formProd,
  editarProdBtn,
  borrarProdBtn,
  guardarProd,
  importar,
  bajarPlantilla,
  bajarProductos,
  impMap,
  impCfg,
  aplicarImp,
  aumentar,
  toggleAum,
  listaAum,
  // Facturas
  renderFact,
  selF,
  selTodas,
  imprimirSel,
  verComp,
  imprimirPorId,
  verRevisar,
  verCambios,
  // Fiado
  renderFiado,
  formCliente,
  verCliente,
  cobrarDeuda,
  anotarDeuda,
  anularMovBtn,
  editarCliBtn,
  borrarCliBtn,
  selectFiadoCli,
  clienteDesdeCobro,
  // Cierre y panel
  renderCierre,
  cerrarCaja,
  setPeriod,
  setPsuc,
  setTopBy,
  // Soporte
  setSopTipo,
  quitarSopImg,
  sopImg,
  enviarSoporte,
  // Ajustes y nube
  setAjTab,
  setDraftRec,
  setDraftEj,
  setDraftRound,
  setFiadoCfg,
  agregarCuota,
  setCuotaN,
  setCuotaR,
  quitarCuota,
  guardarPagos,
  guardarNegocio,
  formSuc,
  guardarSuc,
  borrarSuc,
  okBorrarSuc,
  setCfgBool,
  quitarAtajo,
  restablecerAtajos,
  capturar,
  elegirTema,
  cambiarVolumen,
  cambiarSonClic,
  probarSon,
  cambiarPw,
  toggleDemoAuto,
  restaurarDemo,
  pagarMP,
  setKeepMeses,
  verMasCopias,
  hacerCopia,
  recuperar,
  exportar,
  pedirAdmin,
  renderAjustes,
  abrirPlan,
  pagarMes,
  adherirAuto,
  confirmarAuto,
  cancelarAuto,
  confirmarCancelarAuto,
  ajPlanReal,
  ingresar,
  olvido,
  pedirRecuperar,
  restablecer,
  verificarCodigo,
  reenviarCodigo,
  mostrarAcceso,
  arranque,
});

initLogin();

// Atajos de vista previa demo por hash
(() => {
  const h = location.hash.slice(1);
  if (!h || REAL) return;
  const own = ['panel', 'cierre', 'facturas', 'ajustes', 'cobro', 'sucursales', 'atajos', 'tema', 'plan', 'datos'].includes(h);
  if (own) {
    S.role = 'own';
    $('#login').hidden = true;
    $('#app').hidden = false;
    $$('.own').forEach(b => { b.hidden = false; });
  } else {
    entrar('emp');
  }
  const P1 = PA();
  if (h === 'panel') go('panel');
  if (h === 'caja' || h === 'cobro') {
    go('caja');
    [0, 4, 13].forEach(i => agregar(P1[i].id));
    S.cart.push({ id: P1[14].id, qty: 1.25 });
    renderCart();
    if (h === 'caja') {
      $('#scan').value = 'pol';
      sugerir();
    } else {
      abrirCobro();
      setM('credit');
      S.pay.n = 3;
      renderCobro();
    }
  }
  if (h === 'vacia') go('caja');
  if (h === 'productos') go('prod');
  if (h === 'facturas') {
    go('fact');
    S.fsel = new Set(SA().slice(-2).map(s => s.id));
    renderFact();
  }
  if (h === 'cierre') go('cierre');
  if (h === 'ajustes') { S.ajTab = 'pagos'; go('ajustes'); }
  if (h === 'sucursales') { S.ajTab = 'sucursales'; go('ajustes'); }
  if (h === 'atajos') { S.ajTab = 'atajos'; go('ajustes'); }
  if (h === 'tema') { S.ajTab = 'apariencia'; go('ajustes'); }
  if (h === 'plan') { S.ajTab = 'plan'; go('ajustes'); }
  if (h === 'datos') { S.ajTab = 'datos'; go('ajustes'); }
  if (h === 'listo') {
    go('caja');
    [0, 4, 13].forEach(i => agregar(P1[i].id));
    abrirCobro();
    setCash(10000);
    confirmar(false);
    avisoReponer(P1[11]);
  }
  if (h === 'prod2') {
    go('prod');
    avisoReponer(P1[4]);
  }
})();

arranque();
