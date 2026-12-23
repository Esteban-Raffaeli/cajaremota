<?php
declare(strict_types=1);

namespace CajaRemota\Application;

use CajaRemota\Http\AuthMiddleware;
use CajaRemota\Http\Request;
use CajaRemota\Http\Response;
use CajaRemota\Infra\Database;
use CajaRemota\Infra\Mail\EmailTemplate;
use CajaRemota\Infra\Mail\MailerInterface;
use CajaRemota\Infra\RateLimiter;
use CajaRemota\Infra\SettingsRepository;
use Throwable;

/**
 * Gestión de cuentas de locales, códigos OTP, sesiones y permisos temporales de dueño.
 */
final class AccountService
{
    public const TERMS_VERSION = '2026-12-17';

    private Database $db;
    private RateLimiter $rateLimiter;
    private MailerInterface $mailer;
    private SettingsRepository $settings;
    private AuthMiddleware $auth;
    private Request $request;

    public function __construct(
        Database $db,
        RateLimiter $rateLimiter,
        MailerInterface $mailer,
        SettingsRepository $settings,
        AuthMiddleware $auth,
        Request $request
    ) {
        $this->db = $db;
        $this->rateLimiter = $rateLimiter;
        $this->mailer = $mailer;
        $this->settings = $settings;
        $this->auth = $auth;
        $this->request = $request;
    }

    public function handle(string $action): never
    {
        switch ($action) {
            case 'registro':
                $this->register();
            case 'reenviar':
                $this->resend();
            case 'verificar':
                $this->verify();
            case 'ingresar':
                $this->login();
            case 'yo':
                $this->me();
            case 'clave':
                $this->grantOwnerToken();
            case 'soltar':
                $this->releaseOwnerToken();
            case 'cambiar_clave':
                $this->changePassword();
            case 'salir':
                $this->logout();
            case 'recuperar':
                $this->requestRecovery();
            case 'restablecer':
                $this->resetPassword();
            default:
                Response::fail('Acción desconocida.');
        }
    }

    private function register(): never
    {
        $this->rateLimiter->hit('registro', 8, 3600);
        $in = $this->request->jsonOrPost();
        $email = mb_strtolower($this->request->field('email', 160));
        $local = $this->request->field('local', 120);
        $name = $this->request->field('nombre', 120);
        $wa = $this->request->field('whatsapp', 40);
        $tipo = $this->request->field('tipo', 40) ?: 'Kiosco';
        $usuario = mb_strtolower($this->request->field('usuario', 40));
        $clave = (string)($in['clave'] ?? '');
        $withProducts = !empty($in['productos']);

        if (!$this->isValidEmail($email)) {
            Response::fail('Poné un correo válido.');
        }
        if ($local === '') {
            Response::fail('Poné el nombre de tu local.');
        }
        if (!preg_match('/^[a-z0-9_.-]{3,30}$/', $usuario)) {
            Response::fail('Usuario: de 3 a 30 letras, números, punto, guion o guion bajo.');
        }
        if ($err = $this->validatePassword($clave)) {
            Response::fail($err);
        }
        if (empty($in['acepta'])) {
            Response::fail('Para crear la cuenta tenés que aceptar los Términos y la Política de privacidad.');
        }

        $byEmail = $this->db->row('SELECT * FROM usuarios WHERE email = ?', [$email]);
        $byUser = $this->db->row('SELECT * FROM usuarios WHERE usuario = ?', [$usuario]);
        if ($byEmail && $byEmail['verificado']) {
            Response::fail('Ya hay una cuenta con ese correo. Ingresá o recuperá tu contraseña.');
        }
        if ($byUser && (!$byEmail || (int)$byUser['id'] !== (int)$byEmail['id'])) {
            Response::fail('Ese usuario ya está en uso. Probá con otro.');
        }

        $this->db->beginTransaction();
        if ($byEmail) {
            $this->db->query(
                'UPDATE negocios SET nombre = ?, tipo = ?, whatsapp = ?, acepto_terminos = NOW(), terminos_ver = ? WHERE id = ?',
                [$local, $tipo, $wa, self::TERMS_VERSION, $byEmail['negocio_id']]
            );
            $this->db->query(
                'UPDATE usuarios SET usuario = ?, nombre = ?, clave_hash = ? WHERE id = ?',
                [$usuario, $name, password_hash($clave, PASSWORD_DEFAULT), $byEmail['id']]
            );
            $nid = (int)$byEmail['negocio_id'];
            $uid = (int)$byEmail['id'];
        } else {
            $this->db->query(
                'INSERT INTO negocios (nombre, tipo, whatsapp, acepto_terminos, terminos_ver) VALUES (?, ?, ?, NOW(), ?)',
                [$local, $tipo, $wa, self::TERMS_VERSION]
            );
            $nid = $this->db->lastInsertId();
            $this->db->query(
                'INSERT INTO usuarios (negocio_id, email, usuario, nombre, clave_hash) VALUES (?, ?, ?, ?, ?)',
                [$nid, $email, $usuario, $name, password_hash($clave, PASSWORD_DEFAULT)]
            );
            $uid = $this->db->lastInsertId();
        }

        $initJson = (string)json_encode(
            ['_nuevo' => true, 'productos' => $withProducts, 'local' => $local, 'tipo' => $tipo, 'tel' => $wa],
            JSON_UNESCAPED_UNICODE
        );
        $this->db->upsertDatosInicial($nid, $initJson);
        $this->db->commit();

        $u = $this->db->row('SELECT * FROM usuarios WHERE id = ?', [$uid]);
        $sent = $u ? $this->sendCode($u, 'verificar') : false;
        Response::ok(['email' => $email, 'enviado' => $sent]);
    }

    private function resend(): never
    {
        $this->rateLimiter->hit('reenviar', 5, 900);
        $u = $this->findUser($this->request->field('email', 160));
        if ($u && !$u['verificado']) {
            $this->sendCode($u, 'verificar');
        }
        Response::ok();
    }

    private function verify(): never
    {
        $this->rateLimiter->hit('verificar', 15, 900);
        $u = $this->findUser($this->request->field('email', 160));
        if (!$u) {
            Response::fail('No encontramos esa cuenta.');
        }
        if ($u['verificado']) {
            Response::fail('Tu cuenta ya está activa. Ingresá con tu usuario y contraseña.');
        }
        $code = preg_replace('/\D/', '', $this->request->field('codigo', 10)) ?? '';
        $this->consumeCode($u, 'verificar', $code);
        $this->activateAccount($u);
        $this->openSession($u);
    }

    private function login(): never
    {
        $this->rateLimiter->hit('ingresar', 10, 600);
        $u = $this->findUser($this->request->field('usuario', 160));
        $clave = (string)($this->request->jsonOrPost()['clave'] ?? '');
        if (!$u || !password_verify($clave, (string)$u['clave_hash'])) {
            Response::fail('Usuario o contraseña incorrectos.');
        }
        if (!$u['verificado']) {
            $this->sendCode($u, 'verificar');
            Response::fail('Falta activar tu cuenta. Te mandamos un código a tu correo.', 400, [
                'verificar' => true,
                'email' => $u['email'],
            ]);
        }
        if (password_needs_rehash((string)$u['clave_hash'], PASSWORD_DEFAULT)) {
            $this->db->query(
                'UPDATE usuarios SET clave_hash = ? WHERE id = ?',
                [password_hash($clave, PASSWORD_DEFAULT), $u['id']]
            );
        }
        $this->openSession($u);
    }

    private function me(): never
    {
        $s = $this->auth->requireSession(true);
        Response::ok(
            $this->accountInfo((int)$s['uid']) + [
                'bloqueo' => $s['bloqueo'],
                'avisos' => $this->noticesFor((int)$s['nid']),
            ]
        );
    }

    private function grantOwnerToken(): never
    {
        $s = $this->auth->requireSession(true);
        $this->rateLimiter->hit('clave' . $s['uid'], 10, 600);
        $u = $this->db->row('SELECT clave_hash FROM usuarios WHERE id = ?', [$s['uid']]);
        $clave = (string)($this->request->jsonOrPost()['clave'] ?? '');
        if (!$u || !password_verify($clave, (string)$u['clave_hash'])) {
            Response::fail('Contraseña incorrecta.');
        }
        $mode = $this->request->field('modo', 10) === 'entrar' ? 'entrar' : 'accion';
        $permToken = bin2hex(random_bytes(32));
        $until = date('Y-m-d H:i:s', time() + ($mode === 'entrar' ? 12 : 1) * 3600);
        $this->db->query(
            'UPDATE sesiones SET dueno_hash = ?, dueno_hasta = ?, dueno_modo = ? WHERE id = ?',
            [hash('sha256', $permToken), $until, $mode, $s['sid']]
        );
        Response::ok(['dueno' => $permToken]);
    }

    private function releaseOwnerToken(): never
    {
        $s = $this->auth->requireSession(true);
        $this->db->query(
            "UPDATE sesiones SET dueno_hash = '', dueno_hasta = NULL, dueno_modo = '' WHERE id = ?",
            [$s['sid']]
        );
        Response::ok();
    }

    private function changePassword(): never
    {
        $s = $this->auth->requireSession(true);
        $this->rateLimiter->hit('clave' . $s['uid'], 10, 600);
        $in = $this->request->jsonOrPost();
        $u = $this->db->row('SELECT clave_hash FROM usuarios WHERE id = ?', [$s['uid']]);
        if (!$u || !password_verify((string)($in['actual'] ?? ''), (string)$u['clave_hash'])) {
            Response::fail('La contraseña actual no es correcta.');
        }
        $nueva = (string)($in['nueva'] ?? '');
        if ($err = $this->validatePassword($nueva)) {
            Response::fail($err);
        }
        $this->db->query(
            'UPDATE usuarios SET clave_hash = ? WHERE id = ?',
            [password_hash($nueva, PASSWORD_DEFAULT), $s['uid']]
        );
        Response::ok();
    }

    private function logout(): never
    {
        $s = $this->auth->requireSession(true);
        $this->db->query('DELETE FROM sesiones WHERE id = ?', [$s['sid']]);
        Response::ok();
    }

    private function requestRecovery(): never
    {
        $this->rateLimiter->hit('recuperar', 5, 900);
        $u = $this->findUser($this->request->field('email', 160));
        if ($u) {
            $this->sendCode($u, 'recuperar');
        }
        Response::ok();
    }

    private function resetPassword(): never
    {
        $this->rateLimiter->hit('restablecer', 10, 900);
        $u = $this->findUser($this->request->field('email', 160));
        if (!$u) {
            Response::fail('El código no es correcto. Revisalo y probá de nuevo.');
        }
        $nueva = (string)($this->request->jsonOrPost()['clave'] ?? '');
        if ($err = $this->validatePassword($nueva)) {
            Response::fail($err);
        }
        $code = preg_replace('/\D/', '', $this->request->field('codigo', 10)) ?? '';
        $this->consumeCode($u, 'recuperar', $code);
        $this->db->query(
            'UPDATE usuarios SET clave_hash = ? WHERE id = ?',
            [password_hash($nueva, PASSWORD_DEFAULT), $u['id']]
        );
        if (!$u['verificado']) {
            $this->activateAccount($u);
        }
        $this->db->query('DELETE FROM sesiones WHERE usuario_id = ?', [$u['id']]);
        $this->openSession($u);
    }

    private function isValidEmail(string $email): bool
    {
        return (bool)filter_var($email, FILTER_VALIDATE_EMAIL) && strlen($email) <= 160;
    }

    private function validatePassword(string $pass): ?string
    {
        if (mb_strlen($pass) < 6) {
            return 'La contraseña tiene que tener 6 o más caracteres.';
        }
        if (!preg_match('/\d/', $pass)) {
            return 'La contraseña tiene que tener al menos un número.';
        }
        if (mb_strlen($pass) > 200) {
            return 'La contraseña es demasiado larga.';
        }
        return null;
    }

    /** @param array<string, mixed> $u */
    private function sendCode(array $u, string $type): bool
    {
        $code = str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $expiresAt = date('Y-m-d H:i:s', time() + 20 * 60);
        $this->db->query('UPDATE codigos SET usado = 1 WHERE usuario_id = ? AND tipo = ? AND usado = 0', [$u['id'], $type]);
        $this->db->query(
            'INSERT INTO codigos (usuario_id, tipo, codigo_hash, expira) VALUES (?, ?, ?, ?)',
            [$u['id'], $type, hash('sha256', $u['id'] . ':' . $code), $expiresAt]
        );
        $isVerify = $type === 'verificar';
        $subject = $isVerify ? 'Tu código para activar CajaRemota' : 'Tu código para cambiar la contraseña';
        $html = EmailTemplate::render(
            $isVerify ? '¡Bienvenido a CajaRemota!' : 'Cambiá tu contraseña',
            '<p style="font-size:15.5px;line-height:1.5">Hola '
            . htmlspecialchars((string)($u['nombre'] ?: ''), ENT_QUOTES, 'UTF-8') . ', '
            . ($isVerify
                ? 'escribí este código para activar tu cuenta y arrancar tu mes gratis:'
                : 'escribí este código para elegir una contraseña nueva:')
            . '</p>'
            . '<div style="font-size:34px;font-weight:800;letter-spacing:10px;background:#f7ead6;border-radius:14px;padding:16px;text-align:center;margin:16px 0">'
            . $code . '</div><p style="color:#7a6656;font-size:14px">Vence en 20 minutos.</p>'
        );
        return $this->mailer->send((string)$u['email'], $subject . ': ' . $code, $html);
    }

    /** @param array<string, mixed> $u */
    private function consumeCode(array $u, string $type, string $code): void
    {
        $c = $this->db->row(
            'SELECT * FROM codigos WHERE usuario_id = ? AND tipo = ? AND usado = 0 ORDER BY id DESC LIMIT 1',
            [$u['id'], $type]
        );
        if (!$c || strtotime((string)$c['expira']) < time()) {
            Response::fail('El código venció. Pedí uno nuevo.');
        }
        if ((int)$c['intentos'] >= 5) {
            Response::fail('Te equivocaste muchas veces. Pedí un código nuevo.');
        }
        if (!hash_equals((string)$c['codigo_hash'], hash('sha256', $u['id'] . ':' . $code))) {
            $this->db->query('UPDATE codigos SET intentos = intentos + 1 WHERE id = ?', [$c['id']]);
            Response::fail('El código no es correcto. Revisalo y probá de nuevo.');
        }
        $this->db->query('UPDATE codigos SET usado = 1 WHERE id = ?', [$c['id']]);
    }

    /** @param array<string, mixed> $u */
    private function activateAccount(array $u): void
    {
        $trialDays = max(1, $this->settings->getInt('prueba', 30));
        $trialUntil = date('Y-m-d H:i:s', time() + $trialDays * 86400);
        $this->db->query('UPDATE usuarios SET verificado = 1 WHERE id = ?', [$u['id']]);
        $this->db->query("UPDATE negocios SET estado = 'prueba', prueba_hasta = ? WHERE id = ?", [$trialUntil, $u['negocio_id']]);
    }

    /** @param array<string, mixed> $u */
    private function openSession(array $u): never
    {
        $role = $this->request->field('vista', 10) === 'dueno' ? 'dueno' : 'caja';
        $token = bin2hex(random_bytes(32));
        $expira = date('Y-m-d H:i:s', time() + 90 * 86400);
        $this->db->query(
            'INSERT INTO sesiones (usuario_id, negocio_id, token_hash, dispositivo, rol, expira) VALUES (?, ?, ?, ?, ?, ?)',
            [$u['id'], $u['negocio_id'], hash('sha256', $token), $this->request->userAgent(), $role, $expira]
        );
        $this->db->query('UPDATE usuarios SET ultimo_ingreso = NOW() WHERE id = ?', [$u['id']]);
        Response::ok(['token' => $token] + $this->accountInfo((int)$u['id']));
    }

    /** @return array<string, mixed> */
    private function accountInfo(int $uid): array
    {
        $r = $this->db->row(
            'SELECT u.nombre, u.email, u.usuario, n.id negocio_id, n.nombre negocio, n.tipo, n.estado, n.prueba_hasta, n.sucursales
             FROM usuarios u JOIN negocios n ON n.id = u.negocio_id WHERE u.id = ?',
            [$uid]
        );
        if (!$r) {
            return ['cuenta' => null];
        }
        $days = $r['prueba_hasta'] ? max(0, (int)ceil((strtotime((string)$r['prueba_hasta']) - time()) / 86400)) : 0;
        return [
            'cuenta' => [
                'negocio_id' => (int)$r['negocio_id'],
                'nombre' => $r['nombre'],
                'email' => $r['email'],
                'usuario' => $r['usuario'],
                'negocio' => $r['negocio'],
                'tipo' => $r['tipo'],
                'estado' => $r['estado'],
                'dias_prueba' => $r['estado'] === 'prueba' ? $days : null,
                'vence' => $r['prueba_hasta'] ? strtotime((string)$r['prueba_hasta']) * 1000 : null,
                'sucursales' => (int)$r['sucursales'],
            ],
        ];
    }

    /** @return array<int, array<string, mixed>> */
    private function noticesFor(int $nid): array
    {
        $out = [];
        try {
            $rows = $this->db->all('SELECT id, tipo, asunto, cuerpo, destino, creado FROM avisos WHERE app = 1 ORDER BY id DESC LIMIT 40');
            foreach ($rows as $a) {
                $dest = json_decode((string)$a['destino'], true) ?: [];
                if (!in_array($nid, $dest, true)) {
                    continue;
                }
                $out[] = [
                    'id' => 'a' . $a['id'],
                    'icon' => explode(' ', (string)$a['tipo'])[0],
                    'title' => $a['asunto'],
                    'text' => $a['cuerpo'],
                    'ts' => (strtotime((string)$a['creado']) ?: time()) * 1000,
                ];
                if (count($out) >= 10) {
                    break;
                }
            }
        } catch (Throwable) {
        }
        return array_reverse($out);
    }

    /** @return array<string, mixed>|null */
    private function findUser(string $identifier): ?array
    {
        $lower = mb_strtolower($identifier);
        return $this->db->row('SELECT * FROM usuarios WHERE email = ? OR usuario = ? LIMIT 1', [$lower, $lower]);
    }
}
