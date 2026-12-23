<?php
declare(strict_types=1);

namespace CajaRemota\Infra\Payment;

use CajaRemota\Infra\Config;

/**
 * Cliente HTTP para la API de Mercado Pago.
 */
final class MercadoPagoClient implements PaymentGatewayInterface
{
    private Config $config;

    public function __construct(Config $config)
    {
        $this->config = $config;
    }

    public function isConfigured(): bool
    {
        $token = $this->config->string('mp_token');
        return $token !== '' && !str_contains($token, 'PONÉ');
    }

    public function request(string $method, string $path, ?array $body = null): array
    {
        $base = rtrim($this->config->string('mp_api', 'https://api.mercadopago.com'), '/');
        $url = $base . $path;
        $headers = [
            'Authorization: Bearer ' . $this->config->string('mp_token'),
            'Content-Type: application/json',
            'Accept: application/json',
        ];
        if ($method === 'POST') {
            $headers[] = 'X-Idempotency-Key: ' . bin2hex(random_bytes(16));
        }

        $payload = $body === null ? null : json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            $opts = [
                CURLOPT_CUSTOMREQUEST => $method,
                CURLOPT_HTTPHEADER => $headers,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 20,
                CURLOPT_CONNECTTIMEOUT => 8,
            ];
            if ($payload !== null) {
                $opts[CURLOPT_POSTFIELDS] = $payload;
            }
            curl_setopt_array($ch, $opts);
            $raw = curl_exec($ch);
            $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
        } else {
            $ctx = stream_context_create([
                'http' => [
                    'method' => $method,
                    'header' => implode("\r\n", $headers),
                    'content' => $payload ?? '',
                    'timeout' => 20,
                    'ignore_errors' => true,
                ],
            ]);
            $raw = @file_get_contents($url, false, $ctx);
            $code = 0;
            foreach ($http_response_header ?? [] as $line) {
                if (preg_match('#^HTTP/\S+\s+(\d+)#', $line, $m)) {
                    $code = (int)$m[1];
                }
            }
        }

        if ($raw === false || $code === 0) {
            error_log('CajaRemota MP: sin respuesta de ' . $path);
            return [0, []];
        }

        $decoded = json_decode((string)$raw, true);
        if ($code >= 400) {
            error_log('CajaRemota MP: ' . $method . ' ' . $path . ' -> ' . $code . ' ' . mb_substr((string)$raw, 0, 300));
        }
        return [$code, is_array($decoded) ? $decoded : []];
    }

    public function verifyWebhookSignature(array $headers, array $query, array $body): bool
    {
        $secret = $this->config->string('mp_secreto');
        if ($secret === '') {
            return true;
        }
        $signature = [];
        foreach (explode(',', $headers['HTTP_X_SIGNATURE'] ?? '') as $part) {
            [$k, $v] = array_pad(explode('=', trim($part), 2), 2, '');
            $signature[$k] = $v;
        }
        $did = (string)($query['data_id'] ?? $body['data']['id'] ?? '');
        $requestId = (string)($headers['HTTP_X_REQUEST_ID'] ?? '');
        $manifest = ($did !== '' ? 'id:' . (ctype_alnum($did) ? strtolower($did) : $did) . ';' : '')
            . ($requestId !== '' ? 'request-id:' . $requestId . ';' : '')
            . 'ts:' . ($signature['ts'] ?? '') . ';';

        if (empty($signature['v1'])) {
            return false;
        }
        return hash_equals(hash_hmac('sha256', $manifest, $secret), $signature['v1']);
    }
}
