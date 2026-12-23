<?php
/*
 * CajaRemota · crea las tablas de la base de datos.
 * Solo corre desde CLI, en instalación virgen, o con sesión válida de administrador.
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

use CajaRemota\App;
use CajaRemota\Http\Response;
use CajaRemota\Infra\SchemaInstaller;

$app = new App();
$db = $app->db();

if (PHP_SAPI !== 'cli' && SchemaInstaller::isInstalled($db)) {
    if ($app->request()->bearerToken() === null) {
        Response::fail('Acceso restringido al administrador.', 403);
    }
    $app->auth()->requireAdmin();
}

$tables = SchemaInstaller::install($db, $app->settings());
Response::ok(['mensaje' => 'Base de datos lista.', 'tablas' => $tables]);
