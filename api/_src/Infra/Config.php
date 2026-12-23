<?php
declare(strict_types=1);

namespace CajaRemota\Infra;

use CajaRemota\Http\Response;

/**
 * Carga y expone la configuración externa del servidor (nunca versionada).
 */
final class Config
{
    private const DEFAULT_PATHS = [
        __DIR__ . '/../../../../config-cajaremota.php', // en Hostinger: /domains/cajaremota.com/config-cajaremota.php
        __DIR__ . '/../../../config-cajaremota.php',    // alternativa dentro de public_html
    ];

    /** @var array<string, mixed> */
    private array $data;

    /** @param array<string, mixed> $data */
    public function __construct(array $data)
    {
        $this->data = $data;
    }

    public static function fromDefaultPaths(): self
    {
        foreach (self::DEFAULT_PATHS as $path) {
            if (is_file($path)) {
                $loaded = require $path;
                if (is_array($loaded)) {
                    return new self($loaded);
                }
            }
        }
        Response::fail('El servidor todavía no está configurado.', 503);
    }

    public static function tryFromDefaultPaths(): ?self
    {
        foreach (self::DEFAULT_PATHS as $path) {
            if (is_file($path)) {
                $loaded = require $path;
                if (is_array($loaded)) {
                    return new self($loaded);
                }
            }
        }
        return null;
    }

    public function get(string $key, mixed $default = null): mixed
    {
        return $this->data[$key] ?? $default;
    }

    public function string(string $key, string $default = ''): string
    {
        $val = $this->data[$key] ?? $default;
        return is_scalar($val) ? (string)$val : $default;
    }

    public function int(string $key, int $default = 0): int
    {
        return (int)($this->data[$key] ?? $default);
    }

    public function timezone(): string
    {
        return $this->string('zona', 'America/Argentina/Buenos_Aires');
    }

    public function siteUrl(): string
    {
        return rtrim($this->string('sitio_url', 'https://cajaremota.com'), '/');
    }

    /** @return string[] */
    public function admins(): array
    {
        $admins = $this->data['admins'] ?? ['nartraxgg@gmail.com'];
        if (!is_array($admins) || $admins === []) {
            return ['nartraxgg@gmail.com'];
        }
        return array_values(array_map(static fn($e) => mb_strtolower(trim((string)$e)), $admins));
    }

    public function supportRecipient(): string
    {
        return $this->string('soporte_destino', 'nartraxgg@gmail.com');
    }

    public function supportSender(): string
    {
        return $this->string('soporte_remitente', 'no-reply@cajaremota.com');
    }
}
