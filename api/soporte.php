<?php
/*
 * CajaRemota · Soporte
 * Recibe los mensajes del formulario de Soporte (app y web) y los manda por correo a tu Gmail.
 *
 * CÓMO CONFIGURARLO EN HOSTINGER
 * 1. En hPanel → Correos, creá una casilla de tu dominio, por ejemplo soporte@cajaremota.com.
 *    Los correos tienen que SALIR desde una casilla de tu dominio; si salen "desde" un Gmail,
 *    Gmail los marca como spam o los rechaza.
 * 2. Completá las dos líneas de abajo: DESTINO (tu Gmail) y REMITENTE (la casilla del paso 1).
 * 3. Subí esta carpeta "api" junto con index.html y app.html.
 * 4. Probá mandando un mensaje desde la web. Si no llega, mirá la carpeta Spam de Gmail
 *    y marcalo como "No es spam" la primera vez.
 */

const DESTINO   = 'nartraxgg@gmail.com';        // ← a dónde llegan los mensajes (tu Gmail)
const REMITENTE = 'no-reply@cajaremota.com';     // ← casilla de tu dominio creada en Hostinger
const NOMBRE    = 'CajaRemota · Soporte';
const MAX_IMG   = 3 * 1024 * 1024;              // 3 MB por captura
const LIMITE    = 5;                            // mensajes por persona…
const VENTANA   = 600;                          // …cada 10 minutos

header('Content-Type: application/json; charset=utf-8');

function responder($ok, $extra = []) { echo json_encode(['ok' => $ok] + $extra, JSON_UNESCAPED_UNICODE); exit; }
function limpiar($s, $max) { $s = trim((string)$s); $s = str_replace("\0", '', $s); return mb_substr($s, 0, $max); }
function linea($s) { return preg_replace('/[\r\n]+/', ' ', $s); } // evita que alguien meta cabeceras en el correo

if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); responder(false, ['error' => 'Método no permitido.']); }

// Trampa para robots: un campo oculto que una persona nunca completa
if (!empty($_POST['web'])) responder(true, ['id' => 'S' . date('ymd')]);

// Límite simple por IP para que no te llenen el correo
$ip = $_SERVER['REMOTE_ADDR'] ?? '0';
$archivo = sys_get_temp_dir() . '/sv_soporte_' . md5($ip);
$marcas = is_file($archivo) ? array_filter(explode(',', (string)file_get_contents($archivo)), fn($t) => (int)$t > time() - VENTANA) : [];
if (count($marcas) >= LIMITE) { http_response_code(429); responder(false, ['error' => 'Mandaste varios mensajes seguidos. Probá de nuevo en unos minutos.']); }

$origen   = ($_POST['origen'] ?? '') === 'app' ? 'app' : 'web';
$tipos    = ['error' => '🐞 Algo no anda', 'consulta' => '❓ Consulta', 'idea' => '💡 Sugerencia', 'pago' => '💳 Pago o plan', 'baja' => '🚪 Baja / arrepentimiento'];
$tipo     = $tipos[$_POST['tipo'] ?? ''] ?? '✉️ Mensaje';
$asunto   = linea(limpiar($_POST['asunto'] ?? '', 90));
$mensaje  = limpiar($_POST['mensaje'] ?? '', 4000);
$correo   = linea(limpiar($_POST['correo'] ?? '', 120));
$nombre   = linea(limpiar($_POST['nombre'] ?? '', 80));
$telefono = linea(limpiar($_POST['telefono'] ?? '', 40));
$datos    = limpiar($_POST['datos'] ?? '', 3000);

if (!filter_var($correo, FILTER_VALIDATE_EMAIL)) responder(false, ['error' => 'Revisá tu correo: lo necesitamos para responderte.']);
if (mb_strlen($mensaje) < 10) responder(false, ['error' => 'Contanos un poco más en el mensaje.']);
if ($asunto === '') $asunto = 'Mensaje desde la ' . $origen;

// Captura opcional
$adjunto = null;
if (!empty($_FILES['captura']) && $_FILES['captura']['error'] === UPLOAD_ERR_OK) {
  if ($_FILES['captura']['size'] > MAX_IMG) responder(false, ['error' => 'La captura pesa más de 3 MB.']);
  $mime = (new finfo(FILEINFO_MIME_TYPE))->file($_FILES['captura']['tmp_name']);
  $ext = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp'][$mime] ?? null;
  if (!$ext) responder(false, ['error' => 'La captura tiene que ser PNG, JPG o WEBP.']);
  $adjunto = ['nombre' => 'captura.' . $ext, 'mime' => $mime, 'datos' => file_get_contents($_FILES['captura']['tmp_name'])];
}

$id = 'S' . date('ymd') . '-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 4));
$esc = fn($s) => nl2br(htmlspecialchars($s, ENT_QUOTES, 'UTF-8'));

$html = '<div style="font-family:Segoe UI,Arial,sans-serif;color:#2a1a12;max-width:640px">'
  . '<p style="background:#e63b2e;color:#fff;display:inline-block;padding:4px 12px;border-radius:99px;font-weight:700;margin:0 0 12px">' . $esc($tipo) . '</p>'
  . '<h2 style="margin:0 0 4px">' . $esc($asunto) . '</h2>'
  . '<p style="color:#7a6656;margin:0 0 18px">Consulta ' . $id . ' · desde la ' . $origen . ' · ' . date('d/m/Y H:i') . '</p>'
  . '<div style="background:#fff8ee;border:1px solid #eedfca;border-radius:12px;padding:16px;font-size:15px;line-height:1.5">' . $esc($mensaje) . '</div>'
  . '<p style="margin:18px 0 4px"><b>Responder a:</b> ' . $esc($correo) . ($nombre ? ' (' . $esc($nombre) . ')' : '') . ($telefono ? ' · Tel: ' . $esc($telefono) : '') . '</p>'
  . ($datos ? '<p style="margin:18px 0 6px;color:#7a6656"><b>Datos del local</b></p><pre style="background:#f7ead6;border-radius:10px;padding:12px;font-size:13px;white-space:pre-wrap">' . htmlspecialchars($datos, ENT_QUOTES, 'UTF-8') . '</pre>' : '')
  . ($adjunto ? '<p style="color:#7a6656">📎 Captura adjunta.</p>' : '')
  . '<p style="color:#7a6656;font-size:13px">Respondé este correo y le llega directo a la persona que escribió.</p></div>';

$texto = "$tipo · $asunto\nConsulta $id · desde la $origen\n\n$mensaje\n\nResponder a: $correo" . ($telefono ? " · Tel: $telefono" : '') . ($datos ? "\n\n$datos" : '');

// Correo con versión de texto, HTML y la captura adjunta
$b1 = 'sv1_' . bin2hex(random_bytes(8));
$b2 = 'sv2_' . bin2hex(random_bytes(8));
$cuerpo = "--$b1\r\nContent-Type: multipart/alternative; boundary=\"$b2\"\r\n\r\n"
  . "--$b2\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($texto)) . "\r\n"
  . "--$b2\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html)) . "\r\n"
  . "--$b2--\r\n";
if ($adjunto) {
  $cuerpo .= "--$b1\r\nContent-Type: {$adjunto['mime']}; name=\"{$adjunto['nombre']}\"\r\nContent-Transfer-Encoding: base64\r\n"
    . "Content-Disposition: attachment; filename=\"{$adjunto['nombre']}\"\r\n\r\n" . chunk_split(base64_encode($adjunto['datos'])) . "\r\n";
}
$cuerpo .= "--$b1--";

$cabeceras = implode("\r\n", [
  'MIME-Version: 1.0',
  'From: =?UTF-8?B?' . base64_encode(NOMBRE) . '?= <' . REMITENTE . '>',
  'Reply-To: ' . $correo,
  "Content-Type: multipart/mixed; boundary=\"$b1\"",
]);
$titulo = '=?UTF-8?B?' . base64_encode("[$id] $tipo · $asunto") . '?=';

// Primero por SMTP con la casilla de soporte (más confiable); si no está configurado, con mail() del servidor.
$enviado = false;
$cfgf = __DIR__ . '/../../config-cajaremota.php';
if (is_file($cfgf)) {
  $CFG = require $cfgf;
  require_once __DIR__ . '/_correo.php';
  $enviado = enviar_correo(DESTINO, "[$id] $tipo · $asunto", $html, $texto, $correo,
    $adjunto ? ['tipo' => $adjunto['mime'], 'nombre' => $adjunto['nombre'], 'datos' => $adjunto['datos']] : []);
}
if (!$enviado) $enviado = mail(DESTINO, $titulo, $cuerpo, $cabeceras, '-f' . REMITENTE);
if (!$enviado) { http_response_code(500); responder(false, ['error' => 'No pudimos enviar el mensaje. Probá de nuevo en un rato.']); }

// Guarda la consulta para verla en /admin → Soporte
if (isset($CFG) && is_array($CFG)) {
  try {
    $pdo = new PDO('mysql:host=' . ($CFG['db_host'] ?? 'localhost') . ';dbname=' . $CFG['db_nombre'] . ';charset=utf8mb4', $CFG['db_usuario'], $CFG['db_clave'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $st = $pdo->prepare('SELECT negocio_id FROM usuarios WHERE email = ? LIMIT 1'); $st->execute([mb_strtolower($correo)]);
    $nid = $st->fetchColumn() ?: null;
    $pdo->prepare('INSERT INTO tickets (id, negocio_id, tipo, asunto, mensaje, correo, nombre, telefono, datos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        ->execute([$id, $nid, $tipo, $asunto, $mensaje, $correo, $nombre, $telefono, $datos]);
  } catch (Throwable $t) { error_log('CajaRemota soporte DB: ' . $t->getMessage()); }
}

$marcas[] = time();
@file_put_contents($archivo, implode(',', $marcas));
responder(true, ['id' => $id]);
