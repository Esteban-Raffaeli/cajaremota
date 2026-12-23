const SONES = {
  clic: [[620, 0, .045, 'sine', .35, 420]],
  sumar: [[1560, 0, .08, 'triangle', .6]],
  venta: [[784, 0, .1, 'triangle', .55], [1047, .09, .1, 'triangle', .55], [1568, .18, .26, 'triangle', .6]],
  error: [[240, 0, .13, 'square', .22], [180, .15, .2, 'square', .22]],
};

export const SON = { v: 0.5, clic: true };
try {
  Object.assign(SON, JSON.parse(localStorage.getItem('cr_son') || '{}'));
} catch {}

let sonCtx = null;
let sonT = 0;

export function guardarSon() {
  try {
    localStorage.setItem('cr_son', JSON.stringify(SON));
  } catch {}
}

export function son(k) {
  if (!(SON.v > 0) || (k === 'clic' && !SON.clic)) return;
  try {
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    sonCtx = sonCtx || new AudioCtx();
    if (sonCtx.state === 'suspended') sonCtx.resume();
    sonT = performance.now();
    const t0 = sonCtx.currentTime + .005;
    SONES[k].forEach(([f, d, l, w, g, f2]) => {
      const o = sonCtx.createOscillator();
      const a = sonCtx.createGain();
      const t = t0 + d;
      o.type = w;
      o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + l);
      a.gain.setValueAtTime(.0001, t);
      a.gain.exponentialRampToValueAtTime(g * SON.v, t + .006);
      a.gain.exponentialRampToValueAtTime(.0001, t + l);
      o.connect(a).connect(sonCtx.destination);
      o.start(t);
      o.stop(t + l + .02);
    });
  } catch {}
}

export function activarSonidoClics() {
  document.addEventListener('click', e => {
    if (!e.target.closest('button,a.btn,input[type=checkbox]')) return;
    const t = performance.now();
    setTimeout(() => {
      if (sonT < t) son('clic');
    });
  }, true);
}
