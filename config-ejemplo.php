<?php
/* Ejemplo de configuración. La real se llama config-cajaremota.php, vive solo en el servidor
 * (un nivel arriba de public_html) y NUNCA se sube al repositorio ni se manda por chat. */
return [
  'db_host'    => 'localhost',
  'db_nombre'  => 'PONÉ_LA_BASE',
  'db_usuario' => 'PONÉ_EL_USUARIO',
  'db_clave'   => 'PONÉ_LA_CLAVE',

  'smtp_host'        => 'smtp.hostinger.com',
  'smtp_puerto'      => 465,
  'smtp_usuario'     => 'PONÉ_EL_CORREO',
  'smtp_clave'       => 'PONÉ_LA_CLAVE_DEL_CORREO',
  'remitente_nombre' => 'CajaRemota',

  // Opcionales (si no se definen, usan los valores por defecto del servidor)
  // 'sitio_url'         => 'https://cajaremota.com',
  // 'admins'            => ['nartraxgg@gmail.com'],
  // 'soporte_destino'   => 'nartraxgg@gmail.com',
  // 'soporte_remitente' => 'no-reply@cajaremota.com',

  // Mercado Pago: hasta completarlo, los pagos automáticos quedan apagados
  // 'mp_token'   => 'PONÉ_EL_ACCESS_TOKEN',
  // 'mp_secreto' => 'PONÉ_LA_CLAVE_DE_WEBHOOKS',
];
