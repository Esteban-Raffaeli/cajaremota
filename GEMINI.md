# CajaRemota — Reglas Permanentes de Arquitectura y Desarrollo (`GEMINI.md`)

Este documento define las restricciones arquitectónicas, de seguridad, escalabilidad y calidad que **todo cambio o nueva funcionalidad** debe respetar en CajaRemota.

---

## 1. Arquitectura Limpia y Mapa de Capas

CajaRemota es una aplicación **zero-build** (PHP 8.3 + ES Modules nativos + PWA offline-first) pensada para desplegarse directamente en `public_html` (Hostinger/Apache) sin bundlers ni pasos de compilación.

### Backend (`api/`)
- **`api/*.php` (Controladores públicos):** solo parsean la petición HTTP, delegan al contenedor `CajaRemota\App` (`api/_bootstrap.php`) y devuelven JSON con `Response`. **Máximo ~40 líneas por endpoint.**
- **`api/_src/Http/`:** abstracciones HTTP (`Request`, `Response`, `AuthMiddleware`). No contienen reglas de negocio ni consultas de dominio fuera de validación de sesión/tokens.
- **`api/_src/Infra/`:** acceso a datos (`Database`, `SettingsRepository`, `RateLimiter`, `SchemaInstaller`), configuración (`Config`), correos (`Mail/*`) y pasarela de pagos (`Payment/*`). **Es la única capa autorizada a instanciar `PDO`, sockets SMTP o clientes cURL externos.**
- **`api/_src/Domain/`:** lógica de negocio pura e invariantes (`Subscription/`, `Sync/`, `Niche/`). **Prohibido** depender de `$_POST`, `$_SERVER`, `PDO` o salidas HTTP directas (`echo`/`exit`).
- **`api/_src/Application/`:** casos de uso que orquestan `Domain` + `Infra` (`AccountService`, `StoreSyncService`, `BackupService`, `BillingService`, `AdminService`, `SupportService`, `SubscriptionReminderService`).

### Frontend (`assets/` + HTML Shells)
- **`index.html`, `app.html`, `dueno.html`, `admin/index.html`:** shells HTML limpios. **Prohibido** agregar bloques `<style>` o `<script>` inline extensos en estos archivos.
- **`assets/css/`:** estilos separados (`tokens.css` base + una hoja por app).
- **`assets/js/core/`:** infraestructura transversal (`env.js`, `formato.js`, `http.js`, `storage.js`, `crypto.js`, `pwa.js`).
- **`assets/js/domain/`:** funciones puras de dominio (cálculos, cobros, cierres, fiado, estadísticas, planillas Excel/CSV, datos demo). **Prohibido** referenciar `document`, `window` o `localStorage` en `domain/` para que siga siendo 100% testeable en Node.js.
- **`assets/js/nichos/`:** perfiles y reglas declarativas por rubro (`base.js`, `catalogo.js`, `registro.js`).
- **`assets/js/ui/`:** primitivas de interfaz (`dom.js`, `modal.js`, `notificaciones.js`, `sonidos.js`, `temas.js`).
- **`assets/js/{caja,dueno,inicio,admin}/`:** controladores y vistas de cada aplicación.

---

## 2. Principios SOLID y Reglas de Extensión Multi-Nicho

1. **Single Responsibility (SRP):** ningún archivo nuevo o editado en `api/_src/` o `assets/js/` debe mezclar transporte HTTP/DOM con reglas de negocio. Mantener módulos enfocados (~300–400 líneas máx. por archivo; si crece más, dividir por sub-dominio o vista).
2. **Open/Closed (OCP) — Regla Multi-Nicho:**
   - **Prohibido** agregar condicionales por rubro (`if (tipo === 'Ferretería')`, `if (rubro === 'Farmacia')`, etc.) dentro del núcleo de Caja (`vista-caja.js`), Stock/Productos (`vista-productos.js`), Panel (`vista-panel.js`) o Sincronización (`EmployeeSyncPolicy.php`, `ConcurrentStoreMerger.php`).
   - Todo comportamiento específico de un rubro (unidades de medida fraccionables o discretas, categorías iniciales, atributos opcionales de producto en `prod.meta` como `lote`/`vto`/`droga`/`receta` o `marca`/`medida`/`ubicacion`, validaciones extra) **debe declararse** registrando un perfil en:
     - Backend: `api/_src/Domain/Niche/NicheRegistry.php`
     - Frontend: `assets/js/nichos/catalogo.js`
   - Los campos de nicho son siempre **opcionales y retrocompatibles**: no romper productos existentes sin `meta` ni emitir claves vacías en el JSON.
3. **Liskov & Interface Segregation:** las implementaciones de correo (`MailerInterface`) y pasarelas de pago (`PaymentGatewayInterface`) deben respetar estrictamente el contrato de su interfaz sin efectos secundarios ocultos ni dependencias del driver concreto en `Application/`.
4. **Dependency Inversion (DIP):** los servicios en `Application/` y las pruebas locales (`pruebas/`) reciben dependencias vía `CajaRemota\App` y `Config` (`db_driver`, `mail_driver`), **nunca** modificando archivos fuente con parches de texto.

---

## 3. Reglas de Seguridad, Multi-Tenancy y Offline

1. **Aislamiento de Tenant:** `negocio_id` se obtiene **siempre** de la sesión autenticada en servidor (`AuthMiddleware::requireSession()`), jamás de un parámetro enviado por el cliente.
2. **Autoridad del Servidor (Empleado vs. Dueño):**
   - El rol de caja (`dueno === ''`) solo puede **sumar** ventas, cierres, productos nuevos, categorías nuevas y clientes/movimientos de fiado permitidos.
   - El ocultamiento de costos (`cost`, `costTs` vía `CostProtector`) y el bloqueo de ediciones/anulaciones se aplican en el servidor (`EmployeeSyncPolicy`), no solo en la interfaz.
   - **Invariante de mostrador:** una venta realizada en mostrador (incluso offline o con precio menor al de lista sin contraseña) **nunca se rechaza**; se guarda y queda marcada en `rev` para revisión del dueño.
3. **Secretos e Instalación:**
   - **Prohibido** commitear contraseñas, tokens, `config-cajaremota.php`, credenciales de Mercado Pago o dumps `.sql`/`.db`.
   - `api/instalar.php` debe permanecer bloqueado por `AuthMiddleware::requireAdmin()` cuando la base ya está instalada (solo corre libre en CLI o instalación virgen).
   - `api/_src/` y `api/_*.php` deben permanecer inaccesibles por HTTP directo (`.htaccess`).
4. **SQL Seguro:** usar exclusivamente consultas preparadas con `?`. Evitar funciones SQL exclusivas de MySQL (`DATE_ADD(NOW(), ...)`) cuando la fecha pueda calcularse en PHP y pasarse como parámetro, para mantener compatibilidad total entre MySQL (producción) y SQLite (pruebas).

---

## 4. Restricciones de Frontend, PWA Offline y SEO

1. **Integridad Offline (`sw.js`):**
   - Todo archivo CSS o JS nuevo, renombrado o eliminado que pertenezca a `index.html`, `app.html` o `dueno.html` **debe** actualizarse en el array `ARCHIVOS` de `sw.js` e incrementar `VERSION` (`cr-N`).
   - Las llamadas a `/api/` nunca se cachean en el Service Worker; las mutaciones offline se encolan en `localStorage` y se concilian con `datos.php` al reconectar.
2. **Buenas Prácticas Web Modernas:**
   - Usar `.toSorted(...)` y `.toReversed()` en lugar de `[...arr].sort()` / `arr.slice().reverse()`.
   - Usar `structuredClone(...)` en lugar de `JSON.parse(JSON.stringify(...))`.
   - Todo atajo `Enter` en `<input>` o `<textarea>` debe usar `onEnter(...)` (verificando `!e.isComposing && e.keyCode !== 229` para compatibilidad IME).
   - Todo texto dinámico insertado en HTML debe pasar por `esc(...)`; nunca interpolar datos de usuario dentro de atributos `onclick="..."`.
3. **SEO y Páginas Estáticas:**
   - **Prohibido editar a mano** `sistema-para-*.html`, `guia-*.html`, `pagina.css`, `404.html`, `sitemap.xml` ni `robots.txt`. Modificar `seo/generar.py` y regenerar con `python3 -I seo/generar.py`.
   - No borrar `google3d7a98e266c22839.html`.
4. **Despliegue (`public_html`):**
   - **No subir al servidor:** `pruebas/`, `seo/`, `capturas/`, `paletas.html`, `README.md`, `GEMINI.md`, `config-ejemplo.php`, `.git*`.
   - **Sí subir siempre que cambien:** `assets/`, `api/` (incluido `api/_src/` y `.htaccess`), `sw.js`, y mantener `.htaccess` raíz sincronizado con `seo/htaccess.txt`.

---

## 5. Verificación Obligatoria Antes de Unir a `main`

Ningún cambio se considera terminado sin ejecutar y pasar en verde **todas** las validaciones:

1. **Pruebas de dominio JS, sintaxis ES Modules y cobertura offline de `sw.js`:**
   ```bash
   node pruebas/probar_dominio.mjs
   ```
2. **Lint de PHP 8.3 y suite E2E de seguridad, sincronización, nichos y pagos:**
   ```bash
   python3 pruebas/probar.py
   ```
   *(Si PHP 8.3 no está en el host, ejecutar dentro de `php:8.3-cli-alpine` vía Docker).*
3. **Si se modificó `seo/generar.py`:**
   ```bash
   python3 -I seo/generar.py
   ```
