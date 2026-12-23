<?php
/*
 * CajaRemota · copias de seguridad del local
 *   GET  /api/copias.php
 *   POST /api/copias.php {accion: 'ver'|'crear', ...}
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

use CajaRemota\App;
use CajaRemota\Application\BackupService;
use CajaRemota\Http\Response;

$app = new App();
$session = $app->auth()->requireSession(false);
$app->auth()->requireOwner($session);

$request = $app->request();
$nid = (int)$session['nid'];

if ($request->method() === 'GET') {
    Response::ok([
        'dias' => BackupService::RETENTION_DAYS,
        'copias' => $app->backups()->listSnapshots($nid),
    ]);
}

Response::requireMethod($request, 'POST');
$body = $request->jsonOrPost();
switch ((string)($body['accion'] ?? '')) {
    case 'ver':
        $app->auth()->requireOwner($session, true);
        $app->rateLimiter()->hit('copiaver' . $nid, 40, 3600);
        Response::ok($app->backups()->getSnapshotContent($nid, (int)($body['id'] ?? 0)));
    case 'crear':
        $app->rateLimiter()->hit('copiahacer' . $nid, 30, 3600);
        $reason = trim((string)($body['motivo'] ?? '')) ?: 'Hecha a mano';
        Response::ok(['id' => $app->backups()->saveSnapshot($nid, 'manual', $reason)]);
    default:
        Response::fail('Acción desconocida.');
}
