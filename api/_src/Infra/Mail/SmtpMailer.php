<?php
declare(strict_types=1);

namespace CajaRemota\Infra\Mail;

use CajaRemota\Infra\Config;

/**
 * Envío de correos por SMTP nativo sin dependencias externas.
 */
final class SmtpMailer implements MailerInterface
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
        $host = $this->config->string('smtp_host', 'smtp.hostinger.com');
        $port = $this->config->int('smtp_puerto', 465);
        $user = $this->config->string('smtp_usuario');
        $pass = $this->config->string('smtp_clave');
        $name = $this->config->string('remitente_nombre', 'CajaRemota');
        if ($user === '' || $pass === '' || str_contains($pass, 'PONÉ')) {
            error_log('CajaRemota SMTP: falta configurar');
            return false;
        }

        $enc = static fn(string $s): string => '=?UTF-8?B?' . base64_encode($s) . '?=';
        $clean = static fn(string $s): string => str_replace(["\r", "\n"], '', $s);
        $to = $clean($to);
        $replyTo = $clean($replyTo);
        if ($plainText === '') {
            $plainText = trim(html_entity_decode(
                strip_tags(preg_replace('/<br\s*\/?>|<\/p>/i', "\n", $html) ?? $html),
                ENT_QUOTES,
                'UTF-8'
            ));
        }

        $b1 = 'alt_' . bin2hex(random_bytes(8));
        $body = "--$b1\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode($plainText))
            . "--$b1\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode($html)) . "--$b1--\r\n";
        $contentType = "multipart/alternative; boundary=\"$b1\"";

        if ($attachment !== []) {
            $b2 = 'mix_' . bin2hex(random_bytes(8));
            $body = "--$b2\r\nContent-Type: $contentType\r\n\r\n$body\r\n--$b2\r\n"
                . "Content-Type: {$attachment['tipo']}; name=\"{$attachment['nombre']}\"\r\n"
                . "Content-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=\"{$attachment['nombre']}\"\r\n\r\n"
                . chunk_split(base64_encode((string)$attachment['datos'])) . "--$b2--\r\n";
            $contentType = "multipart/mixed; boundary=\"$b2\"";
        }

        $headers = [
            'Date: ' . date('r'),
            'From: ' . $enc($name) . " <$user>",
            "To: <$to>",
            'Subject: ' . $enc($clean($subject)),
            'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . (explode('@', $user)[1] ?? 'cajaremota.com') . '>',
            'MIME-Version: 1.0',
            "Content-Type: $contentType",
        ];
        if ($replyTo !== '' && filter_var($replyTo, FILTER_VALIDATE_EMAIL)) {
            $headers[] = "Reply-To: <$replyTo>";
        }

        $message = implode("\r\n", $headers) . "\r\n\r\n" . $body;
        $message = preg_replace('/^\./m', '..', $message) ?? $message;

        $sock = @stream_socket_client(($port === 465 ? 'ssl://' : 'tcp://') . "$host:$port", $errno, $errstr, 15);
        if (!$sock) {
            error_log("CajaRemota SMTP: no conecta ($errstr)");
            return false;
        }
        stream_set_timeout($sock, 20);

        $read = static function () use ($sock): string {
            $resp = '';
            while (($line = fgets($sock, 600)) !== false) {
                $resp .= $line;
                if (isset($line[3]) && $line[3] === ' ') {
                    break;
                }
            }
            return $resp;
        };

        $cmd = static function (string $c, string $expect, string $step) use ($sock, $read): bool {
            if ($c !== '') {
                fwrite($sock, $c . "\r\n");
            }
            $resp = $read();
            if (!str_starts_with($resp, $expect)) {
                error_log('CajaRemota SMTP: ' . $step . ' -> ' . trim(substr($resp, 0, 200)));
                return false;
            }
            return true;
        };

        $ok = $cmd('', '220', 'saludo')
            && $cmd('EHLO cajaremota.com', '250', 'EHLO')
            && $cmd('AUTH LOGIN', '334', 'AUTH')
            && $cmd(base64_encode($user), '334', 'usuario')
            && $cmd(base64_encode($pass), '235', 'contraseña')
            && $cmd("MAIL FROM:<$user>", '250', 'MAIL FROM')
            && $cmd("RCPT TO:<$to>", '25', 'RCPT TO')
            && $cmd('DATA', '354', 'DATA')
            && $cmd($message . "\r\n.", '250', 'mensaje');

        @fwrite($sock, "QUIT\r\n");
        fclose($sock);
        return $ok;
    }
}
