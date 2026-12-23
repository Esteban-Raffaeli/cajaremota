<?php
/*
 * CajaRemota · datos del local (productos, ventas, cierres, fiado, sucursales y ajustes)
 *   GET  /api/datos.php[?desde_version=N] → devuelve datos o {sin_cambios: true}
 *   POST /api/datos.php {contenido, version} → guarda y concilia conflictos
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

use CajaRemota\App;
use CajaRemota\Http\Response;

$app = new App();
$request = $app->request();
$method = $request->method();

if ($method === 'GET') {
    $session = $app->auth()->requireSession(false);
    $rawSince = $request->query('desde_version', '');
    $sinceVersion = ctype_digit($rawSince) && (int)$rawSince > 0 ? (int)$rawSince : null;
    Response::ok($app->storeSync()->getStoreData($session, $sinceVersion));
}

if ($method !== 'POST') {
    Response::fail('Método no permitido.', 405);
}

$session = $app->auth()->requireSession(true);
$body = $request->jsonOrPost();
$incoming = $body['contenido'] ?? null;
if (!is_array($incoming)) {
    Response::fail('Datos inválidos.');
}
Response::ok($app->storeSync()->saveStoreData($session, $incoming, (int)($body['version'] ?? 0)));
