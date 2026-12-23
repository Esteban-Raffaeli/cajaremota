<?php
declare(strict_types=1);

namespace CajaRemota\Domain\Subscription;

use CajaRemota\Infra\Database;
use CajaRemota\Infra\SettingsRepository;

/**
 * Reglas de negocio de suscripciones, vencimientos, períodos de gracia y bloqueo.
 */
final class SubscriptionPolicy
{
    public const STATUS_TRIAL = 'prueba';
    public const STATUS_ACTIVE = 'activa';
    public const STATUS_PAST_DUE = 'morosa';
    public const STATUS_PAUSED = 'pausada';
    public const STATUS_CANCELLED = 'cancelada';
    public const STATUS_DELETED = 'eliminada';

    /** @return string[] */
    public static function validAdminStatuses(): array
    {
        return [
            self::STATUS_TRIAL,
            self::STATUS_ACTIVE,
            self::STATUS_PAST_DUE,
            self::STATUS_PAUSED,
            self::STATUS_CANCELLED,
        ];
    }

    public function monthlyAmount(int $branches, SettingsRepository $settings): float
    {
        $sucs = max(1, $branches);
        $base = (float)$settings->get('precio', '0');
        $extra = (float)$settings->get('suc', '0');
        return round($base + max(0, $sucs - 1) * $extra, 2);
    }

    /**
     * Evalúa si una cuenta puede operar o si pasó a pago pendiente / bloqueada.
     * Actualiza la DB cuando falta fecha de prueba o cuando venció el período activo.
     *
     * @param array<string, mixed> $session
     */
    public function evaluateBlock(array &$session, Database $db, SettingsRepository $settings): ?string
    {
        if (empty($session['prueba_hasta']) && in_array($session['estado'], [self::STATUS_TRIAL, self::STATUS_ACTIVE], true)) {
            $trialDays = max(1, $settings->getInt('prueba', 30));
            $session['prueba_hasta'] = date('Y-m-d H:i:s', strtotime((string)$session['creado']) + $trialDays * 86400);
            $db->query(
                'UPDATE negocios SET prueba_hasta = ? WHERE id = ? AND prueba_hasta IS NULL',
                [$session['prueba_hasta'], $session['nid']]
            );
        }

        $dueTs = !empty($session['prueba_hasta']) ? strtotime((string)$session['prueba_hasta']) : null;
        if ($dueTs && $dueTs < time() && in_array($session['estado'], [self::STATUS_TRIAL, self::STATUS_ACTIVE], true)) {
            $session['era_prueba'] = $session['estado'] === self::STATUS_TRIAL;
            $db->query("UPDATE negocios SET estado = 'morosa' WHERE id = ?", [$session['nid']]);
            $session['estado'] = self::STATUS_PAST_DUE;
        }

        $graceSeconds = $settings->getInt('gracia', 5) * 86400;
        return match ($session['estado']) {
            self::STATUS_PAUSED => 'Tu cuenta está pausada. Escribinos a soporte para reactivarla.',
            self::STATUS_DELETED => 'Esta cuenta fue dada de baja.',
            self::STATUS_CANCELLED => (!$dueTs || $dueTs <= time())
                ? 'Tu suscripción está cancelada. Escribinos a soporte si querés volver.'
                : null,
            self::STATUS_PAST_DUE => ($dueTs && ($dueTs + $graceSeconds) < time())
                ? 'Tu período terminó y todavía no registramos el pago. Pagá tu abono para seguir usando la caja: tus datos están guardados.'
                : null,
            default => null,
        };
    }
}
