<?php
declare(strict_types=1);

namespace CajaRemota\Http;

/**
 * Envuelve el pedido HTTP entrante (JSON, formulario, query, headers).
 */
final class Request
{
    /** @var array<string, mixed>|null */
    private ?array $parsedBody = null;

    public function method(): string
    {
        return $_SERVER['REQUEST_METHOD'] ?? 'GET';
    }

    /** @return array<string, mixed> */
    public function jsonOrPost(): array
    {
        if ($this->parsedBody !== null) {
            return $this->parsedBody;
        }
        $raw = file_get_contents('php://input') ?: '';
        if ($raw !== '' && str_starts_with(trim($raw), '{')) {
            $decoded = json_decode($raw, true);
            $this->parsedBody = is_array($decoded) ? $decoded : [];
        } else {
            $this->parsedBody = $_POST;
        }
        return $this->parsedBody;
    }

    public function field(string $key, int $max = 200): string
    {
        $val = $this->jsonOrPost()[$key] ?? '';
        if (!is_string($val)) {
            $val = is_scalar($val) ? (string)$val : '';
        }
        $clean = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $val) ?? '');
        return mb_substr($clean, 0, $max);
    }

    public function query(string $key, string $default = ''): string
    {
        $val = $_GET[$key] ?? $default;
        return is_scalar($val) ? (string)$val : $default;
    }

    public function header(string $name): string
    {
        $serverKey = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
        return (string)($_SERVER[$serverKey] ?? '');
    }

    public function bearerToken(): ?string
    {
        $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
        if (!preg_match('/^Bearer\s+([a-f0-9]{64})$/i', $h, $m)) {
            return null;
        }
        return strtolower($m[1]);
    }

    public function clientIp(): string
    {
        return $_SERVER['REMOTE_ADDR'] ?? '0';
    }

    public function userAgent(): string
    {
        return mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 160);
    }
}
