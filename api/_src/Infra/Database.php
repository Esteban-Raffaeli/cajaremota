<?php
declare(strict_types=1);

namespace CajaRemota\Infra;

use CajaRemota\Http\Response;
use PDO;
use PDOStatement;
use Throwable;

/**
 * Abstracción PDO con soporte transparente para MySQL (producción) y SQLite (pruebas locales).
 */
final class Database
{
    private Config $config;
    private ?PDO $pdo = null;
    private string $driver;

    public function __construct(Config $config)
    {
        $this->config = $config;
        $this->driver = $config->string('db_driver', 'mysql');
    }

    public function driver(): string
    {
        return $this->driver;
    }

    public function isSqlite(): bool
    {
        return $this->driver === 'sqlite';
    }

    public function hasConfig(): bool
    {
        if ($this->isSqlite()) {
            return $this->config->string('db_sqlite') !== '';
        }
        return $this->config->string('db_nombre') !== '' && $this->config->string('db_usuario') !== '';
    }

    public function pdo(): PDO
    {
        if ($this->pdo !== null) {
            return $this->pdo;
        }

        try {
            if ($this->isSqlite()) {
                $sqlitePath = $this->config->string('db_sqlite');
                $pdo = new PDO(
                    'sqlite:' . $sqlitePath,
                    null,
                    null,
                    [
                        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    ]
                );
                $pdo->sqliteCreateFunction('NOW', static fn(): string => date('Y-m-d H:i:s'), 0);
                $pdo->sqliteCreateFunction('UNIX_TIMESTAMP', static fn(?string $d = null): int => $d ? (strtotime($d) ?: 0) : time(), 1);
                $pdo->exec('PRAGMA foreign_keys = ON');
            } else {
                $dsn = 'mysql:host=' . $this->config->string('db_host', 'localhost')
                    . ';dbname=' . $this->config->string('db_nombre')
                    . ';charset=utf8mb4';
                $pdo = new PDO(
                    $dsn,
                    $this->config->string('db_usuario'),
                    $this->config->string('db_clave'),
                    [
                        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                        PDO::ATTR_EMULATE_PREPARES => false,
                    ]
                );
                $pdo->exec("SET time_zone = '-03:00'");
            }
            $this->pdo = $pdo;
        } catch (Throwable $t) {
            error_log('CajaRemota DB: ' . $t->getMessage());
            Response::fail('No pudimos conectar con la base de datos. Probá de nuevo en un rato.', 503);
        }

        return $this->pdo;
    }

    /** @param array<int|string, mixed> $params */
    public function query(string $sql, array $params = []): PDOStatement
    {
        $sqlToRun = $this->isSqlite() ? $this->adaptSqlForSqlite($sql) : $sql;
        $stmt = $this->pdo()->prepare($sqlToRun);
        $stmt->execute($params);
        return $stmt;
    }

    /** @param array<int|string, mixed> $params */
    public function row(string $sql, array $params = []): ?array
    {
        $row = $this->query($sql, $params)->fetch();
        return is_array($row) ? $row : null;
    }

    /** @param array<int|string, mixed> $params @return array<int, array<string, mixed>> */
    public function all(string $sql, array $params = []): array
    {
        return $this->query($sql, $params)->fetchAll();
    }

    public function beginTransaction(): void
    {
        $this->pdo()->beginTransaction();
    }

    public function commit(): void
    {
        $this->pdo()->commit();
    }

    public function rollBack(): void
    {
        if ($this->pdo !== null && $this->pdo->inTransaction()) {
            $this->pdo()->rollBack();
        }
    }

    public function lastInsertId(): int
    {
        return (int)$this->pdo()->lastInsertId();
    }

    public function upsertDatosInicial(int $nid, string $json): void
    {
        if ($this->isSqlite()) {
            $existing = $this->row('SELECT version FROM datos WHERE negocio_id = ?', [$nid]);
            if (!$existing) {
                $this->query('INSERT INTO datos (negocio_id, contenido) VALUES (?, ?)', [$nid, $json]);
            } elseif ((int)$existing['version'] === 1) {
                $this->query('UPDATE datos SET contenido = ? WHERE negocio_id = ?', [$json, $nid]);
            }
            return;
        }
        $this->query(
            'INSERT INTO datos (negocio_id, contenido) VALUES (?, ?) ON DUPLICATE KEY UPDATE contenido = IF(version = 1, VALUES(contenido), contenido)',
            [$nid, $json]
        );
    }

    public function upsertDatosContenido(int $nid, string $json): void
    {
        if ($this->isSqlite()) {
            $this->query(
                'INSERT INTO datos (negocio_id, contenido) VALUES (?, ?) ON CONFLICT(negocio_id) DO UPDATE SET contenido = excluded.contenido, version = version + 1, actualizado = NOW()',
                [$nid, $json]
            );
            return;
        }
        $this->query(
            'INSERT INTO datos (negocio_id, contenido, version) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE contenido = VALUES(contenido), version = version + 1',
            [$nid, $json]
        );
    }

    public function upsertAjuste(string $clave, string $valor): void
    {
        if ($this->isSqlite()) {
            $this->query(
                'INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor',
                [$clave, $valor]
            );
            return;
        }
        $this->query(
            'INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)',
            [$clave, $valor]
        );
    }

    private function adaptSqlForSqlite(string $sql): string
    {
        $sql = str_replace([' FOR UPDATE', 'INSERT IGNORE'], ['', 'INSERT OR IGNORE'], $sql);
        $sql = preg_replace_callback(
            '/DATE_ADD\(NOW\(\),\s*INTERVAL\s+(\d+)\s+(DAY|MINUTE)\)/i',
            static fn(array $m): string => "'" . date('Y-m-d H:i:s', strtotime("+{$m[1]} {$m[2]}")) . "'",
            $sql
        ) ?? $sql;
        return $sql;
    }
}
