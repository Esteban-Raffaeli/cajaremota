<?php
declare(strict_types=1);

namespace CajaRemota\Application;

use CajaRemota\Infra\Config;
use CajaRemota\Infra\Database;
use CajaRemota\Infra\Mail\EmailTemplate;
use CajaRemota\Infra\Mail\MailerInterface;
use Throwable;

/**
 * Cron diario: genera backups diarios y envía recordatorios de vencimiento.
 */
final class SubscriptionReminderService
{
    private Database $db;
    private Config $config;
    private BackupService $backups;
    private BillingService $billing;
    private MailerInterface $mailer;

    public function __construct(
        Database $db,
        Config $config,
        BackupService $backups,
        BillingService $billing,
        MailerInterface $mailer
    ) {
        $this->db = $db;
        $this->config = $config;
        $this->backups = $backups;
        $this->billing = $billing;
        $this->mailer = $mailer;
    }

    public function run(): void
    {
        try {
            [$created, $deleted, $failures] = $this->backups->runDailyBackups();
            echo "Copias de seguridad: $created · viejas borradas: $deleted"
                . ($failures ? " · CON ERROR: $failures" : '') . "\n";
        } catch (Throwable $e) {
            echo 'Copias de seguridad: error ' . $e->getMessage() . "\n";
        }

        $sent = 0;
        $maxDue = date('Y-m-d H:i:s', time() + 4 * 86400);
        $minDue = date('Y-m-d H:i:s', time() - 10 * 86400);
        $list = $this->db->all(
            "SELECT id, nombre, estado, prueba_hasta, aviso_venc FROM negocios
             WHERE estado IN ('prueba', 'activa', 'morosa') AND pago_auto = 0 AND prueba_hasta IS NOT NULL
               AND prueba_hasta < ? AND prueba_hasta > ?",
            [$maxDue, $minDue]
        );

        $site = $this->config->siteUrl();
        foreach ($list as $n) {
            $dueTs = strtotime((string)$n['prueba_hasta']);
            $days = (int)ceil(($dueTs - time()) / 86400);
            $stage = $days > 1 ? 'd3' : 'd0';
            $mark = date('Y-m-d', $dueTs) . '|' . $stage;
            if ($n['aviso_venc'] === $mark) {
                continue;
            }
            if ($stage === 'd3' && $n['aviso_venc'] === date('Y-m-d', $dueTs) . '|d0') {
                continue;
            }
            $owner = $this->billing->storeOwner((int)$n['id']);
            if (!$owner) {
                continue;
            }
            $amount = $this->billing->monthlyAmountForStore((int)$n['id']);
            $isTrial = $n['estado'] === 'prueba';
            $dateStr = date('d/m/Y', $dueTs);
            if ($stage === 'd3') {
                $subject = ($isTrial ? 'Tu prueba gratis termina el ' : 'Tu abono vence el ') . $dateStr;
                $txt = ($isTrial ? 'Tu mes de prueba de CajaRemota termina el ' : 'Tu abono de CajaRemota vence el ') . "<b>$dateStr</b>.";
            } else {
                $subject = $dueTs > time() ? 'Tu abono vence hoy' : 'Tu abono está vencido';
                $txt = $dueTs > time()
                    ? 'Tu abono de CajaRemota vence <b>hoy</b>.'
                    : "Tu abono de CajaRemota venció el <b>$dateStr</b>. Pagalo para que la caja no se bloquee: tus datos están guardados.";
            }
            $html = '<p>Hola ' . htmlspecialchars((string)($owner['nombre'] ?: '')) . ',</p><p>' . $txt . '</p>'
                . ($amount > 0 ? '<p>El abono de <b>' . htmlspecialchars((string)$n['nombre']) . '</b> es de <b>' . BillingService::formatMoney($amount) . '</b> por mes.</p>' : '')
                . '<p>Para pagar, abrí la caja y entrá a <b>Ajustes → Plan y pago</b>. Podés pagar con dinero en cuenta, débito, crédito o efectivo, o activar el débito automático para no tener que acordarte.</p>'
                . '<p><a href="' . $site . '/app.html" style="display:inline-block;background:#e63b2e;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:700">Abrir mi caja</a></p>';

            $plain = strip_tags(str_replace('</p>', "\n", $html));
            if ($this->mailer->send((string)$owner['email'], $subject . ' · CajaRemota', EmailTemplate::render($subject, $html), $plain)) {
                $this->db->query('UPDATE negocios SET aviso_venc = ? WHERE id = ?', [$mark, $n['id']]);
                $sent++;
            }
        }
        echo "Recordatorios enviados: $sent\n";
    }
}
