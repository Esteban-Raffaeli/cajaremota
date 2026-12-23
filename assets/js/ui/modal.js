import { $ } from './dom.js';

let onCloseCallback = null;

export function configurarModal(onClose) {
  onCloseCallback = onClose;
  const el = $('#modal');
  if (el) {
    el.addEventListener('mousedown', e => {
      if (e.target.id === 'modal') cerrarModal();
    });
  }
}

export function modal(html, wide = false) {
  const mb = $('#mb');
  mb.className = 'mb' + (wide ? ' wide' : '');
  mb.innerHTML = html;
  mb.onkeydown = null;
  $('#modal').classList.add('on');
  const f = $('#mb input:not([type=checkbox])');
  if (f) setTimeout(() => f.focus(), 30);
}

export function cerrarModal() {
  $('#modal').classList.remove('on');
  if (onCloseCallback) onCloseCallback();
}

export function modalOn() {
  return $('#modal').classList.contains('on');
}
