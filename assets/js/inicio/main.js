import { hashPw } from '../core/crypto.js';
import { ONLINE_PROTO } from '../core/env.js';
import { registrarServiceWorker } from '../core/pwa.js';
import { guardarJson, guardarTexto } from '../core/storage.js';
import { $, onEnter, registrarAcciones } from '../ui/dom.js';

fetch('api/precio.php')
  .then(r => r.json())
  .then(j => {
    if (!j.ok) return;
    const f = n => '$' + Number(n).toLocaleString('es-AR');
    if (j.precio > 0) $('#pmes').textContent = f(j.precio);
    if (j.suc > 0) $('#psuc').textContent = f(j.suc) + ' / mes';
  })
  .catch(() => {});

addEventListener('DOMContentLoaded', () => {
  if (/[?&]baja\b/.test(location.search)) {
    const s = $('#ht');
    if (s) s.value = 'baja';
  }
});

function irRegistro(plan) {
  if (plan) {
    const r = document.querySelector('input[name=plan][value="' + plan + '"]');
    if (r) r.checked = true;
  }
  document.body.classList.add('reg');
  scrollTo(0, 0);
  setTimeout(() => $('#k').focus(), 50);
}

function irInicio() {
  document.body.classList.remove('reg');
  ['paso2', 'paso3', 'paso4'].forEach(id => { $('#' + id).hidden = true; });
  $('#paso1').hidden = false;
  ['#p2', '#p3'].forEach(s => $(s).classList.remove('on'));
  scrollTo(0, 0);
}

function siguiente() {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($('#m').value.trim())) return $('#e1').textContent = 'Poné un correo válido.';
  if (!$('#k').value.trim()) return $('#e1').textContent = 'Poné el nombre de tu local.';
  if (!$('#n').value.trim()) return $('#e1').textContent = 'Poné tu nombre.';
  $('#e1').textContent = '';
  $('#paso1').hidden = true;
  $('#paso2').hidden = false;
  $('#p2').classList.add('on');
  $('#u').focus();
}

function atras() {
  $('#paso2').hidden = true;
  $('#paso1').hidden = false;
  $('#p2').classList.remove('on');
}

function reglas() {
  const p = $('#pw').value;
  $('#r1').className = p.length >= 6 ? 'ok' : '';
  $('#r2').className = /\d/.test(p) ? 'ok' : '';
  $('#r3').className = /[#*]/.test(p) ? 'ok' : '';
}

function enviar(ev) {
  ev.preventDefault();
  const e = m => ($('#e2').textContent = m, false);
  const u = $('#u').value.trim();
  const p = $('#pw').value;
  if ($('#paso2').hidden) {
    siguiente();
    return false;
  }
  if (!/^[A-Za-z0-9_.-]{3,30}$/.test(u)) return e('Usuario: de 3 a 30 letras, números, punto, guion o guion bajo.');
  if (p.length < 6 || !/\d/.test(p) || !/[#*]/.test(p)) return e('La contraseña tiene que cumplir las 3 condiciones.');
  if (p !== $('#pw2').value) return e('Las contraseñas no coinciden.');
  if (!$('#acepto').checked) return e('Para crear la cuenta tenés que aceptar los Términos y la Política de privacidad.');
  e('');
  registrar();
  return false;
}

async function cuenta(datos) {
  const r = await fetch('api/cuenta.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos),
  });
  let j;
  try { j = await r.json(); } catch { j = { ok: false, error: 'El servidor no respondió bien. Probá de nuevo.' }; }
  return j;
}

function botonCarga(sel, on, txt) {
  const b = document.querySelector(sel);
  if (b) {
    b.disabled = on;
    b.textContent = txt;
  }
}

function aPaso3() {
  $('#mm').textContent = $('#m').value.trim();
  $('#paso2').hidden = true;
  $('#paso3').hidden = false;
  $('#p3').classList.add('on');
  setTimeout(() => $('#code input').focus(), 30);
}

async function registrar() {
  if (!ONLINE_PROTO) return aPaso3();
  const e = m => { $('#e2').textContent = m; };
  const btn = '#paso2 button[type=submit]';
  botonCarga(btn, true, 'Creando tu cuenta…');
  let j;
  try {
    j = await cuenta({
      accion: 'registro',
      email: $('#m').value.trim(),
      local: $('#k').value.trim(),
      nombre: $('#n').value.trim(),
      whatsapp: $('#w').value.trim(),
      tipo: $('#t').value,
      usuario: $('#u').value.trim(),
      clave: $('#pw').value,
      productos: $('#seed').checked,
      acepta: $('#acepto').checked,
    });
  } catch {
    botonCarga(btn, false, 'Crear cuenta');
    return e('No hay conexión. Revisá internet y probá de nuevo.');
  }
  botonCarga(btn, false, 'Crear cuenta');
  if (!j.ok) return e(j.error || 'No pudimos crear la cuenta.');
  aPaso3();
}

const cajas = () => [...document.querySelectorAll('#code input')];
document.addEventListener('DOMContentLoaded', () => {
  cajas().forEach((c, i, a) => {
    c.addEventListener('input', () => {
      c.value = c.value.replace(/\D/g, '');
      if (c.value && a[i + 1]) a[i + 1].focus();
    });
    c.addEventListener('keydown', ev => {
      if (ev.key === 'Backspace' && !c.value && a[i - 1]) a[i - 1].focus();
    });
    onEnter(c, verificar);
    c.addEventListener('paste', ev => {
      const d = (ev.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
      if (!d) return;
      ev.preventDefault();
      d.split('').forEach((n, j) => { if (a[j]) a[j].value = n; });
      (a[d.length] || a[5]).focus();
    });
  });
});

function verificar() {
  const c = cajas().map(x => x.value).join('');
  if (c.length < 6) return $('#e3').textContent = 'Completá los 6 números.';
  $('#e3').textContent = '';
  $('#kn').textContent = $('#k').value.trim();
  if (ONLINE_PROTO) return activar(c);
  $('#paso3').hidden = true;
  $('#paso4').hidden = false;
}

async function activar(c) {
  const btn = '#paso3 .btn-dark';
  botonCarga(btn, true, 'Verificando…');
  let j;
  try { j = await cuenta({ accion: 'verificar', email: $('#m').value.trim(), codigo: c }); } catch {
    botonCarga(btn, false, 'Verificar y entrar');
    return $('#e3').textContent = 'No hay conexión.';
  }
  botonCarga(btn, false, 'Verificar y entrar');
  if (!j.ok) return $('#e3').textContent = j.error || 'No pudimos verificar el código.';
  guardarTexto('cr_token', j.token);
  guardarJson('cr_cuenta', j.cuenta);
  try { guardarTexto('cr_pwh', await hashPw($('#pw').value)); } catch {}
  if (j.cuenta && j.cuenta.dias_prueba != null) $('#dd').textContent = j.cuenta.dias_prueba + ' días';
  $('#pw').value = $('#pw2').value = '';
  $('#paso3').hidden = true;
  $('#paso4').hidden = false;
}

function reenviar(b) {
  if (ONLINE_PROTO) cuenta({ accion: 'reenviar', email: $('#m').value.trim() }).catch(() => {});
  b.innerHTML = 'Código reenviado. Puede tardar un minuto.';
  setTimeout(() => { b.innerHTML = '¿No te llegó? Mirá en Spam o <b>reenviar código</b>'; }, 30000);
}

if (location.hash === '#registro') setTimeout(() => irRegistro(), 0);
document.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229 && !$('#paso1').hidden && document.body.classList.contains('reg')) {
    ev.preventDefault();
    siguiente();
  }
});

// Soporte web
(() => {
  const f = document.getElementById('hf');
  if (!f) return;
  const byId = i => document.getElementById(i);
  const err = t => { byId('herr').textContent = t; };
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const n = byId('hn').value.trim();
    const m = byId('hm').value.trim();
    const x = byId('hx').value.trim();
    if (!n) return err('Decinos tu nombre.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) return err('Revisá tu correo: lo necesitamos para responderte.');
    if (x.length < 10) return err('Contanos un poco más en el mensaje.');
    err('');
    const b = byId('hb');
    b.disabled = true;
    b.textContent = 'Enviando…';
    const fd = new FormData();
    fd.append('origen', 'web');
    fd.append('nombre', n);
    fd.append('correo', m);
    fd.append('tipo', byId('ht').value);
    fd.append('asunto', 'Mensaje desde la web');
    fd.append('mensaje', x);
    fd.append('web', byId('hw').value);
    let ok = false;
    let id = '';
    let msg = '';
    try {
      const r = await fetch('api/soporte.php', { method: 'POST', body: fd });
      const j = await r.json();
      ok = !!j.ok;
      id = j.id || '';
      msg = j.error || '';
    } catch {}
    if (!ok && msg) {
      b.disabled = false;
      b.textContent = 'Enviar mensaje';
      return err(msg);
    }
    f.innerHTML = ok
      ? `<div class="hok"><span>✅</span><b>¡Recibimos tu mensaje!</b><p class="sub" style="margin:0 auto">Te respondemos a tu correo lo antes posible.${id ? ' Tu número de consulta es ' + id + '.' : ''}</p></div>`
      : '<div class="hok"><span>📨</span><b>Vista previa</b><p class="sub" style="margin:0 auto">Esta página todavía no está en el servidor, así que el mensaje no se envió. En Hostinger llega directo al correo de soporte.</p></div>';
  });
})();

// Instalar PWA en compu
let instPrompt = null;
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  instPrompt = e;
});
addEventListener('appinstalled', () => {
  instPrompt = null;
  mostrarComo('<b>¡Listo! CajaRemota quedó instalada.</b><ol><li>La vas a encontrar en el escritorio y en el menú de aplicaciones.</li></ol>');
});
registrarServiceWorker('sw.js');

const miOS = (() => {
  const u = navigator.userAgent;
  return /Mac/.test(u) && !/iPhone|iPad/.test(u) ? 'mac' : /Linux|X11/.test(u) && !/Android/.test(u) ? 'linux' : 'win';
})();
const nav = (() => {
  const u = navigator.userAgent;
  return /Edg\//.test(u) ? 'edge' : /Firefox/.test(u) ? 'firefox' : /Chrome|Chromium/.test(u) ? 'chrome' : /Safari/.test(u) ? 'safari' : 'otro';
})();

document.querySelectorAll('.dcard').forEach(c => {
  if (c.dataset.os === miOS) {
    c.classList.add('me');
    c.insertAdjacentHTML('afterbegin', '<span class="tag">Tu compu</span>');
  }
});

function mostrarComo(h) {
  const d = document.getElementById('dhow');
  d.innerHTML = h;
  d.classList.add('on');
  d.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function instalar(os) {
  if (matchMedia('(display-mode: standalone)').matches) {
    return mostrarComo('<b>Ya la tenés instalada.</b><ol><li>Abrila desde el ícono de CajaRemota en tu escritorio.</li></ol>');
  }
  if (os === miOS && instPrompt) {
    instPrompt.prompt();
    const r = await instPrompt.userChoice;
    instPrompt = null;
    if (r.outcome !== 'accepted') {
      mostrarComo('<b>No pasa nada.</b><ol><li>Cuando quieras, volvé a tocar el botón para instalarla.</li></ol>');
    }
    return;
  }
  const N = { win: 'Windows', mac: 'Mac', linux: 'Linux' }[os];
  if (os !== miOS) {
    return mostrarComo(`<b>Para instalarla en ${N}:</b><ol><li>En la compu con ${N}, entrá a esta página desde Chrome o Edge${os === 'mac' ? ' (o Safari)' : ''}.</li><li>Tocá <em>Descargar para ${N}</em> y confirmá con <em>Instalar</em>.</li></ol>`);
  }
  if (nav === 'safari') {
    return mostrarComo('<b>En Safari:</b><ol><li>Arriba, abrí el menú <kbd>Archivo</kbd>.</li><li>Elegí <kbd>Agregar al Dock</kbd> y tocá <kbd>Agregar</kbd>.</li><li>CajaRemota queda en el Dock y en Aplicaciones.</li></ol>');
  }
  if (nav === 'firefox') {
    return mostrarComo('<b>Firefox no permite instalar aplicaciones web.</b><ol><li>Abrí esta página en Chrome o Edge (los dos son gratis).</li><li>Tocá de nuevo <em>Descargar para ' + N + '</em>.</li></ol>');
  }
  mostrarComo(`<b>Instalala en 2 pasos:</b><ol><li>En la barra de direcciones, arriba a la derecha, tocá el ícono <kbd>⊕ Instalar</kbd> (o el menú <kbd>⋮</kbd> → <kbd>${nav === 'edge' ? 'Aplicaciones → Instalar este sitio como aplicación' : 'Transmitir, guardar y compartir → Instalar página como app'}</kbd>).</li><li>Confirmá con <kbd>Instalar</kbd>. Queda en el escritorio y en el menú de inicio.</li></ol>`);
}

registrarAcciones({
  irRegistro,
  irInicio,
  siguiente,
  atras,
  reglas,
  enviar,
  verificar,
  reenviar,
  instalar,
});
