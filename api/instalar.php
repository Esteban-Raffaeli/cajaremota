<?php
/*
 * CajaRemota · crea las tablas de la base de datos.
 * Se abre una sola vez: https://cajaremota.com/api/instalar.php
 * Si las tablas ya existen no toca nada (usa CREATE TABLE IF NOT EXISTS), así que no borra datos.
 */
declare(strict_types=1);
require __DIR__ . '/_base.php';

$tablas = [
// Cada local que se registra es un "negocio". Todo lo demás cuelga de acá.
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

// El dueño del local. Entra con su usuario o correo y su contraseña.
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

// Códigos de 6 números que se mandan por correo (verificar cuenta o recuperar contraseña). Se guardan cifrados.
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

// Cada compu o celular donde el dueño inició sesión. Dura 90 días desde el último uso.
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

// Los datos del local: productos, ventas, cierres, sucursales y ajustes. Uno por negocio.
"CREATE TABLE IF NOT EXISTS datos (
  negocio_id INT UNSIGNED PRIMARY KEY,
  contenido LONGTEXT NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  actualizado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_datos_negocio FOREIGN KEY (negocio_id) REFERENCES negocios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

// Registro de intentos para frenar a quien prueba contraseñas o códigos sin parar.
"CREATE TABLE IF NOT EXISTS intentos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  clave VARCHAR(120) NOT NULL,
  ts INT UNSIGNED NOT NULL,
  KEY k_clave (clave, ts)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

// ---- Panel de administración (/admin) ----
// Códigos y sesiones del administrador (vos). Se entra con un código que llega a tu correo.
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
// Pagos recibidos (por ahora los manuales; después también los de Mercado Pago)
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
// Consultas que llegan desde Soporte (además del correo a tu Gmail)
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
// Mensajes que mandás a los clientes (aviso en la caja y/o correo)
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
// Lo que hiciste en el panel
"CREATE TABLE IF NOT EXISTS admin_log (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  texto VARCHAR(400) NOT NULL,
  creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
// Precios y días de prueba/gracia
"CREATE TABLE IF NOT EXISTS ajustes (
  clave VARCHAR(40) PRIMARY KEY,
  valor VARCHAR(200) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

// Copias de seguridad de los datos de cada local (comprimidas). Ver _copias.php.
"CREATE TABLE IF NOT EXISTS copias (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  negocio_id INT UNSIGNED NOT NULL,
  clave VARCHAR(40) NOT NULL,                             -- dAAAA-MM-DD (una por día) o m… (antes de un cambio)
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

foreach ($tablas as $sql) q($sql);

// Columnas nuevas en tablas que ya existían (se agregan una sola vez)
function agregar_columna(string $tabla, string $col, string $def): void {
  $hay = fila('SELECT COUNT(*) n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [$tabla, $col]);
  if (!(int)$hay['n']) q("ALTER TABLE `$tabla` ADD COLUMN `$col` $def");
}
agregar_columna('negocios', 'motivo', "VARCHAR(200) NOT NULL DEFAULT ''");
agregar_columna('negocios', 'pago_auto', 'TINYINT(1) NOT NULL DEFAULT 0');
agregar_columna('negocios', 'mp_sub', "VARCHAR(64) NOT NULL DEFAULT ''");      // adhesión al débito automático de Mercado Pago
agregar_columna('negocios', 'aviso_venc', "VARCHAR(20) NOT NULL DEFAULT ''");  // último recordatorio de vencimiento enviado
// Permisos: la sesión de una caja es de empleado; 'dueno_*' es el permiso temporal que da la contraseña del dueño
agregar_columna('sesiones', 'rol', "VARCHAR(10) NOT NULL DEFAULT 'caja'");
agregar_columna('sesiones', 'dueno_hash', "VARCHAR(64) NOT NULL DEFAULT ''");
agregar_columna('sesiones', 'dueno_hasta', 'DATETIME NULL');
agregar_columna('sesiones', 'dueno_modo', "VARCHAR(10) NOT NULL DEFAULT ''");
// Precio inicial del abono (después se cambia desde /admin → Ajustes)
if ((int)ajuste('precio', 0) <= 0) q('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)', ['precio', '11000']);
if ((int)ajuste('suc', 0) <= 0) q('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)', ['suc', '7000']);
agregar_columna('negocios', 'acepto_terminos', "DATETIME NULL");               // cuándo aceptó Términos y Privacidad
agregar_columna('negocios', 'terminos_ver', "VARCHAR(20) NOT NULL DEFAULT ''"); // qué versión aceptó
$idx = fila("SELECT COUNT(*) n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pagos' AND INDEX_NAME = 'k_mp'");
if (!(int)$idx['n']) q('ALTER TABLE pagos ADD KEY k_mp (mp_id)');
$hay = array_column(q('SHOW TABLES')->fetchAll(PDO::FETCH_NUM), 0);
responder(true, ['mensaje' => 'Base de datos lista.', 'tablas' => $hay]);
