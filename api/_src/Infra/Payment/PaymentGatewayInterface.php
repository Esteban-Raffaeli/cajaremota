<?php
declare(strict_types=1);

namespace CajaRemota\Infra\Payment;

/**
 * Contrato para pasarelas de pago externas (ej. Mercado Pago).
 */
interface PaymentGatewayInterface
{
    public function isConfigured(): bool;

    /** @return array{0: int, 1: array<string, mixed>} */
    public function request(string $method, string $path, ?array $body = null): array;

    /**
     * Verifica firma HMAC de webhooks cuando hay secreto configurado.
     *
     * @param array<string, string> $headers
     * @param array<string, mixed>  $query
     * @param array<string, mixed>  $body
     */
    public function verifyWebhookSignature(array $headers, array $query, array $body): bool;
}
