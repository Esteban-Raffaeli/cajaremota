import { KEYDEF } from '../domain/medios-pago.js';
import { $ } from '../ui/dom.js';
import { cerrarModal, modalOn } from '../ui/modal.js';
import { toast } from '../ui/notificaciones.js';
import { CFG, guardar, S, SA } from './estado.js';
import { imprimir, nComp } from './tickets.js';

export function combo(e) {
  const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(k)) return '';
  return (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey && k.length > 1 ? 'Shift+' : '') + k;
}

export function registrarTecladoGlobal() {
  document.addEventListener('keydown', e => {
    if (S.capture) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') return cerrarModal();
      const c = combo(e);
      if (!c) return;
      if (c.length === 1) {
        $('#caerr').textContent = 'Usá una tecla F o una combinación con Ctrl o Alt: las letras y números sueltos los usa la lectora.';
        return;
      }
      if (['Enter', 'Tab', 'Backspace'].includes(c)) {
        $('#caerr').textContent = 'Esa tecla la usa la caja. Elegí otra.';
        return;
      }
      const otra = Object.entries(S.D.cfg.keys).find(([a, v]) => v === c && a !== S.capture);
      if (otra) {
        $('#caerr').textContent = `Ya la usa «${KEYDEF.find(x => x[0] === otra[0])[1]}». Quitásela primero o elegí otra.`;
        return;
      }
      S.D.cfg.keys[S.capture] = c;
      guardar();
      S.capture = null;
      cerrarModal();
      S.onRenderAjustes?.();
      S.onRenderTop?.();
      toast('Atajo guardado: ' + c);
      return;
    }

    if (!S.role) return;
    if (e.key === 'Escape' && modalOn()) return cerrarModal();
    const c = combo(e);
    const act = c && Object.entries(CFG().keys).find(([, v]) => v && v === c)?.[0];
    if (act) {
      const m = act.startsWith('m_') ? act.slice(2) : null;
      if (m) {
        if (S.pay) {
          e.preventDefault();
          S.onSetM?.(m);
        }
        return;
      }
      e.preventDefault();
      if (act === 'confirm') {
        if (S.pay) S.onConfirmar?.();
        return;
      }
      if (modalOn()) return;
      if (act === 'scan') return S.onGo?.('caja');
      if (act === 'cobrar') {
        if (S.view !== 'caja') S.onGo?.('caja');
        S.onAbrirCobro?.();
        return;
      }
      if (act === 'vaciar') {
        if (S.view === 'caja') {
          S.onVaciar?.();
          toast('Carrito vacío');
        }
        return;
      }
      if (act === 'reprint') {
        const s = SA().at(-1);
        if (s) {
          imprimir([s]);
          toast('Reimprimiendo ' + nComp(s));
        }
        return;
      }
      if (act === 'v_prod') return S.onGo?.('prod');
      if (act === 'v_fact') return S.onGo?.('fact');
      if (act === 'v_cierre') return S.onGo?.('cierre');
      if (act === 'v_fiado') return S.onGo?.('fiado');
    }

    if (
      S.view === 'caja' && !modalOn() && !e.ctrlKey && !e.altKey
      && /^[0-9]$/.test(e.key) && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)
    ) {
      e.preventDefault();
      const s = $('#scan');
      s.focus();
      s.value += e.key;
      S.onScanInput?.();
    }
  });
}
