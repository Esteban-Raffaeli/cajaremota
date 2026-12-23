<?php
/*
 * CajaRemota · copias de seguridad del local
 *   GET  /api/copias.php                        → lista de copias
 *   POST /api/copias.php {accion:'ver', id}     → el contenido de una copia (la caja lo usa para recuperar)
 *   POST /api/copias.php {accion:'crear', motivo} → hace una copia de lo que hay ahora
 * El negocio sale de la sesión: nadie puede ver copias de otro local.
 */
declare(strict_types=1);
require __DIR__ . '/_base.php';
require __DIR__ . '/_copias.php';

$s = sesion();
solo_dueno($s);
$nid = (int)$s['nid'];

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
  $l = q('SELECT id, tipo, motivo, productos, ventas, creada FROM copias WHERE negocio_id = ? ORDER BY creada DESC, id DESC LIMIT 60', [$nid])->fetchAll();
  responder(true, ['dias' => COPIAS_DIAS, 'copias' => array_map(fn($c) => ['id' => (int)$c['id'], 'tipo' => $c['tipo'], 'motivo' => $c['motivo'],
    'productos' => (int)$c['productos'], 'ventas' => (int)$c['ventas'], 'ts' => strtotime($c['creada']) * 1000], $l)]);
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') error_('Método no permitido.', 405);

$e = entrada();
switch ((string)($e['accion'] ?? '')) {
case 'ver':
  if ($s['dueno'] !== 'entrar') error_('Para ver una copia entrá como dueño.', 403); // trae los costos
  limitar('copiaver' . $nid, 40, 3600);
  $c = fila('SELECT contenido, creada FROM copias WHERE id = ? AND negocio_id = ?', [(int)($e['id'] ?? 0), $nid]);
  if (!$c) error_('No encontramos esa copia.', 404);
  $d = json_decode((string)@gzuncompress($c['contenido']), true);
  if (!is_array($d)) error_('Esa copia está dañada. Probá con otra.', 500);
  responder(true, ['contenido' => $d, 'ts' => strtotime($c['creada']) * 1000]);

case 'crear':
  limitar('copiahacer' . $nid, 30, 3600);
  $id = copia_guardar($nid, 'manual', trim((string)($e['motivo'] ?? '')) ?: 'Hecha a mano');
  responder(true, ['id' => $id]);
}
error_('Acción desconocida.');
