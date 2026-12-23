<?php
/*
 * CajaRemota · avisos de Mercado Pago (Webhooks)
 * Mercado Pago llama a esta dirección cada vez que se aprueba un pago, se cobra el débito automático
 * o alguien activa/cancela la adhesión. Configurala en tu aplicación de Mercado Pago → Webhooks:
 *   https://cajaremota.com/api/mp_aviso.php
 * El aviso solo dice "mirá el pago 123": el pago se consulta siempre a Mercado Pago con tu token.
 */
declare(strict_types=1);
require __DIR__ . '/_base.php';
require __DIR__ . '/_mp.php';

if (!mp_listo()) responder(true);
$cuerpo = json_decode((string)file_get_contents('php://input'), true) ?: [];
$tipo = (string)($_GET['type'] ?? $_GET['topic'] ?? $cuerpo['type'] ?? $cuerpo['topic'] ?? '');
$id = (string)($_GET['data_id'] ?? $cuerpo['data']['id'] ?? $_GET['id'] ?? '');
if ($id === '' && isset($cuerpo['resource'])) $id = basename((string)$cuerpo['resource']);

// Firma: comprueba que el aviso viene de Mercado Pago (si cargaste la clave secreta)
global $CFG;
if (!empty($CFG['mp_secreto'])) {
  $firma = []; foreach (explode(',', $_SERVER['HTTP_X_SIGNATURE'] ?? '') as $parte) { [$k, $v] = array_pad(explode('=', trim($parte), 2), 2, ''); $firma[$k] = $v; }
  $did = (string)($_GET['data_id'] ?? $cuerpo['data']['id'] ?? '');
  $manifiesto = ($did !== '' ? 'id:' . (ctype_alnum($did) ? strtolower($did) : $did) . ';' : '')
    . (($_SERVER['HTTP_X_REQUEST_ID'] ?? '') !== '' ? 'request-id:' . $_SERVER['HTTP_X_REQUEST_ID'] . ';' : '')
    . 'ts:' . ($firma['ts'] ?? '') . ';';
  if (empty($firma['v1']) || !hash_equals(hash_hmac('sha256', $manifiesto, (string)$CFG['mp_secreto']), $firma['v1'])) {
    error_log('CajaRemota MP: aviso con firma inválida (' . $tipo . ' ' . $id . ')');
    responder(false, ['error' => 'firma'], 401);
  }
}

if ($id !== '') {
  try {
    switch ($tipo) {
      case 'payment': procesar_pago($id); break;
      case 'subscription_preapproval': case 'preapproval': procesar_adhesion($id); break;
      case 'subscription_authorized_payment': case 'authorized_payment': procesar_cobro_auto($id); break;
    }
  } catch (Throwable $t) {
    error_log('CajaRemota MP: ' . $t->getMessage());
    responder(false, ['error' => 'reintentar'], 500); // Mercado Pago vuelve a avisar más tarde
  }
}
responder(true);
