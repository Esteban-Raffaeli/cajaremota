<?php
/** Precio público del abono, para mostrarlo en la página principal. Se cambia desde /admin → Ajustes. */
declare(strict_types=1);
require __DIR__ . '/_base.php';
header('Cache-Control: public, max-age=300');
responder(true, ['precio' => ajuste('precio', 0), 'suc' => ajuste('suc', 0), 'prueba' => ajuste('prueba', 30)]);
