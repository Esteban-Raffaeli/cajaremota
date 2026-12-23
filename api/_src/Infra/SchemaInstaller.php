<?php
declare(strict_types=1);

namespace CajaRemota\Infra;

use PDO;

/**
 * Esquema declarativo de la base de datos (MySQL y SQLite para pruebas).
 */
final class SchemaInstaller
{
    /** @return string[] */
    public static function tableDefinitions(): array
    {
        return [
            "CREATE TABLE IF NOT EXISTS negocios (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  tipo VARCHAR(40) NOT NULL DEFAULT 'Kiosco',
  whatsapp VARCHAR(40) NOT NULL DEFAULT '',
  estado VARCHAR(20) NOT NULL DEFAULT 'prueba',          -- prueba | activa | morosa | pausada | cancelada
  prueba_hasta DATETIME NULL,
  sucursales INT UNSIGNED NOT NULL DEFAULT 1,
  notas TEXT NULL,
  creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS usuarios (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  negocio_id INT UNSIGNED NOT NULL,
  email VARCHAR(160) NOT NULL,
  usuario VARCHAR(40) NOT NULL,
  nombre VARCHAR(120) NOT NULL DEFAULT '',
  clave_hash VARCHAR(255) NOT NULL,
  verificado TINYINT(1) NOT NULL DEFAULT 0,
  creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ultimo_ingreso DATETIME NULL,
  UNIQUE KEY u_email (email),
  UNIQUE KEY u_usuario (usuario),
  KEY k_negocio (negocio_id),
  CONSTRAINT fk_usuario_negocio FOREIGN KEY (negocio_id) REFERENCES negocios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS codigos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT UNSIGNED NOT NULL,
  tipo VARCHAR(20) NOT NULL,                              -- verificar | recuperar
  codigo_hash CHAR(64) NOT NULL,
  expira DATETIME NOT NULL,
  intentos TINYINT UNSIGNED NOT NULL DEFAULT 0,
  usado TINYINT(1) NOT NULL DEFAULT 0,
  creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY k_usuario (usuario_id, tipo),
  CONSTRAINT fk_codigo_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS sesiones (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT UNSIGNED NOT NULL,
  negocio_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  dispositivo VARCHAR(160) NOT NULL DEFAULT '',
  creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  usado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expira DATETIME NOT NULL,
  UNIQUE KEY u_token (token_hash),
  KEY k_usuario (usuario_id),
  CONSTRAINT fk_sesion_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS datos (
  negocio_id INT UNSIGNED PRIMARY KEY,
  contenido LONGTEXT NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  actualizado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_datos_negocio FOREIGN KEY (negocio_id) REFERENCES negocios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS intentos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  clave VARCHAR(120) NOT NULL,
  ts INT UNSIGNED NOT NULL,
  KEY k_clave (clave, ts)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS admin_codigos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(160) NOT NULL,
  codigo_hash CHAR(64) NOT NULL,
  expira DATETIME NOT NULL,
  intentos TINYINT UNSIGNED NOT NULL DEFAULT 0,
  usado TINYINT(1) NOT NULL DEFAULT 0,
  KEY k_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS admin_sesiones (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(160) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expira DATETIME NOT NULL,
  UNIQUE KEY u_token (token_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS pagos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  negocio_id INT UNSIGNED NULL,
  local VARCHAR(120) NOT NULL DEFAULT '',
  monto DECIMAL(12,2) NOT NULL,
  medio VARCHAR(60) NOT NULL DEFAULT '',
  estado VARCHAR(20) NOT NULL DEFAULT 'aprobado',
  mp_id VARCHAR(40) NOT NULL DEFAULT '',
  creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY k_negocio (negocio_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS tickets (
  id VARCHAR(20) PRIMARY KEY,
  negocio_id INT UNSIGNED NULL,
  tipo VARCHAR(40) NOT NULL DEFAULT '',
  asunto VARCHAR(120) NOT NULL DEFAULT '',
  mensaje TEXT NOT NULL,
  correo VARCHAR(160) NOT NULL DEFAULT '',
  nombre VARCHAR(120) NOT NULL DEFAULT '',
  telefono VARCHAR(40) NOT NULL DEFAULT '',
  datos TEXT NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'abierto',
  respuesta TEXT NULL,
  creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS avisos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  para VARCHAR(120) NOT NULL DEFAULT '',
  n INT UNSIGNED NOT NULL DEFAULT 0,
  tipo VARCHAR(40) NOT NULL DEFAULT '',
  asunto VARCHAR(160) NOT NULL,
  cuerpo TEXT NOT NULL,
  canal VARCHAR(40) NOT NULL DEFAULT '',
  app TINYINT(1) NOT NULL DEFAULT 1,
  destino MEDIUMTEXT NOT NULL,
  creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS admin_log (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  texto VARCHAR(400) NOT NULL,
  creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS ajustes (
  clave VARCHAR(40) PRIMARY KEY,
  valor VARCHAR(200) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

            "CREATE TABLE IF NOT EXISTS copias (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  negocio_id INT UNSIGNED NOT NULL,
  clave VARCHAR(40) NOT NULL,
  tipo VARCHAR(12) NOT NULL DEFAULT 'diaria',
  motivo VARCHAR(120) NOT NULL DEFAULT '',
  productos INT UNSIGNED NOT NULL DEFAULT 0,
  ventas INT UNSIGNED NOT NULL DEFAULT 0,
  contenido LONGBLOB NOT NULL,
  creada DATETIME NOT NULL,
  UNIQUE KEY u_clave (negocio_id, clave),
  KEY k_creada (creada),
  CONSTRAINT fk_copia_negocio FOREIGN KEY (negocio_id) REFERENCES negocios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        ];
    }

    /** @return array<int, array{0: string, 1: string, 2: string}> */
    public static function columnMigrations(): array
    {
        return [
            ['negocios', 'motivo', "VARCHAR(200) NOT NULL DEFAULT ''"],
            ['negocios', 'pago_auto', 'TINYINT(1) NOT NULL DEFAULT 0'],
            ['negocios', 'mp_sub', "VARCHAR(64) NOT NULL DEFAULT ''"],
            ['negocios', 'aviso_venc', "VARCHAR(20) NOT NULL DEFAULT ''"],
            ['sesiones', 'rol', "VARCHAR(10) NOT NULL DEFAULT 'caja'"],
            ['sesiones', 'dueno_hash', "VARCHAR(64) NOT NULL DEFAULT ''"],
            ['sesiones', 'dueno_hasta', 'DATETIME NULL'],
            ['sesiones', 'dueno_modo', "VARCHAR(10) NOT NULL DEFAULT ''"],
            ['negocios', 'acepto_terminos', 'DATETIME NULL'],
            ['negocios', 'terminos_ver', "VARCHAR(20) NOT NULL DEFAULT ''"],
        ];
    }

    public static function isInstalled(Database $db): bool
    {
        if ($db->isSqlite()) {
            $row = $db->row("SELECT COUNT(*) n FROM sqlite_master WHERE type = 'table' AND name = 'negocios'");
            return (int)($row['n'] ?? 0) > 0;
        }
        $row = $db->row("SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'negocios'");
        return (int)($row['n'] ?? 0) > 0;
    }

    /** @return string[] */
    public static function install(Database $db, SettingsRepository $settings): array
    {
        if ($db->isSqlite()) {
            return self::installSqlite($db, $settings);
        }
        return self::installMysql($db, $settings);
    }

    /** @return string[] */
    private static function installMysql(Database $db, SettingsRepository $settings): array
    {
        foreach (self::tableDefinitions() as $sql) {
            $db->query($sql);
        }
        foreach (self::columnMigrations() as [$table, $col, $def]) {
            $has = $db->row(
                'SELECT COUNT(*) n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
                [$table, $col]
            );
            if (!(int)($has['n'] ?? 0)) {
                $db->query("ALTER TABLE `$table` ADD COLUMN `$col` $def");
            }
        }
        $idx = $db->row("SELECT COUNT(*) n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pagos' AND INDEX_NAME = 'k_mp'");
        if (!(int)($idx['n'] ?? 0)) {
            $db->query('ALTER TABLE pagos ADD KEY k_mp (mp_id)');
        }
        self::seedDefaults($settings);
        return array_column($db->all('SHOW TABLES', []), 0);
    }

    /** @return string[] */
    private static function installSqlite(Database $db, SettingsRepository $settings): array
    {
        $pdo = $db->pdo();
        foreach (self::tableDefinitions() as $mysqlSql) {
            if (!preg_match('/CREATE TABLE IF NOT EXISTS (\w+) \((.*)\n\) ENGINE/s', $mysqlSql, $m)) {
                continue;
            }
            $table = $m[1];
            $cols = [];
            foreach (explode("\n", $m[2]) as $line) {
                $line = trim(preg_replace('/--.*/', '', $line) ?? '');
                $line = rtrim($line, ',');
                if ($line === '' || preg_match('/^(KEY|CONSTRAINT)\b/', $line)) {
                    continue;
                }
                if (preg_match('/^UNIQUE KEY \w+ (\(.*\))$/', $line, $u)) {
                    $cols[] = 'UNIQUE ' . $u[1];
                    continue;
                }
                $line = preg_replace('/(INT|BIGINT|TINYINT(\(\d\))?) UNSIGNED/', 'INTEGER', $line) ?? $line;
                $line = str_replace(
                    ['INTEGER AUTO_INCREMENT PRIMARY KEY', 'INT AUTO_INCREMENT PRIMARY KEY', ' ON UPDATE CURRENT_TIMESTAMP'],
                    ['INTEGER PRIMARY KEY AUTOINCREMENT', 'INTEGER PRIMARY KEY AUTOINCREMENT', ''],
                    $line
                );
                $cols[] = $line;
            }
            $pdo->exec("CREATE TABLE IF NOT EXISTS $table (" . implode(',', $cols) . ')');
        }
        foreach (self::columnMigrations() as [$table, $col, $def]) {
            $existing = array_column($db->all("PRAGMA table_info($table)"), 'name');
            if (!in_array($col, $existing, true)) {
                $pdo->exec("ALTER TABLE $table ADD COLUMN $col $def");
            }
        }
        $pdo->exec('CREATE INDEX IF NOT EXISTS k_mp ON pagos (mp_id)');
        self::seedDefaults($settings);
        return array_column($db->all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"), 'name');
    }

    private static function seedDefaults(SettingsRepository $settings): void
    {
        $toSet = [];
        if ($settings->getInt('precio', 0) <= 0) {
            $toSet['precio'] = '11000';
        }
        if ($settings->getInt('suc', 0) <= 0) {
            $toSet['suc'] = '7000';
        }
        if ($toSet !== []) {
            $settings->setMany($toSet);
        }
    }
}
