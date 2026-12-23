<?php
declare(strict_types=1);

namespace CajaRemota\Infra\Mail;

use CajaRemota\Infra\Config;

/**
 * Mailer de pruebas locales: guarda el último asunto en archivo sin enviar SMTP real.
 */
final class FileMailer implements MailerInterface
{
    private Config $config;

    public function __construct(Config $config)
    {
        $this->config = $config;
    }

    public function send(
        string $to,
        string $subject,
        string $html,
        string $plainText = '',
        string $replyTo = '',
        array $attachment = []
    ): bool {
        $file = $this->config->string('mail_archivo');
        if ($file === '') {
            return false;
        }
        file_put_contents($file, $subject);
        return true;
    }
}
