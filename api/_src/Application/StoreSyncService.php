<?php
declare(strict_types=1);

namespace CajaRemota\Application;

use CajaRemota\Domain\Niche\NicheRegistry;
use CajaRemota\Domain\Sync\ConcurrentStoreMerger;
use CajaRemota\Domain\Sync\CostProtector;
use CajaRemota\Domain\Sync\EmployeeSyncPolicy;
use CajaRemota\Http\Response;
use CajaRemota\Infra\Database;
use Throwable;

/**
 * Sincronización de estado del local (productos, ventas, cierres, fiado, sucursales y ajustes).
 */
final class StoreSyncService
{
    private const MAX_PAYLOAD_BYTES = 40 * 1024 * 1024;

    private Database $db;
    private BackupService $backups;
    private EmployeeSyncPolicy $employeePolicy;
    private ConcurrentStoreMerger $merger;
    private NicheRegistry $niches;

    public function __construct(
        Database $db,
        BackupService $backups,
        EmployeeSyncPolicy $employeePolicy,
        ConcurrentStoreMerger $merger,
        NicheRegistry $niches
    ) {
        $this->db = $db;
        $this->backups = $backups;
        $this->employeePolicy = $employeePolicy;
        $this->merger = $merger;
        $this->niches = $niches;
    }

    /**
     * @param array<string, mixed> $session
     * @return array<string, mixed>
     */
    public function getStoreData(array $session, ?int $sinceVersion = null): array
    {
        $nid = (int)$session['nid'];
        if ($sinceVersion !== null && $sinceVersion > 0) {
            $meta = $this->db->row('SELECT version, actualizado FROM datos WHERE negocio_id = ?', [$nid]);
            if ($meta && (int)$meta['version'] === $sinceVersion) {
                return [
                    'rol' => $session['rol'],
                    'sin_cambios' => true,
                    'version' => (int)$meta['version'],
                    'actualizado' => $meta['actualizado'],
                ];
            }
        }

        $d = $this->db->row('SELECT contenido, version, actualizado FROM datos WHERE negocio_id = ?', [$nid]);
        $c = $d ? json_decode((string)$d['contenido'], true) : null;
        if (is_array($c) && ($session['dueno'] ?? '') !== 'entrar') {
            $c = CostProtector::stripCosts($c);
        }

        return [
            'rol' => $session['rol'],
            'contenido' => $c,
            'version' => $d ? (int)$d['version'] : 0,
            'actualizado' => $d['actualizado'] ?? null,
        ];
    }

    /**
     * @param array<string, mixed> $session
     * @param array<string, mixed> $incoming
     * @return array<string, mixed>
     */
    public function saveStoreData(array $session, array $incoming, int $baseVersion): array
    {
        if (!isset($incoming['prods'], $incoming['sales'], $incoming['sucs'])) {
            Response::fail('Datos inválidos.');
        }

        $nid = (int)$session['nid'];
        try {
            $this->backups->saveSnapshot($nid);
        } catch (Throwable $x) {
            error_log('copia ' . $nid . ': ' . $x->getMessage());
        }

        $niche = $this->niches->forBusinessType((string)($session['tipo'] ?? 'Kiosco'));

        $this->db->beginTransaction();
        $act = $this->db->row('SELECT contenido, version FROM datos WHERE negocio_id = ? FOR UPDATE', [$nid]);
        $version = $act ? (int)$act['version'] : 0;
        $merged = false;
        $old = $act ? (json_decode((string)$act['contenido'], true) ?: []) : [];

        if ($old && empty($old['_nuevo'])) {
            if (($session['dueno'] ?? '') === '') {
                $sent = $incoming;
                $applied = $this->employeePolicy->apply($old, $incoming, $baseVersion === $version, $niche);
                $incoming = CostProtector::restoreCosts($old, $applied);
                $merged = ($baseVersion !== $version) || $this->employeePolicy->hasDiverged($incoming, $sent);
            } else {
                if ($baseVersion !== $version) {
                    $incoming = $this->merger->merge($old, $incoming, $niche);
                    $merged = true;
                } else {
                    foreach (($incoming['prods'] ?? []) as $i => $p) {
                        if (!is_array($p)) {
                            continue;
                        }
                        if (isset($p['unit'])) {
                            $incoming['prods'][$i]['unit'] = $niche->sanitizeUnit($p['unit']);
                        }
                        if (array_key_exists('meta', $p)) {
                            $cleanMeta = $niche->sanitizeProductMeta($p['meta']);
                            if ($cleanMeta === null) {
                                unset($incoming['prods'][$i]['meta']);
                            } else {
                                $incoming['prods'][$i]['meta'] = $cleanMeta;
                            }
                        }
                    }
                }
                $incoming = CostProtector::restoreCosts($old, $incoming);
            }
        }

        $json = json_encode($incoming, JSON_UNESCAPED_UNICODE);
        if (!is_string($json) || strlen($json) > self::MAX_PAYLOAD_BYTES) {
            $this->db->rollBack();
            Response::fail('Los datos son demasiado grandes. Escribinos a soporte.');
        }

        $this->db->upsertDatosContenido($nid, $json);
        $newRow = $this->db->row('SELECT version FROM datos WHERE negocio_id = ?', [$nid]);
        $newVersion = (int)($newRow['version'] ?? ($version + 1));
        $branches = is_array($incoming['sucs']) ? count($incoming['sucs']) : 1;
        $this->db->query('UPDATE negocios SET sucursales = ? WHERE id = ?', [max(1, $branches), $nid]);
        $this->db->commit();

        $payload = ['version' => $newVersion];
        if ($merged) {
            $payload['contenido'] = ($session['dueno'] ?? '') === 'entrar'
                ? $incoming
                : CostProtector::stripCosts($incoming);
        }
        return $payload;
    }
}
