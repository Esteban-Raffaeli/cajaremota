<?php
/*
 * CajaRemota · cuentas de los locales
 * POST /api/cuenta.php  con {"accion": "..."}
 *   registro      → crea el local y el dueño, manda un código de 6 números al correo
 *   verificar     → confirma el código, arranca la prueba de 30 días y abre la sesión
 *   reenviar      → manda otro código
 *   ingresar      → usuario (o correo) + contraseña → sesión en esta compu
 *   yo            → datos de la sesión actual (necesita sesión)
 *   clave {modo}  → confirma la contraseña del dueño y da un permiso temporal: 'entrar' (12 h) o 'accion' (1 h)
 *   soltar        → termina ese permiso (al salir del modo dueño)
 *   salir         → cierra la sesión de esta compu
 *   recuperar     → manda un código para cambiar la contraseña
 *   restablecer   → código + contraseña nueva
 */
declare(strict_types=1);
require __DIR__ . '/_base.php';
const TERMINOS_VER = '2026-12-17'; // cambiala si actualizás terminos.html o privacidad.html

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') error_('Método no permitido.', 405);
$accion = campo('accion', 20);

function email_ok(string $e): bool { return (bool)filter_var($e, FILTER_VALIDATE_EMAIL) && strlen($e) <= 160; }
function clave_ok(string $c): ?string {
  if (mb_strlen($c) < 6) return 'La contraseña tiene que tener 6 o más caracteres.';
  if (!preg_match('/\d/', $c)) return 'La contraseña tiene que tener al menos un número.';
  if (mb_strlen($c) > 200) return 'La contraseña es demasiado larga.';
  return null;
}

/** Crea un código de 6 números, lo guarda cifrado y lo manda por correo. */
function mandar_codigo(array $u, string $tipo): bool {
  $codigo = str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
  q('UPDATE codigos SET usado = 1 WHERE usuario_id = ? AND tipo = ? AND usado = 0', [$u['id'], $tipo]);
  q('INSERT INTO codigos (usuario_id, tipo, codigo_hash, expira) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 20 MINUTE))',
    [$u['id'], $tipo, hash('sha256', $u['id'] . ':' . $codigo)]);
  $verif = $tipo === 'verificar';
  $titulo = $verif ? 'Tu código para activar CajaRemota' : 'Tu código para cambiar la contraseña';
  $html = plantilla_correo($verif ? '¡Bienvenido a CajaRemota!' : 'Cambiá tu contraseña',
    '<p style="font-size:15.5px;line-height:1.5">Hola ' . htmlspecialchars($u['nombre'] ?: '', ENT_QUOTES, 'UTF-8') . ', ' .
    ($verif ? 'escribí este código para activar tu cuenta y arrancar tu mes gratis:' : 'escribí este código para elegir una contraseña nueva:') . '</p>
     <div style="font-size:34px;font-weight:800;letter-spacing:10px;background:#f7ead6;border-radius:14px;padding:16px;text-align:center;margin:16px 0">' . $codigo . '</div>
     <p style="color:#7a6656;font-size:14px">Vence en 20 minutos.</p>');
  return enviar_correo($u['email'], $titulo . ': ' . $codigo, $html);
}

/** Comprueba el código. Corta con error si no sirve. */
function usar_codigo(array $u, string $tipo, string $codigo): void {
  $c = fila('SELECT * FROM codigos WHERE usuario_id = ? AND tipo = ? AND usado = 0 ORDER BY id DESC LIMIT 1', [$u['id'], $tipo]);
  if (!$c || strtotime($c['expira']) < time()) error_('El código venció. Pedí uno nuevo.');
  if ((int)$c['intentos'] >= 5) error_('Te equivocaste muchas veces. Pedí un código nuevo.');
  if (!hash_equals($c['codigo_hash'], hash('sha256', $u['id'] . ':' . $codigo))) {
    q('UPDATE codigos SET intentos = intentos + 1 WHERE id = ?', [$c['id']]);
    error_('El código no es correcto. Revisalo y probá de nuevo.');
  }
  q('UPDATE codigos SET usado = 1 WHERE id = ?', [$c['id']]);
}

/** Activa la cuenta y arranca la prueba gratis. Es la única forma de activarla: siempre queda con vencimiento. */
function activar(array $u): void {
  q('UPDATE usuarios SET verificado = 1 WHERE id = ?', [$u['id']]);
  q("UPDATE negocios SET estado = 'prueba', prueba_hasta = DATE_ADD(NOW(), INTERVAL " . max(1, ajuste('prueba', 30)) . " DAY) WHERE id = ?", [$u['negocio_id']]);
}

/** Abre una sesión para esta compu y devuelve lo que la app necesita. */
function abrir_sesion(array $u): never {
  // La sesión de una caja es de empleado; solo la vista del dueño (celular) abre una sesión de dueño
  $rol = campo('vista', 10) === 'dueno' ? 'dueno' : 'caja';
  $token = nuevo_token();
  $disp = mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 160);
  q('INSERT INTO sesiones (usuario_id, negocio_id, token_hash, dispositivo, rol, expira) VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 90 DAY))',
    [$u['id'], $u['negocio_id'], hash('sha256', $token), $disp, $rol]);
  q('UPDATE usuarios SET ultimo_ingreso = NOW() WHERE id = ?', [$u['id']]);
  responder(true, ['token' => $token] + info_cuenta((int)$u['id']));
}
function info_cuenta(int $uid): array {
  $r = fila('SELECT u.nombre, u.email, u.usuario, n.id negocio_id, n.nombre negocio, n.tipo, n.estado, n.prueba_hasta, n.sucursales
             FROM usuarios u JOIN negocios n ON n.id = u.negocio_id WHERE u.id = ?', [$uid]);
  $dias = $r['prueba_hasta'] ? max(0, (int)ceil((strtotime($r['prueba_hasta']) - time()) / 86400)) : 0;
  return ['cuenta' => [
    'negocio_id' => (int)$r['negocio_id'], 'nombre' => $r['nombre'], 'email' => $r['email'], 'usuario' => $r['usuario'],
    'negocio' => $r['negocio'], 'tipo' => $r['tipo'], 'estado' => $r['estado'],
    'dias_prueba' => $r['estado'] === 'prueba' ? $dias : null, 'vence' => $r['prueba_hasta'] ? strtotime($r['prueba_hasta']) * 1000 : null, 'sucursales' => (int)$r['sucursales'],
  ]];
}
/** Mensajes que mandaste desde /admin para este local (se ven como aviso en la caja). */
function avisos_de(int $nid): array {
  $r = [];
  try {
    foreach (q('SELECT id, tipo, asunto, cuerpo, destino, UNIX_TIMESTAMP(creado) ts FROM avisos WHERE app = 1 ORDER BY id DESC LIMIT 40')->fetchAll() as $a) {
      $d = json_decode($a['destino'], true) ?: [];
      if (!in_array($nid, $d, true)) continue;
      $r[] = ['id' => 'a' . $a['id'], 'icon' => explode(' ', $a['tipo'])[0], 'title' => $a['asunto'], 'text' => $a['cuerpo'], 'ts' => (int)$a['ts'] * 1000];
      if (count($r) >= 10) break;
    }
  } catch (Throwable $t) {}
  return array_reverse($r);
}
function buscar_usuario(string $quien): ?array {
  return fila('SELECT * FROM usuarios WHERE email = ? OR usuario = ? LIMIT 1', [mb_strtolower($quien), mb_strtolower($quien)]);
}

switch ($accion) {

case 'registro':
  limitar('registro', 8, 3600);
  $email = mb_strtolower(campo('email', 160));
  $local = campo('local', 120); $nombre = campo('nombre', 120); $wa = campo('whatsapp', 40);
  $tipo = campo('tipo', 40) ?: 'Kiosco';
  $usuario = mb_strtolower(campo('usuario', 40)); $clave = (string)(entrada()['clave'] ?? '');
  $conProductos = !empty(entrada()['productos']);
  if (!email_ok($email)) error_('Poné un correo válido.');
  if ($local === '') error_('Poné el nombre de tu local.');
  if (!preg_match('/^[a-z0-9_.-]{3,30}$/', $usuario)) error_('Usuario: de 3 a 30 letras, números, punto, guion o guion bajo.');
  if ($m = clave_ok($clave)) error_($m);
  if (empty(entrada()['acepta'])) error_('Para crear la cuenta tenés que aceptar los Términos y la Política de privacidad.');

  $yaEmail = fila('SELECT * FROM usuarios WHERE email = ?', [$email]);
  $yaUsuario = fila('SELECT * FROM usuarios WHERE usuario = ?', [$usuario]);
  if ($yaEmail && $yaEmail['verificado']) error_('Ya hay una cuenta con ese correo. Ingresá o recuperá tu contraseña.');
  if ($yaUsuario && (!$yaEmail || $yaUsuario['id'] !== $yaEmail['id'])) error_('Ese usuario ya está en uso. Probá con otro.');

  db()->beginTransaction();
  if ($yaEmail) { // se había registrado y nunca verificó: actualizamos sus datos
    q('UPDATE negocios SET nombre = ?, tipo = ?, whatsapp = ?, acepto_terminos = NOW(), terminos_ver = ? WHERE id = ?', [$local, $tipo, $wa, TERMINOS_VER, $yaEmail['negocio_id']]);
    q('UPDATE usuarios SET usuario = ?, nombre = ?, clave_hash = ? WHERE id = ?', [$usuario, $nombre, password_hash($clave, PASSWORD_DEFAULT), $yaEmail['id']]);
    $nid = (int)$yaEmail['negocio_id']; $uid = (int)$yaEmail['id'];
  } else {
    q('INSERT INTO negocios (nombre, tipo, whatsapp, acepto_terminos, terminos_ver) VALUES (?, ?, ?, NOW(), ?)', [$local, $tipo, $wa, TERMINOS_VER]);
    $nid = (int)db()->lastInsertId();
    q('INSERT INTO usuarios (negocio_id, email, usuario, nombre, clave_hash) VALUES (?, ?, ?, ?, ?)',
      [$nid, $email, $usuario, $nombre, password_hash($clave, PASSWORD_DEFAULT)]);
    $uid = (int)db()->lastInsertId();
  }
  // Marca para que la caja arme el local la primera vez que entra
  $inicio = json_encode(['_nuevo' => true, 'productos' => $conProductos, 'local' => $local, 'tipo' => $tipo, 'tel' => $wa], JSON_UNESCAPED_UNICODE);
  q('INSERT INTO datos (negocio_id, contenido) VALUES (?, ?) ON DUPLICATE KEY UPDATE contenido = IF(version = 1, VALUES(contenido), contenido)', [$nid, $inicio]);
  db()->commit();

  $u = fila('SELECT * FROM usuarios WHERE id = ?', [$uid]);
  $enviado = mandar_codigo($u, 'verificar');
  responder(true, ['email' => $email, 'enviado' => $enviado]);

case 'reenviar':
  limitar('reenviar', 5, 900);
  $u = buscar_usuario(campo('email', 160));
  if ($u && !$u['verificado']) mandar_codigo($u, 'verificar');
  responder(true);

case 'verificar':
  limitar('verificar', 15, 900);
  $u = buscar_usuario(campo('email', 160));
  if (!$u) error_('No encontramos esa cuenta.');
  if ($u['verificado']) error_('Tu cuenta ya está activa. Ingresá con tu usuario y contraseña.');
  usar_codigo($u, 'verificar', preg_replace('/\D/', '', campo('codigo', 10)));
  activar($u);
  abrir_sesion($u);

case 'ingresar':
  limitar('ingresar', 10, 600);
  $u = buscar_usuario(campo('usuario', 160));
  $clave = (string)(entrada()['clave'] ?? '');
  if (!$u || !password_verify($clave, $u['clave_hash'])) error_('Usuario o contraseña incorrectos.');
  if (!$u['verificado']) { mandar_codigo($u, 'verificar'); responder(false, ['verificar' => true, 'email' => $u['email'], 'error' => 'Falta activar tu cuenta. Te mandamos un código a tu correo.']); }
  if (password_needs_rehash($u['clave_hash'], PASSWORD_DEFAULT)) q('UPDATE usuarios SET clave_hash = ? WHERE id = ?', [password_hash($clave, PASSWORD_DEFAULT), $u['id']]);
  abrir_sesion($u);

case 'yo':
  $s = sesion(true);
  responder(true, info_cuenta((int)$s['uid']) + ['bloqueo' => $s['bloqueo'], 'avisos' => avisos_de((int)$s['nid'])]);

case 'clave':
  $s = sesion(true);
  limitar('clave' . $s['uid'], 10, 600);
  $u = fila('SELECT clave_hash FROM usuarios WHERE id = ?', [$s['uid']]);
  if (!password_verify((string)(entrada()['clave'] ?? ''), $u['clave_hash'])) error_('Contraseña incorrecta.');
  $modo = campo('modo', 10) === 'entrar' ? 'entrar' : 'accion';
  $permiso = nuevo_token();
  q('UPDATE sesiones SET dueno_hash = ?, dueno_hasta = ?, dueno_modo = ? WHERE id = ?',
    [hash('sha256', $permiso), date('Y-m-d H:i:s', time() + ($modo === 'entrar' ? 12 : 1) * 3600), $modo, $s['sid']]);
  responder(true, ['dueno' => $permiso]);

case 'soltar':
  $s = sesion(true);
  q("UPDATE sesiones SET dueno_hash = '', dueno_hasta = NULL, dueno_modo = '' WHERE id = ?", [$s['sid']]);
  responder(true);

case 'cambiar_clave':
  $s = sesion(true);
  limitar('clave' . $s['uid'], 10, 600);
  $u = fila('SELECT clave_hash FROM usuarios WHERE id = ?', [$s['uid']]);
  if (!password_verify((string)(entrada()['actual'] ?? ''), $u['clave_hash'])) error_('La contraseña actual no es correcta.');
  $nueva = (string)(entrada()['nueva'] ?? '');
  if ($m = clave_ok($nueva)) error_($m);
  q('UPDATE usuarios SET clave_hash = ? WHERE id = ?', [password_hash($nueva, PASSWORD_DEFAULT), $s['uid']]);
  responder(true);

case 'salir':
  $s = sesion(true);
  q('DELETE FROM sesiones WHERE id = ?', [$s['sid']]);
  responder(true);

case 'recuperar':
  limitar('recuperar', 5, 900);
  $u = buscar_usuario(campo('email', 160));
  if ($u) mandar_codigo($u, 'recuperar');
  responder(true); // siempre ok: así nadie puede averiguar qué correos tienen cuenta

case 'restablecer':
  limitar('restablecer', 10, 900);
  $u = buscar_usuario(campo('email', 160));
  if (!$u) error_('El código no es correcto. Revisalo y probá de nuevo.');
  $nueva = (string)(entrada()['clave'] ?? '');
  if ($m = clave_ok($nueva)) error_($m);
  usar_codigo($u, 'recuperar', preg_replace('/\D/', '', campo('codigo', 10)));
  q('UPDATE usuarios SET clave_hash = ? WHERE id = ?', [password_hash($nueva, PASSWORD_DEFAULT), $u['id']]);
  if (!$u['verificado']) activar($u); // nunca había puesto el código de activación: la prueba arranca ahora
  q('DELETE FROM sesiones WHERE usuario_id = ?', [$u['id']]); // cierra todas las compus por seguridad
  abrir_sesion($u);

default:
  error_('Acción desconocida.');
}
