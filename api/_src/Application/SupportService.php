<?php
declare(strict_types=1);

namespace CajaRemota\Application;

use CajaRemota\Http\Request;
use CajaRemota\Http\Response;
use CajaRemota\Infra\Config;
use CajaRemota\Infra\Database;
use CajaRemota\Infra\Mail\MailerInterface;
use CajaRemota\Infra\RateLimiter;
use finfo;
use Throwable;

/**
 * Recepción de consultas de soporte (web y app) con adjunto opcional y registro en tickets.
 */
final class SupportService
{
    private const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
    private const TYPES = [
        'error' => '🐞 Algo no anda',
        'consulta' => '❓ Consulta',
        'idea' => '💡 Sugerencia',
        'pago' => '💳 Pago o plan',
        'baja' => '🚪 Baja / arrepentimiento',
    ];

    private Database $db;
    private Config $config;
    private MailerInterface $mailer;
    private RateLimiter $rateLimiter;
    private Request $request;

    public function __construct(
        Database $db,
        Config $config,
        MailerInterface $mailer,
        RateLimiter $rateLimiter,
        Request $request
    ) {
        $this->db = $db;
        $this->config = $config;
        $this->mailer = $mailer;
        $this->rateLimiter = $rateLimiter;
        $this->request = $request;
    }

    public function handleSubmit(): never
    {
        Response::requireMethod($this->request, 'POST');
        $post = $this->request->jsonOrPost();

        // Trampa para bots (honeypot)
        if (!empty($post['web'])) {
            Response::ok(['id' => 'S' . date('ymd')]);
        }

        if ($this->db->hasConfig()) {
            try {
                $this->rateLimiter->hit('soporte', 5, 600);
            } catch (Throwable) {
                $this->rateLimiter->hitFileFallback('sv_soporte', 5, 600);
            }
        } else {
            $this->rateLimiter->hitFileFallback('sv_soporte', 5, 600);
        }

        $origin = ($post['origen'] ?? '') === 'app' ? 'app' : 'web';
        $type = self::TYPES[(string)($post['tipo'] ?? '')] ?? '✉️ Mensaje';
        $subject = $this->oneLine($this->clean((string)($post['asunto'] ?? ''), 90));
        $message = $this->clean((string)($post['mensaje'] ?? ''), 4000);
        $email = $this->oneLine($this->clean((string)($post['correo'] ?? ''), 120));
        $name = $this->oneLine($this->clean((string)($post['nombre'] ?? ''), 80));
        $phone = $this->oneLine($this->clean((string)($post['telefono'] ?? ''), 40));
        $extraData = $this->clean((string)($post['datos'] ?? ''), 3000);

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::fail('Revisá tu correo: lo necesitamos para responderte.');
        }
        if (mb_strlen($message) < 10) {
            Response::fail('Contanos un poco más en el mensaje.');
        }
        if ($subject === '') {
            $subject = 'Mensaje desde la ' . $origin;
        }

        $attachment = $this->readOptionalAttachment();
        $id = 'S' . date('ymd') . '-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 4));
        $esc = static fn(string $s): string => nl2br(htmlspecialchars($s, ENT_QUOTES, 'UTF-8'));

        $html = '<div style="font-family:Segoe UI,Arial,sans-serif;color:#2a1a12;max-width:640px">'
            . '<p style="background:#e63b2e;color:#fff;display:inline-block;padding:4px 12px;border-radius:99px;font-weight:700;margin:0 0 12px">' . $esc($type) . '</p>'
            . '<h2 style="margin:0 0 4px">' . $esc($subject) . '</h2>'
            . '<p style="color:#7a6656;margin:0 0 18px">Consulta ' . $id . ' · desde la ' . $origin . ' · ' . date('d/m/Y H:i') . '</p>'
            . '<div style="background:#fff8ee;border:1px solid #eedfca;border-radius:12px;padding:16px;font-size:15px;line-height:1.5">' . $esc($message) . '</div>'
            . '<p style="margin:18px 0 4px"><b>Responder a:</b> ' . $esc($email) . ($name !== '' ? ' (' . $esc($name) . ')' : '') . ($phone !== '' ? ' · Tel: ' . $esc($phone) : '') . '</p>'
            . ($extraData !== '' ? '<p style="margin:18px 0 6px;color:#7a6656"><b>Datos del local</b></p><pre style="background:#f7ead6;border-radius:10px;padding:12px;font-size:13px;white-space:pre-wrap">' . htmlspecialchars($extraData, ENT_QUOTES, 'UTF-8') . '</pre>' : '')
            . ($attachment !== [] ? '<p style="color:#7a6656">📎 Captura adjunta.</p>' : '')
            . '<p style="color:#7a6656;font-size:13px">Respondé este correo y le llega directo a la persona que escribió.</p></div>';

        $plain = "$type · $subject\nConsulta $id · desde la $origin\n\n$message\n\nResponder a: $email"
            . ($phone !== '' ? " · Tel: $phone" : '')
            . ($extraData !== '' ? "\n\n$extraData" : '');

        $recipient = $this->config->supportRecipient();
        $sent = $this->mailer->send($recipient, "[$id] $type · $subject", $html, $plain, $email, $attachment);

        if (!$sent && $this->config->string('mail_driver', 'smtp') === 'smtp') {
            $sent = $this->sendNativeFallback($recipient, "[$id] $type · $subject", $html, $plain, $email, $attachment);
        }

        if (!$sent) {
            Response::fail('No pudimos enviar el mensaje. Probá de nuevo en un rato.', 500);
        }

        if ($this->db->hasConfig()) {
            try {
                $u = $this->db->row('SELECT negocio_id FROM usuarios WHERE email = ? LIMIT 1', [mb_strtolower($email)]);
                $nid = $u ? (int)$u['negocio_id'] : null;
                $this->db->query(
                    'INSERT INTO tickets (id, negocio_id, tipo, asunto, mensaje, correo, nombre, telefono, datos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [$id, $nid, $type, $subject, $message, $email, $name, $phone, $extraData]
                );
            } catch (Throwable $t) {
                error_log('CajaRemota soporte DB: ' . $t->getMessage());
            }
        }

        Response::ok(['id' => $id]);
    }

    /** @return array{tipo?: string, nombre?: string, datos?: string} */
    private function readOptionalAttachment(): array
    {
        if (empty($_FILES['captura']) || ($_FILES['captura']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            return [];
        }
        if ((int)$_FILES['captura']['size'] > self::MAX_IMAGE_BYTES) {
            Response::fail('La captura pesa más de 3 MB.');
        }
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file((string)$_FILES['captura']['tmp_name']);
        $ext = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp'][$mime] ?? null;
        if ($ext === null) {
            Response::fail('La captura tiene que ser PNG, JPG o WEBP.');
        }
        return [
            'nombre' => 'captura.' . $ext,
            'tipo' => $mime,
            'datos' => (string)file_get_contents((string)$_FILES['captura']['tmp_name']),
        ];
    }

    /** @param array{tipo?: string, nombre?: string, datos?: string} $attachment */
    private function sendNativeFallback(
        string $to,
        string $subject,
        string $html,
        string $plain,
        string $replyTo,
        array $attachment
    ): bool {
        $b1 = 'sv1_' . bin2hex(random_bytes(8));
        $b2 = 'sv2_' . bin2hex(random_bytes(8));
        $body = "--$b1\r\nContent-Type: multipart/alternative; boundary=\"$b2\"\r\n\r\n"
            . "--$b2\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($plain)) . "\r\n"
            . "--$b2\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html)) . "\r\n"
            . "--$b2--\r\n";
        if ($attachment !== []) {
            $body .= "--$b1\r\nContent-Type: {$attachment['tipo']}; name=\"{$attachment['nombre']}\"\r\nContent-Transfer-Encoding: base64\r\n"
                . "Content-Disposition: attachment; filename=\"{$attachment['nombre']}\"\r\n\r\n"
                . chunk_split(base64_encode((string)$attachment['datos'])) . "\r\n";
        }
        $body .= "--$b1--";
        $sender = $this->config->supportSender();
        $headers = implode("\r\n", [
            'MIME-Version: 1.0',
            'From: =?UTF-8?B?' . base64_encode('CajaRemota · Soporte') . '?= <' . $sender . '>',
            'Reply-To: ' . $replyTo,
            "Content-Type: multipart/mixed; boundary=\"$b1\"",
        ]);
        $encSubj = '=?UTF-8?B?' . base64_encode($subject) . '?=';
        return @mail($to, $encSubj, $body, $headers, '-f' . $sender);
    }

    private function clean(string $s, int $max): string
    {
        return mb_substr(str_replace("\0", '', trim($s)), 0, $max);
    }

    private function oneLine(string $s): string
    {
        return preg_replace('/[\r\n]+/', ' ', $s) ?? $s;
    }
}
