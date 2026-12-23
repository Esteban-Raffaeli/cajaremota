<?php
/*
 * CajaRemota · pagar el abono con Mercado Pago
 * POST /api/pagar.php {"accion": "estado|link|adherir|cancelar_auto|verificar"}
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

use CajaRemota\App;
use CajaRemota\Http\Response;

$app = new App();
$request = $app->request();
Response::requireMethod($request, 'POST');
$app->billing()->handleClientAction((string)($request->jsonOrPost()['accion'] ?? ''));
