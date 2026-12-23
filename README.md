# CajaRemota

Sistema de caja y stock para comercios. Web: https://cajaremota.com

## Qué es cada cosa

| Archivo | Para qué |
|---|---|
| `index.html` | Página principal y registro |
| `app.html` | La caja (lo que usa el empleado) |
| `dueno.html` | Vista del dueño en el celular |
| `admin/` | Panel de administración |
| `api/` | Servidor en PHP. Los que empiezan con `_` son internos |
| `sw.js` | Hace que la caja abra sin internet |
| `seo/generar.py` | Genera las páginas `sistema-para-*` y `guia-*`. **No las edites a mano**: cambiá este archivo y volvé a correrlo |
| `seo/htaccess.txt` | Copia del `.htaccess` del servidor |
| `pruebas/` | Pruebas locales |
| `config-ejemplo.php` | Qué datos lleva la configuración real |

## Probar en tu compu

Hace falta Python 3 y PHP 8.3 (`winget install PHP.PHP.8.3`).

    python pruebas/probar.py          # corre las pruebas
    python pruebas/probar.py --abrir  # abre la web en http://127.0.0.1:8783

Usa una base de datos de mentira y no manda correos. Para crear una cuenta de prueba, el código queda en `pruebas/_local/rig/correo.txt`.

## Cómo trabajamos

1. Antes de empezar, traé lo último (**Fetch / Pull**).
2. Creá una rama por cambio, por ejemplo `fiado-buscador`.
3. Corré las pruebas y subí la rama (**Push**).
4. Abrí un **Pull request**; el otro lo mira y recién ahí se une a `main`.

`app.html`, `dueno.html` e `index.html` son archivos grandes: avisen quién está tocando cada uno.

## Subir a la web

Subir a GitHub **no** cambia la web. Se sube a mano al `public_html` de cajaremota.com, siempre desde `main`, y lo hace una sola persona.

- **No subir:** `pruebas/`, `seo/`, `capturas/`, `paletas.html`, `README.md`, `config-ejemplo.php`, `.git*`.
- Si cambió la app, subile el número a la versión en `sw.js`.
- No borrar `google3d7a98e266c22839.html`: es la verificación de Google.

## Reglas

- Nunca subir contraseñas, tokens ni datos de clientes.
- El empleado no ve costos ni edita, borra o descuenta sin la clave del dueño. Eso se controla en el servidor (`api/_permisos.php`), no solo en la pantalla.
