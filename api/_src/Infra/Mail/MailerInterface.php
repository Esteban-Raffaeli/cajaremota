<?php
declare(strict_types=1);

namespace CajaRemota\Infra\Mail;

/**
 * Contrato de envío de correos (permite SMTP real o FileMailer en pruebas).
 */
interface MailerInterface
{
    /** @param array{tipo?: string, nombre?: string, datos?: string} $attachment */
    public function send(
        string $to,
        string $subject,
        string $html,
        string $plainText = '',
        string $replyTo = '',
        array $attachment = []
    ): bool;
}
