export const DAY = 864e5;

export const fmt = n => '$' + Math.round(n).toLocaleString('es-AR');

export const fmt2 = n => '$' + (Math.round(n * 100) / 100).toLocaleString('es-AR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export const kg = n => (+n).toLocaleString('es-AR', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
}) + ' kg';

export const r3 = n => Math.round(n * 1000) / 1000;

export function fmtCantidad(qty, unit = 'u') {
  if (unit === 'kg') return kg(qty);
  if (unit === 'm' || unit === 'l') return `${r3(qty)} ${unit}`;
  return String(qty);
}

export const sod = t => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[c]));

export const hf = t => new Date(t).toLocaleString('es-AR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

export const fd = t => new Date(t).toLocaleDateString('es-AR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export const fdh = t => hf(t);

export const hm = t => new Date(t).toLocaleTimeString('es-AR', {
  hour: '2-digit',
  minute: '2-digit',
});

export const hace = t => {
  const m = Math.round((Date.now() - t) / 6e4);
  return m < 1 ? 'recién' : m < 60 ? 'hace ' + m + ' min' : 'hace ' + Math.floor(m / 60) + ' h';
};

export const dias = t => Math.ceil((t - Date.now()) / DAY);

export const ym = t => {
  const d = new Date(t);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
};

export const fFecha = ms => new Date(ms).toLocaleDateString('es-AR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export const fCorta = ms => new Date(ms).toLocaleDateString('es-AR', {
  day: 'numeric',
  month: 'short',
});

export const horaMin = t => hm(t);

export const sinAc = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function numAR(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/[^\d.,-]/g, '').replace(/^[.,]+|[.,]+$/g, '');
  if (!/\d/.test(s)) return null;
  const p = s.lastIndexOf('.');
  const c = s.lastIndexOf(',');
  if (p >= 0 && c >= 0) {
    s = c > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (c >= 0) {
    s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = +s;
  return Number.isFinite(n) ? n : null;
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const ini = s => String(s || '')
  .split(/\s+/)
  .filter(w => !/^(de|la|el|los|las|don)$/i.test(w))
  .slice(-2)
  .map(w => w[0] || '')
  .join('')
  .toUpperCase();
