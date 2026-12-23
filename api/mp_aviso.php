<?php
/*
 * CajaRemota · avisos de Mercado Pago (Webhooks)
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

use CajaRemota\App;

(new App())->billing()->handleWebhook();
