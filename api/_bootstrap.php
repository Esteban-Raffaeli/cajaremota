<?php
declare(strict_types=1);

namespace CajaRemota;

use CajaRemota\Application\AccountService;
use CajaRemota\Application\AdminService;
use CajaRemota\Application\BackupService;
use CajaRemota\Application\BillingService;
use CajaRemota\Application\StoreSyncService;
use CajaRemota\Application\SubscriptionReminderService;
use CajaRemota\Application\SupportService;
use CajaRemota\Domain\Niche\NicheRegistry;
use CajaRemota\Domain\Subscription\SubscriptionPolicy;
use CajaRemota\Domain\Sync\ConcurrentStoreMerger;
use CajaRemota\Domain\Sync\EmployeeSyncPolicy;
use CajaRemota\Http\AuthMiddleware;
use CajaRemota\Http\Request;
use CajaRemota\Infra\Config;
use CajaRemota\Infra\Database;
use CajaRemota\Infra\Mail\FileMailer;
use CajaRemota\Infra\Mail\MailerInterface;
use CajaRemota\Infra\Mail\SmtpMailer;
use CajaRemota\Infra\Payment\MercadoPagoClient;
use CajaRemota\Infra\Payment\PaymentGatewayInterface;
use CajaRemota\Infra\RateLimiter;
use CajaRemota\Infra\SettingsRepository;

spl_autoload_register(static function (string $class): void {
    $prefix = 'CajaRemota\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }
    $rel = str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
    $file = __DIR__ . '/_src/' . $rel;
    if (is_file($file)) {
        require $file;
    }
});

if (PHP_SAPI !== 'cli') {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
}

/**
 * Contenedor de composición ligero (Composition Root) con instanciación perezosa.
 */
final class App
{
    private Config $config;
    private ?Request $request = null;
    private ?Database $db = null;
    private ?SettingsRepository $settings = null;
    private ?RateLimiter $rateLimiter = null;
    private ?MailerInterface $mailer = null;
    private ?PaymentGatewayInterface $gateway = null;
    private ?SubscriptionPolicy $subscriptionPolicy = null;
    private ?NicheRegistry $nicheRegistry = null;
    private ?AuthMiddleware $auth = null;
    private ?BackupService $backups = null;

    public function __construct(?Config $config = null)
    {
        $this->config = $config ?? Config::fromDefaultPaths();
        date_default_timezone_set($this->config->timezone());
    }

    public function config(): Config
    {
        return $this->config;
    }

    public function request(): Request
    {
        return $this->request ??= new Request();
    }

    public function db(): Database
    {
        return $this->db ??= new Database($this->config);
    }

    public function settings(): SettingsRepository
    {
        return $this->settings ??= new SettingsRepository($this->db());
    }

    public function rateLimiter(): RateLimiter
    {
        return $this->rateLimiter ??= new RateLimiter($this->db(), $this->request());
    }

    public function mailer(): MailerInterface
    {
        if ($this->mailer === null) {
            $this->mailer = $this->config->string('mail_driver', 'smtp') === 'file'
                ? new FileMailer($this->config)
                : new SmtpMailer($this->config);
        }
        return $this->mailer;
    }

    public function gateway(): PaymentGatewayInterface
    {
        return $this->gateway ??= new MercadoPagoClient($this->config);
    }

    public function subscriptionPolicy(): SubscriptionPolicy
    {
        return $this->subscriptionPolicy ??= new SubscriptionPolicy();
    }

    public function nicheRegistry(): NicheRegistry
    {
        return $this->nicheRegistry ??= new NicheRegistry();
    }

    public function auth(): AuthMiddleware
    {
        return $this->auth ??= new AuthMiddleware(
            $this->db(),
            $this->config,
            $this->settings(),
            $this->subscriptionPolicy(),
            $this->request()
        );
    }

    public function backups(): BackupService
    {
        return $this->backups ??= new BackupService($this->db());
    }

    public function accounts(): AccountService
    {
        return new AccountService(
            $this->db(),
            $this->rateLimiter(),
            $this->mailer(),
            $this->settings(),
            $this->auth(),
            $this->request()
        );
    }

    public function storeSync(): StoreSyncService
    {
        return new StoreSyncService(
            $this->db(),
            $this->backups(),
            new EmployeeSyncPolicy(),
            new ConcurrentStoreMerger(),
            $this->nicheRegistry()
        );
    }

    public function billing(): BillingService
    {
        return new BillingService(
            $this->db(),
            $this->config,
            $this->settings(),
            $this->subscriptionPolicy(),
            $this->gateway(),
            $this->mailer(),
            $this->rateLimiter(),
            $this->auth(),
            $this->request()
        );
    }

    public function reminders(): SubscriptionReminderService
    {
        return new SubscriptionReminderService(
            $this->db(),
            $this->config,
            $this->backups(),
            $this->billing(),
            $this->mailer()
        );
    }

    public function support(): SupportService
    {
        return new SupportService(
            $this->db(),
            $this->config,
            $this->mailer(),
            $this->rateLimiter(),
            $this->request()
        );
    }

    public function admin(): AdminService
    {
        return new AdminService(
            $this->db(),
            $this->config,
            $this->rateLimiter(),
            $this->mailer(),
            $this->settings(),
            $this->auth(),
            $this->request()
        );
    }
}
