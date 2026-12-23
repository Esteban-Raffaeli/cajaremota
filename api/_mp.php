<?php
/*
 * CajaRemota · Mercado Pago (lo usan pagar.php, mp_aviso.php y recordatorios.php)
 *
 * Necesita en config-cajaremota.php:
 *   'mp_token'   => 'APP_USR-...'   Access Token de tu aplicación de Mercado Pago (Credenciales de producción)
 *   'mp_secreto' => '...'           Clave secreta de las notificaciones (Webhooks). Opcional pero recomendada.
 *
 * Seguridad: nunca se acredita un pago por lo que diga el aviso o el navegador.
 * Siempre se le pregunta a Mercado Pago con tu token y se acredita solo si él dice "approved".
 */
declare(strict_types=1);

const MP_SITIO = 'https://cajaremota.com';

function mp_listo(): bool { global $CFG; return !empty($CFG['mp_token']) && !str_contains((string)$CFG['mp_token'], 'PONÉ'); }

/** Llama a la API de Mercado Pago. Devuelve [código HTTP, respuesta decodificada]. */
function mp(string $metodo, string $ruta, ?array $cuerpo = null): array {
  global $CFG;
  $url = rtrim($CFG['mp_api'] ?? 'https://api.mercadopago.com', '/') . $ruta;
  $h = ['Authorization: Bearer ' . $CFG['mp_token'], 'Content-Type: application/json', 'Accept: application/json'];
  if ($metodo === 'POST') $h[] = 'X-Idempotency-Key: ' . bin2hex(random_bytes(16));
  $datos = $cuerpo === null ? null : json_encode($cuerpo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  if (function_exists('curl_init')) {
    $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_HTTPHEADER => $h, CURLOPT_RETURNTRANSFER => true,
      CURLOPT_TIMEOUT => 20, CURLOPT_CONNECTTIMEOUT => 8] + ($datos !== null ? [CURLOPT_POSTFIELDS => $datos] : []));
    $r = curl_exec($c); $cod = (int)curl_getinfo($c, CURLINFO_HTTP_CODE); curl_close($c);
  } else {
    $ctx = stream_context_create(['http' => ['method' => $metodo, 'header' => implode("\r\n", $h), 'content' => $datos ?? '', 'timeout' => 20, 'ignore_errors' => true]]);
    $r = @file_get_contents($url, false, $ctx); $cod = 0;
    foreach ($http_response_header ?? [] as $l) if (preg_match('#^HTTP/\S+\s+(\d+)#', $l, $m)) $cod = (int)$m[1];
  }
  if ($r === false || $cod === 0) { error_log('CajaRemota MP: sin respuesta de ' . $ruta); return [0, []]; }
  $j = json_decode((string)$r, true);
  if ($cod >= 400) error_log('CajaRemota MP: ' . $metodo . ' ' . $ruta . ' -> ' . $cod . ' ' . mb_substr((string)$r, 0, 300));
  return [$cod, is_array($j) ? $j : []];
}

/** Lo que paga un local por mes: abono + cada sucursal extra. */
function monto_mensual(int $nid): float {
  $n = fila('SELECT sucursales FROM negocios WHERE id = ?', [$nid]);
  $sucs = max(1, (int)($n['sucursales'] ?? 1));
  return round((float)ajuste('precio', '0') + max(0, $sucs - 1) * (float)ajuste('suc', '0'), 2);
}

function dueno_de(int $nid): ?array {
  return fila('SELECT nombre, email FROM usuarios WHERE negocio_id = ? AND verificado = 1 ORDER BY id LIMIT 1', [$nid]) ?: null;
}

function plata(float $n): string { return '$' . number_format($n, $n == floor($n) ? 0 : 2, ',', '.'); }

/**
 * Registra un pago aprobado y suma 30 días. Si ese pago de Mercado Pago ya estaba registrado no hace nada
 * (Mercado Pago puede avisar el mismo pago varias veces). Devuelve true si lo acreditó ahora.
 */
function acreditar(int $nid, float $monto, string $medio, string $mpId): bool {
  db()->beginTransaction();
  $n = fila('SELECT id, nombre, estado, prueba_hasta FROM negocios WHERE id = ? FOR UPDATE', [$nid]);
  if (!$n) { db()->rollBack(); return false; }
  if ($mpId !== '' && fila('SELECT id FROM pagos WHERE mp_id = ? LIMIT 1', [$mpId])) { db()->rollBack(); return false; }
  q('INSERT INTO pagos (negocio_id, local, monto, medio, estado, mp_id) VALUES (?, ?, ?, ?, ?, ?)', [$nid, $n['nombre'], $monto, $medio, 'aprobado', $mpId]);
  $base = max(time(), $n['prueba_hasta'] ? strtotime($n['prueba_hasta']) : 0);
  $vence = date('Y-m-d H:i:s', $base + 30 * 86400);
  // Una cuenta pausada a mano desde /admin sigue pausada: eso lo decidís vos
  $estado = in_array($n['estado'], ['pausada', 'eliminada'], true) ? $n['estado'] : 'activa';
  q("UPDATE negocios SET estado = ?, motivo = IF(? = 'activa', '', motivo), prueba_hasta = ?, aviso_venc = '' WHERE id = ?", [$estado, $estado, $vence, $nid]);
  q('INSERT INTO admin_log (texto) VALUES (?)', [mb_substr("Mercado Pago: {$n['nombre']} pagó " . plata($monto) . " ($medio). Vence el " . date('d/m/Y', strtotime($vence)) . '.', 0, 400)]);
  db()->commit();
  if ($d = dueno_de($nid)) {
    @enviar_correo($d['email'], 'Recibimos tu pago · CajaRemota', plantilla_correo('¡Gracias por tu pago!',
      '<p>Hola ' . htmlspecialchars($d['nombre'] ?: '') . ', recibimos tu pago de <b>' . plata($monto) . '</b> para <b>' . htmlspecialchars($n['nombre']) . '</b>.</p>'
      . '<p>Tu caja queda habilitada hasta el <b>' . date('d/m/Y', strtotime($vence)) . '</b>.</p>'
      . '<p style="color:#7a6656;font-size:13px">Comprobante de Mercado Pago: ' . htmlspecialchars($mpId) . '</p>'),
      "Recibimos tu pago de " . plata($monto) . ". Tu caja queda habilitada hasta el " . date('d/m/Y', strtotime($vence)) . '.');
  }
  return true;
}

/** "cr:12:mes:..." → 12 */
function nid_de_ref(?string $ref): int { return preg_match('/^cr:(\d+):/', (string)$ref, $m) ? (int)$m[1] : 0; }

function medio_de(array $p, string $extra = ''): string {
  $t = ['account_money' => 'dinero en cuenta', 'debit_card' => 'débito', 'credit_card' => 'crédito', 'ticket' => 'efectivo',
        'bank_transfer' => 'transferencia', 'atm' => 'cajero', 'prepaid_card' => 'prepaga', 'digital_currency' => 'Mercado Crédito'][$p['payment_type_id'] ?? ''] ?? '';
  return trim('Mercado Pago' . ($extra ? " · $extra" : '') . ($t ? " · $t" : ''));
}

/** Consulta un pago en Mercado Pago y lo acredita si está aprobado. Devuelve el pago (o [] si no existe). */
function procesar_pago(string $id, int $soloNid = 0, int $pista = 0): array {
  if (!preg_match('/^\d{1,20}$/', $id)) return [];
  [$cod, $p] = mp('GET', '/v1/payments/' . $id);
  if ($cod !== 200 || !$p) return [];
  $nid = nid_de_ref($p['external_reference'] ?? '');
  $auto = str_ends_with((string)($p['external_reference'] ?? ''), ':auto');
  $sub = (string)($p['metadata']['preapproval_id'] ?? $p['preapproval_id'] ?? '');
  if (!$nid && $pista) { $nid = $pista; $auto = true; }
  if (!$nid && $sub !== '') { $n = fila('SELECT id FROM negocios WHERE mp_sub = ?', [$sub]); $nid = $n ? (int)$n['id'] : 0; $auto = true; }
  if (!$nid || ($soloNid && $nid !== $soloNid)) return [];
  $p['_nid'] = $nid;
  $st = $p['status'] ?? '';
  if ($st === 'approved') $p['_nuevo'] = acreditar($nid, (float)($p['transaction_amount'] ?? 0), medio_de($p, $auto ? 'débito automático' : ''), (string)$p['id']);
  elseif (in_array($st, ['refunded', 'charged_back'], true)) {
    q("UPDATE pagos SET estado = 'devuelto' WHERE mp_id = ?", [(string)$p['id']]);
    q('INSERT INTO admin_log (texto) VALUES (?)', ['Mercado Pago: se devolvió el pago ' . $p['id'] . ' (local #' . $nid . '). Revisá el vencimiento de ese cliente.']);
  }
  return $p;
}

/** Débito automático: consulta la adhesión y actualiza si está activa o no. */
function procesar_adhesion(string $id, int $soloNid = 0): array {
  if (!preg_match('/^[A-Za-z0-9_-]{6,64}$/', $id)) return [];
  [$cod, $a] = mp('GET', '/preapproval/' . $id);
  if ($cod !== 200 || !$a) return [];
  $nid = nid_de_ref($a['external_reference'] ?? '');
  if (!$nid || ($soloNid && $nid !== $soloNid)) return [];
  $st = $a['status'] ?? '';
  if ($st === 'authorized') {
    $antes = fila('SELECT pago_auto, mp_sub, nombre FROM negocios WHERE id = ?', [$nid]);
    q('UPDATE negocios SET pago_auto = 1, mp_sub = ? WHERE id = ?', [$id, $nid]);
    if ($antes && (!$antes['pago_auto'] || $antes['mp_sub'] !== $id)) q('INSERT INTO admin_log (texto) VALUES (?)', ["Mercado Pago: {$antes['nombre']} activó el débito automático."]);
  } elseif (in_array($st, ['cancelled', 'paused'], true)) {
    $antes = fila('SELECT pago_auto, nombre FROM negocios WHERE id = ? AND mp_sub = ?', [$nid, $id]);
    if ($antes) {
      q('UPDATE negocios SET pago_auto = 0 WHERE id = ?', [$nid]);
      if ($antes['pago_auto']) q('INSERT INTO admin_log (texto) VALUES (?)', ["Mercado Pago: {$antes['nombre']} " . ($st === 'paused' ? 'pausó' : 'canceló') . ' el débito automático.']);
    }
  }
  $a['_nid'] = $nid;
  return $a;
}

/** Cada cobro mensual del débito automático. */
function procesar_cobro_auto(string $id): void {
  if (!preg_match('/^\d{1,20}$/', $id)) return;
  [$cod, $c] = mp('GET', '/authorized_payments/' . $id);
  if ($cod !== 200 || !$c) return;
  $pid = (string)($c['payment']['id'] ?? '');
  if ($pid === '') return;
  $n = fila('SELECT id FROM negocios WHERE mp_sub = ?', [(string)($c['preapproval_id'] ?? '')]);
  procesar_pago($pid, 0, $n ? (int)$n['id'] : 0);
}
