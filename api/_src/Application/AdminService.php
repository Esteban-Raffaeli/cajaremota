<?php
declare(strict_types=1);

namespace CajaRemota\Application;

use CajaRemota\Domain\Subscription\SubscriptionPolicy;
use CajaRemota\Http\AuthMiddleware;
use CajaRemota\Http\Request;
use CajaRemota\Http\Response;
use CajaRemota\Infra\Config;
use CajaRemota\Infra\Database;
use CajaRemota\Infra\Mail\EmailTemplate;
use CajaRemota\Infra\Mail\MailerInterface;
use CajaRemota\Infra\RateLimiter;
use CajaRemota\Infra\SettingsRepository;

/**
 * Servicios del panel SaaS (/admin): clientes, suscripciones, pagos manuales, avisos y tickets.
 */
final class AdminService
{
    private Database $db;
    private Config $config;
    private RateLimiter $rateLimiter;
    private MailerInterface $mailer;
    private SettingsRepository $settings;
    private AuthMiddleware $auth;
    private Request $request;

    public function __construct(
        Database $db,
        Config $config,
        RateLimiter $rateLimiter,
        MailerInterface $mailer,
        SettingsRepository $settings,
        AuthMiddleware $auth,
        Request $request
    ) {
        $this->db = $db;
        $this->config = $config;
        $this->rateLimiter = $rateLimiter;
        $this->mailer = $mailer;
        $this->settings = $settings;
        $this->auth = $auth;
        $this->request = $request;
    }

    public function handle(string $action): never
    {
        switch ($action) {
            case 'codigo':
                $this->sendLoginCode();
            case 'entrar':
                $this->login();
            case 'salir':
                $this->logout();
            case 'datos':
                $this->dashboardData();
            case 'cliente':
                $this->updateClient();
            case 'pago':
                $this->recordManualPayment();
            case 'eliminar':
                $this->deleteClient();
            case 'mensaje':
                $this->broadcastMessage();
            case 'responder':
                $this->replyTicket();
            case 'resolver':
                $this->resolveTicket();
            case 'ajustes':
                $this->saveSettings();
            default:
                Response::fail('Acción desconocida.');
        }
    }

    private function sendLoginCode(): never
    {
        $this->rateLimiter->hit('admin_codigo', 5, 900);
        $email = mb_strtolower($this->request->field('email', 160));
        if (in_array($email, $this->config->admins(), true)) {
            $code = str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
            $expiresAt = date('Y-m-d H:i:s', time() + 10 * 60);
            $this->db->query('UPDATE admin_codigos SET usado = 1 WHERE email = ? AND usado = 0', [$email]);
            $this->db->query(
                'INSERT INTO admin_codigos (email, codigo_hash, expira) VALUES (?, ?, ?)',
                [$email, hash('sha256', $email . ':' . $code), $expiresAt]
            );
            $this->mailer->send(
                $email,
                "Código para entrar al panel: $code",
                EmailTemplate::render(
                    'Entrar a la administración',
                    '<p style="font-size:15.5px">Escribí este código para entrar al panel de CajaRemota:</p>'
                    . '<div style="font-size:34px;font-weight:800;letter-spacing:10px;background:#f7ead6;border-radius:14px;padding:16px;text-align:center;margin:16px 0">'
                    . $code . '</div>'
                    . '<p style="color:#7a6656;font-size:14px">Vence en 10 minutos. Si no lo pediste vos, alguien intentó entrar a tu panel: no compartas este código.</p>'
                )
            );
        }
        Response::ok();
    }

    private function login(): never
    {
        $this->rateLimiter->hit('admin_entrar', 10, 900);
        $email = mb_strtolower($this->request->field('email', 160));
        $c = $this->db->row(
            'SELECT * FROM admin_codigos WHERE email = ? AND usado = 0 ORDER BY id DESC LIMIT 1',
            [$email]
        );
        if (!in_array($email, $this->config->admins(), true) || !$c || strtotime((string)$c['expira']) < time()) {
            Response::fail('El código venció. Pedí uno nuevo.');
        }
        if ((int)$c['intentos'] >= 5) {
            Response::fail('Te equivocaste muchas veces. Pedí un código nuevo.');
        }
        $code = preg_replace('/\D/', '', $this->request->field('codigo', 10)) ?? '';
        if (!hash_equals((string)$c['codigo_hash'], hash('sha256', $email . ':' . $code))) {
            $this->db->query('UPDATE admin_codigos SET intentos = intentos + 1 WHERE id = ?', [$c['id']]);
            Response::fail('El código no es correcto.');
        }
        $this->db->query('UPDATE admin_codigos SET usado = 1 WHERE id = ?', [$c['id']]);
        $token = bin2hex(random_bytes(32));
        $expiresAt = date('Y-m-d H:i:s', time() + 7 * 86400);
        $this->db->query(
            'INSERT INTO admin_sesiones (email, token_hash, expira) VALUES (?, ?, ?)',
            [$email, hash('sha256', $token), $expiresAt]
        );
        $this->db->query('DELETE FROM admin_sesiones WHERE expira < ?', [date('Y-m-d H:i:s')]);
        $this->logAction('Entraste al panel');
        Response::ok(['token' => $token, 'email' => $email]);
    }

    private function logout(): never
    {
        $this->auth->requireAdmin();
        $token = $this->request->bearerToken();
        if ($token !== null) {
            $this->db->query('DELETE FROM admin_sesiones WHERE token_hash = ?', [hash('sha256', $token)]);
        }
        Response::ok();
    }

    private function dashboardData(): never
    {
        $this->auth->requireAdmin();
        $last30 = (time() - 30 * 86400) * 1000;
        $clients = [];

        $rows = $this->db->all(
            'SELECT n.*, u.nombre dueno, u.email, u.ultimo_ingreso, u.verificado, d.contenido, d.actualizado
             FROM negocios n JOIN usuarios u ON u.negocio_id = n.id LEFT JOIN datos d ON d.negocio_id = n.id
             WHERE u.verificado = 1 ORDER BY n.id'
        );
        foreach ($rows as $r) {
            $salesCount = 0;
            $cuit = '';
            $city = '';
            $decoded = $r['contenido'] ? json_decode((string)$r['contenido'], true) : null;
            if (is_array($decoded)) {
                foreach (($decoded['sales'] ?? []) as $v) {
                    if (($v['ts'] ?? 0) >= $last30) {
                        $salesCount++;
                    }
                }
                $cuit = (string)($decoded['biz']['cuit'] ?? '');
                $city = (string)($decoded['biz']['addr'] ?? '');
            }
            $lastSeen = max(strtotime((string)($r['ultimo_ingreso'] ?? '')) ?: 0, strtotime((string)($r['actualizado'] ?? '')) ?: 0);
            $clients[] = [
                'id' => (int)$r['id'],
                'local' => $r['nombre'],
                'rubro' => $r['tipo'],
                'dueno' => $r['dueno'] ?: '—',
                'mail' => $r['email'],
                'tel' => $r['whatsapp'],
                'cuit' => $cuit,
                'ciudad' => $city,
                'alta' => $this->ms($r['creado']),
                'sucs' => (int)$r['sucursales'],
                'estado' => $r['estado'],
                'vence' => $this->ms($r['prueba_hasta']) ?? $this->ms($r['creado']),
                'auto' => (bool)$r['pago_auto'],
                'ult' => $lastSeen ? $lastSeen * 1000 : $this->ms($r['creado']),
                'notas' => $r['notas'] ?? '',
                'motivo' => $r['motivo'] ?: null,
                'ventas' => $salesCount,
            ];
        }

        $payments = array_map(fn(array $p): array => [
            'id' => (int)$p['id'],
            'cli' => $p['negocio_id'] !== null ? (int)$p['negocio_id'] : 0,
            'local' => $p['local'],
            'ts' => $this->ms($p['creado']),
            'monto' => (float)$p['monto'],
            'medio' => $p['medio'],
            'estado' => $p['estado'],
            'mp' => $p['mp_id'] ?: '—',
            'borrado' => $p['negocio_id'] === null,
        ], $this->db->all('SELECT * FROM pagos ORDER BY creado'));

        $msgs = array_map(fn(array $m): array => [
            'id' => (int)$m['id'],
            'ts' => $this->ms($m['creado']),
            'para' => $m['para'],
            'n' => (int)$m['n'],
            'tipo' => $m['tipo'],
            'asunto' => $m['asunto'],
            'cuerpo' => $m['cuerpo'],
            'canal' => $m['canal'],
        ], $this->db->all('SELECT * FROM avisos ORDER BY id'));

        $tickets = array_map(fn(array $t): array => [
            'id' => $t['id'],
            'cli' => $t['negocio_id'] !== null ? (int)$t['negocio_id'] : 0,
            'tipo' => $t['tipo'],
            'asunto' => $t['asunto'],
            'msg' => $t['mensaje'],
            'ts' => $this->ms($t['creado']),
            'estado' => $t['estado'],
            'resp' => $t['respuesta'],
            'correo' => $t['correo'],
            'nombre' => $t['nombre'],
            'tel' => $t['telefono'],
            'datos' => trim(
                ($t['nombre'] ? "Nombre: {$t['nombre']}\n" : '')
                . ($t['correo'] ? "Correo: {$t['correo']}\n" : '')
                . ($t['telefono'] ? "Teléfono: {$t['telefono']}\n" : '')
                . ($t['datos'] ?? '')
            ),
        ], $this->db->all('SELECT * FROM tickets ORDER BY creado DESC LIMIT 300'));

        $log = array_map(fn(array $l): array => [
            'ts' => $this->ms($l['creado']),
            'txt' => htmlspecialchars((string)$l['texto'], ENT_QUOTES, 'UTF-8'),
        ], array_reverse($this->db->all('SELECT * FROM admin_log ORDER BY id DESC LIMIT 300')));

        $unverified = (int)($this->db->row('SELECT COUNT(*) n FROM usuarios WHERE verificado = 0')['n'] ?? 0);

        Response::ok([
            'A' => [
                'cfg' => [
                    'precio' => $this->settings->getInt('precio', 0),
                    'suc' => $this->settings->getInt('suc', 0),
                    'prueba' => $this->settings->getInt('prueba', 30),
                    'gracia' => $this->settings->getInt('gracia', 5),
                ],
                'clientes' => $clients,
                'pagos' => $payments,
                'msgs' => $msgs,
                'tickets' => $tickets,
                'log' => $log,
                'sinVerificar' => $unverified,
            ],
        ]);
    }

    private function updateClient(): never
    {
        $this->auth->requireAdmin();
        $e = $this->request->jsonOrPost();
        $n = $this->requireStore((int)($e['id'] ?? 0));
        $status = $this->request->field('estado', 20);
        if (!in_array($status, SubscriptionPolicy::validAdminStatuses(), true)) {
            Response::fail('Estado inválido.');
        }
        $venceMs = (int)($e['vence'] ?? 0);
        $this->db->query(
            'UPDATE negocios SET estado = ?, prueba_hasta = ?, motivo = ?, notas = ?, pago_auto = ? WHERE id = ?',
            [
                $status,
                $venceMs > 0 ? date('Y-m-d H:i:s', intdiv($venceMs, 1000)) : $n['prueba_hasta'],
                $this->request->field('motivo', 200),
                mb_substr((string)($e['notas'] ?? $n['notas'] ?? ''), 0, 4000),
                !empty($e['auto']) ? 1 : 0,
                $n['id'],
            ]
        );
        $this->logAction($this->request->field('txt', 400));
        Response::ok();
    }

    private function recordManualPayment(): never
    {
        $this->auth->requireAdmin();
        $e = $this->request->jsonOrPost();
        $n = $this->requireStore((int)($e['id'] ?? 0));
        $amount = (float)($e['monto'] ?? 0);
        if ($amount <= 0) {
            Response::fail('Poné el monto.');
        }
        $this->db->query(
            'INSERT INTO pagos (negocio_id, local, monto, medio, estado) VALUES (?, ?, ?, ?, ?)',
            [$n['id'], $n['nombre'], $amount, $this->request->field('medio', 60), 'aprobado']
        );
        $base = max(time(), $n['prueba_hasta'] ? strtotime((string)$n['prueba_hasta']) : 0);
        $this->db->query(
            "UPDATE negocios SET estado = 'activa', motivo = '', prueba_hasta = ? WHERE id = ?",
            [date('Y-m-d H:i:s', $base + 30 * 86400), $n['id']]
        );
        $this->logAction($this->request->field('txt', 400));
        Response::ok();
    }

    private function deleteClient(): never
    {
        $this->auth->requireAdmin();
        $e = $this->request->jsonOrPost();
        $n = $this->requireStore((int)($e['id'] ?? 0));
        if ($this->request->field('confirmacion', 120) !== $n['nombre']) {
            Response::fail('Para confirmar escribí el nombre exacto del local.');
        }
        $this->db->beginTransaction();
        $this->db->query('UPDATE pagos SET negocio_id = NULL WHERE negocio_id = ?', [$n['id']]);
        $this->db->query('UPDATE tickets SET negocio_id = NULL WHERE negocio_id = ?', [$n['id']]);
        $this->db->query('DELETE FROM negocios WHERE id = ?', [$n['id']]);
        $this->db->commit();
        $this->logAction($this->request->field('txt', 400));
        Response::ok();
    }

    private function broadcastMessage(): never
    {
        $this->auth->requireAdmin();
        $e = $this->request->jsonOrPost();
        $ids = array_values(array_unique(array_map('intval', (array)($e['ids'] ?? []))));
        $subject = $this->request->field('asunto', 160);
        $body = trim(mb_substr((string)($e['cuerpo'] ?? ''), 0, 4000));
        if ($subject === '' || mb_strlen($body) < 5) {
            Response::fail('Falta el asunto o el mensaje.');
        }
        if ($ids === []) {
            Response::fail('No hay clientes en ese grupo.');
        }
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $dest = $this->db->all(
            "SELECT n.id, n.nombre, u.email, u.nombre dueno FROM negocios n JOIN usuarios u ON u.negocio_id = n.id WHERE n.id IN ($placeholders)",
            $ids
        );
        if ($dest === []) {
            Response::fail('No encontramos esos clientes.');
        }
        $this->db->query(
            'INSERT INTO avisos (para, n, tipo, asunto, cuerpo, canal, app, destino) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $this->request->field('para', 120),
                count($dest),
                $this->request->field('tipo', 40),
                $subject,
                $body,
                $this->request->field('canal', 40),
                !empty($e['app']) ? 1 : 0,
                json_encode(array_map(static fn(array $d): int => (int)$d['id'], $dest)),
            ]
        );
        $failed = 0;
        if (!empty($e['mail'])) {
            @set_time_limit(300);
            $html = EmailTemplate::render(
                $subject,
                '<p style="font-size:15.5px;line-height:1.55;white-space:pre-line">'
                . htmlspecialchars($body, ENT_QUOTES, 'UTF-8') . '</p>'
            );
            foreach ($dest as $d) {
                if (!$this->mailer->send((string)$d['email'], $subject, $html)) {
                    $failed++;
                }
            }
        }
        $this->logAction($this->request->field('txt', 400) . ($failed ? " · $failed correos no salieron" : ''));
        Response::ok(['n' => count($dest), 'fallidos' => $failed]);
    }

    private function replyTicket(): never
    {
        $this->auth->requireAdmin();
        $e = $this->request->jsonOrPost();
        $t = $this->db->row('SELECT * FROM tickets WHERE id = ?', [$this->request->field('id', 20)]);
        if (!$t) {
            Response::fail('No encontramos esa consulta.');
        }
        $resp = trim(mb_substr((string)($e['respuesta'] ?? ''), 0, 4000));
        if (mb_strlen($resp) < 3) {
            Response::fail('Escribí la respuesta.');
        }
        if (!filter_var($t['correo'], FILTER_VALIDATE_EMAIL)) {
            Response::fail('Esa consulta no tiene un correo válido para responder.');
        }
        $ok = $this->mailer->send(
            (string)$t['correo'],
            'Re: ' . $t['asunto'] . ' [' . $t['id'] . ']',
            EmailTemplate::render(
                'Respuesta a tu consulta',
                '<p style="font-size:15.5px;line-height:1.55;white-space:pre-line">' . htmlspecialchars($resp, ENT_QUOTES, 'UTF-8') . '</p>'
                . '<p style="color:#7a6656;font-size:13.5px;margin-top:18px;border-top:1px solid #eedfca;padding-top:12px">Tu consulta ('
                . $t['id'] . '): ' . htmlspecialchars(mb_substr((string)$t['mensaje'], 0, 600), ENT_QUOTES, 'UTF-8') . '</p>'
            )
        );
        if (!$ok) {
            Response::fail('No pudimos mandar el correo. Probá de nuevo en un rato.', 502);
        }
        $this->db->query("UPDATE tickets SET estado = 'respondido', respuesta = ? WHERE id = ?", [$resp, $t['id']]);
        $this->logAction($this->request->field('txt', 400));
        Response::ok();
    }

    private function resolveTicket(): never
    {
        $this->auth->requireAdmin();
        $this->db->query(
            "UPDATE tickets SET estado = 'respondido', respuesta = COALESCE(respuesta, '(Marcado como resuelto sin respuesta)') WHERE id = ?",
            [$this->request->field('id', 20)]
        );
        $this->logAction($this->request->field('txt', 400));
        Response::ok();
    }

    private function saveSettings(): never
    {
        $this->auth->requireAdmin();
        $e = $this->request->jsonOrPost();
        $pairs = [];
        foreach (['precio', 'suc', 'prueba', 'gracia'] as $k) {
            $pairs[$k] = (string)max(0, (int)($e[$k] ?? 0));
        }
        $this->settings->setMany($pairs);
        $this->logAction($this->request->field('txt', 400));
        Response::ok();
    }

    private function logAction(string $txt): void
    {
        $clean = trim(html_entity_decode(strip_tags($txt), ENT_QUOTES, 'UTF-8'));
        if ($clean !== '') {
            $this->db->query('INSERT INTO admin_log (texto) VALUES (?)', [mb_substr($clean, 0, 400)]);
        }
    }

    private function ms(?string $date): ?int
    {
        return $date ? strtotime($date) * 1000 : null;
    }

    /** @return array<string, mixed> */
    private function requireStore(int $id): array
    {
        $n = $this->db->row('SELECT * FROM negocios WHERE id = ?', [$id]);
        if (!$n) {
            Response::fail('Ese cliente ya no existe.', 404);
        }
        return $n;
    }
}
