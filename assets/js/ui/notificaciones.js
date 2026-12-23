import { esc } from '../core/formato.js';
import { $ } from './dom.js';
import { son } from './sonidos.js';

export function notify(o) {
  if (o.kind === 'bad') son('error');
  const box = $('#notifs');
  if (!box) return;
  if (o.key && box.querySelector('[data-k="' + o.key + '"]')) return;

  const n = document.createElement('div');
  n.className = 'nt ' + (o.kind || '');
  if (o.key) n.dataset.k = o.key;
  n.innerHTML = `<span class="ni">${o.icon || '✓'}</span><div class="nb"><b>${esc(o.title)}</b>${o.text ? `<small>${esc(o.text)}</small>` : ''}${o.act ? `<button class="lnk">${esc(o.act)}</button>` : ''}</div><button class="nx" title="Cerrar">×</button>`;
  const close = () => {
    n.classList.add('out');
    setTimeout(() => n.remove(), 250);
  };
  n.querySelector('.nx').onclick = close;
  if (o.act) {
    n.querySelector('.nb .lnk').onclick = () => {
      close();
      o.onAct && o.onAct();
    };
  }
  box.appendChild(n);
  while (box.children.length > 4) box.firstChild.remove();
  if (o.ttl !== 0) setTimeout(close, o.ttl || 3000);
}

export function toast(t, bad = false) {
  notify({ title: t, kind: bad ? 'bad' : '', icon: bad ? '!' : '✓', ttl: bad ? 4500 : 2600 });
}
