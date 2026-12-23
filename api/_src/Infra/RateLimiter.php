<?php
declare(strict_types=1);

namespace CajaRemota\Infra;

use CajaRemota\Http\Request;
use CajaRemota\Http\Response;

/**
 * Controla límites de frecuencia para prevenir fuerza bruta y spam.
 */
final class RateLimiter
{
    private Database $db;
    private Request $request;

    public function __construct(Database $db, Request $request)
    {
        $this->db = $db;
        $this->request = $request;
    }

    public function hit(string $key, int $max, int $seconds): void
    {
        $ip = $this->request->clientIp();
        $k = substr($key . '|' . $ip, 0, 120);
        $this->db->query('DELETE FROM intentos WHERE ts < ?', [time() - 86400]);
        $row = $this->db->row('SELECT COUNT(*) n FROM intentos WHERE clave = ? AND ts > ?', [$k, time() - $seconds]);
        $n = (int)($row['n'] ?? 0);
        if ($n >= $max) {
            Response::fail('Demasiados intentos. Esperá unos minutos y probá de nuevo.', 429);
        }
        $this->db->query('INSERT INTO intentos (clave, ts) VALUES (?, ?)', [$k, time()]);
    }

    public function hitFileFallback(string $prefix, int $max, int $seconds): void
    {
        $ip = $this->request->clientIp();
        $file = sys_get_temp_dir() . '/' . $prefix . '_' . md5($ip);
        $raw = is_file($file) ? (string)@file_get_contents($file) : '';
        $marks = array_values(array_filter(
            explode(',', $raw),
            static fn(string $t): bool => $t !== '' && (int)$t > time() - $seconds
        ));
        if (count($marks) >= $max) {
            Response::fail('Mandaste varios mensajes seguidos. Probá de nuevo en unos minutos.', 429);
        }
        $marks[] = (string)time();
        @file_put_contents($file, implode(',', $marks));
    }
}
