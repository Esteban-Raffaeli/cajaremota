<?php
/*
 * CajaRemota · pagar el abono con Mercado Pago (lo usa la caja, en Ajustes → Plan y pago)
 *   estado          → precio, vencimiento, débito automático e historial de pagos del local
 *   link            → link de pago de 1 mes (dinero en cuenta, débito, crédito o efectivo)
 *   adherir {email} → débito automático mensual con tarjeta
 *   cancelar_auto   → da de baja el débito automático
 *   verificar {payment_id | preapproval_id} → al volver de Mercado Pago, confirma el pago enseguida
 * Funciona aunque la cuenta esté bloqueada: justamente es para poder pagar y volver a usarla.
 */
declare(strict_types=1);
require __DIR__ . '/_base.php';
require __DIR__ . '/_mp.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') error_('Método no permitido.', 405);
$s = sesion(true);
$nid = (int)$s['nid'];
$e = entrada();

function negocio_mp(int $nid): array { return fila('SELECT id, nombre, estado, prueba_hasta, pago_auto, mp_sub, sucursales FROM negocios WHERE id = ?', [$nid]); }
function sin_mp(): never { error_('Todavía no se pueden hacer pagos online. Escribinos a soporte y te pasamos cómo pagar.'); }
function sin_precio(): never { error_('El precio del abono todavía no está definido. Escribinos a soporte.'); }

switch ($e['accion'] ?? '') {

case 'estado':
  $n = negocio_mp($nid);
  $pagos = array_map(fn($p) => ['monto' => (float)$p['monto'], 'medio' => $p['medio'], 'estado' => $p['estado'], 'ts' => strtotime($p['creado']) * 1000],
    q('SELECT monto, medio, estado, creado FROM pagos WHERE negocio_id = ? ORDER BY id DESC LIMIT 24', [$nid])->fetchAll());
  responder(true, [
    'monto' => monto_mensual($nid), 'precio' => (float)ajuste('precio', '0'), 'suc' => (float)ajuste('suc', '0'), 'sucursales' => max(1, (int)$n['sucursales']),
    'estado' => $n['estado'], 'vence' => $n['prueba_hasta'] ? strtotime($n['prueba_hasta']) * 1000 : null,
    'gracia' => ajuste('gracia', 5), 'auto' => (bool)$n['pago_auto'], 'mp' => mp_listo(), 'email' => $s['dueno'] ? $s['email'] : '', 'pagos' => $s['dueno'] ? $pagos : [],
  ]);

case 'link':
  if (!mp_listo()) sin_mp();
  limitar('mp_link' . $nid, 15, 3600);
  $monto = monto_mensual($nid);
  if ($monto <= 0) sin_precio();
  $n = negocio_mp($nid);
  [$cod, $r] = mp('POST', '/checkout/preferences', [
    'items' => [['id' => 'abono', 'title' => 'CajaRemota · 1 mes · ' . mb_substr($n['nombre'], 0, 60), 'quantity' => 1, 'currency_id' => 'ARS', 'unit_price' => $monto]],
    'payer' => ['email' => $s['email']],
    'external_reference' => 'cr:' . $nid . ':mes:' . bin2hex(random_bytes(4)),
    'back_urls' => ['success' => MP_SITIO . '/app.html?pago=ok', 'pending' => MP_SITIO . '/app.html?pago=pendiente', 'failure' => MP_SITIO . '/app.html?pago=error'],
    'auto_return' => 'approved',
    'notification_url' => MP_SITIO . '/api/mp_aviso.php',
    'statement_descriptor' => 'CAJAREMOTA',
    'metadata' => ['negocio_id' => $nid],
  ]);
  if ($cod < 200 || $cod >= 300 || empty($r['init_point'])) error_('Mercado Pago no respondió. Probá de nuevo en un rato.', 502);
  responder(true, ['url' => $r['init_point'], 'monto' => $monto]);

case 'adherir':
  solo_dueno($s);
  if (!mp_listo()) sin_mp();
  limitar('mp_adherir' . $nid, 10, 3600);
  $monto = monto_mensual($nid);
  if ($monto <= 0) sin_precio();
  $email = mb_strtolower(trim(campo('email', 160)));
  if (!filter_var($email, FILTER_VALIDATE_EMAIL)) error_('Poné el correo con el que entrás a Mercado Pago.');
  $n = negocio_mp($nid);
  $rec = ['frequency' => 1, 'frequency_type' => 'months', 'transaction_amount' => $monto, 'currency_id' => 'ARS'];
  // Si todavía le quedan días (prueba o mes pago), el primer cobro es el día que vence: no paga dos veces
  $vence = $n['prueba_hasta'] ? strtotime($n['prueba_hasta']) : 0;
  if ($vence > time() + 3600) $rec['start_date'] = date('Y-m-d\TH:i:s.000P', $vence);
  [$cod, $r] = mp('POST', '/preapproval', [
    'reason' => 'CajaRemota · abono mensual · ' . mb_substr($n['nombre'], 0, 60),
    'external_reference' => 'cr:' . $nid . ':auto',
    'payer_email' => $email,
    'back_url' => MP_SITIO . '/app.html?pago=auto',
    'auto_recurring' => $rec,
    'status' => 'pending',
  ]);
  if ($cod < 200 || $cod >= 300 || empty($r['init_point'])) {
    $m = (string)($r['message'] ?? '');
    error_(stripos($m, 'payer') !== false || stripos($m, 'email') !== false
      ? 'Mercado Pago no aceptó ese correo. Tiene que ser el correo de tu cuenta de Mercado Pago.'
      : 'Mercado Pago no respondió. Probá de nuevo en un rato.', 502);
  }
  q('UPDATE negocios SET mp_sub = ? WHERE id = ?', [(string)$r['id'], $nid]);
  responder(true, ['url' => $r['init_point'], 'monto' => $monto, 'desde' => isset($rec['start_date']) ? $vence * 1000 : null]);

case 'cancelar_auto':
  solo_dueno($s);
  $n = negocio_mp($nid);
  if ($n['mp_sub'] !== '' && mp_listo()) {
    [$cod] = mp('PUT', '/preapproval/' . rawurlencode($n['mp_sub']), ['status' => 'cancelled']);
    if ($cod !== 200 && $cod !== 404) error_('Mercado Pago no respondió. Probá de nuevo en un rato.', 502);
  }
  q('UPDATE negocios SET pago_auto = 0 WHERE id = ?', [$nid]);
  q('INSERT INTO admin_log (texto) VALUES (?)', ["{$n['nombre']} canceló el débito automático desde la caja."]);
  responder(true);

case 'verificar':
  if (!mp_listo()) responder(true, ['acreditado' => false]);
  limitar('mp_verificar' . $nid, 30, 3600);
  $pid = preg_replace('/\D/', '', (string)($e['payment_id'] ?? ''));
  $aid = preg_replace('/[^A-Za-z0-9_-]/', '', (string)($e['preapproval_id'] ?? ''));
  $r = ['acreditado' => false];
  if ($pid !== '') {
    $p = procesar_pago($pid, $nid);
    $r['estado_pago'] = $p['status'] ?? '';
    $r['acreditado'] = ($p['status'] ?? '') === 'approved';
  }
  if ($aid !== '') {
    $a = procesar_adhesion($aid, $nid);
    $r['adhesion'] = $a['status'] ?? '';
  }
  $n = negocio_mp($nid);
  responder(true, $r + ['vence' => $n['prueba_hasta'] ? strtotime($n['prueba_hasta']) * 1000 : null, 'estado' => $n['estado'], 'auto' => (bool)$n['pago_auto']]);
}
error_('Acción desconocida.');
