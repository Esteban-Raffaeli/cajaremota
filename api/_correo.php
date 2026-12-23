<?php
/*
 * CajaRemota · envío de correos por SMTP (sin librerías externas)
 * Usa la casilla soporte@cajaremota.com de Hostinger. Es más confiable que mail(): Gmail lo acepta mejor.
 * Datos en config-cajaremota.php: smtp_host, smtp_puerto, smtp_usuario, smtp_clave, remitente_nombre.
 */
declare(strict_types=1);

function enviar_correo(string $para, string $asunto, string $html, string $texto = '', string $responderA = '', array $adjunto = []): bool {
  global $CFG;
  $host = $CFG['smtp_host'] ?? 'smtp.hostinger.com';
  $puerto = (int)($CFG['smtp_puerto'] ?? 465);
  $user = $CFG['smtp_usuario'] ?? '';
  $pass = $CFG['smtp_clave'] ?? '';
  $nombre = $CFG['remitente_nombre'] ?? 'CajaRemota';
  if ($user === '' || $pass === '' || str_contains($pass, 'PONÉ')) { error_log('CajaRemota SMTP: falta configurar'); return false; }

  $enc = fn(string $s) => '=?UTF-8?B?' . base64_encode($s) . '?=';
  $limpio = fn(string $s) => str_replace(["\r", "\n"], '', $s);
  $para = $limpio($para); $responderA = $limpio($responderA);
  if ($texto === '') $texto = trim(html_entity_decode(strip_tags(preg_replace('/<br\s*\/?>|<\/p>/i', "\n", $html)), ENT_QUOTES, 'UTF-8'));

  $b1 = 'alt_' . bin2hex(random_bytes(8));
  $cuerpo = "--$b1\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($texto)) .
            "--$b1\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html)) . "--$b1--\r\n";
  $tipo = "multipart/alternative; boundary=\"$b1\"";
  if ($adjunto) {
    $b2 = 'mix_' . bin2hex(random_bytes(8));
    $cuerpo = "--$b2\r\nContent-Type: $tipo\r\n\r\n$cuerpo\r\n--$b2\r\nContent-Type: {$adjunto['tipo']}; name=\"{$adjunto['nombre']}\"\r\n" .
              "Content-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=\"{$adjunto['nombre']}\"\r\n\r\n" .
              chunk_split(base64_encode($adjunto['datos'])) . "--$b2--\r\n";
    $tipo = "multipart/mixed; boundary=\"$b2\"";
  }
  $cab = [
    'Date: ' . date('r'),
    'From: ' . $enc($nombre) . " <$user>",
    "To: <$para>",
    'Subject: ' . $enc($limpio($asunto)),
    'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . (explode('@', $user)[1] ?? 'cajaremota.com') . '>',
    'MIME-Version: 1.0',
    "Content-Type: $tipo",
  ];
  if ($responderA !== '' && filter_var($responderA, FILTER_VALIDATE_EMAIL)) $cab[] = "Reply-To: <$responderA>";
  $mensaje = implode("\r\n", $cab) . "\r\n\r\n" . $cuerpo;
  $mensaje = preg_replace('/^\./m', '..', $mensaje); // regla SMTP: las líneas que empiezan con punto se duplican

  $s = @stream_socket_client(($puerto === 465 ? 'ssl://' : 'tcp://') . "$host:$puerto", $en, $es, 15);
  if (!$s) { error_log("CajaRemota SMTP: no conecta ($es)"); return false; }
  stream_set_timeout($s, 20);
  $leer = function () use ($s): string { $r = ''; while (($l = fgets($s, 600)) !== false) { $r .= $l; if (isset($l[3]) && $l[3] === ' ') break; } return $r; };
  // $paso es solo un nombre para el registro de errores: nunca se registra lo que se manda (ahí va la contraseña)
  $cmd = function (string $c, string $espera, string $paso) use ($s, $leer): bool {
    if ($c !== '') fwrite($s, $c . "\r\n");
    $r = $leer();
    if (!str_starts_with($r, $espera)) { error_log('CajaRemota SMTP: ' . $paso . ' -> ' . trim(substr($r, 0, 200))); return false; }
    return true;
  };
  $ok = $cmd('', '220', 'saludo') && $cmd('EHLO cajaremota.com', '250', 'EHLO')
     && $cmd('AUTH LOGIN', '334', 'AUTH') && $cmd(base64_encode($user), '334', 'usuario') && $cmd(base64_encode($pass), '235', 'contraseña')
     && $cmd("MAIL FROM:<$user>", '250', 'MAIL FROM') && $cmd("RCPT TO:<$para>", '25', 'RCPT TO')
     && $cmd('DATA', '354', 'DATA') && $cmd($mensaje . "\r\n.", '250', 'mensaje');
  @fwrite($s, "QUIT\r\n"); fclose($s);
  return $ok;
}

/** Plantilla linda para los correos a clientes. */
function plantilla_correo(string $titulo, string $contenidoHtml): string {
  return '<div style="background:#fff8ee;padding:28px 12px;font-family:Segoe UI,Roboto,Arial,sans-serif;color:#2a1a12">
  <div style="max-width:520px;margin:0 auto;background:#fffdf9;border:1px solid #eedfca;border-radius:18px;padding:30px">
    <div style="font-weight:800;font-size:18px;margin-bottom:18px"><span style="display:inline-block;background:#e63b2e;color:#fff;border-radius:8px;padding:2px 8px;margin-right:6px">▌▌▌</span>CajaRemota</div>
    <h1 style="font-size:22px;margin:0 0 12px">' . htmlspecialchars($titulo, ENT_QUOTES, 'UTF-8') . '</h1>' . $contenidoHtml . '
    <p style="color:#7a6656;font-size:12.5px;margin-top:26px">Si no fuiste vos, ignorá este correo. · cajaremota.com</p>
  </div></div>';
}
