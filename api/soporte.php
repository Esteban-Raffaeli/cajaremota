<?php
/*
 * CajaRemota · Soporte (web y app)
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

use CajaRemota\App;
use CajaRemota\Infra\Config;

$config = Config::tryFromDefaultPaths() ?? new Config([]);
(new App($config))->support()->handleSubmit();
