<?php
/*
 * CajaRemota · recordatorios de vencimiento por correo y copias de seguridad diarias (CLI / Cron)
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require __DIR__ . '/_bootstrap.php';

use CajaRemota\App;

(new App())->reminders()->run();
