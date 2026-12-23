<?php
/*
 * CajaRemota · recordatorios de vencimiento por correo y copias de seguridad diarias
 * Lo corre Hostinger una vez por día (Avanzado → Cron jobs), por ejemplo a las 10:00:
 *   /usr/bin/php /home/USUARIO/domains/cajaremota.com/public_html/api/recordatorios.php
 * Desde el navegador no hace nada: solo se puede correr desde el servidor.
 *
 * Manda como mucho dos correos por vencimiento: 3 días antes y el día que vence (o si ya venció).
 * A los que tienen débito automático no les manda nada: se les cobra solo.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/_base.php';
require __DIR__ . '/_mp.php';
require __DIR__ . '/_copias.php';

// Primero las copias de seguridad del día (si algo falla, los recordatorios salen igual)
try { [$hechas, $viejas, $fallas] = copias_diarias(); echo "Copias de seguridad: $hechas · viejas borradas: $viejas" . ($fallas ? " · CON ERROR: $fallas" : '') . "\n"; }
catch (Throwable $e) { echo 'Copias de seguridad: error ' . $e->getMessage() . "\n"; }

$enviados = 0;
$lista = q("SELECT id, nombre, estado, prueba_hasta, aviso_venc FROM negocios
            WHERE estado IN ('prueba', 'activa', 'morosa') AND pago_auto = 0 AND prueba_hasta IS NOT NULL
              AND prueba_hasta < DATE_ADD(NOW(), INTERVAL 4 DAY) AND prueba_hasta > DATE_SUB(NOW(), INTERVAL 10 DAY)")->fetchAll();
foreach ($lista as $n) {
  $vence = strtotime($n['prueba_hasta']);
  $dias = (int)ceil(($vence - time()) / 86400);
  $etapa = $dias > 1 ? 'd3' : 'd0';
  $marca = date('Y-m-d', $vence) . '|' . $etapa;
  if ($n['aviso_venc'] === $marca) continue;
  // Si ya mandamos el último aviso de este vencimiento, no volvemos al primero
  if ($etapa === 'd3' && $n['aviso_venc'] === date('Y-m-d', $vence) . '|d0') continue;
  $d = dueno_de((int)$n['id']);
  if (!$d) continue;
  $monto = monto_mensual((int)$n['id']);
  $prueba = $n['estado'] === 'prueba';
  $fecha = date('d/m/Y', $vence);
  if ($etapa === 'd3') {
    $asunto = $prueba ? 'Tu prueba gratis termina el ' . $fecha : 'Tu abono vence el ' . $fecha;
    $txt = ($prueba ? 'Tu mes de prueba de CajaRemota termina el ' : 'Tu abono de CajaRemota vence el ') . "<b>$fecha</b>.";
  } else {
    $asunto = $vence > time() ? 'Tu abono vence hoy' : 'Tu abono está vencido';
    $txt = $vence > time() ? 'Tu abono de CajaRemota vence <b>hoy</b>.' : "Tu abono de CajaRemota venció el <b>$fecha</b>. Pagalo para que la caja no se bloquee: tus datos están guardados.";
  }
  $html = '<p>Hola ' . htmlspecialchars($d['nombre'] ?: '') . ',</p><p>' . $txt . '</p>'
    . ($monto > 0 ? '<p>El abono de <b>' . htmlspecialchars($n['nombre']) . '</b> es de <b>' . plata($monto) . '</b> por mes.</p>' : '')
    . '<p>Para pagar, abrí la caja y entrá a <b>Ajustes → Plan y pago</b>. Podés pagar con dinero en cuenta, débito, crédito o efectivo, o activar el débito automático para no tener que acordarte.</p>'
    . '<p><a href="' . MP_SITIO . '/app.html" style="display:inline-block;background:#e63b2e;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:700">Abrir mi caja</a></p>';
  if (enviar_correo($d['email'], $asunto . ' · CajaRemota', plantilla_correo($asunto, $html), strip_tags(str_replace('</p>', "\n", $html)))) {
    q('UPDATE negocios SET aviso_venc = ? WHERE id = ?', [$marca, $n['id']]);
    $enviados++;
  }
}
echo "Recordatorios enviados: $enviados\n";
