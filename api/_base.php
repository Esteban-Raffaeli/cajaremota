<?php
/*
 * CajaRemota · base común del servidor
 * Carga la configuración, conecta a MySQL y tiene las funciones que usan todos los archivos de /api.
 *
 * La configuración (contraseñas de la base y del correo) NO está en public_html:
 * vive un nivel más arriba, en /domains/cajaremota.com/config-cajaremota.php, para que nadie la pueda descargar.
 */
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const CFG_ARCHIVOS = [
  __DIR__ . '/../../config-cajaremota.php',   // en Hostinger: /domains/cajaremota.com/config-cajaremota.php
  __DIR__ . '/../config-cajaremota.php',      // alternativa
];
$CFG = null;
foreach (CFG_ARCHIVOS as $f) { if (is_file($f)) { $CFG = require $f; break; } }
if (!is_array($CFG)) responder(false, ['error' => 'El servidor todavía no está configurado.'], 503);

date_default_timezone_set($CFG['zona'] ?? 'America/Argentina/Buenos_Aires');

/* ---------------- Respuestas ---------------- */
function responder(bool $ok, array $datos = [], int $codigo = 200): never {
  http_response_code($ok ? 200 : ($codigo === 200 ? 400 : $codigo));
  echo json_encode(['ok' => $ok] + $datos, JSON_UNESCAPED_UNICODE);
  exit;
}
function error_(string $msg, int $codigo = 400): never { responder(false, ['error' => $msg], $codigo); }

/** Lee el cuerpo JSON (o el formulario) del pedido. */
function entrada(): array {
  static $e = null;
  if ($e !== null) return $e;
  $raw = file_get_contents('php://input') ?: '';
  $e = $raw !== '' && str_starts_with(trim($raw), '{') ? (json_decode($raw, true) ?: []) : $_POST;
  return $e;
}
function campo(string $k, int $max = 200): string {
  $v = entrada()[$k] ?? '';
  if (!is_string($v)) $v = (string)$v;
  $v = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $v) ?? '');
  return mb_substr($v, 0, $max);
}

/* ---------------- Base de datos ---------------- */
function db(): PDO {
  static $pdo = null;
  global $CFG;
  if ($pdo) return $pdo;
  try {
    $pdo = new PDO(
      'mysql:host=' . ($CFG['db_host'] ?? 'localhost') . ';dbname=' . $CFG['db_nombre'] . ';charset=utf8mb4',
      $CFG['db_usuario'], $CFG['db_clave'],
      [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]
    );
    $pdo->exec("SET time_zone = '-03:00'");
  } catch (Throwable $t) {
    error_log('CajaRemota DB: ' . $t->getMessage());
    error_('No pudimos conectar con la base de datos. Probá de nuevo en un rato.', 503);
  }
  return $pdo;
}
function q(string $sql, array $p = []): PDOStatement { $s = db()->prepare($sql); $s->execute($p); return $s; }
function fila(string $sql, array $p = []): ?array { $r = q($sql, $p)->fetch(); return $r ?: null; }

/* ---------------- Límite de intentos (contra ataques de fuerza bruta) ---------------- */
function limitar(string $clave, int $max, int $segundos): void {
  $ip = $_SERVER['REMOTE_ADDR'] ?? '0';
  $k = substr($clave . '|' . $ip, 0, 120);
  q('DELETE FROM intentos WHERE ts < ?', [time() - 86400]);
  $n = (int)fila('SELECT COUNT(*) n FROM intentos WHERE clave = ? AND ts > ?', [$k, time() - $segundos])['n'];
  if ($n >= $max) error_('Demasiados intentos. Esperá unos minutos y probá de nuevo.', 429);
  q('INSERT INTO intentos (clave, ts) VALUES (?, ?)', [$k, time()]);
}

/* ---------------- Sesiones ---------------- */
function nuevo_token(): string { return bin2hex(random_bytes(32)); }

/** Ajustes del negocio CajaRemota (precio, días de prueba, días de gracia). Se cambian desde /admin. */
function ajuste(string $k, $def) {
  static $c = null;
  if ($c === null) { $c = []; try { foreach (q('SELECT clave, valor FROM ajustes')->fetchAll() as $r) $c[$r['clave']] = $r['valor']; } catch (Throwable $t) {} }
  return isset($c[$k]) ? (is_int($def) ? (int)$c[$k] : $c[$k]) : $def;
}

/**
 * ¿Puede usar la caja? Pasa a "pago pendiente" (morosa) las cuentas vencidas y
 * devuelve null si puede entrar, o el motivo por el que está bloqueada.
 */
function bloqueo(array &$s): ?string {
  // Ninguna cuenta puede quedar sin vencimiento: si le falta, la prueba se cuenta desde que se registró
  if (!$s['prueba_hasta'] && in_array($s['estado'], ['prueba', 'activa'], true)) {
    $s['prueba_hasta'] = date('Y-m-d H:i:s', strtotime($s['creado']) + max(1, ajuste('prueba', 30)) * 86400);
    q('UPDATE negocios SET prueba_hasta = ? WHERE id = ? AND prueba_hasta IS NULL', [$s['prueba_hasta'], $s['nid']]);
  }
  $vence = $s['prueba_hasta'] ? strtotime($s['prueba_hasta']) : null;
  if ($vence && $vence < time() && in_array($s['estado'], ['prueba', 'activa'], true)) {
    $s['era_prueba'] = $s['estado'] === 'prueba';
    q("UPDATE negocios SET estado = 'morosa' WHERE id = ?", [$s['nid']]);
    $s['estado'] = 'morosa';
  }
  $gracia = ajuste('gracia', 5) * 86400;
  switch ($s['estado']) {
    case 'pausada':   return 'Tu cuenta está pausada. Escribinos a soporte para reactivarla.';
    case 'eliminada': return 'Esta cuenta fue dada de baja.';
    case 'cancelada': return (!$vence || $vence <= time()) ? 'Tu suscripción está cancelada. Escribinos a soporte si querés volver.' : null;
    case 'morosa':    return ($vence && $vence + $gracia < time()) ? 'Tu período terminó y todavía no registramos el pago. Pagá tu abono para seguir usando la caja: tus datos están guardados.' : null;
  }
  return null;
}

/**
 * Devuelve la sesión del pedido (header Authorization: Bearer ...) o corta con 401.
 * Si la cuenta está bloqueada corta con 402, salvo que $aunBloqueada sea true
 * (por ejemplo, para guardar ventas que quedaron pendientes y no perderlas).
 */
function sesion(bool $aunBloqueada = false): array {
  $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
  if (!preg_match('/^Bearer\s+([a-f0-9]{64})$/i', $h, $m)) error_('Tenés que iniciar sesión.', 401);
  $s = fila('SELECT s.id sid, s.expira, u.id uid, u.nombre, u.email, u.usuario, n.id nid, n.nombre negocio, n.estado, n.prueba_hasta, n.creado,
                    s.rol, s.dueno_hash, s.dueno_hasta, s.dueno_modo
             FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id JOIN negocios n ON n.id = s.negocio_id
             WHERE s.token_hash = ?', [hash('sha256', strtolower($m[1]))]);
  if (!$s || strtotime($s['expira']) < time()) error_('Tu sesión venció. Volvé a ingresar.', 401);
  q('UPDATE sesiones SET usado = NOW(), expira = DATE_ADD(NOW(), INTERVAL 90 DAY) WHERE id = ?', [$s['sid']]);
  $s['bloqueo'] = bloqueo($s);
  $s['dueno'] = permiso_dueno($s);
  if ($s['bloqueo'] && !$aunBloqueada) responder(false, ['error' => $s['bloqueo'], 'bloqueada' => true, 'estado' => $s['estado']], 402);
  return $s;
}

/**
 * ¿Este pedido tiene permiso de dueño? Devuelve '' (empleado), 'entrar' (dueño) o 'accion' (el empleado con la contraseña del dueño).
 * El celular del dueño tiene su propia sesión. La caja manda el permiso temporal en el header X-Dueno.
 */
function permiso_dueno(array $s): string {
  if ($s['rol'] === 'dueno') return 'entrar';
  $h = $_SERVER['HTTP_X_DUENO'] ?? '';
  if ($h === '') return '';
  if ($s['dueno_hash'] === '' || !$s['dueno_hasta'] || strtotime($s['dueno_hasta']) < time() || !hash_equals($s['dueno_hash'], hash('sha256', $h)))
    responder(false, ['error' => 'Escribí de nuevo la contraseña del dueño.', 'dueno_vencido' => true], 403);
  if ($s['dueno_modo'] === 'entrar') q('UPDATE sesiones SET dueno_hasta = ? WHERE id = ?', [date('Y-m-d H:i:s', time() + 12 * 3600), $s['sid']]);
  return $s['dueno_modo'] === 'entrar' ? 'entrar' : 'accion';
}
/** Corta si el pedido no tiene permiso de dueño. */
function solo_dueno(array $s): void { if ($s['dueno'] === '') error_('Para eso hace falta la contraseña del dueño.', 403); }

/* ---------------- Correo (SMTP de Hostinger) ---------------- */
require_once __DIR__ . '/_correo.php';
