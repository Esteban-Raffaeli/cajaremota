<?php
declare(strict_types=1);

namespace CajaRemota\Http;

use CajaRemota\Domain\Subscription\SubscriptionPolicy;
use CajaRemota\Infra\Config;
use CajaRemota\Infra\Database;
use CajaRemota\Infra\SettingsRepository;

/**
 * Autenticación de clientes (caja / dueño) y administradores del SaaS.
 */
final class AuthMiddleware
{
    private Database $db;
    private Config $config;
    private SettingsRepository $settings;
    private SubscriptionPolicy $subscriptionPolicy;
    private Request $request;

    public function __construct(
        Database $db,
        Config $config,
        SettingsRepository $settings,
        SubscriptionPolicy $subscriptionPolicy,
        Request $request
    ) {
        $this->db = $db;
        $this->config = $config;
        $this->settings = $settings;
        $this->subscriptionPolicy = $subscriptionPolicy;
        $this->request = $request;
    }

    /** @return array<string, mixed> */
    public function requireSession(bool $allowBlocked = false): array
    {
        $token = $this->request->bearerToken();
        if ($token === null) {
            Response::fail('Tenés que iniciar sesión.', 401);
        }

        $s = $this->db->row(
            'SELECT s.id sid, s.expira, u.id uid, u.nombre, u.email, u.usuario, n.id nid, n.nombre negocio, n.tipo, n.estado, n.prueba_hasta, n.creado,
                    s.rol, s.dueno_hash, s.dueno_hasta, s.dueno_modo
             FROM sesiones s
             JOIN usuarios u ON u.id = s.usuario_id
             JOIN negocios n ON n.id = s.negocio_id
             WHERE s.token_hash = ?',
            [hash('sha256', $token)]
        );

        if (!$s || strtotime((string)$s['expira']) < time()) {
            Response::fail('Tu sesión venció. Volvé a ingresar.', 401);
        }

        $newExp = date('Y-m-d H:i:s', time() + 90 * 86400);
        $this->db->query('UPDATE sesiones SET usado = NOW(), expira = ? WHERE id = ?', [$newExp, $s['sid']]);

        $s['bloqueo'] = $this->subscriptionPolicy->evaluateBlock($s, $this->db, $this->settings);
        $s['dueno'] = $this->resolveOwnerPermission($s);

        if ($s['bloqueo'] !== null && !$allowBlocked) {
            Response::send(false, [
                'error' => $s['bloqueo'],
                'bloqueada' => true,
                'estado' => $s['estado'],
            ], 402);
        }

        return $s;
    }

    /** @param array<string, mixed> $session */
    public function requireOwner(array $session, bool $fullOwnerMode = false): void
    {
        if (($session['dueno'] ?? '') === '') {
            Response::fail('Para eso hace falta la contraseña del dueño.', 403);
        }
        if ($fullOwnerMode && $session['dueno'] !== 'entrar') {
            Response::fail('Para ver una copia entrá como dueño.', 403);
        }
    }

    public function requireAdmin(): string
    {
        $token = $this->request->bearerToken();
        if ($token === null) {
            Response::fail('Tenés que iniciar sesión.', 401);
        }

        $s = $this->db->row(
            'SELECT id, email, expira FROM admin_sesiones WHERE token_hash = ?',
            [hash('sha256', $token)]
        );
        if (
            !$s
            || strtotime((string)$s['expira']) < time()
            || !in_array(mb_strtolower((string)$s['email']), $this->config->admins(), true)
        ) {
            Response::fail('Tu sesión de administrador venció. Volvé a ingresar.', 401);
        }

        return (string)$s['email'];
    }

    /** @param array<string, mixed> $session */
    private function resolveOwnerPermission(array $session): string
    {
        if (($session['rol'] ?? '') === 'dueno') {
            return 'entrar';
        }
        $header = $this->request->header('X-Dueno');
        if ($header === '') {
            return '';
        }
        if (
            ($session['dueno_hash'] ?? '') === ''
            || empty($session['dueno_hasta'])
            || strtotime((string)$session['dueno_hasta']) < time()
            || !hash_equals((string)$session['dueno_hash'], hash('sha256', $header))
        ) {
            Response::fail('Escribí de nuevo la contraseña del dueño.', 403, ['dueno_vencido' => true]);
        }
        if (($session['dueno_modo'] ?? '') === 'entrar') {
            $this->db->query(
                'UPDATE sesiones SET dueno_hasta = ? WHERE id = ?',
                [date('Y-m-d H:i:s', time() + 12 * 3600), $session['sid']]
            );
            return 'entrar';
        }
        return 'accion';
    }
}
