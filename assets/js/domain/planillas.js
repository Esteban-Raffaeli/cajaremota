import { esc, numAR, r3, sinAc } from '../core/formato.js';
import { sinCosto } from './productos.js';

export const PLCOL = ['Código', 'Nombre', 'Precio', 'Costo', 'Stock', 'Stock mínimo', 'Categoría', 'Se vende por'];
export const PLANC = [20, 36, 12, 12, 10, 14, 18, 14];

export const CAMPOS = [
  ['cost', 'Costo', /cost|compra/],
  ['min', 'Stock mínimo', /minim|^min/],
  ['price', 'Precio de venta', /precio|pvp|^venta|importe|p\.? ?unit/],
  ['code', 'Código', /^cod|ean|barra|sku|plu/],
  ['sec', 'Categoría', /categ|rubro|familia|seccion|depart|grupo/],
  ['stock', 'Stock', /stock|cantidad|existencia|^cant|^unidades/],
  ['unit', 'Se vende por', /se vende|unidad|medida|^u\.?m\.?$/],
  ['name', 'Nombre', /nombre|producto|descrip|articulo|detalle/],
];

export const colL = i => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + i % 26);

const crcT = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(u) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u.length; i++) c = crcT[(c ^ u[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

export function armarZip(F) {
  const te = new TextEncoder();
  const P = [];
  const C = [];
  let off = 0;
  const cab = (dir, n, d, crc, o) => {
    const b = new DataView(new ArrayBuffer(dir ? 46 : 30));
    let p = 0;
    const w2 = v => { b.setUint16(p, v, true); p += 2; };
    const w4 = v => { b.setUint32(p, v, true); p += 4; };
    w4(dir ? 0x02014b50 : 0x04034b50);
    if (dir) w2(20);
    w2(20);
    w2(0x800);
    w2(0);
    w2(0);
    w2(0x5A21);
    w4(crc);
    w4(d.length);
    w4(d.length);
    w2(n.length);
    w2(0);
    if (dir) {
      w2(0); w2(0); w2(0); w4(0); w4(o);
    }
    return new Uint8Array(b.buffer);
  };

  Object.entries(F).forEach(([k, v]) => {
    const n = te.encode(k);
    const d = te.encode(v);
    const crc = crc32(d);
    P.push(cab(0, n, d, crc), n, d);
    C.push(cab(1, n, d, crc, off), n);
    off += 30 + n.length + d.length;
  });

  const tam = C.reduce((a, x) => a + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  const N = Object.keys(F).length;
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, N, true);
  e.setUint16(10, N, true);
  e.setUint32(12, tam, true);
  e.setUint32(16, off, true);
  return new Blob([...P, ...C, new Uint8Array(e.buffer)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function armarXlsx(rows, anchos) {
  const x = s => esc(String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ''));
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const K = 'http://schemas.openxmlformats.org/package/2006/';
  const A = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const sh = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => {
    const ref = colL(j) + (i + 1);
    const st = i === 0 ? 2 : j === 0 ? 1 : 0;
    if (v === '' || v == null) return `<c r="${ref}" s="${st}"/>`;
    if (typeof v === 'number') return `<c r="${ref}" s="${st}"><v>${v}</v></c>`;
    return `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const xf = (n, f, e = '') => `<xf numFmtId="${n}" fontId="${f}" fillId="0" borderId="0" xfId="0"${e}/>`;

  return armarZip({
    '[Content_Types].xml': H + `<Types xmlns="${K}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${A}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${A}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${A}styles+xml"/></Types>`,
    '_rels/.rels': H + `<Relationships xmlns="${K}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': H + `<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="Productos" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': H + `<Relationships xmlns="${K}relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': H + `<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3">${xf(0, 0)}${xf(49, 0, ' applyNumberFormat="1"')}${xf(0, 1, ' applyFont="1"')}</cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': H + `<worksheet xmlns="${M}"><cols>${anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" style="${i === 0 ? 1 : 0}" customWidth="1"/>`).join('')}</cols><sheetData>${sh}</sheetData></worksheet>`,
  });
}

export async function leerZip(buf) {
  const dv = new DataView(buf);
  const u = new Uint8Array(buf);
  const td = new TextDecoder();
  let e = u.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw Error('zip');

  const n = dv.getUint16(e + 10, true);
  const I = {};
  let o = dv.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    const m = dv.getUint16(o + 10, true);
    const cs = dv.getUint32(o + 20, true);
    const nl = dv.getUint16(o + 28, true);
    const xl = dv.getUint16(o + 30, true);
    const cl = dv.getUint16(o + 32, true);
    const lo = dv.getUint32(o + 42, true);
    I[td.decode(u.subarray(o + 46, o + 46 + nl)).replace(/^\//, '')] = { m, cs, lo };
    o += 46 + nl + xl + cl;
  }

  return async k => {
    const f = I[k];
    if (!f) return null;
    const s = f.lo + 30 + dv.getUint16(f.lo + 26, true) + dv.getUint16(f.lo + 28, true);
    const b = u.subarray(s, s + f.cs);
    if (f.m === 0) return td.decode(b);
    if (typeof DecompressionStream === 'undefined') throw Error('viejo');
    return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}

export async function leerXlsx(buf, parseXml = null) {
  const leer = await leerZip(buf);
  const xml = parseXml || (t => new DOMParser().parseFromString(t, 'application/xml'));
  const T = (e, n) => [...e.getElementsByTagNameNS('*', n)];
  const wb = await leer('xl/workbook.xml');
  if (!wb) throw Error('zip');

  const rel = {};
  T(xml(await leer('xl/_rels/workbook.xml.rels') || '<a/>'), 'Relationship')
    .forEach(r => { rel[r.getAttribute('Id')] = r.getAttribute('Target'); });

  const txt = e => T(e, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
  const ss = await leer('xl/sharedStrings.xml');
  const S = ss ? T(xml(ss), 'si').map(txt) : [];

  let mejor = null;
  for (const sh of T(xml(wb), 'sheet')) {
    if ((sh.getAttribute('state') || 'visible') !== 'visible') continue;
    const id = [...sh.attributes].find(a => a.localName === 'id');
    const t = id && rel[id.value];
    if (!t) continue;
    const x = await leer(t.startsWith('/') ? t.slice(1) : 'xl/' + t);
    if (!x) continue;

    const rows = T(xml(x), 'row').map(r => {
      const R = [];
      let k = -1;
      T(r, 'c').forEach(c => {
        const m = /^([A-Z]+)/.exec(c.getAttribute('r') || '');
        k = m ? [...m[1]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : k + 1;
        if (k > 200) return;
        const ty = c.getAttribute('t');
        const vv = T(c, 'v')[0];
        const v = vv ? vv.textContent : '';
        R[k] = ty === 's' ? S[+v] ?? '' : ty === 'inlineStr' ? txt(c) : ty === 'str' || ty === 'b' ? v : ty === 'e' || v === '' ? '' : +v;
      });
      return Array.from(R, v => v ?? '');
    }).filter(r => r.some(v => String(v).trim() !== ''));

    if (!rows.length) continue;
    if (hallarEnc(rows).hdr >= 0) return rows;
    mejor = mejor || rows;
  }
  return mejor || [];
}

export function leerCsv(buf) {
  let t;
  try {
    t = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    t = new TextDecoder('windows-1252').decode(buf);
  }
  t = t.replace(/^\ufeff/, '');
  const l1 = t.split(/\r?\n/).find(l => l.trim()) || '';
  const sep = [';', '\t', ','].map(s => [s, l1.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const R = [];
  let r = [];
  let c = '';
  let q = false;
  const fin = () => {
    r.push(c.trim());
    c = '';
    if (r.some(v => v !== '')) R.push(r);
    r = [];
  };

  for (let i = 0; i < t.length; i++) {
    const h = t[i];
    if (q) {
      if (h !== '"') c += h;
      else if (t[i + 1] === '"') { c += '"'; i++; }
      else q = false;
    } else if (h === '"' && !c.trim()) {
      q = true;
      c = '';
    } else if (h === sep) {
      r.push(c.trim());
      c = '';
    } else if (h === '\n' || h === '\r') {
      if (h === '\r' && t[i + 1] === '\n') i++;
      fin();
    } else {
      c += h;
    }
  }
  fin();
  return R;
}

export function hallarEnc(rows) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const map = {};
    rows[i].forEach((v, j) => {
      if (typeof v !== 'string' || v.length > 40) return;
      const s = sinAc(v);
      const f = CAMPOS.find(c => map[c[0]] == null && c[2].test(s));
      if (f) map[f[0]] = j;
    });
    if (Object.keys(map).length >= 2 && (map.name != null || map.code != null)) {
      return { hdr: i, map };
    }
  }
  return { hdr: -1, map: {} };
}

export function analizarImportacion({ rows, hdr, map, exMode, stkMode, sucMode, prodsSuc, normCat, parseUnit }) {
  const g = (r, k) => (map[k] == null ? '' : r[map[k]] ?? '');
  const porCod = new Map();
  const porNom = new Map();
  const vis = new Set();
  const r2 = n => Math.round(n * 100) / 100;
  const O = { nuevos: [], act: [], igual: 0, mal: [], perd: 0, sinCod: 0 };
  const normCatFn = normCat || (n => n.trim().replace(/\s+/g, ' ').replace(/^./, c => c.toUpperCase()));
  const unitFn = parseUnit || (un => (/kilo|^kgs?\b|gram|peso|granel/.test(un) ? 'kg' : 'u'));

  prodsSuc.forEach(p => {
    porCod.set(p.code, p);
    porNom.set(sinAc(p.name), p);
  });

  rows.slice(hdr + 1).forEach((r, i) => {
    const fila = i + 1;
    let code = g(r, 'code');
    code = typeof code === 'number'
      ? (Number.isInteger(code) ? code.toLocaleString('fullwide', { useGrouping: false }) : String(code))
      : String(code).trim().replace(/^'/, '');
    const name = String(g(r, 'name')).trim().replace(/\s+/g, ' ').slice(0, 120);
    const precio = numAR(g(r, 'price'));
    if (!code && !name) return;
    if (/^\d([.,]\d+)?e\+?\d+$/i.test(code)) return O.mal.push([fila, name || code, 'Excel cortó el código de barras']);

    code = code.slice(0, 60);
    const ex = code ? porCod.get(code) : porNom.get(sinAc(name));
    const k = code || 'n:' + sinAc(name);
    if (vis.has(k)) return O.mal.push([fila, name || code, 'está repetido en la lista']);
    if (!ex && !name) return O.mal.push([fila, code, 'falta el nombre']);
    if (!ex && !(precio > 0)) return O.mal.push([fila, name, 'falta el precio']);
    vis.add(k);

    const d = {};
    const co = numAR(g(r, 'cost'));
    const st = numAR(g(r, 'stock'));
    const mi = numAR(g(r, 'min'));
    const sec = normCatFn(String(g(r, 'sec'))).slice(0, 30);
    const un = sinAc(g(r, 'unit'));

    if (name) d.name = name;
    if (precio > 0) d.price = r2(precio);
    if (co > 0) d.cost = r2(co);
    if (st != null) d.stock = r3(st);
    if (mi != null && mi >= 0) d.min = r3(mi);
    if (sec) d.sec = sec;
    if (un) d.unit = unitFn(un);
    if (d.cost != null && d.cost > (d.price ?? ex.price)) O.perd++;

    if (!ex) {
      if (!code) O.sinCod++;
      return O.nuevos.push({ code, d });
    }
    if (exMode === 'no') {
      O.igual++;
      return;
    }
    if (d.stock != null) {
      if (stkMode === 'no') delete d.stock;
      else if (stkMode === 'sum') d.stock = r3(ex.stock + d.stock);
    }
    if (d.sec && sinAc(d.sec) === sinAc(ex.sec)) d.sec = ex.sec;
    const ca = Object.keys(d).filter(key => d[key] !== ex[key]);
    if (ca.length || sucMode === 'todas') O.act.push({ ex, d, ca });
    else O.igual++;
  });

  return O;
}

export function calcularAumentoMasivo({ prods, actSuc, dir, pct, red, cat, q, sucMode, costo }) {
  const pc = +String(pct).replace(',', '.');
  const f = 1 + dir * pc / 100;
  const query = sinAc(q);
  const ok = pc > 0 && (dir > 0 ? pc <= 500 : pc < 100);
  const redondear = v => {
    const r = red || 1;
    const val = Math.round(v * 1000) / 1000;
    return (dir > 0 && red ? Math.ceil(val / r) : Math.round(val / r)) * r;
  };

  return {
    ok,
    pc,
    L: prods
      .filter(p => (sucMode === 'todas' || p.suc === actSuc)
        && (!cat || p.sec === cat)
        && (!query || sinAc(p.name).includes(query) || p.code.includes(query)))
      .map(p => ({
        p,
        n: ok ? Math.max(1, redondear(p.price * f)) : p.price,
        c: ok && costo && !sinCosto(p) ? Math.round(p.cost * f * 100) / 100 : p.cost,
      })),
  };
}
