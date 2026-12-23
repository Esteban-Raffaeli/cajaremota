<?php
/*
 * CajaRemota · cuentas de los locales
 * POST /api/cuenta.php {"accion": "..."}
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

use CajaRemota\App;
use CajaRemota\Http\Response;

$app = new App();
$request = $app->request();
Response::requireMethod($request, 'POST');
$app->accounts()->handle($request->field('accion', 20));
