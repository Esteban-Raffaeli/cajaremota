<?php
declare(strict_types=1);

namespace CajaRemota\Http;

/**
 * Emisor estándar de respuestas JSON.
 */
final class Response
{
    /** @param array<string, mixed> $data */
    public static function ok(array $data = []): never
    {
        self::send(true, $data, 200);
    }

    /** @param array<string, mixed> $extra */
    public static function fail(string $message, int $status = 400, array $extra = []): never
    {
        self::send(false, ['error' => $message] + $extra, $status === 200 ? 400 : $status);
    }

    public static function requireMethod(Request $request, string $expected): void
    {
        if ($request->method() !== $expected) {
            self::fail('Método no permitido.', 405);
        }
    }

    /** @param array<string, mixed> $payload */
    public static function send(bool $ok, array $payload = [], int $status = 200): never
    {
        http_response_code($ok ? 200 : ($status === 200 ? 400 : $status));
        echo json_encode(['ok' => $ok] + $payload, JSON_UNESCAPED_UNICODE);
        exit($ok || PHP_SAPI !== 'cli' ? 0 : 1);
    }
}
