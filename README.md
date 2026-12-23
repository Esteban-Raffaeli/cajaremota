# CajaRemota

Sistema de caja y stock para comercios. Web: https://cajaremota.com

## Qué es cada cosa

| Ruta | Para qué |
|---|---|
| `index.html` | Página principal y registro |
| `app.html` | La caja (lo que usa el empleado y el dueño en el local) |
| `dueno.html` | Vista del dueño en el celular |
| `admin/` | Panel de administración SaaS |
| `assets/css/` | Hojas de estilo modulares (`tokens.css`, `caja.css`, `dueno.css`, `inicio.css`, `admin.css`) |
| `assets/js/` | Módulos ES nativos separados en `core/`, `domain/`, `nichos/`, `ui/`, `caja/`, `dueno/`, `inicio/`, `admin/` |
| `api/` | Endpoints públicos delgados en PHP 8.3 |
| `api/_src/` | Arquitectura Limpia del servidor (`Http/`, `Infra/`, `Domain/`, `Application/`) bloqueada por `.htaccess` |
| `sw.js` | Service Worker offline-first (PWA) |
| `seo/generar.py` | Genera las páginas `sistema-para-*` y `guia-*`. **No las edites a mano**: cambiá este archivo y volvé a correrlo |
| `seo/htaccess.txt` | Copia del `.htaccess` del servidor |
| `pruebas/` | Pruebas locales (`probar.py` E2E servidor + `probar_dominio.mjs` unitarias JS y offline) |
| `config-ejemplo.php` | Qué datos lleva la configuración real (`config-cajaremota.php`) |
| `GEMINI.md` | Reglas permanentes de arquitectura, SOLID, seguridad y mantenimiento |

## Probar en tu compu

Hace falta Python 3, Node.js (v20+) y PHP 8.3 (`winget install PHP.PHP.8.3`).

    node pruebas/probar_dominio.mjs   # pruebas unitarias JS, sintaxis y cobertura de sw.js
    python pruebas/probar.py          # corre las pruebas E2E del servidor
    python pruebas/probar.py --abrir  # abre la web en http://127.0.0.1:8783

Usa una base de datos SQLite local y no manda correos. Para crear una cuenta de prueba, el código queda en `pruebas/_local/rig/correo.txt`.

## Cómo trabajamos

1. Antes de empezar, traé lo último (**Fetch / Pull**) y leé `GEMINI.md`.
2. Creá una rama por cambio, por ejemplo `nicho-ferreteria`.
3. Corré las pruebas (`node pruebas/probar_dominio.mjs` y `python pruebas/probar.py`) y subí la rama (**Push**).
4. Abrí un **Pull request**; el otro lo mira y recién ahí se une a `main`.

## Subir a la web

Subir a GitHub **no** cambia la web. Se sube a mano al `public_html` de cajaremota.com, siempre desde `main`, y lo hace una sola persona.

- **Subir:** todos los HTML públicos, `admin/`, `assets/`, `api/` (incluido `api/_src/` y `.htaccess`), `sw.js`, `.webmanifest`, íconos, `pagina.css`, `robots.txt`, `sitemap.xml` y actualizar `.htaccess` con `seo/htaccess.txt`.
- **No subir:** `pruebas/`, `seo/`, `capturas/`, `paletas.html`, `README.md`, `GEMINI.md`, `config-ejemplo.php`, `.git*`.
- Si cambió la app o se agregaron archivos en `assets/`, actualizá `ARCHIVOS` y subí el número de `VERSION` en `sw.js`.
- No borrar `google3d7a98e266c22839.html`: es la verificación de Google.

## Reglas

- Nunca subir contraseñas, tokens ni datos de clientes.
- El empleado no ve costos ni edita, borra o descuenta sin la clave del dueño. Eso se controla en el servidor (`api/_src/Domain/Sync/EmployeeSyncPolicy.php`), no solo en la pantalla.
- Ver todas las restricciones técnicas y de diseño multi-nicho en `GEMINI.md`.
