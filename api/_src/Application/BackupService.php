<?php
declare(strict_types=1);

namespace CajaRemota\Application;

use CajaRemota\Http\Response;
use CajaRemota\Infra\Database;
use Throwable;

/**
 * Copias de seguridad diarias y manuales comprimidas por negocio.
 */
final class BackupService
{
    public const RETENTION_DAYS = 30;
    public const MAX_MANUAL_COPIES = 20;

    private Database $db;

    public function __construct(Database $db)
    {
        $this->db = $db;
    }

    public function saveSnapshot(int $nid, string $type = 'diaria', string $reason = ''): int
    {
        $key = $type === 'diaria' ? 'd' . date('Y-m-d') : 'm' . date('YmdHis') . bin2hex(random_bytes(2));
        if ($type === 'diaria' && $this->db->row('SELECT id FROM copias WHERE negocio_id = ? AND clave = ?', [$nid, $key])) {
            return 0;
        }
        $d = $this->db->row('SELECT contenido FROM datos WHERE negocio_id = ?', [$nid]);
        if (!$d) {
            return 0;
        }
        $c = json_decode((string)$d['contenido'], true);
        if (!is_array($c) || !empty($c['_nuevo']) || !isset($c['prods'])) {
            return 0;
        }

        $stmt = $this->db->query(
            'INSERT IGNORE INTO copias (negocio_id, clave, tipo, motivo, productos, ventas, contenido, creada) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $nid,
                $key,
                $type,
                mb_substr($reason, 0, 120),
                count($c['prods']),
                count($c['sales'] ?? []),
                gzcompress((string)$d['contenido'], 6),
                date('Y-m-d H:i:s'),
            ]
        );
        if ($stmt->rowCount() === 0) {
            return 0;
        }

        $id = $this->db->lastInsertId();
        if ($type !== 'diaria') {
            $extras = $this->db->all(
                "SELECT id FROM copias WHERE negocio_id = ? AND tipo <> 'diaria' ORDER BY id DESC LIMIT 100 OFFSET " . self::MAX_MANUAL_COPIES,
                [$nid]
            );
            foreach ($extras as $x) {
                $this->db->query('DELETE FROM copias WHERE id = ?', [$x['id']]);
            }
        }
        return $id;
    }

    /** @return array<int, array<string, mixed>> */
    public function listSnapshots(int $nid): array
    {
        $rows = $this->db->all(
            'SELECT id, tipo, motivo, productos, ventas, creada FROM copias WHERE negocio_id = ? ORDER BY creada DESC, id DESC LIMIT 60',
            [$nid]
        );
        return array_map(static fn(array $c): array => [
            'id' => (int)$c['id'],
            'tipo' => $c['tipo'],
            'motivo' => $c['motivo'],
            'productos' => (int)$c['productos'],
            'ventas' => (int)$c['ventas'],
            'ts' => strtotime((string)$c['creada']) * 1000,
        ], $rows);
    }

    /** @return array{contenido: array<string, mixed>, ts: int} */
    public function getSnapshotContent(int $nid, int $copyId): array
    {
        $c = $this->db->row('SELECT contenido, creada FROM copias WHERE id = ? AND negocio_id = ?', [$copyId, $nid]);
        if (!$c) {
            Response::fail('No encontramos esa copia.', 404);
        }
        $uncompressed = @gzuncompress((string)$c['contenido']);
        $decoded = is_string($uncompressed) ? json_decode($uncompressed, true) : null;
        if (!is_array($decoded)) {
            Response::fail('Esa copia está dañada. Probá con otra.', 500);
        }
        return [
            'contenido' => $decoded,
            'ts' => strtotime((string)$c['creada']) * 1000,
        ];
    }

    /** @return array{0: int, 1: int, 2: int} [creadas, borradas, fallas] */
    public function runDailyBackups(): array
    {
        $created = 0;
        $failures = 0;
        $pending = $this->db->all(
            "SELECT d.negocio_id FROM datos d
             WHERE d.actualizado > COALESCE((SELECT MAX(c.creada) FROM copias c WHERE c.negocio_id = d.negocio_id AND c.tipo = 'diaria'), '2000-01-01')"
        );
        foreach ($pending as $row) {
            try {
                if ($this->saveSnapshot((int)$row['negocio_id']) > 0) {
                    $created++;
                }
            } catch (Throwable $e) {
                $failures++;
                error_log('copia ' . $row['negocio_id'] . ': ' . $e->getMessage());
            }
        }

        $cutoff = date('Y-m-d H:i:s', time() - self::RETENTION_DAYS * 86400);
        $deleted = $this->db->query(
            'DELETE FROM copias
             WHERE id NOT IN (SELECT ult FROM (SELECT MAX(id) ult FROM copias GROUP BY negocio_id) t)
               AND creada < ?',
            [$cutoff]
        )->rowCount();

        return [$created, $deleted, $failures];
    }
}
