import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { mkCierre } from '../assets/js/domain/cierres.js';
import { agruparMediosPago, calcularResumenPeriodo, calcularSerieTemporal } from '../assets/js/domain/estadisticas.js';
import { listarDeudores, mapaSaldos, saldoCliente } from '../assets/js/domain/fiado.js';
import { CFGDEF, cobro, mediosHabilitados } from '../assets/js/domain/medios-pago.js';
import {
  analizarImportacion,
  armarXlsx,
  calcularAumentoMasivo,
  hallarEnc,
  leerCsv,
  leerZip,
} from '../assets/js/domain/planillas.js';
import { formatearStock, margenProducto, sinCosto } from '../assets/js/domain/productos.js';
import { numAR } from '../assets/js/core/formato.js';
import { nicheRegistry } from '../assets/js/nichos/registro.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walkJs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJs(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function collectHtmlAssets(htmlRelPath) {
  const content = fs.readFileSync(path.join(ROOT, htmlRelPath), 'utf8');
  const baseDir = path.dirname(htmlRelPath);
  const assets = [];
  for (const m of content.matchAll(/<(?:link[^>]+rel="stylesheet"[^>]+href|script[^>]+type="module"[^>]+src)="([^"]+)"/g)) {
    const rel = path.posix.normalize(path.posix.join(baseDir === '.' ? '' : baseDir, m[1]));
    assets.push(rel);
  }
  return assets;
}

function collectModuleGraph(entryRelPath, visited = new Set()) {
  if (visited.has(entryRelPath)) return visited;
  visited.add(entryRelPath);
  const fullPath = path.join(ROOT, entryRelPath);
  assert.ok(fs.existsSync(fullPath), `Falta módulo JS: ${entryRelPath}`);
  const src = fs.readFileSync(fullPath, 'utf8');
  const dir = path.posix.dirname(entryRelPath);
  for (const m of src.matchAll(/(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]/g)) {
    const target = path.posix.normalize(path.posix.join(dir, m[1]));
    collectModuleGraph(target, visited);
  }
  return visited;
}

test('sintaxis válida en todos los módulos JS y sw.js', () => {
  const files = [path.join(ROOT, 'sw.js'), ...walkJs(path.join(ROOT, 'assets/js'))];
  for (const file of files) {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  }
  assert.ok(files.length >= 25);
});

test('integridad offline: todos los assets de index, app y dueno existen y están en sw.js', () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const arrMatch = swSrc.match(/const ARCHIVOS = \[([\s\S]*?)\];/);
  assert.ok(arrMatch, 'No se encontró ARCHIVOS en sw.js');
  const swFiles = new Set([...arrMatch[1].matchAll(/'([^']+)'/g)].map(m => m[1]));

  for (const f of swFiles) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), `sw.js referencia archivo inexistente: ${f}`);
  }

  for (const html of ['index.html', 'app.html', 'dueno.html']) {
    assert.ok(swFiles.has(html), `sw.js debe incluir ${html}`);
    const htmlAssets = collectHtmlAssets(html);
    assert.ok(htmlAssets.length >= 2, `Se esperaban assets en ${html}`);
    for (const asset of htmlAssets) {
      assert.ok(fs.existsSync(path.join(ROOT, asset)), `${html} referencia asset inexistente: ${asset}`);
      assert.ok(swFiles.has(asset), `sw.js debe cachear ${asset} (usado por ${html})`);
      if (asset.endsWith('.js')) {
        for (const dep of collectModuleGraph(asset)) {
          assert.ok(swFiles.has(dep), `sw.js debe cachear dependencia ES Module ${dep} (de ${html})`);
        }
      }
    }
  }

  for (const adminAsset of collectHtmlAssets('admin/index.html')) {
    assert.ok(fs.existsSync(path.join(ROOT, adminAsset)), `admin/index.html referencia asset inexistente: ${adminAsset}`);
    if (adminAsset.endsWith('.js')) collectModuleGraph(adminAsset);
  }
});

test('reglas de medios de pago y redondeo de cuotas', () => {
  const cfg = CFGDEF();
  const ef = cobro(1000, 'cash', 0, cfg);
  assert.equal(ef.total, 1000);
  assert.equal(ef.rec, 0);

  const qr = cobro(1000, 'qr', 0, cfg);
  assert.equal(qr.total, 1100);
  assert.equal(qr.rec, 100);

  const cred = cobro(1000, 'credit', 3, cfg);
  assert.equal(cred.total, 1200);
  assert.equal(cred.n, 3);
  assert.equal(cred.cuota, 400);

  assert.equal(mediosHabilitados({ ...cfg, fiado: 'no' }).some(m => m[0] === 'fiado'), false);
  assert.equal(mediosHabilitados({ ...cfg, fiado: 'si' }).some(m => m[0] === 'fiado'), true);
});

test('cierre de caja y fiado (deudas y pagos en efectivo)', () => {
  const sales = [
    { suc: 1, ts: 200, method: 'cash', total: 1000 },
    { suc: 1, ts: 300, method: 'qr', total: 500 },
  ];
  const movs = [
    { id: 'm1', cli: 'c1', suc: 1, ts: 250, tipo: 'pago', method: 'cash', monto: 400 },
    { id: 'm2', cli: 'c1', suc: 1, ts: 260, tipo: 'pago', method: 'transfer', monto: 600 },
    { id: 'm3', cli: 'c1', suc: 1, ts: 270, tipo: 'pago', method: 'cash', monto: 999, anul: true },
  ];
  const cierre = mkCierre(sales, 1, 100, 400, 1350, 'Juan', 1, 0, movs);
  assert.equal(cierre.esperado, 1400);
  assert.equal(cierre.fcob, 1000);
  assert.equal(cierre.fcash, 400);
  assert.equal(cierre.contado - cierre.esperado, -50);

  const clientes = [{ id: 'c1', name: 'Marta' }, { id: 'c2', name: 'Baja', baja: true }];
  const fiado = [
    { id: 'a', cli: 'c1', tipo: 'saldo', monto: 2000 },
    { id: 'b', cli: 'c1', tipo: 'pago', monto: 500 },
    { id: 'c', cli: 'c2', tipo: 'saldo', monto: 5000 },
  ];
  assert.equal(saldoCliente(fiado, 'c1'), 1500);
  assert.equal(mapaSaldos(fiado).c1, 1500);
  assert.deepEqual(listarDeudores(clientes, fiado).map(x => x.id), ['c1']);
});

test('productos, márgenes y estadísticas', () => {
  const p1 = { price: 1000, cost: 600, stock: 2.5, min: 5, unit: 'kg' };
  const p2 = { price: 1000, cost: null, stock: 10, min: 2, unit: 'u' };
  assert.equal(sinCosto(p1), false);
  assert.equal(sinCosto(p2), true);
  assert.equal(margenProducto(p1), 0.4);
  assert.equal(margenProducto(p2), null);
  assert.equal(formatearStock(p1), '2.5 kg');

  const now = new Date('2026-12-23T15:00:00').getTime();
  const sales = [
    { suc: 1, ts: now - 1000, method: 'cash', total: 2000, items: [{ price: 1000, cost: 600, qty: 2 }] },
  ];
  const res = calcularResumenPeriodo(sales, now - 10000, now + 1, 0);
  assert.equal(res.v, 2000);
  assert.equal(res.g, 800);
  assert.equal(agruparMediosPago(sales).cash, 2000);
  assert.equal(calcularSerieTemporal(sales, 1, now - 10000, 0).length, 17);
});

test('planillas: numAR, CSV, XLSX binario roundtrip, importación y aumentos', async () => {
  assert.equal(numAR('1.500'), 1500);
  assert.equal(numAR('1.234,50'), 1234.5);
  assert.equal(numAR('$ 1500.5'), 1500.5);

  const csvBytes = new TextEncoder().encode('Código;Nombre;Precio;Stock\n7791;Coca Cola;1.500,50;10\n');
  const csvRows = leerCsv(csvBytes.buffer);
  const enc = hallarEnc(csvRows);
  assert.equal(enc.hdr, 0);
  assert.equal(enc.map.code, 0);
  assert.equal(enc.map.price, 2);

  const xlsxBlob = armarXlsx([['Código', 'Nombre', 'Precio'], ['7791', 'Coca Cola', 1500]], [20, 30, 12]);
  const leer = await leerZip(await xlsxBlob.arrayBuffer());
  const sheetXml = await leer('xl/worksheets/sheet1.xml');
  assert.ok(sheetXml.includes('Coca Cola'));
  assert.ok(sheetXml.includes('7791'));

  const imp = analizarImportacion({
    rows: csvRows,
    ...enc,
    exMode: 'act',
    stkMode: 'rep',
    sucMode: 'una',
    prodsSuc: [],
  });
  assert.equal(imp.nuevos.length, 1);
  assert.equal(imp.nuevos[0].d.price, 1500.5);

  const aum = calcularAumentoMasivo({
    prods: [{ id: 1, suc: 1, code: '1', name: 'Agua', sec: 'Bebidas', price: 100, cost: 50 }],
    actSuc: 1,
    dir: 1,
    pct: '10',
    red: 10,
    cat: '',
    q: '',
    sucMode: 'una',
    costo: true,
  });
  assert.equal(aum.ok, true);
  assert.equal(aum.L[0].n, 110);
  assert.equal(aum.L[0].c, 55);
});

test('estrategia multi-nicho: Kiosco, Ferretería y Farmacia', () => {
  const kiosco = nicheRegistry.resolverPorTipo('Kiosco');
  assert.equal(kiosco.id, 'kiosco');
  assert.equal(kiosco.sanitizarUnidad('blister'), 'u');

  const ferre = nicheRegistry.resolverPorTipo('Ferretería');
  assert.equal(ferre.id, 'ferreteria');
  assert.equal(ferre.esFraccionable('m'), true);
  assert.deepEqual(
    ferre.limpiarMeta({ marca: 'Bosch', ubicacion: 'E2', invalido: 'x' }),
    { marca: 'Bosch', ubicacion: 'E2' }
  );

  const farma = nicheRegistry.resolverPorTipo('Farmacia');
  assert.equal(farma.id, 'farmacia');
  assert.equal(farma.sanitizarUnidad('blister'), 'blister');
  assert.deepEqual(
    farma.limpiarMeta({ lote: 'L1', vto: '2028-01-15', receta: 'simple', otro: 1 }),
    { lote: 'L1', vto: '2028-01-15', receta: 'simple' }
  );
  assert.equal(farma.limpiarMeta({ vto: 'fecha-mala', receta: 'cualquiera' }), null);
});

test('enlace de ES Modules (imports/exports) y acciones inline registradas', () => {
  const jsFiles = walkJs(path.join(ROOT, 'assets/js'));
  const exportsByFile = new Map();

  for (const file of jsFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const exported = new Set();
    for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z0-9_$]+)/g)) {
      exported.add(m[1]);
    }
    for (const m of src.matchAll(/export\s*\{([^}]+)\}/g)) {
      for (const part of m[1].split(',')) {
        const clean = part.trim();
        if (!clean) continue;
        const asMatch = clean.match(/\bas\s+([A-Za-z0-9_$]+)$/);
        exported.add(asMatch ? asMatch[1] : clean);
      }
    }
    exportsByFile.set(path.resolve(file), exported);
  }

  for (const file of jsFiles) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"](\.[^'"]+)['"]/g)) {
      const target = path.resolve(path.dirname(file), m[2]);
      assert.ok(fs.existsSync(target), `${path.relative(ROOT, file)} importa módulo inexistente: ${m[2]}`);
      const targetExports = exportsByFile.get(target);
      for (const part of m[1].split(',')) {
        const clean = part.trim();
        if (!clean) continue;
        const importedName = clean.split(/\s+as\s+/)[0].trim();
        assert.ok(
          targetExports?.has(importedName),
          `${path.relative(ROOT, file)} importa "${importedName}" inexistente desde ${m[2]}`
        );
      }
    }
  }

  const builtins = new Set(['this', 'event', 'return', 'false', 'true', 'confirm', 'alert', 'location', 'history', 'window', 'document', 'scrollTo', 'setTimeout']);
  const apps = [
    { html: 'app.html', dirs: ['assets/js/pos', 'assets/js/ui'], main: 'assets/js/pos/main.js' },
    { html: 'index.html', dirs: ['assets/js/inicio'], main: 'assets/js/inicio/main.js' },
    { html: 'admin/index.html', dirs: ['assets/js/admin'], main: 'assets/js/admin/main.js' },
  ];

  for (const appCfg of apps) {
    const sources = [fs.readFileSync(path.join(ROOT, appCfg.html), 'utf8')];
    for (const d of appCfg.dirs) {
      for (const f of walkJs(path.join(ROOT, d))) {
        sources.push(fs.readFileSync(f, 'utf8'));
      }
    }
    const combined = sources.join('\n');
    const mainSrc = fs.readFileSync(path.join(ROOT, appCfg.main), 'utf8');
    const regMatch = mainSrc.match(/registrarAcciones\(\{([\s\S]*?)\}\)/);
    assert.ok(regMatch, `Falta registrarAcciones en ${appCfg.main}`);
    const registered = new Set([...regMatch[1].matchAll(/\b([A-Za-z0-9_$]+)\b/g)].map(x => x[1]));

    for (const m of combined.matchAll(/\bon(?:click|input|change|keydown|keyup|submit|focus|blur)\s*=\s*["']([^"']+)["']/g)) {
      for (const call of m[1].matchAll(/(?<![.\w$])([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) {
        const fn = call[1];
        if (!builtins.has(fn)) {
          assert.ok(registered.has(fn), `Handler inline "${fn}()" usado en ${appCfg.html} sin registrar en ${appCfg.main}`);
        }
      }
    }
  }
});
