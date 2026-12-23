import { REAL } from '../core/env.js';
import { esc, fmt, fmt2, r3, sinAc } from '../core/formato.js';
import {
  analizarImportacion,
  armarXlsx,
  calcularAumentoMasivo,
  CAMPOS,
  colL,
  hallarEnc,
  leerCsv,
  leerXlsx,
  PLANC,
  PLCOL,
} from '../domain/planillas.js';
import { completarCostoEnVentas, nuevoIdProducto, sinCosto } from '../domain/productos.js';
import { $, $$, bajarBlob, onEnter } from '../ui/dom.js';
import { cerrarModal, modal } from '../ui/modal.js';
import { toast } from '../ui/notificaciones.js';
import {
  CATDEF,
  CATEM,
  catEm,
  catsOrd,
  crearCat,
  nichoActual,
  normCat,
  PA,
  prod,
  S,
  stk,
  sucName,
} from './estado.js';
import { guardar } from './estado.js';
import { copiaAntes, pedirAdmin } from './nube.js';
import { sinCambio } from './vista-caja.js';

function renderCatChips() {
  const L = PA();
  const n = k => L.filter(p => p.sec === k).length;
  const rep = L.filter(p => p.stock <= p.min).length;
  $('#pcats').innerHTML = `<button class="cchip ${S.pcat === 'Todas' ? 'on' : ''}" onclick="setPcat('Todas')">Todas <i>${L.length}</i></button>`
    + catsOrd().map(c => `<button class="cchip ${S.pcat === c.name ? 'on' : ''}" onclick="setPcat(this.dataset.c)" data-c="${esc(c.name)}">${c.em} ${esc(c.name)} <i>${n(c.name)}</i></button>`).join('')
    + (rep ? `<button class="cchip warn ${S.pcat === 'rep' ? 'on' : ''}" onclick="setPcat('rep')">⚠️ Para reponer <i>${rep}</i></button>` : '')
    + '<button class="cchip add" onclick="formCat()">+ Nueva categoría</button><button class="cchip add" onclick="gestionCats()">✏️ Editar categorías</button>';
}

export function setPcat(c) {
  S.pcat = c;
  renderProd();
}

function emPick(sel) {
  return `<div class="empick" id="empick">${CATEM.map(e => `<button type="button" class="${e === sel ? 'on' : ''}" onclick="document.querySelectorAll('#empick button').forEach(b=>b.classList.remove('on'));this.classList.add('on')">${e}</button>`).join('')}</div>`;
}

const emSel = () => ($('#empick .on') || { textContent: '📦' }).textContent;

export function formCat(old, back) {
  const c = old ? S.D.cats.find(x => x.name === old) : { name: '', em: '📦' };
  modal(`<h2>${old ? 'Editar categoría' : 'Nueva categoría'}</h2><p>${old ? 'Si le cambiás el nombre, se cambia en todos sus productos.' : 'Agrupá tus productos, por ejemplo: Cigarrillos, Almacén, Golosinas, Limpieza.'}</p>
 <label class="f">Nombre<input id="cn" value="${esc(c.name)}" placeholder="Ej: Limpieza" maxlength="30"></label>
 <label class="f" style="margin-bottom:6px">Ícono</label>${emPick(c.em)}
 <div class="err" id="cerr"></div>
 <div class="act"><button class="btn ghost" onclick="${back ? 'gestionCats()' : 'cerrarModal()'}">Cancelar</button><button class="btn pri" id="cok">${old ? 'Guardar' : 'Crear categoría'}</button></div>`);
  setTimeout(() => $('#cn').focus(), 40);
  const ok = () => {
    const nm = normCat($('#cn').value);
    if (!nm) return $('#cerr').textContent = 'Escribí un nombre.';
    if (S.D.cats.some(x => x !== c && x.name.toLowerCase() === nm.toLowerCase())) {
      return $('#cerr').textContent = 'Ya existe una categoría con ese nombre.';
    }
    if (old) {
      S.D.prods.forEach(p => {
        if (p.sec === old) {
          p.sec = nm;
          p.upd = Date.now();
        }
      });
      if (S.pcat === old) S.pcat = nm;
      c.name = nm;
      c.em = emSel();
      guardar();
      toast('Categoría actualizada');
    } else {
      crearCat(nm, emSel());
      toast('Categoría creada: ' + nm);
    }
    if (back) gestionCats();
    else {
      cerrarModal();
      S.onRender?.();
    }
  };
  $('#cok').onclick = ok;
  onEnter($('#cn'), ok);
}

export function gestionCats() {
  const cnt = n => S.D.prods.filter(p => p.sec === n).length;
  modal(`<h2>Categorías</h2><p>Valen para todas las sucursales. Para editar o borrar hace falta ser el dueño.</p>
 <div class="catlist">${catsOrd().map(c => `<div class="catrow"><span class="ce">${c.em}</span><b>${esc(c.name)}</b><small class="muted">${cnt(c.name)} productos</small>
  <button class="ib" data-c="${esc(c.name)}" onclick="editarCatBtn(this.dataset.c)">Editar</button><button class="ib" data-c="${esc(c.name)}" onclick="borrarCatBtn(this.dataset.c)">Borrar</button></div>`).join('')}</div>
 <div class="act"><button class="btn ghost" onclick="formCat()">+ Nueva categoría</button><button class="btn pri" onclick="cerrarModal();render()">Listo</button></div>`, true);
}

export function editarCatBtn(c) {
  pedirAdmin('editar categorías', () => formCat(c, 1));
}

export function borrarCatBtn(c) {
  pedirAdmin('borrar categorías', () => borrarCat(c));
}

function borrarCat(n) {
  const k = S.D.prods.filter(p => p.sec === n).length;
  const otras = catsOrd().filter(c => c.name !== n);
  if (!k) {
    S.D.cats = S.D.cats.filter(c => c.name !== n);
    if (S.pcat === n) S.pcat = 'Todas';
    guardar();
    toast('Categoría borrada');
    return gestionCats();
  }
  modal(`<h2>¿Borrar ${esc(n)}?</h2><p>Tiene ${k} productos. ¿A qué categoría los pasamos?</p>
 <label class="f">Mover los productos a<select id="cmv">${otras.map(c => `<option value="${esc(c.name)}">${c.em} ${esc(c.name)}</option>`).join('')}<option value="Sin categoría">📦 Sin categoría</option></select></label>
 <div class="act"><button class="btn ghost" onclick="gestionCats()">Cancelar</button><button class="btn pri" id="cdel">Borrar y mover</button></div>`);
  $('#cdel').onclick = () => {
    const to = $('#cmv').value;
    if (to === 'Sin categoría') crearCat(to, '📦');
    S.D.prods.forEach(p => {
      if (p.sec === n) {
        p.sec = to;
        p.upd = Date.now();
      }
    });
    S.D.cats = S.D.cats.filter(c => c.name !== n);
    if (S.pcat === n) S.pcat = 'Todas';
    guardar();
    toast('Categoría borrada');
    gestionCats();
  };
}

export function catSel() {
  const v = $('#fs').value;
  const nw = v === '__new';
  $('#fsnew').hidden = !nw;
  if (nw) setTimeout(() => $('#fsn').focus(), 30);
}

export function renderProd() {
  const own = S.role === 'own';
  const q = ($('#psearch').value || '').toLowerCase();
  const sf = S.pcat;
  const nicho = nichoActual();
  renderCatChips();
  const L = PA().filter(p => (sf === 'Todas' || p.sec === sf || (sf === 'rep' && p.stock <= p.min)) && (!q || p.name.toLowerCase().includes(q) || p.code.includes(q)));
  const lk = own ? '' : '🔒 ';

  const metaTags = p => {
    if (!p.meta || !nicho.camposMeta.length) return '';
    const tags = nicho.camposMeta
      .filter(c => p.meta[c.key] != null && p.meta[c.key] !== '')
      .slice(0, 2)
      .map(c => `<span class="meta-tag">${esc(c.label)}: ${esc(p.meta[c.key])}</span>`);
    return tags.join('');
  };

  $('#ptable').innerHTML = `<tr><th>Producto</th><th>Código</th><th>Categoría</th><th class="r">Precio</th>${own ? '<th class="r">Costo</th><th class="r">Margen</th>' : ''}<th class="r">Stock</th><th class="r">Mínimo</th><th></th></tr>`
    + L.slice(0, 400).map(p => {
      const m = sinCosto(p) ? 0 : (p.price - p.cost) / p.price;
      const u = nicho.unidadDe(p.unit);
      return `<tr><td>${p.em || '📦'} <b>${esc(p.name)}</b>${metaTags(p)}</td><td class="muted">${esc(p.code)}</td><td>${catEm(p.sec)} ${esc(p.sec)}</td><td class="r"><b>${fmt(p.price)}</b>${u.sufijoPrecio}</td>
 ${own ? (sinCosto(p) ? `<td class="r"><button class="ib" style="color:var(--ac);font-weight:800" onclick="formProd(${p.id})">+ Cargar costo</button></td><td class="r muted">—</td>` : `<td class="r">${fmt(p.cost)}</td><td class="r"><span class="pill ${m < .2 ? 'bad' : 'ok'}">${Math.round(m * 100)}%</span></td>`) : ''}
 <td class="r"><span class="pill ${p.stock <= p.min ? 'bad' : ''}">${stk(p)}</span></td><td class="r muted">${p.min}${u.sufijoPrecio ? u.sufijoPrecio.replace(' /', ' ') : ''}</td>
 <td class="r"><button class="ib ${own ? '' : 'lock'}" onclick="editarProdBtn(${p.id})">${lk}Editar</button> <button class="ib ${own ? '' : 'lock'}" onclick="borrarProdBtn(${p.id})">${lk}Borrar</button></td></tr>`;
    }).join('')
    + (L.length ? '' : '<tr><td colspan="8" style="text-align:center;padding:40px" class="muted">No hay productos con ese filtro.</td></tr>');

  $('#pnote').textContent = `${L.length} productos en ${sucName(S.D.act)}. `
    + (L.length > 400 ? 'Se muestran los primeros 400: usá el buscador para encontrar los demás. ' : '')
    + (own
      ? 'Como dueño ves costos y márgenes, y podés editar o borrar cualquier producto. Los costos solo los ves vos.' + (PA().some(sinCosto) ? ' ⚠️ Hay productos sin costo: su ganancia no se cuenta hasta que lo cargues.' : '')
      : 'Podés cargar productos nuevos. Para editar o borrar uno que ya existe hace falta la contraseña del dueño.');
}

export function editarProdBtn(id) {
  pedirAdmin('editar productos', () => formProd(id));
}

export function borrarProdBtn(id) {
  pedirAdmin('borrar productos', () => borrar(id));
}

export function formProd(id, code, fromScan) {
  const p = id ? prod(id) : { code: code || '', name: '', sec: '', unit: 'u', price: '', cost: '', stock: '', min: 5, meta: {} };
  const own = S.role === 'own';
  const nicho = nichoActual();
  const metaHtml = nicho.camposMeta.length
    ? `<div class="meta-box"><h4>Datos de ${esc(nicho.nombre)} <small class="muted" style="text-transform:none;font-weight:400">(opcional)</small></h4><div class="g2f">${nicho.camposMeta.map(c => {
      const val = p.meta?.[c.key] ?? '';
      if (c.type === 'enum') {
        return `<label class="f">${esc(c.label)}<select id="fmeta_${c.key}"><option value="">—</option>${c.options.map(op => `<option value="${esc(op)}" ${val === op ? 'selected' : ''}>${esc(op)}</option>`).join('')}</select></label>`;
      }
      return `<label class="f">${esc(c.label)}<input id="fmeta_${c.key}" type="${c.type === 'date' ? 'date' : 'text'}" maxlength="${c.max || 80}" value="${esc(val)}" placeholder="${esc(c.placeholder || '')}"></label>`;
    }).join('')}</div></div>`
    : '';

  modal(`<h2>${id ? 'Editar producto' : 'Nuevo producto'}</h2><p>${id ? 'Cambiá lo que necesites.' : 'Escaneá el código con la lectora o escribilo.'} Se guarda en ${esc(sucName(S.D.act))}.</p>
 <label class="f">Código de barras<input id="fc" value="${esc(p.code)}" placeholder="Escaneá o escribí el código"></label>
 <label class="f">Nombre<input id="fn" value="${esc(p.name)}" placeholder="Ej: Galletitas de agua"></label>
 <div class="g2f"><label class="f">Categoría<select id="fs" onchange="catSel()">${catsOrd().map(c => `<option value="${esc(c.name)}" ${c.name === (p.sec || (S.pcat !== 'Todas' && S.pcat !== 'rep' ? S.pcat : '')) ? 'selected' : ''}>${c.em} ${esc(c.name)}</option>`).join('')}<option value="__new">＋ Crear categoría nueva…</option></select></label>
 <label class="f">Se vende por<select id="fu">${nicho.unidades.map(u => `<option value="${u.codigo}" ${p.unit === u.codigo ? 'selected' : ''}>${esc(u.etiqueta)}</option>`).join('')}</select></label></div>
 <div class="newcat" id="fsnew" hidden><label class="f" style="margin:0">Nombre de la categoría nueva<input id="fsn" placeholder="Ej: Limpieza" maxlength="30"></label><small class="muted">Ícono</small>${emPick('📦')}</div>
 ${own ? `<div class="g2f"><label class="f">Precio de venta<input id="fp" type="number" min="0" value="${p.price}"></label>
 <label class="f">Costo <small>(lo que pagás)</small><input id="fco" type="number" min="0" value="${p.cost ?? ''}" placeholder="Ej: 650"></label></div>`
    : `<label class="f">Precio de venta<input id="fp" type="number" min="0" value="${p.price}"></label>`}
 <div class="g2f"><label class="f">Stock actual<input id="fst" type="number" min="0" step="any" value="${p.stock}"></label>
 <label class="f">Stock mínimo <small>(te avisa cuando llega)</small><input id="fmi" type="number" min="0" step="any" value="${p.min}"></label></div>
 ${metaHtml}
 <div class="err" id="ferr"></div>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" onclick="guardarProd(${id || 0},${fromScan ? 1 : 0})">${id ? 'Guardar cambios' : 'Cargar producto'}</button></div>`);
  $('#fsnew').hidden = $('#fs').value !== '__new';
  if (code) setTimeout(() => $('#fn').focus(), 40);
}

export function guardarProd(id, fromScan) {
  const v = k => $(k).value.trim();
  const e = m => { $('#ferr').textContent = m; };
  let sec = $('#fs').value;
  if (sec === '__new') {
    const nm = normCat($('#fsn').value);
    if (!nm) return e('Escribí el nombre de la categoría nueva.');
    sec = crearCat(nm, emSel()).name;
  }
  const nicho = nichoActual();
  const d = {
    code: v('#fc'),
    name: v('#fn'),
    sec,
    unit: nicho.sanitizarUnidad($('#fu').value),
    price: +v('#fp'),
    stock: +v('#fst') || 0,
    min: +v('#fmi') || 0,
    upd: Date.now(),
  };
  if (!d.code) return e('Falta el código.');
  if (!d.name) return e('Falta el nombre.');
  if (!(d.price > 0)) return e('Poné un precio de venta.');
  if (PA().some(p => p.code === d.code && p.id !== id)) {
    return e('Ya hay un producto con ese código en esta sucursal.');
  }
  if (S.role === 'own') {
    const c = v('#fco');
    d.cost = c === '' ? null : +c;
    if (d.cost != null && d.cost > d.price) {
      return e('El costo es mayor que el precio: venderías a pérdida.');
    }
    if (!id || prod(id).cost !== d.cost) d.costTs = Date.now();
  } else if (!id) {
    d.cost = null;
  }

  if (nicho.camposMeta.length) {
    const rawMeta = {};
    nicho.camposMeta.forEach(campo => {
      const el = $('#fmeta_' + campo.key);
      if (el) rawMeta[campo.key] = el.value;
    });
    const cleanMeta = nicho.limpiarMeta(rawMeta);
    if (cleanMeta) d.meta = cleanMeta;
    else if (id && prod(id).meta) d.meta = undefined;
  }

  if (id) {
    const target = prod(id);
    Object.assign(target, d);
    if (d.meta === undefined) delete target.meta;
    if (!sinCosto(target)) completarCostoEnVentas(S.D.sales, target);
  } else {
    const np = { id: nuevoIdProducto(S.D.prods), suc: S.D.act, em: catEm(d.sec), w: 1, ...d };
    S.D.prods.push(np);
    if (fromScan && !nicho.esFraccionable(np.unit)) S.cart.push({ id: np.id, qty: 1 });
  }
  guardar();
  cerrarModal();
  S.onRender?.();
  toast(id ? 'Producto actualizado' : 'Producto cargado' + (fromScan ? ' y agregado al carrito' : ''));
}

export function borrar(id) {
  const p = prod(id);
  modal(`<h2>¿Borrar ${esc(p.name)}?</h2><p>Deja de aparecer en la caja de ${esc(sucName(p.suc))}. Las ventas que ya se hicieron no se tocan.</p>
 <div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" id="delprod-ok">Borrar</button></div>`);
  $('#delprod-ok').onclick = () => {
    quitarProd(id);
    S.cart = S.cart.filter(c => c.id !== id);
    guardar();
    cerrarModal();
    S.onRender?.();
    toast('Producto borrado');
  };
}

export function quitarProd(id) {
  S.D.prods = S.D.prods.filter(p => p.id !== id);
  if (!Array.isArray(S.D.borrados)) S.D.borrados = [];
  S.D.borrados.push({ id, ts: Date.now() });
}

/* ---- Excel / CSV ---- */
export function bajarPlantilla() {
  bajarBlob(
    armarXlsx([
      PLCOL,
      ['7790001000011', 'Gaseosa cola 500 ml (ejemplo, borralo)', 1100, 700, 48, 10, 'Bebidas', 'Unidad'],
      ['2000001', 'Pollo entero (ejemplo, borralo)', 4200, 3000, 35.5, 8, 'Pollería', 'Kilo'],
    ], PLANC),
    'cajaremota-plantilla.xlsx'
  );
  toast('Plantilla descargada');
}

export function bajarProductos() {
  bajarBlob(
    armarXlsx([
      PLCOL,
      ...PA().map(p => [p.code, p.name, +p.price, sinCosto(p) ? '' : +p.cost, +p.stock || 0, +p.min || 0, p.sec, p.unit === 'kg' ? 'Kilo' : 'Unidad']),
    ], PLANC),
    'cajaremota-productos.xlsx'
  );
  toast('Lista descargada');
}

export function importar() {
  const n = PA().length;
  modal(`<h2>Cargar productos desde Excel</h2><p>Subí tu lista en Excel (.xlsx) o CSV. Antes de guardar vas a ver cómo queda.</p>
 <label class="f">Elegí el archivo<input id="impf" type="file" accept=".xlsx,.csv,.txt,.xls" style="padding:11px"></label>
 <div class="note">La lista tiene que tener una columna con el <b>nombre</b> y otra con el <b>precio</b>. Si además tiene código, costo, stock o categoría, también se cargan.</div>
 <div class="quick" style="margin-top:16px"><button onclick="bajarPlantilla()">⬇️ Bajar plantilla vacía</button>${n ? `<button onclick="bajarProductos()">⬇️ Bajar mis productos (${n})</button>` : ''}</div>
 <div class="err" id="ierr"></div><div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button></div>`);
  $('#impf').onchange = e => {
    const f = e.target.files[0];
    if (f) abrirPlanilla(f);
  };
}

async function abrirPlanilla(f) {
  const err = t => {
    if ($('#ierr')) $('#ierr').textContent = t;
    if ($('#impf')) $('#impf').value = '';
  };
  if (f.size > 15e6) return err('El archivo es muy grande (más de 15 MB).');
  $('#ierr').textContent = 'Leyendo…';
  try {
    const b = await f.arrayBuffer();
    const u = new Uint8Array(b);
    let rows;
    if (u[0] === 0x50 && u[1] === 0x4B) rows = await leerXlsx(b);
    else if (u[0] === 0xD0 && u[1] === 0xCF) {
      return err('Es un Excel viejo (.xls) o tiene contraseña. Abrilo en Excel y usá Guardar como → Libro de Excel (.xlsx).');
    } else rows = leerCsv(b);

    if (!rows.length) return err('La planilla está vacía.');
    if (rows.length > 20000) return err('Tiene más de 20.000 filas. Dividila en partes.');
    S.IMP = { rows, ...hallarEnc(rows), ex: 'act', stk: 'rep', suc: 'una', file: f.name };
    renderImp();
  } catch (x) {
    err(x.message === 'viejo'
      ? 'Este navegador no puede leer .xlsx. Actualizalo, o guardá la lista como CSV y subila.'
      : 'No pudimos leer ese archivo. Guardalo de nuevo como .xlsx o .csv y probá otra vez.');
  }
}

function calcImp() {
  return analizarImportacion({
    rows: S.IMP.rows,
    hdr: S.IMP.hdr,
    map: S.IMP.map,
    exMode: S.IMP.ex,
    stkMode: S.IMP.stk,
    sucMode: S.IMP.suc,
    prodsSuc: PA(),
    normCat,
  });
}

export function renderImp() {
  const R = calcImp();
  const C = S.IMP.rows.slice(0, 200).reduce((a, r) => Math.max(a, r.length), 0);
  const H = S.IMP.hdr >= 0 ? S.IMP.rows[S.IMP.hdr] : [];
  const ej = S.IMP.rows[S.IMP.hdr + 1] || [];
  const falta = S.IMP.map.name == null ? 'nombre' : S.IMP.map.price == null && !R.act.length ? 'precio' : '';
  const nt = R.nuevos.length + R.act.length;
  const ops = k => '<option value="">No está</option>' + Array.from({ length: C }, (_, j) => `<option value="${j}" ${S.IMP.map[k] === j ? 'selected' : ''}>${esc(String(H[j] || 'Columna ' + colL(j)).slice(0, 28))}${ej[j] !== '' && ej[j] != null ? ' · ej: ' + esc(String(ej[j]).slice(0, 18)) : ''}</option>`).join('');
  const CAMB = { price: 'precio', cost: 'costo', stock: 'stock', name: 'nombre', min: 'mínimo', sec: 'categoría', unit: 'unidad' };
  const prev = [
    ...R.nuevos.slice(0, 6).map(n => ({ t: 'Nuevo', cl: 'ok', n: n.d.name, p: n.d.price, c: n.d.cost, s: n.d.stock ?? 0, x: n.d.sec || 'Sin categoría' })),
    ...R.act.slice(0, 6).map(a => ({ t: 'Cambia', cl: '', n: a.d.name || a.ex.name, p: a.d.price ?? a.ex.price, c: a.d.cost ?? a.ex.cost, s: a.d.stock ?? a.ex.stock, x: a.ca.map(k => CAMB[k]).join(', ') })),
  ].slice(0, 10);

  modal(`<h2>Revisá antes de cargar</h2><p>${esc(S.IMP.file)} · se carga en ${esc(sucName(S.D.act))}. Fijate que cada dato salga de la columna correcta.</p>
 <div class="impmap">${['code', 'name', 'price', 'cost', 'stock', 'min', 'sec', 'unit'].map(k => `<label class="f">${CAMPOS.find(c => c[0] === k)[1]}<select onchange="impMap('${k}', this.value)">${ops(k)}</select></label>`).join('')}</div>
 ${S.IMP.hdr < 0 ? '<div class="note" style="margin-bottom:14px">No encontramos los títulos de las columnas, así que tomamos todas las filas como productos. Elegí arriba qué es cada columna.</div>' : ''}
 <div class="g2f"><label class="f">Si el producto ya existe<select onchange="impCfg('ex', this.value)"><option value="act" ${S.IMP.ex === 'act' ? 'selected' : ''}>Actualizarlo con la planilla</option><option value="no" ${S.IMP.ex === 'no' ? 'selected' : ''}>Dejarlo como está</option></select></label>
 <label class="f">El stock de la planilla<select onchange="impCfg('stk', this.value)"><option value="rep" ${S.IMP.stk === 'rep' ? 'selected' : ''}>Reemplaza al actual</option><option value="sum" ${S.IMP.stk === 'sum' ? 'selected' : ''}>Se suma al actual (mercadería que entró)</option><option value="no" ${S.IMP.stk === 'no' ? 'selected' : ''}>No tocar el de los que ya están</option></select></label></div>
 ${S.D.sucs.length > 1 ? `<label class="chk" style="margin:0 0 14px"><input type="checkbox" ${S.IMP.suc === 'todas' ? 'checked' : ''} onchange="impCfg('suc', this.checked ? 'todas' : 'una')"><span>Cargar los mismos productos y precios en las otras sucursales (ahí no toca el stock)</span></label>` : ''}
 ${falta ? `<div class="err">Falta elegir la columna del ${falta}.</div>` : `
 <div class="quick" style="margin-top:0"><span class="pill ok">${R.nuevos.length} nuevos</span><span class="pill">${R.act.length} que ya están</span>${R.igual ? `<span class="pill">${R.igual} sin tocar</span>` : ''}${R.mal.length ? `<span class="pill bad">${R.mal.length} no se cargan</span>` : ''}</div>
 ${prev.length ? `<div class="tw" style="max-height:230px;overflow:auto"><table><tr><th></th><th>Producto</th><th class="r">Precio</th><th class="r">Costo</th><th class="r">Stock</th><th>Detalle</th></tr>${prev.map(x => `<tr><td><span class="pill ${x.cl}">${x.t}</span></td><td><b>${esc(x.n)}</b></td><td class="r">${fmt2(x.p)}</td><td class="r muted">${x.c != null && x.c !== '' ? fmt2(x.c) : '—'}</td><td class="r">${r3(x.s)}</td><td class="muted">${esc(x.x)}</td></tr>`).join('')}</table></div>${nt > prev.length ? `<p class="foot">Se muestran ${prev.length} de ${nt}.</p>` : ''}` : ''}
 ${R.mal.length ? `<details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600">Ver las ${R.mal.length} filas que no se cargan</summary><div style="max-height:140px;overflow:auto;font-size:14px;margin-top:8px">${R.mal.slice(0, 200).map(x => `<div class="muted">Producto ${x[0]} de la lista · ${esc(x[1])}: ${x[2]}</div>`).join('')}</div></details>` : ''}
 ${R.sinCod ? `<p class="foot">${R.sinCod} sin código: les ponemos uno interno y los buscás por nombre.</p>` : ''}${R.perd ? `<p class="foot" style="color:var(--ac)">⚠️ ${R.perd} con el costo más alto que el precio. Revisá que las columnas no estén cruzadas.</p>` : ''}`}
 <div class="act"><button class="btn ghost" onclick="importar()">Elegir otro archivo</button><button class="btn pri" id="impok" onclick="aplicarImp()" ${falta || !nt ? 'disabled' : ''}>Cargar ${nt} ${nt === 1 ? 'producto' : 'productos'}</button></div>`, true);
  $('#mb').classList.add('xw');
}

export function impMap(k, val) {
  if (val === '') delete S.IMP.map[k];
  else S.IMP.map[k] = +val;
  renderImp();
}

export function impCfg(k, val) {
  S.IMP[k] = val;
  renderImp();
}

export async function aplicarImp() {
  $('#impok').disabled = true;
  $('#impok').textContent = 'Cargando…';
  await copiaAntes('Antes de cargar ' + S.IMP.file);
  const R = calcImp();
  const now = Date.now();
  const U = { nuevos: [], prev: [] };
  const cod = new Set(S.D.prods.map(p => p.code));
  const cats = new Map(S.D.cats.map(c => [sinAc(c.name), c.name]));
  let id = nuevoIdProducto(S.D.prods);
  let ni = 0;

  const cat = n => {
    const clean = n || 'Sin categoría';
    const k = sinAc(clean);
    if (!cats.has(k)) {
      S.D.cats.push({ name: clean, em: CATDEF[clean] || '📦' });
      cats.set(k, clean);
    }
    return cats.get(k);
  };
  const poner = (p, d0) => {
    const d = { ...d0 };
    const sc = sinCosto(p);
    if (REAL && S.role !== 'own') delete d.cost;
    U.prev.push({ ...p });
    if (d.sec) {
      d.sec = cat(d.sec);
      if (d.sec !== p.sec) d.em = catEm(d.sec);
    }
    if (d.cost != null && d.cost !== p.cost) d.costTs = now;
    Object.assign(p, d, { upd: now });
    if (sc && !sinCosto(p)) completarCostoEnVentas(S.D.sales, p);
  };
  const crear = (suc, code, d, conStock) => {
    const data = REAL && S.role !== 'own' ? { ...d, cost: null } : d;
    const sec = cat(data.sec);
    const p = { id: id++, suc, code, w: 1, unit: 'u', min: 0, cost: null, ...data, sec, em: catEm(sec), stock: conStock ? data.stock ?? 0 : 0, upd: now };
    if (p.cost != null) p.costTs = now;
    S.D.prods.push(p);
    U.nuevos.push(p.id);
  };

  const otras = S.IMP.suc === 'todas'
    ? S.D.sucs.filter(s => s.id !== S.D.act).map(s => ({ id: s.id, m: new Map(S.D.prods.filter(p => p.suc === s.id).map(p => [p.code, p])) }))
    : [];
  const enOtras = (code, d) => otras.forEach(o => {
    const e = o.m.get(code);
    const x = { ...d };
    delete x.stock;
    if (!e) crear(o.id, code, { ...x, name: x.name || PA().find(p => p.code === code).name }, false);
    else if (S.IMP.ex === 'act') poner(e, x);
  });

  R.act.forEach(({ ex, d }) => {
    poner(ex, d);
    enOtras(ex.code, { name: ex.name, price: ex.price, unit: ex.unit, sec: ex.sec, min: ex.min, ...(sinCosto(ex) ? {} : { cost: ex.cost }) });
  });
  R.nuevos.forEach(({ code, d }) => {
    let finalCode = code;
    if (!finalCode) {
      do finalCode = 'S' + String(++ni).padStart(4, '0');
      while (cod.has(finalCode));
      cod.add(finalCode);
    }
    crear(S.D.act, finalCode, d, true);
    enOtras(finalCode, d);
  });

  guardar();
  S.IMP = null;
  S.pcat = 'Todas';
  S.onRender?.();
  resultadoCambio(
    'Productos cargados',
    `${R.nuevos.length} nuevos y ${R.act.length} actualizados en ${sucName(S.D.act)}${otras.length ? ' y en las otras sucursales' : ''}.${R.mal.length ? ` ${R.mal.length} filas no se cargaron.` : ''}`,
    U
  );
}

export function resultadoCambio(t, txt, U) {
  modal(`<div class="mic">✅</div><h2>${esc(t)}</h2><p>${esc(txt)}</p><div class="act"><button class="btn ghost" id="undo">Deshacer</button><button class="btn pri" onclick="cerrarModal()">Listo</button></div>`);
  $('#undo').onclick = () => {
    const now = Date.now();
    U.nuevos.forEach(quitarProd);
    U.prev.forEach(o => {
      const p = prod(o.id);
      if (p) Object.assign(p, o, { upd: now }, p.cost !== o.cost ? { costTs: now } : {});
    });
    S.cart = S.cart.filter(c => prod(c.id));
    guardar();
    cerrarModal();
    S.onRender?.();
    toast('Deshecho: los productos quedaron como antes');
  };
}

/* ---- Aumento / baja masiva ---- */
export function aumentar() {
  S.AUM = { dir: 1, pct: '', red: 10, cat: S.pcat !== 'Todas' && S.pcat !== 'rep' ? S.pcat : '', q: '', suc: 'una', costo: false, no: new Set() };
  renderAum();
}

function calcAum() {
  return calcularAumentoMasivo({
    prods: S.D.prods,
    actSuc: S.D.act,
    dir: S.AUM.dir,
    pct: S.AUM.pct,
    red: S.AUM.red,
    cat: S.AUM.cat,
    q: S.AUM.q,
    sucMode: S.AUM.suc,
    costo: S.AUM.costo,
  });
}

function renderAum() {
  modal(`<h2>Cambiar precios</h2><p>Subí o bajá muchos precios de una vez. Se aplican recién cuando tocás el botón.</p>
 <div class="g3a"><label class="f">Quiero<select id="adir"><option value="1">Aumentar</option><option value="-1">Bajar</option></select></label>
 <label class="f">Porcentaje<div class="pct" style="margin-top:6px"><input id="apct" type="number" min="0" step="0.5" placeholder="8" style="margin:0"></div></label>
 <label class="f">Redondear<select id="ared">${[[0, 'Sin redondear'], [10, 'A $10'], [50, 'A $50'], [100, 'A $100']].map(([v, l]) => `<option value="${v}" ${S.AUM.red === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
 <div class="g2f"><label class="f">Categoría<select id="acat"><option value="">Todas</option>${catsOrd().map(c => `<option value="${esc(c.name)}" ${S.AUM.cat === c.name ? 'selected' : ''}>${c.em} ${esc(c.name)}</option>`).join('')}</select></label>
 <label class="f">Filtrar por nombre o marca <small>(opcional)</small><input id="aq" placeholder="Ej: marlboro"></label></div>
 <label class="chk" style="margin:0 0 10px"><input type="checkbox" id="acos"><span>Cambiar también el costo con el mismo porcentaje</span></label>
 ${S.D.sucs.length > 1 ? `<label class="chk" style="margin:0 0 10px"><input type="checkbox" id="asuc"><span>Aplicar en todas las sucursales (si no, solo en ${esc(sucName(S.D.act))})</span></label>` : ''}
 <div id="alista"></div><div class="act"><button class="btn ghost" onclick="cerrarModal()">Cancelar</button><button class="btn pri" id="aapl">Aplicar</button></div>`, true);
  $('#mb').classList.add('xw');
  const bind = (id, ev, f) => {
    const e = $(id);
    if (e) e[ev] = () => { f(e); listaAum(); };
  };
  bind('#adir', 'onchange', e => { S.AUM.dir = +e.value; });
  bind('#apct', 'oninput', e => { S.AUM.pct = e.value; });
  bind('#ared', 'onchange', e => { S.AUM.red = +e.value; });
  bind('#acat', 'onchange', e => { S.AUM.cat = e.value; });
  bind('#aq', 'oninput', e => { S.AUM.q = e.value; });
  bind('#acos', 'onchange', e => { S.AUM.costo = e.checked; });
  bind('#asuc', 'onchange', e => { S.AUM.suc = e.checked ? 'todas' : 'una'; });
  $('#aapl').onclick = aplicarAum;
  listaAum();
}

export function listaAum() {
  const { ok, L } = calcAum();
  const V = L.slice(0, 400);
  $('#alista').innerHTML = `<div class="tw" style="max-height:260px;overflow:auto"><table><tr><th style="width:34px"></th><th>Producto</th><th class="r">Hoy</th><th class="r">Nuevo</th>${S.AUM.costo ? '<th class="r">Costo nuevo</th>' : ''}</tr>${V.map(x => `<tr><td><input type="checkbox" ${S.AUM.no.has(x.p.id) ? '' : 'checked'} onchange="toggleAum(${x.p.id}, this.checked)"></td><td>${x.p.em || '📦'} ${esc(x.p.name)}${S.AUM.suc === 'todas' ? ` <small class="muted">· ${esc(sucName(x.p.suc))}</small>` : ''}</td><td class="r muted">${fmt(x.p.price)}</td><td class="r"><b>${ok ? fmt(x.n) : '—'}</b></td>${S.AUM.costo ? `<td class="r muted">${sinCosto(x.p) ? 'sin costo' : ok ? fmt(x.c) : '—'}</td>` : ''}</tr>`).join('') || '<tr><td colspan="5" class="muted" style="text-align:center;padding:24px">No hay productos con ese filtro.</td></tr>'}</table></div>${L.length > V.length ? `<p class="foot">Se muestran ${V.length} de ${L.length}. El cambio se aplica a todos.</p>` : ''}`;
  botonAum();
}

export function toggleAum(id, checked) {
  if (checked) S.AUM.no.delete(id);
  else S.AUM.no.add(id);
  botonAum();
}

function botonAum() {
  const { ok, L } = calcAum();
  const n = L.filter(x => !S.AUM.no.has(x.p.id)).length;
  const b = $('#aapl');
  b.disabled = !ok || !n;
  b.textContent = ok ? `Cambiar ${n} ${n === 1 ? 'precio' : 'precios'}` : 'Poné el porcentaje';
}

async function aplicarAum() {
  const b = $('#aapl');
  if (b.disabled) return;
  b.disabled = true;
  b.textContent = 'Aplicando…';
  const tx = `${S.AUM.dir > 0 ? 'Aumento' : 'Baja'} del ${String(calcAum().pc).replace('.', ',')}%${S.AUM.cat ? ' en ' + S.AUM.cat : ''}`;
  await copiaAntes('Antes de: ' + tx);
  const L = calcAum().L.filter(x => !S.AUM.no.has(x.p.id));
  const now = Date.now();
  const U = { nuevos: [], prev: [] };
  L.forEach(({ p, n, c }) => {
    U.prev.push({ ...p });
    p.price = n;
    if (c !== p.cost) {
      p.cost = c;
      p.costTs = now;
    }
    p.upd = now;
  });
  S.cart.forEach(sinCambio);
  guardar();
  S.onRender?.();
  resultadoCambio('Precios cambiados', `${tx}: ${L.length} ${L.length === 1 ? 'producto' : 'productos'}. Ya valen para la próxima venta.`, U);
}
