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
use CajaRemota\Infra\Payment\PaymentGatewayInterface;
use CajaRemota\Infra\RateLimiter;
use CajaRemota\Infra\SettingsRepository;
use Throwable;

/**
 * Pagos únicos, débito automático y webhooks de Mercado Pago.
 */
final class BillingService
{
    private Database $db;
    private Config $config;
    private SettingsRepository $settings;
    private SubscriptionPolicy $policy;
    private PaymentGatewayInterface $gateway;
    private MailerInterface $mailer;
    private RateLimiter $rateLimiter;
    private AuthMiddleware $auth;
    private Request $request;

    public function __construct(
        Database $db,
        Config $config,
        SettingsRepository $settings,
        SubscriptionPolicy $policy,
        PaymentGatewayInterface $gateway,
        MailerInterface $mailer,
        RateLimiter $rateLimiter,
        AuthMiddleware $auth,
        Request $request
    ) {
        $this->db = $db;
        $this->config = $config;
        $this->settings = $settings;
        $this->policy = $policy;
        $this->gateway = $gateway;
        $this->mailer = $mailer;
        $this->rateLimiter = $rateLimiter;
        $this->auth = $auth;
        $this->request = $request;
    }

    public function handleClientAction(string $action): never
    {
        $session = $this->auth->requireSession(true);
        $nid = (int)$session['nid'];
        $body = $this->request->jsonOrPost();

        switch ($action) {
            case 'estado':
                $this->status($session, $nid);
            case 'link':
                $this->createCheckoutLink($session, $nid);
            case 'adherir':
                $this->subscribeRecurring($session, $nid);
            case 'cancelar_auto':
                $this->cancelRecurring($session, $nid);
            case 'verificar':
                $this->verifyReturn($nid, $body);
            default:
                Response::fail('Acción desconocida.');
        }
    }

    public function handleWebhook(): never
    {
        if (!$this->gateway->isConfigured()) {
            Response::ok();
        }
        $body = json_decode((string)file_get_contents('php://input'), true) ?: [];
        $type = (string)($_GET['type'] ?? $_GET['topic'] ?? $body['type'] ?? $body['topic'] ?? '');
        $id = (string)($_GET['data_id'] ?? $body['data']['id'] ?? $_GET['id'] ?? '');
        if ($id === '' && isset($body['resource'])) {
            $id = basename((string)$body['resource']);
        }

        if (!$this->gateway->verifyWebhookSignature($_SERVER, $_GET, is_array($body) ? $body : [])) {
            error_log('CajaRemota MP: aviso con firma inválida (' . $type . ' ' . $id . ')');
            Response::fail('firma', 401);
        }

        if ($id !== '') {
            try {
                match ($type) {
                    'payment' => $this->processPayment($id),
                    'subscription_preapproval', 'preapproval' => $this->processPreapproval($id),
                    'subscription_authorized_payment', 'authorized_payment' => $this->processAuthorizedPayment($id),
                    default => null,
                };
            } catch (Throwable $t) {
                error_log('CajaRemota MP: ' . $t->getMessage());
                Response::fail('reintentar', 500);
            }
        }
        Response::ok();
    }

    public function monthlyAmountForStore(int $nid): float
    {
        $n = $this->db->row('SELECT sucursales FROM negocios WHERE id = ?', [$nid]);
        $branches = (int)($n['sucursales'] ?? 1);
        return $this->policy->monthlyAmount($branches, $this->settings);
    }

    /** @return array<string, mixed>|null */
    public function storeOwner(int $nid): ?array
    {
        return $this->db->row(
            'SELECT nombre, email FROM usuarios WHERE negocio_id = ? AND verificado = 1 ORDER BY id LIMIT 1',
            [$nid]
        );
    }

    public static function formatMoney(float $n): string
    {
        return '$' . number_format($n, $n == floor($n) ? 0 : 2, ',', '.');
    }

    /** @param array<string, mixed> $session */
    private function status(array $session, int $nid): never
    {
        $n = $this->storeRecord($nid);
        $payments = array_map(
            static fn(array $p): array => [
                'monto' => (float)$p['monto'],
                'medio' => $p['medio'],
                'estado' => $p['estado'],
                'ts' => strtotime((string)$p['creado']) * 1000,
            ],
            $this->db->all('SELECT monto, medio, estado, creado FROM pagos WHERE negocio_id = ? ORDER BY id DESC LIMIT 24', [$nid])
        );
        $isOwner = ($session['dueno'] ?? '') !== '';
        Response::ok([
            'monto' => $this->monthlyAmountForStore($nid),
            'precio' => (float)$this->settings->get('precio', '0'),
            'suc' => (float)$this->settings->get('suc', '0'),
            'sucursales' => max(1, (int)$n['sucursales']),
            'estado' => $n['estado'],
            'vence' => $n['prueba_hasta'] ? strtotime((string)$n['prueba_hasta']) * 1000 : null,
            'gracia' => $this->settings->getInt('gracia', 5),
            'auto' => (bool)$n['pago_auto'],
            'mp' => $this->gateway->isConfigured(),
            'email' => $isOwner ? $session['email'] : '',
            'pagos' => $isOwner ? $payments : [],
        ]);
    }

    /** @param array<string, mixed> $session */
    private function createCheckoutLink(array $session, int $nid): never
    {
        if (!$this->gateway->isConfigured()) {
            Response::fail('Todavía no se pueden hacer pagos online. Escribinos a soporte y te pasamos cómo pagar.');
        }
        $this->rateLimiter->hit('mp_link' . $nid, 15, 3600);
        $amount = $this->monthlyAmountForStore($nid);
        if ($amount <= 0) {
            Response::fail('El precio del abono todavía no está definido. Escribinos a soporte.');
        }
        $n = $this->storeRecord($nid);
        $site = $this->config->siteUrl();
        [$code, $resp] = $this->gateway->request('POST', '/checkout/preferences', [
            'items' => [[
                'id' => 'abono',
                'title' => 'CajaRemota · 1 mes · ' . mb_substr((string)$n['nombre'], 0, 60),
                'quantity' => 1,
                'currency_id' => 'ARS',
                'unit_price' => $amount,
            ]],
            'payer' => ['email' => $session['email']],
            'external_reference' => 'cr:' . $nid . ':mes:' . bin2hex(random_bytes(4)),
            'back_urls' => [
                'success' => $site . '/app.html?pago=ok',
                'pending' => $site . '/app.html?pago=pendiente',
                'failure' => $site . '/app.html?pago=error',
            ],
            'auto_return' => 'approved',
            'notification_url' => $site . '/api/mp_aviso.php',
            'statement_descriptor' => 'CAJAREMOTA',
            'metadata' => ['negocio_id' => $nid],
        ]);
        if ($code < 200 || $code >= 300 || empty($resp['init_point'])) {
            Response::fail('Mercado Pago no respondió. Probá de nuevo en un rato.', 502);
        }
        Response::ok(['url' => $resp['init_point'], 'monto' => $amount]);
    }

    /** @param array<string, mixed> $session */
    private function subscribeRecurring(array $session, int $nid): never
    {
        $this->auth->requireOwner($session);
        if (!$this->gateway->isConfigured()) {
            Response::fail('Todavía no se pueden hacer pagos online. Escribinos a soporte y te pasamos cómo pagar.');
        }
        $this->rateLimiter->hit('mp_adherir' . $nid, 10, 3600);
        $amount = $this->monthlyAmountForStore($nid);
        if ($amount <= 0) {
            Response::fail('El precio del abono todavía no está definido. Escribinos a soporte.');
        }
        $email = mb_strtolower(trim($this->request->field('email', 160)));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::fail('Poné el correo con el que entrás a Mercado Pago.');
        }
        $n = $this->storeRecord($nid);
        $rec = ['frequency' => 1, 'frequency_type' => 'months', 'transaction_amount' => $amount, 'currency_id' => 'ARS'];
        $dueTs = $n['prueba_hasta'] ? strtotime((string)$n['prueba_hasta']) : 0;
        if ($dueTs > time() + 3600) {
            $rec['start_date'] = date('Y-m-d\TH:i:s.000P', $dueTs);
        }
        $site = $this->config->siteUrl();
        [$code, $resp] = $this->gateway->request('POST', '/preapproval', [
            'reason' => 'CajaRemota · abono mensual · ' . mb_substr((string)$n['nombre'], 0, 60),
            'external_reference' => 'cr:' . $nid . ':auto',
            'payer_email' => $email,
            'back_url' => $site . '/app.html?pago=auto',
            'auto_recurring' => $rec,
            'status' => 'pending',
        ]);
        if ($code < 200 || $code >= 300 || empty($resp['init_point'])) {
            $msg = (string)($resp['message'] ?? '');
            Response::fail(
                stripos($msg, 'payer') !== false || stripos($msg, 'email') !== false
                    ? 'Mercado Pago no aceptó ese correo. Tiene que ser el correo de tu cuenta de Mercado Pago.'
                    : 'Mercado Pago no respondió. Probá de nuevo en un rato.',
                502
            );
        }
        $this->db->query('UPDATE negocios SET mp_sub = ? WHERE id = ?', [(string)$resp['id'], $nid]);
        Response::ok([
            'url' => $resp['init_point'],
            'monto' => $amount,
            'desde' => isset($rec['start_date']) ? $dueTs * 1000 : null,
        ]);
    }

    /** @param array<string, mixed> $session */
    private function cancelRecurring(array $session, int $nid): never
    {
        $this->auth->requireOwner($session);
        $n = $this->storeRecord($nid);
        if ($n['mp_sub'] !== '' && $this->gateway->isConfigured()) {
            [$code] = $this->gateway->request('PUT', '/preapproval/' . rawurlencode((string)$n['mp_sub']), ['status' => 'cancelled']);
            if ($code !== 200 && $code !== 404) {
                Response::fail('Mercado Pago no respondió. Probá de nuevo en un rato.', 502);
            }
        }
        $this->db->query('UPDATE negocios SET pago_auto = 0 WHERE id = ?', [$nid]);
        $this->db->query('INSERT INTO admin_log (texto) VALUES (?)', ["{$n['nombre']} canceló el débito automático desde la caja."]);
        Response::ok();
    }

    /** @param array<string, mixed> $body */
    private function verifyReturn(int $nid, array $body): never
    {
        if (!$this->gateway->isConfigured()) {
            Response::ok(['acreditado' => false]);
        }
        $this->rateLimiter->hit('mp_verificar' . $nid, 30, 3600);
        $pid = preg_replace('/\D/', '', (string)($body['payment_id'] ?? '')) ?? '';
        $aid = preg_replace('/[^A-Za-z0-9_-]/', '', (string)($body['preapproval_id'] ?? '')) ?? '';
        $res = ['acreditado' => false];
        if ($pid !== '') {
            $p = $this->processPayment($pid, $nid);
            $res['estado_pago'] = $p['status'] ?? '';
            $res['acreditado'] = ($p['status'] ?? '') === 'approved';
        }
        if ($aid !== '') {
            $a = $this->processPreapproval($aid, $nid);
            $res['adhesion'] = $a['status'] ?? '';
        }
        $n = $this->storeRecord($nid);
        Response::ok($res + [
            'vence' => $n['prueba_hasta'] ? strtotime((string)$n['prueba_hasta']) * 1000 : null,
            'estado' => $n['estado'],
            'auto' => (bool)$n['pago_auto'],
        ]);
    }

    /** @return array<string, mixed> */
    private function storeRecord(int $nid): array
    {
        return $this->db->row(
            'SELECT id, nombre, estado, prueba_hasta, pago_auto, mp_sub, sucursales FROM negocios WHERE id = ?',
            [$nid]
        ) ?? [];
    }

    /** @return array<string, mixed> */
    private function processPayment(string $id, int $onlyNid = 0, int $hintNid = 0): array
    {
        if (!preg_match('/^\d{1,20}$/', $id)) {
            return [];
        }
        [$code, $p] = $this->gateway->request('GET', '/v1/payments/' . $id);
        if ($code !== 200 || $p === []) {
            return [];
        }
        $nid = $this->nidFromRef($p['external_reference'] ?? '');
        $auto = str_ends_with((string)($p['external_reference'] ?? ''), ':auto');
        $sub = (string)($p['metadata']['preapproval_id'] ?? $p['preapproval_id'] ?? '');
        if (!$nid && $hintNid) {
            $nid = $hintNid;
            $auto = true;
        }
        if (!$nid && $sub !== '') {
            $n = $this->db->row('SELECT id FROM negocios WHERE mp_sub = ?', [$sub]);
            $nid = $n ? (int)$n['id'] : 0;
            $auto = true;
        }
        if (!$nid || ($onlyNid && $nid !== $onlyNid)) {
            return [];
        }
        $p['_nid'] = $nid;
        $st = $p['status'] ?? '';
        if ($st === 'approved') {
            $p['_nuevo'] = $this->creditPayment($nid, (float)($p['transaction_amount'] ?? 0), $this->methodLabel($p, $auto ? 'débito automático' : ''), (string)$p['id']);
        } elseif (in_array($st, ['refunded', 'charged_back'], true)) {
            $this->db->query("UPDATE pagos SET estado = 'devuelto' WHERE mp_id = ?", [(string)$p['id']]);
            $this->db->query(
                'INSERT INTO admin_log (texto) VALUES (?)',
                ['Mercado Pago: se devolvió el pago ' . $p['id'] . ' (local #' . $nid . '). Revisá el vencimiento de ese cliente.']
            );
        }
        return $p;
    }

    /** @return array<string, mixed> */
    private function processPreapproval(string $id, int $onlyNid = 0): array
    {
        if (!preg_match('/^[A-Za-z0-9_-]{6,64}$/', $id)) {
            return [];
        }
        [$code, $a] = $this->gateway->request('GET', '/preapproval/' . $id);
        if ($code !== 200 || $a === []) {
            return [];
        }
        $nid = $this->nidFromRef($a['external_reference'] ?? '');
        if (!$nid || ($onlyNid && $nid !== $onlyNid)) {
            return [];
        }
        $st = $a['status'] ?? '';
        if ($st === 'authorized') {
            $prev = $this->db->row('SELECT pago_auto, mp_sub, nombre FROM negocios WHERE id = ?', [$nid]);
            $this->db->query('UPDATE negocios SET pago_auto = 1, mp_sub = ? WHERE id = ?', [$id, $nid]);
            if ($prev && (!$prev['pago_auto'] || $prev['mp_sub'] !== $id)) {
                $this->db->query('INSERT INTO admin_log (texto) VALUES (?)', ["Mercado Pago: {$prev['nombre']} activó el débito automático."]);
            }
        } elseif (in_array($st, ['cancelled', 'paused'], true)) {
            $prev = $this->db->row('SELECT pago_auto, nombre FROM negocios WHERE id = ? AND mp_sub = ?', [$nid, $id]);
            if ($prev) {
                $this->db->query('UPDATE negocios SET pago_auto = 0 WHERE id = ?', [$nid]);
                if ($prev['pago_auto']) {
                    $this->db->query(
                        'INSERT INTO admin_log (texto) VALUES (?)',
                        ["Mercado Pago: {$prev['nombre']} " . ($st === 'paused' ? 'pausó' : 'canceló') . ' el débito automático.']
                    );
                }
            }
        }
        $a['_nid'] = $nid;
        return $a;
    }

    private function processAuthorizedPayment(string $id): void
    {
        if (!preg_match('/^\d{1,20}$/', $id)) {
            return;
        }
        [$code, $c] = $this->gateway->request('GET', '/authorized_payments/' . $id);
        if ($code !== 200 || $c === []) {
            return;
        }
        $pid = (string)($c['payment']['id'] ?? '');
        if ($pid === '') {
            return;
        }
        $n = $this->db->row('SELECT id FROM negocios WHERE mp_sub = ?', [(string)($c['preapproval_id'] ?? '')]);
        $this->processPayment($pid, 0, $n ? (int)$n['id'] : 0);
    }

    private function creditPayment(int $nid, float $amount, string $method, string $mpId): bool
    {
        $this->db->beginTransaction();
        $n = $this->db->row('SELECT id, nombre, estado, prueba_hasta FROM negocios WHERE id = ? FOR UPDATE', [$nid]);
        if (!$n) {
            $this->db->rollBack();
            return false;
        }
        if ($mpId !== '' && $this->db->row('SELECT id FROM pagos WHERE mp_id = ? LIMIT 1', [$mpId])) {
            $this->db->rollBack();
            return false;
        }
        $this->db->query(
            'INSERT INTO pagos (negocio_id, local, monto, medio, estado, mp_id) VALUES (?, ?, ?, ?, ?, ?)',
            [$nid, $n['nombre'], $amount, $method, 'aprobado', $mpId]
        );
        $base = max(time(), $n['prueba_hasta'] ? strtotime((string)$n['prueba_hasta']) : 0);
        $until = date('Y-m-d H:i:s', $base + 30 * 86400);
        $status = in_array($n['estado'], ['pausada', 'eliminada'], true) ? $n['estado'] : 'activa';
        $this->db->query(
            "UPDATE negocios SET estado = ?, motivo = CASE WHEN ? = 'activa' THEN '' ELSE motivo END, prueba_hasta = ?, aviso_venc = '' WHERE id = ?",
            [$status, $status, $until, $nid]
        );
        $this->db->query(
            'INSERT INTO admin_log (texto) VALUES (?)',
            [mb_substr("Mercado Pago: {$n['nombre']} pagó " . self::formatMoney($amount) . " ($method). Vence el " . date('d/m/Y', strtotime($until)) . '.', 0, 400)]
        );
        $this->db->commit();

        if ($owner = $this->storeOwner($nid)) {
            @$this->mailer->send(
                (string)$owner['email'],
                'Recibimos tu pago · CajaRemota',
                EmailTemplate::render(
                    '¡Gracias por tu pago!',
                    '<p>Hola ' . htmlspecialchars((string)($owner['nombre'] ?: '')) . ', recibimos tu pago de <b>'
                    . self::formatMoney($amount) . '</b> para <b>' . htmlspecialchars((string)$n['nombre']) . '</b>.</p>'
                    . '<p>Tu caja queda habilitada hasta el <b>' . date('d/m/Y', strtotime($until)) . '</b>.</p>'
                    . '<p style="color:#7a6656;font-size:13px">Comprobante de Mercado Pago: ' . htmlspecialchars($mpId) . '</p>'
                ),
                'Recibimos tu pago de ' . self::formatMoney($amount) . '. Tu caja queda habilitada hasta el ' . date('d/m/Y', strtotime($until)) . '.'
            );
        }
        return true;
    }

    private function nidFromRef(?string $ref): int
    {
        return preg_match('/^cr:(\d+):/', (string)$ref, $m) ? (int)$m[1] : 0;
    }

    /** @param array<string, mixed> $p */
    private function methodLabel(array $p, string $extra = ''): string
    {
        $map = [
            'account_money' => 'dinero en cuenta',
            'debit_card' => 'débito',
            'credit_card' => 'crédito',
            'ticket' => 'efectivo',
            'bank_transfer' => 'transferencia',
            'atm' => 'cajero',
            'prepaid_card' => 'prepaga',
            'digital_currency' => 'Mercado Crédito',
        ];
        $t = $map[$p['payment_type_id'] ?? ''] ?? '';
        return trim('Mercado Pago' . ($extra !== '' ? " · $extra" : '') . ($t !== '' ? " · $t" : ''));
    }
}
