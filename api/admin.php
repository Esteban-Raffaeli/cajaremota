<?php
/*
 * CajaRemota · API del panel de administración (/admin)
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

use CajaRemota\App;
use CajaRemota\Http\Response;

$app = new App();
$request = $app->request();
Response::requireMethod($request, 'POST');
$app->admin()->handle($request->field('accion', 20));
