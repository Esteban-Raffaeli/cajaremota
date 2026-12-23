<?php
/*
 * CajaRemota · datos del local (productos, ventas, cierres, sucursales y ajustes)
 *   GET  /api/datos.php           → devuelve los datos del local de la sesión
 *   POST /api/datos.php {contenido, version}
 *        → guarda. Si otra caja guardó mientras tanto, junta lo de las dos (ver _unir.php)
 *          para que no se pierda nada, y devuelve lo que quedó.
 * Una caja sin permiso de dueño no recibe los costos y solo puede SUMAR ventas, cierres, productos… (ver _permisos.php).
 * Cada local solo puede ver y guardar SUS datos: el negocio sale de la sesión, nunca del pedido.
 */
declare(strict_types=1);
require __DIR__ . '/_base.php';
require __DIR__ . '/_unir.php';
require __DIR__ . '/_copias.php';
require __DIR__ . '/_permisos.php';

// Guardar se permite aunque la cuenta esté bloqueada, para no perder ventas hechas sin internet
$s = sesion(($_SERVER['REQUEST_METHOD'] ?? '') === 'POST');
$nid = (int)$s['nid'];

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
  $d = fila('SELECT contenido, version, actualizado FROM datos WHERE negocio_id = ?', [$nid]);
  $c = $d ? json_decode($d['contenido'], true) : null;
  if (is_array($c) && $s['dueno'] !== 'entrar') $c = sin_costos($c);
  responder(true, [
    'rol' => $s['rol'],
    'contenido' => $c,
    'version' => $d ? (int)$d['version'] : 0,
    'actualizado' => $d['actualizado'] ?? null,
  ]);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') error_('Método no permitido.', 405);

$e = entrada();
$nuevo = $e['contenido'] ?? null;
$base = (int)($e['version'] ?? 0);
if (!is_array($nuevo) || !isset($nuevo['prods'], $nuevo['sales'], $nuevo['sucs'])) error_('Datos inválidos.');

// Copia de seguridad del día: lo que había antes del primer guardado de hoy. Si falla, la venta se guarda igual.
try { copia_guardar($nid); } catch (Throwable $x) { error_log('copia ' . $nid . ': ' . $x->getMessage()); }

db()->beginTransaction();
$act = fila('SELECT contenido, version FROM datos WHERE negocio_id = ? FOR UPDATE', [$nid]);
$version = $act ? (int)$act['version'] : 0;
$unido = false;
$viejo = $act ? (json_decode($act['contenido'], true) ?: []) : [];

if ($viejo && empty($viejo['_nuevo'])) { // si es la primera vez que abre el local, se guarda como viene
  if ($s['dueno'] === '') {
    $mandado = $nuevo;
    $nuevo = reponer_costos($viejo, guardar_como_caja($viejo, $nuevo, $base === $version));
    $unido = $base !== $version || quedo_distinto($nuevo, $mandado);
  } else {
    // Otra caja (u otra pestaña) guardó después de que esta cargó: juntamos sin perder ventas.
    if ($base !== $version) { $nuevo = juntar($viejo, $nuevo); $unido = true; }
    $nuevo = reponer_costos($viejo, $nuevo);
  }
}

$json = json_encode($nuevo, JSON_UNESCAPED_UNICODE);
if (strlen($json) > 40 * 1024 * 1024) { db()->rollBack(); error_('Los datos son demasiado grandes. Escribinos a soporte.'); }
q('INSERT INTO datos (negocio_id, contenido, version) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE contenido = VALUES(contenido), version = version + 1', [$nid, $json]);
$version = (int)fila('SELECT version FROM datos WHERE negocio_id = ?', [$nid])['version'];
$suc = is_array($nuevo['sucs']) ? count($nuevo['sucs']) : 1;
q('UPDATE negocios SET sucursales = ? WHERE id = ?', [max(1, $suc), $nid]);
db()->commit();

responder(true, ['version' => $version] + ($unido ? ['contenido' => $s['dueno'] === 'entrar' ? $nuevo : sin_costos($nuevo)] : []));
