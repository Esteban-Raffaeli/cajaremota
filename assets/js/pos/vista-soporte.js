import { APP_VER } from '../core/env.js';
import { esc, hf } from '../core/formato.js';
import { $ } from '../ui/dom.js';
import { modal } from '../ui/modal.js';
import { toast } from '../ui/notificaciones.js';
import { guardar, S } from './estado.js';

const SOPORTE_URL = 'api/soporte.php';
const STIPOS = [
  ['error', '🐞', 'Algo no anda'],
  ['consulta', '❓', 'Tengo una duda'],
  ['idea', '💡', 'Sugerencia'],
  ['pago', '💳', 'Pago o plan'],
];

export function initErrorLog() {
  window.addEventListener('error', e => {
    S.ERRLOG.push(new Date().toLocaleTimeString('es-AR') + ' · ' + (e.message || 'error') + (e.lineno ? ' (línea ' + e.lineno + ')' : ''));
    if (S.ERRLOG.length > 5) S.ERRLOG.shift();
  });
}

function sopAuto() {
  const su = S.D.sucs.find(s => s.id === S.D.act);
  return [
    ['Local', S.D.biz.name],
    ['Sucursal', su ? su.name : '—'],
    ['Quién escribe', S.role === 'own' ? 'Dueño' : (su ? su.emp : '') + ' (empleado)'],
    ['Pantalla', innerWidth + '×' + innerHeight],
    ['Navegador', (navigator.userAgent.match(/(Edg|Chrome|Firefox|Safari)\/[\d]+/) || ['—'])[0].replace('Edg', 'Edge')],
    ['Versión', APP_VER],
    ['Errores recientes', S.ERRLOG.length ? S.ERRLOG.length + ' guardados' : 'ninguno'],
  ];
}

export function setSopTipo(tipo) {
  S.sop.tipo = tipo;
  renderSoporte();
}

export function quitarSopImg() {
  S.sop.img = null;
  renderSoporte();
}

export function renderSoporte() {
  const T = (S.D.tickets || []).toReversed();
  $('#v-soporte').innerHTML = `<div class="sopg">
 <div class="panel"><h3>Escribinos</h3><p class="d" style="margin:-6px 0 18px">Contanos qué pasó y te respondemos por correo. Si es un error, una captura nos ayuda un montón.</p>
  <div class="stipos">${STIPOS.map(([k, e, l]) => `<button class="${S.sop.tipo === k ? 'on' : ''}" onclick="setSopTipo('${k}')"><span>${e}</span>${l}</button>`).join('')}</div>
  <label class="f">Asunto<input id="sa" maxlength="90" placeholder="${S.sop.tipo === 'error' ? 'Ej: No me deja cobrar con QR' : 'Ej: ¿Puedo cargar productos desde Excel?'}"></label>
  <label class="f">Mensaje<textarea id="sm" rows="6" maxlength="4000" placeholder="${S.sop.tipo === 'error' ? '¿Qué estabas haciendo? ¿Qué esperabas que pase y qué pasó?' : 'Escribí tu consulta…'}"></textarea></label>
  <div class="g2f"><label class="f">Tu correo para responderte<input id="se" type="email" value="${esc(S.D.biz.mail || '')}" placeholder="tunombre@gmail.com" autocomplete="email"></label>
  <label class="f">Teléfono <small>(opcional)</small><input id="st" value="${esc(S.D.biz.tel || '')}" placeholder="11 2345-6789"></label></div>
  <div class="sfile"><label class="ib" for="sf">📎 ${S.sop.img ? 'Cambiar captura' : 'Adjuntar una captura'}</label><input id="sf" type="file" accept="image/png,image/jpeg,image/webp" hidden onchange="sopImg(this)">
   ${S.sop.img ? `<span class="sthumb"><img src="${S.sop.img.url}" alt=""><small>${esc(S.sop.img.f.name)}</small><button class="lnk" onclick="quitarSopImg()">quitar</button></span>` : '<small class="muted">PNG o JPG, hasta 3 MB. Tip: en Windows, la tecla Impr Pant o Win+Shift+S.</small>'}</div>
  <details class="sauto"><summary>Datos que se agregan solos para ayudarte</summary><div>${sopAuto().map(([k, v]) => `<span>${k}</span><b>${esc(v)}</b>`).join('')}</div></details>
  <div class="err" id="serr"></div>
  <button class="btn pri" style="width:100%;margin-top:6px" id="sbtn" onclick="enviarSoporte()">${S.sop.sending ? 'Enviando…' : 'Enviar mensaje'}</button>
 </div>
 <div>
  <div class="panel" style="margin-bottom:22px"><h3>Respuestas rápidas</h3>
   ${[['La lectora no agrega el producto', 'Fijate en Ajustes → Atajos y lectora que esté activado "Agregar al carrito apenas se lee el código". Probá escanear con la caja abierta.'], ['No imprime el ticket', 'Revisá que la impresora esté prendida y elegida como predeterminada en Windows, con papel de 80 mm.'], ['Me olvidé la contraseña del dueño', 'Escribinos desde acá con el tipo "Pago o plan" y te ayudamos a recuperarla.']].map(([q, a]) => `<details class="faq"><summary>${q}</summary><p>${a}</p></details>`).join('')}
  </div>
  <div class="panel"><h3>Tus mensajes <small>${T.length}</small></h3>
   ${T.map(t => `<div class="smsg"><span class="ce">${(STIPOS.find(x => x[0] === t.tipo) || ['', '✉️'])[1]}</span><span><b>${esc(t.asunto)}</b><small class="muted">${hf(t.ts)} · N° ${t.id}</small></span><span class="pill ${t.ok ? 'ok' : ''}">${t.ok ? 'Enviado' : 'Sin enviar'}</span></div>`).join('') || '<p class="muted" style="margin:0">Todavía no nos escribiste.</p>'}
  </div>
 </div></div>`;
}

export function sopImg(i) {
  const f = i.files[0];
  if (!f) return;
  if (f.size > 3 * 1024 * 1024) return toast('La captura pesa más de 3 MB', true);
  S.sop.img = { f, url: URL.createObjectURL(f) };
  renderSoporte();
}

export async function enviarSoporte() {
  if (S.sop.sending) return;
  const e = m => { $('#serr').textContent = m; };
  const asunto = $('#sa').value.trim();
  const msg = $('#sm').value.trim();
  const mail = $('#se').value.trim();
  if (!asunto) return e('Poné un asunto corto.');
  if (msg.length < 10) return e('Contanos un poco más en el mensaje.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return e('Revisá tu correo: lo necesitamos para responderte.');

  S.D.biz.mail = mail;
  const fd = new FormData();
  fd.append('origen', 'app');
  fd.append('tipo', S.sop.tipo);
  fd.append('asunto', asunto);
  fd.append('mensaje', msg);
  fd.append('correo', mail);
  fd.append('telefono', $('#st').value.trim());
  fd.append('datos', sopAuto().map(([k, v]) => k + ': ' + v).join('\n') + (S.ERRLOG.length ? '\n\nErrores recientes:\n' + S.ERRLOG.join('\n') : ''));
  fd.append('web', '');
  if (S.sop.img) fd.append('captura', S.sop.img.f);

  S.sop.sending = true;
  $('#sbtn').textContent = 'Enviando…';
  $('#sbtn').disabled = true;
  let ok = false;
  let id = null;
  try {
    const r = await fetch(SOPORTE_URL, { method: 'POST', body: fd });
    const j = await r.json();
    ok = !!j.ok;
    id = j.id;
    if (!ok && j.error) {
      S.sop.sending = false;
      renderSoporte();
      return e(j.error);
    }
  } catch {
    ok = false;
  }

  S.sop.sending = false;
  S.D.tickets = S.D.tickets || [];
  const t = { id: id || ('D' + String(S.D.tickets.length + 1).padStart(3, '0')), tipo: S.sop.tipo, asunto, ts: Date.now(), ok };
  S.D.tickets.push(t);
  S.sop.img = null;
  guardar();
  renderSoporte();

  if (ok) {
    modal(`<div class="mic">✅</div><h2>¡Recibimos tu mensaje!</h2><p>Te respondemos a <b>${esc(mail)}</b> lo antes posible. Tu número de consulta es <b>${esc(t.id)}</b>.</p><div class="act"><button class="btn pri" onclick="cerrarModal()">Listo</button></div>`);
  } else {
    modal('<div class="mic">📨</div><h2>Mensaje guardado</h2><p>Esta es una vista previa sin servidor, así que el mensaje <b>no se envió</b>. Cuando el sistema esté en Hostinger, este botón lo manda directo al correo de soporte.</p><div class="act"><button class="btn pri" onclick="cerrarModal()">Entendido</button></div>');
  }
}
