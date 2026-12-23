<?php
/**
 * Precio público del abono, para mostrarlo en la página principal.
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

use CajaRemota\App;
use CajaRemota\Http\Response;

$app = new App();
$settings = $app->settings();
header('Cache-Control: public, max-age=300');
Response::ok([
    'precio' => $settings->getInt('precio', 0),
    'suc' => $settings->getInt('suc', 0),
    'prueba' => $settings->getInt('prueba', 30),
]);
