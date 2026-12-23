<?php
/*
 * CajaRemota · copias de seguridad de los datos de cada local.
 * Una por día (la hace el primer guardado del día o el cron de recordatorios.php) y una antes de cada cambio grande.
 * Se guardan comprimidas 30 días. Siempre queda al menos la última, aunque sea más vieja.
 */
declare(strict_types=1);

const COPIAS_DIAS = 30;
const COPIAS_MANUALES = 20;   // como mucho, copias "antes de…" por local

/** Guarda una copia de lo que hay ahora en el servidor. Devuelve el id, o 0 si no había nada que copiar o ya estaba hecha. */
function copia_guardar(int $nid, string $tipo = 'diaria', string $motivo = ''): int {
  $clave = $tipo === 'diaria' ? 'd' . date('Y-m-d') : 'm' . date('YmdHis') . bin2hex(random_bytes(2));
  if ($tipo === 'diaria' && fila('SELECT id FROM copias WHERE negocio_id = ? AND clave = ?', [$nid, $clave])) return 0;
  $d = fila('SELECT contenido FROM datos WHERE negocio_id = ?', [$nid]);
  if (!$d) return 0;
  $c = json_decode($d['contenido'], true);
  if (!is_array($c) || !empty($c['_nuevo']) || !isset($c['prods'])) return 0;
  $st = q('INSERT IGNORE INTO copias (negocio_id, clave, tipo, motivo, productos, ventas, contenido, creada) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [$nid, $clave, $tipo, mb_substr($motivo, 0, 120), count($c['prods']), count($c['sales'] ?? []), gzcompress($d['contenido'], 6), date('Y-m-d H:i:s')]);
  if (!$st->rowCount()) return 0;
  $id = (int)db()->lastInsertId();
  if ($tipo !== 'diaria') {
    $sobran = q("SELECT id FROM copias WHERE negocio_id = ? AND tipo <> 'diaria' ORDER BY id DESC LIMIT 100 OFFSET " . COPIAS_MANUALES, [$nid])->fetchAll();
    foreach ($sobran as $x) q('DELETE FROM copias WHERE id = ?', [$x['id']]);
  }
  return $id;
}

/** Copia del día de todos los locales que guardaron algo desde su última copia. Borra las viejas. */
function copias_diarias(): array {
  $hechas = 0; $fallas = 0;
  $l = q("SELECT d.negocio_id FROM datos d WHERE d.actualizado > COALESCE((SELECT MAX(c.creada) FROM copias c WHERE c.negocio_id = d.negocio_id AND c.tipo = 'diaria'), '2000-01-01')")->fetchAll();
  foreach ($l as $x) try { if (copia_guardar((int)$x['negocio_id'])) $hechas++; } catch (Throwable $e) { $fallas++; error_log('copia ' . $x['negocio_id'] . ': ' . $e->getMessage()); }
  $viejas = q('DELETE c FROM copias c JOIN (SELECT negocio_id, MAX(id) ult FROM copias GROUP BY negocio_id) u ON u.negocio_id = c.negocio_id
               WHERE c.id <> u.ult AND c.creada < ?', [date('Y-m-d H:i:s', time() - COPIAS_DIAS * 86400)])->rowCount();
  return [$hechas, $viejas, $fallas];
}
