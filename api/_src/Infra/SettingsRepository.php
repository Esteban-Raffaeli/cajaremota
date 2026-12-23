<?php
declare(strict_types=1);

namespace CajaRemota\Infra;

use Throwable;

/**
 * Repositorio con caché por request para la tabla `ajustes`.
 */
final class SettingsRepository
{
    private Database $db;
    /** @var array<string, string>|null */
    private ?array $cache = null;

    public function __construct(Database $db)
    {
        $this->db = $db;
    }

    public function get(string $key, int|string $default): int|string
    {
        $this->load();
        if (!isset($this->cache[$key])) {
            return $default;
        }
        return is_int($default) ? (int)$this->cache[$key] : $this->cache[$key];
    }

    public function getInt(string $key, int $default): int
    {
        return (int)$this->get($key, $default);
    }

    /** @param array<string, int|string> $pairs */
    public function setMany(array $pairs): void
    {
        foreach ($pairs as $key => $value) {
            $strVal = (string)$value;
            $this->db->upsertAjuste((string)$key, $strVal);
            if ($this->cache !== null) {
                $this->cache[(string)$key] = $strVal;
            }
        }
    }

    private function load(): void
    {
        if ($this->cache !== null) {
            return;
        }
        $this->cache = [];
        try {
            foreach ($this->db->all('SELECT clave, valor FROM ajustes') as $row) {
                $this->cache[(string)$row['clave']] = (string)$row['valor'];
            }
        } catch (Throwable) {
            // La tabla ajustes puede no existir aún durante instalar.php
        }
    }
}
