<?php
/*
 * CajaRemota · API del panel de administración (/admin)
 * Solo entra quien está en ADMINS: se pide un código de 6 números que llega a ese correo.
 * POST /api/admin.php {"accion": "..."}
 *   codigo     {email}                → manda el código
 *   entrar     {email, codigo}        → abre la sesión de admin
 *   salir
 *   datos                             → clientes, pagos, mensajes, consultas, actividad y ajustes
 *   cliente    {id, estado, vence, motivo, notas, txt}
 *   pago       {id, monto, medio, txt}
 *   eliminar   {id, confirmacion, txt}
 *   mensaje    {ids[], para, tipo, asunto, cuerpo, app, mail, canal, txt}
 *   responder  {id, respuesta, txt}
 *   resolver   {id, txt}
 *   ajustes    {precio, suc, prueba, gracia, txt}
 */
declare(strict_types=1);
require __DIR__ . '/_base.php';

const ADMINS = ['nartraxgg@gmail.com'];   // ← correos que pueden entrar al panel

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') error_('Método no permitido.', 405);
$accion = campo('accion', 20);
$e = entrada();

function admin(): string {
  $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
  if (!preg_match('/^Bearer\s+([a-f0-9]{64})$/i', $h, $m)) error_('Tenés que iniciar sesión.', 401);
  $s = fila('SELECT id, email, expira FROM admin_sesiones WHERE token_hash = ?', [hash('sha256', strtolower($m[1]))]);
  if (!$s || strtotime($s['expira']) < time() || !in_array($s['email'], ADMINS, true)) error_('Tu sesión de administrador venció. Volvé a ingresar.', 401);
  return $s['email'];
}
function registrar(string $txt): void {
  $txt = trim(html_entity_decode(strip_tags($txt), ENT_QUOTES, 'UTF-8'));
  if ($txt !== '') q('INSERT INTO admin_log (texto) VALUES (?)', [mb_substr($txt, 0, 400)]);
}
function ms(?string $fecha): ?int { return $fecha ? strtotime($fecha) * 1000 : null; }
function negocio(int $id): array {
  $n = fila('SELECT * FROM negocios WHERE id = ?', [$id]);
  if (!$n) error_('Ese cliente ya no existe.', 404);
  return $n;
}

switch ($accion) {

case 'codigo':
  limitar('admin_codigo', 5, 900);
  $email = mb_strtolower(campo('email', 160));
  if (in_array($email, ADMINS, true)) {
    $codigo = str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    q('UPDATE admin_codigos SET usado = 1 WHERE email = ? AND usado = 0', [$email]);
    q('INSERT INTO admin_codigos (email, codigo_hash, expira) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))', [$email, hash('sha256', $email . ':' . $codigo)]);
    enviar_correo($email, "Código para entrar al panel: $codigo", plantilla_correo('Entrar a la administración',
      '<p style="font-size:15.5px">Escribí este código para entrar al panel de CajaRemota:</p>
       <div style="font-size:34px;font-weight:800;letter-spacing:10px;background:#f7ead6;border-radius:14px;padding:16px;text-align:center;margin:16px 0">' . $codigo . '</div>
       <p style="color:#7a6656;font-size:14px">Vence en 10 minutos. Si no lo pediste vos, alguien intentó entrar a tu panel: no compartas este código.</p>'));
  }
  responder(true); // siempre ok: no revela qué correos son de administrador

case 'entrar':
  limitar('admin_entrar', 10, 900);
  $email = mb_strtolower(campo('email', 160));
  $c = fila('SELECT * FROM admin_codigos WHERE email = ? AND usado = 0 ORDER BY id DESC LIMIT 1', [$email]);
  if (!in_array($email, ADMINS, true) || !$c || strtotime($c['expira']) < time()) error_('El código venció. Pedí uno nuevo.');
  if ((int)$c['intentos'] >= 5) error_('Te equivocaste muchas veces. Pedí un código nuevo.');
  if (!hash_equals($c['codigo_hash'], hash('sha256', $email . ':' . preg_replace('/\D/', '', campo('codigo', 10))))) {
    q('UPDATE admin_codigos SET intentos = intentos + 1 WHERE id = ?', [$c['id']]);
    error_('El código no es correcto.');
  }
  q('UPDATE admin_codigos SET usado = 1 WHERE id = ?', [$c['id']]);
  $token = nuevo_token();
  q('INSERT INTO admin_sesiones (email, token_hash, expira) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))', [$email, hash('sha256', $token)]);
  q('DELETE FROM admin_sesiones WHERE expira < NOW()');
  registrar('Entraste al panel');
  responder(true, ['token' => $token, 'email' => $email]);

case 'salir':
  admin();
  $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
  q('DELETE FROM admin_sesiones WHERE token_hash = ?', [hash('sha256', strtolower(substr($h, 7)))]);
  responder(true);

case 'datos':
  admin();
  $hace30 = (time() - 30 * 86400) * 1000;
  $clientes = [];
  foreach (q("SELECT n.*, u.nombre dueno, u.email, u.ultimo_ingreso, u.verificado, d.contenido, d.actualizado
              FROM negocios n JOIN usuarios u ON u.negocio_id = n.id LEFT JOIN datos d ON d.negocio_id = n.id
              WHERE u.verificado = 1 ORDER BY n.id")->fetchAll() as $r) {
    // Ventas de los últimos 30 días y datos del local (sin traer todo el contenido al panel)
    $ventas = 0; $cuit = ''; $ciudad = '';
    $d = $r['contenido'] ? json_decode($r['contenido'], true) : null;
    if (is_array($d)) {
      foreach (($d['sales'] ?? []) as $v) if (($v['ts'] ?? 0) >= $hace30) $ventas++;
      $cuit = (string)($d['biz']['cuit'] ?? ''); $ciudad = (string)($d['biz']['addr'] ?? '');
    }
    $ult = max(strtotime($r['ultimo_ingreso'] ?? '') ?: 0, strtotime($r['actualizado'] ?? '') ?: 0);
    $clientes[] = [
      'id' => (int)$r['id'], 'local' => $r['nombre'], 'rubro' => $r['tipo'], 'dueno' => $r['dueno'] ?: '—',
      'mail' => $r['email'], 'tel' => $r['whatsapp'], 'cuit' => $cuit, 'ciudad' => $ciudad,
      'alta' => ms($r['creado']), 'sucs' => (int)$r['sucursales'], 'estado' => $r['estado'],
      'vence' => ms($r['prueba_hasta']) ?? ms($r['creado']), 'auto' => (bool)$r['pago_auto'],
      'ult' => $ult ? $ult * 1000 : ms($r['creado']), 'notas' => $r['notas'] ?? '', 'motivo' => $r['motivo'] ?: null, 'ventas' => $ventas,
    ];
  }
  $pagos = array_map(fn($p) => ['id' => (int)$p['id'], 'cli' => $p['negocio_id'] !== null ? (int)$p['negocio_id'] : 0, 'local' => $p['local'],
    'ts' => ms($p['creado']), 'monto' => (float)$p['monto'], 'medio' => $p['medio'], 'estado' => $p['estado'], 'mp' => $p['mp_id'] ?: '—',
    'borrado' => $p['negocio_id'] === null], q('SELECT * FROM pagos ORDER BY creado')->fetchAll());
  $msgs = array_map(fn($m) => ['id' => (int)$m['id'], 'ts' => ms($m['creado']), 'para' => $m['para'], 'n' => (int)$m['n'], 'tipo' => $m['tipo'],
    'asunto' => $m['asunto'], 'cuerpo' => $m['cuerpo'], 'canal' => $m['canal']], q('SELECT * FROM avisos ORDER BY id')->fetchAll());
  $tickets = array_map(fn($t) => ['id' => $t['id'], 'cli' => $t['negocio_id'] !== null ? (int)$t['negocio_id'] : 0, 'tipo' => $t['tipo'],
    'asunto' => $t['asunto'], 'msg' => $t['mensaje'], 'ts' => ms($t['creado']), 'estado' => $t['estado'], 'resp' => $t['respuesta'],
    'correo' => $t['correo'], 'nombre' => $t['nombre'], 'tel' => $t['telefono'],
    'datos' => trim(($t['nombre'] ? "Nombre: {$t['nombre']}\n" : '') . ($t['correo'] ? "Correo: {$t['correo']}\n" : '') . ($t['telefono'] ? "Teléfono: {$t['telefono']}\n" : '') . ($t['datos'] ?? ''))],
    q('SELECT * FROM tickets ORDER BY creado DESC LIMIT 300')->fetchAll());
  $log = array_map(fn($l) => ['ts' => ms($l['creado']), 'txt' => htmlspecialchars($l['texto'], ENT_QUOTES, 'UTF-8')],
    array_reverse(q('SELECT * FROM admin_log ORDER BY id DESC LIMIT 300')->fetchAll()));
  $sinVerificar = (int)fila('SELECT COUNT(*) n FROM usuarios WHERE verificado = 0')['n'];
  responder(true, ['A' => [
    'cfg' => ['precio' => ajuste('precio', 0), 'suc' => ajuste('suc', 0), 'prueba' => ajuste('prueba', 30), 'gracia' => ajuste('gracia', 5)],
    'clientes' => $clientes, 'pagos' => $pagos, 'msgs' => $msgs, 'tickets' => $tickets, 'log' => $log, 'sinVerificar' => $sinVerificar,
  ]]);

case 'cliente':
  admin();
  $n = negocio((int)($e['id'] ?? 0));
  $estado = campo('estado', 20);
  if (!in_array($estado, ['prueba', 'activa', 'morosa', 'pausada', 'cancelada'], true)) error_('Estado inválido.');
  $vence = (int)($e['vence'] ?? 0);
  q('UPDATE negocios SET estado = ?, prueba_hasta = ?, motivo = ?, notas = ?, pago_auto = ? WHERE id = ?', [
    $estado, $vence > 0 ? date('Y-m-d H:i:s', intdiv($vence, 1000)) : $n['prueba_hasta'],
    campo('motivo', 200), mb_substr((string)($e['notas'] ?? $n['notas'] ?? ''), 0, 4000), !empty($e['auto']) ? 1 : 0, $n['id']]);
  registrar(campo('txt', 400));
  responder(true);

case 'pago':
  admin();
  $n = negocio((int)($e['id'] ?? 0));
  $monto = (float)($e['monto'] ?? 0);
  if ($monto <= 0) error_('Poné el monto.');
  q('INSERT INTO pagos (negocio_id, local, monto, medio, estado) VALUES (?, ?, ?, ?, ?)', [$n['id'], $n['nombre'], $monto, campo('medio', 60), 'aprobado']);
  $base = max(time(), $n['prueba_hasta'] ? strtotime($n['prueba_hasta']) : 0);
  q("UPDATE negocios SET estado = 'activa', motivo = '', prueba_hasta = ? WHERE id = ?", [date('Y-m-d H:i:s', $base + 30 * 86400), $n['id']]);
  registrar(campo('txt', 400));
  responder(true);

case 'eliminar':
  admin();
  $n = negocio((int)($e['id'] ?? 0));
  if (campo('confirmacion', 120) !== $n['nombre']) error_('Para confirmar escribí el nombre exacto del local.');
  db()->beginTransaction();
  q('UPDATE pagos SET negocio_id = NULL WHERE negocio_id = ?', [$n['id']]);       // los pagos quedan en tu registro
  q('UPDATE tickets SET negocio_id = NULL WHERE negocio_id = ?', [$n['id']]);
  q('DELETE FROM negocios WHERE id = ?', [$n['id']]);                              // borra usuario, sesiones y datos (en cascada)
  db()->commit();
  registrar(campo('txt', 400));
  responder(true);

case 'mensaje':
  admin();
  $ids = array_values(array_unique(array_map('intval', (array)($e['ids'] ?? []))));
  $asunto = campo('asunto', 160); $cuerpo = trim(mb_substr((string)($e['cuerpo'] ?? ''), 0, 4000));
  if ($asunto === '' || mb_strlen($cuerpo) < 5) error_('Falta el asunto o el mensaje.');
  if (!$ids) error_('No hay clientes en ese grupo.');
  $dest = $ids ? q('SELECT n.id, n.nombre, u.email, u.nombre dueno FROM negocios n JOIN usuarios u ON u.negocio_id = n.id WHERE n.id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')', $ids)->fetchAll() : [];
  if (!$dest) error_('No encontramos esos clientes.');
  q('INSERT INTO avisos (para, n, tipo, asunto, cuerpo, canal, app, destino) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [campo('para', 120), count($dest), campo('tipo', 40), $asunto, $cuerpo, campo('canal', 40), !empty($e['app']) ? 1 : 0, json_encode(array_map(fn($d) => (int)$d['id'], $dest))]);
  $fallidos = 0;
  if (!empty($e['mail'])) {
    @set_time_limit(300);
    $html = plantilla_correo($asunto, '<p style="font-size:15.5px;line-height:1.55;white-space:pre-line">' . htmlspecialchars($cuerpo, ENT_QUOTES, 'UTF-8') . '</p>');
    foreach ($dest as $d) if (!enviar_correo($d['email'], $asunto, $html)) $fallidos++;
  }
  registrar(campo('txt', 400) . ($fallidos ? " · $fallidos correos no salieron" : ''));
  responder(true, ['n' => count($dest), 'fallidos' => $fallidos]);

case 'responder':
  admin();
  $t = fila('SELECT * FROM tickets WHERE id = ?', [campo('id', 20)]);
  if (!$t) error_('No encontramos esa consulta.');
  $resp = trim(mb_substr((string)($e['respuesta'] ?? ''), 0, 4000));
  if (mb_strlen($resp) < 3) error_('Escribí la respuesta.');
  if (!filter_var($t['correo'], FILTER_VALIDATE_EMAIL)) error_('Esa consulta no tiene un correo válido para responder.');
  $ok = enviar_correo($t['correo'], 'Re: ' . $t['asunto'] . ' [' . $t['id'] . ']', plantilla_correo('Respuesta a tu consulta',
    '<p style="font-size:15.5px;line-height:1.55;white-space:pre-line">' . htmlspecialchars($resp, ENT_QUOTES, 'UTF-8') . '</p>
     <p style="color:#7a6656;font-size:13.5px;margin-top:18px;border-top:1px solid #eedfca;padding-top:12px">Tu consulta (' . $t['id'] . '): ' . htmlspecialchars(mb_substr($t['mensaje'], 0, 600), ENT_QUOTES, 'UTF-8') . '</p>'));
  if (!$ok) error_('No pudimos mandar el correo. Probá de nuevo en un rato.', 502);
  q("UPDATE tickets SET estado = 'respondido', respuesta = ? WHERE id = ?", [$resp, $t['id']]);
  registrar(campo('txt', 400));
  responder(true);

case 'resolver':
  admin();
  q("UPDATE tickets SET estado = 'respondido', respuesta = COALESCE(respuesta, '(Marcado como resuelto sin respuesta)') WHERE id = ?", [campo('id', 20)]);
  registrar(campo('txt', 400));
  responder(true);

case 'ajustes':
  admin();
  foreach (['precio', 'suc', 'prueba', 'gracia'] as $k) {
    $v = max(0, (int)($e[$k] ?? 0));
    q('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)', [$k, (string)$v]);
  }
  registrar(campo('txt', 400));
  responder(true);

default:
  error_('Acción desconocida.');
}
