export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];

/**
 * Listener Enter seguro para IME (Modern Web Guidance: ime-safe-enter-submit).
 */
export function onEnter(target, handler) {
  const list = Array.isArray(target) ? target : [target];
  list.forEach(el => {
    if (!el) return;
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        handler(e);
      }
    });
  });
}

export function registrarAcciones(acciones) {
  Object.assign(globalThis, acciones);
}

export function bajarBlob(blob, nombre) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
