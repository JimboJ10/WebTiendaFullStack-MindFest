# WebTienda

Monorepo del proyecto de tienda en línea con tres partes principales:

- `admin/`: panel administrativo en Angular para gestionar productos, ventas, clientes, reportes y configuración.
- `backend/`: API en Node.js y Express con PostgreSQL, autenticación, 2FA, correo y Socket.IO.
- `tienda/`: frontend público en Angular para la experiencia de compra del cliente.

## Estructura

```text
WebTienda/
├─ admin/
├─ backend/
└─ tienda/
```

## Tecnologías

- Angular 21 en el panel y la tienda
- Node.js y Express
- PostgreSQL
- Socket.IO
- JWT y dotenv
- Nodemailer y 2FA

## Requisitos

- Node.js 22.12 o posterior de la rama 22 para la API y Angular. Se ha probado con 22.23.1.
- npm
- PostgreSQL 14 o superior. Se ha probado con PostgreSQL 16.

## Configuración local

### 1. Backend

1. Entra a `backend/`.
2. Crea tu archivo `.env` a partir de `.env.example`.
3. Instala dependencias con `npm ci`, incluidas las dependencias opcionales de Sharp para tu plataforma.
4. Aplica la [migración de permisos y auditoría](#permisos-y-auditoría), configura la cuenta de la API y ejecuta la [migración de ventas y pagos](#ventas-y-pagos-de-las-fases-7-a-9).
5. Completa la [configuración de contraseñas y segundo factor](#contraseñas-y-segundo-factor-de-la-fase-11).
6. Si configuraste Redis, inicia primero el servicio según la fase 16. Arranca la API con `npm start`.

Variables esperadas en el backend:

```env
PORT=3000
DB_HOST=
DB_USER=mindfest_api
DB_SSL=false
DB_PASSWORD=
DB_DATABASE=
DB_PORT=5432
JWT_SECRET=
MFA_ENCRYPTION_KEY=
ADMIN_REQUIRE_2FA=false
API_HOST=127.0.0.1
EMAIL_USER=
EMAIL_PASS=
FRONTEND_URL=http://localhost:4400
ADMIN_FRONTEND_URL=http://localhost:4300
NODE_ENV=development
```

### 2. Admin

1. Entra a `admin/`.
2. Instala dependencias con `npm ci`.
3. Ejecuta `npm start`.

Por defecto corre en `http://localhost:4300`.

### 3. Tienda

1. Entra a `tienda/`.
2. Instala dependencias con `npm ci`.
3. Ejecuta `npm start`.

Por defecto corre en `http://localhost:4400`.

## Cómo subirlo a GitHub como un solo repositorio

1. Coloca esta carpeta `WebTienda` como la raíz del repositorio.
2. Verifica que el archivo `.env` del backend no se suba.
3. Crea el repo en GitHub.
4. Desde la raíz ejecuta:

```bash
git init
git add .
git commit -m "Initial monorepo setup"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TU_REPOSITORIO.git
git push -u origin main
```

## Seguridad

- No subir archivos `.env` ni credenciales reales.
- No subir exports sensibles de base de datos o reportes personales.
- Mantener solo archivos necesarios para ejecutar y entender el proyecto.

Este repositorio está organizado para mostrar de forma clara la lógica completa del sistema: backend, panel administrativo y tienda pública. La separación de carpetas facilita revisar el flujo entre autenticación, administración y experiencia de compra.

### Configurar las sesiones

- Genera una clave aleatoria privada para `JWT_SECRET` en `backend/.env`. El servidor requiere al menos 32 caracteres. Puedes generar 32 bytes con `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Conserva la clave fuera de Git.
- Configura `ADMIN_FRONTEND_URL` y `FRONTEND_URL` como orígenes distintos sin barra final. Para desarrollo abre las aplicaciones en localhost con los puertos 4300 y 4400. Para producción usa HTTPS en ambos sitios y en la API, bajo el mismo dominio registrable, y establece `NODE_ENV=production`. Actualiza las direcciones locales de los servicios Angular y Socket.IO antes de desplegar.
- Instala la API y los dos clientes juntos. La API autentica mediante cookies HttpOnly independientes. El cliente debe incluir credenciales y enviar la cabecera `X-MindFest` con el valor `admin` o `tienda` según su origen. Las llamadas anteriores con tokens Bearer requieren migración. El perfil para mostrar en pantalla se consulta en `GET /session`.
- Al iniciar sesión con 2FA, el navegador conserva el desafío en una cookie durante cinco minutos. El segundo envío usa el mismo login con `twoFactorCode`. Solo hay cinco intentos por desafío. Cuando se admite desactivar 2FA, se requiere la contraseña y un código nuevo del autenticador o de recuperación.
- `POST /logout` cierra la sesión actual. `POST /logout-all` cierra todas las sesiones de la cuenta. El panel permite hasta 8 horas por sesión y 30 minutos sin solicitudes autenticadas. La tienda permite 24 horas y 2 horas respectivamente. Las consultas automáticas también cuentan como actividad.
- Redis conserva sesiones, desafíos y contadores si se configura `REDIS_URL`. Sin esta variable el almacenamiento es local al proceso y reiniciar la API cierra sus sesiones. Consulta las instrucciones de la fase 16.
- Los enlaces de recuperación caducan a los 30 minutos y se invalidan tras cambiar la contraseña. El envío requiere credenciales de correo válidas. Las pruebas no necesitan SMTP ni una base de datos real.

### Permisos y auditoría

La API necesita el esquema de negocio ya restaurado. La migración [db/security.sql](backend/db/security.sql) agrega permisos, tablas de auditoría y disparadores. Antes de aplicarla en otro entorno, conserva una copia de la base y revisa los roles existentes. Los roles son comunes a todo el clúster PostgreSQL. Usa un clúster dedicado o nombres distintos por entorno.

1. Desde `backend/`, ejecuta `psql -X -v ON_ERROR_STOP=1 -h localhost -p 5432 -U propietario -d base_tienda -f db/security.sql`. Sustituye host, puerto, usuario y base por los tuyos. El propietario debe poder crear roles y administrar los objetos. La migración se puede repetir.
2. En una sesión de `psql` con el administrador de la base, crea una cuenta exclusiva para el backend una sola vez. Usa el comando interactivo para asignar la contraseña.

```sql
CREATE ROLE mindfest_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS IN ROLE mindfest_app;
\password mindfest_api
```

3. Guarda el usuario y la contraseña en `backend/.env`. Activa `DB_SSL=true` para conexiones con TLS y certificado verificable. La cuenta de la API solo debe heredar `mindfest_app`. Reserva `mindfest_reports` para consultas de ventas y productos con columnas limitadas, y `mindfest_backup` para copias de lectura con acceso a datos sensibles. Ambos son roles sin inicio de sesión.
4. Ejecuta `psql -X -v ON_ERROR_STOP=1 -h localhost -p 5432 -U mindfest_api -d base_tienda -f db/check-security.sql` con tus parámetros de conexión. Esta comprobación revierte la escritura de prueba. Si el esquema público heredó permisos de creación para todos, revisa los permisos de `PUBLIC` con el responsable de la base antes de cambiarlos. La API rechaza el arranque si falta la migración o detecta privilegios administrativos.
5. Al agregar tablas o acciones, concede solo los permisos necesarios y vuelve a probar con la cuenta limitada. Para volver a una versión anterior del backend, conserva el historial y la cuenta limitada. Evita eliminar roles compartidos o tablas de auditoría durante la reversión.

El propietario puede consultar las dos bitácoras en el esquema `seguridad`. La API agrega a `eventos` las escrituras, lecturas administrativas y errores de rutas identificadas, salvo las respuestas 429. Registra plantilla, estado, actor y recurso cuando se conocen. Omite cuerpos, cookies, parámetros privados y consultas. Este registro HTTP es asíncrono. Si falla, se avisa en la consola de la API. En `cambios`, los disparadores registran la tabla, operación, identificador, cuenta de conexión y hora de cambios críticos dentro de la transacción. Para conservar la trazabilidad, restringe el acceso de lectura y define la retención y las copias según tu entorno.

### Límites, cabeceras y archivos

- La API admite hasta 600 solicitudes y 120 escrituras por minuto por IP. Se mantienen límites adicionales por operación. Socket.IO admite 60 aperturas por minuto por IP y 8 conexiones simultáneas por sesión. Las salas se asignan según la sesión y los clientes solo reciben notificaciones. Con Redis se comparten las cuotas. En memoria los límites se aplican por proceso. Si hay un proxy inverso, configura los límites también en el proxy y valida la IP de origen antes de delegar su identificación.
- Helmet protege las respuestas de la API. Las páginas Angular requieren sus propias cabeceras en el servidor web que las publica. CORS admite los dos orígenes configurados. La política de recursos exige que las aplicaciones y sus imágenes pertenezcan al mismo sitio.
- Las portadas admiten JPEG, PNG, GIF y WebP de hasta 4 MiB, 24 millones de píxeles en total y 150 cuadros. La API comprueba y recodifica las imágenes nuevas como WebP con nombre aleatorio. Al reemplazar o eliminar una portada, solo retira archivos generados por este flujo que ya no tengan referencias. Mantén `backend/uploads/productos` en un volumen persistente con copia de seguridad. Se conservan las portadas anteriores.

### Ventas y pagos de las fases 7 a 9

Desde `backend/`, después de `db/security.sql`, haz una copia con `pg_dump -Fc` y comprueba su restauración en una base aislada. Ejecuta `psql -X -v ON_ERROR_STOP=1 -h localhost -p 5432 -U propietario -d base_tienda -f db/checkout.sql` con el host, puerto y base correspondientes. La migración es transaccional. Si encuentra transacciones duplicadas, cantidades inválidas o líneas repetidas en un carrito, corrige los registros con el responsable de la base y repite la migración. Conserva el respaldo fuera del repositorio. Publica backend y tienda juntos.

#### Configurar PayPal

1. Usa una aplicación de [PayPal Sandbox](https://developer.paypal.com/dashboard/applications/sandbox). Define `PAYPAL_MODE=sandbox`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_MERCHANT_ID` y `PAYPAL_WEBHOOK_ID` en el entorno de la API. El ID del comercio corresponde al vendedor. Solo el identificador público del cliente llega al SDK del navegador. Si faltan valores, la tienda conserva el carrito y desactiva el pago.
2. Registra una URL HTTPS pública para `POST /pagos/paypal/webhook` en esa misma aplicación siguiendo la fase 49. La API verifica la firma con PayPal y consulta la orden antes de liquidarla. El simulador de notificaciones del proveedor no permite verificar la firma por este método. Prueba con una compra Sandbox y verifica los eventos en su panel. Consulta la [guía de webhooks](https://developer.paypal.com/api/rest/webhooks/rest/).
3. Comprueba el importe en USD, destinatario, inventario, factura, promoción y movimientos de caja. La tienda gestiona la dirección de entrega. Revisa esa política con el comercio antes de operar con dinero real. Para producción se exigen `NODE_ENV=production`, `PAYPAL_MODE=live` y las credenciales del entorno correspondiente.

#### Operación y conciliación

- Los precios salen del catálogo, las cantidades del carrito autenticado y las tarifas del servidor en `services/checkout.js`. Se mantienen las opciones de 0, 16 y 25 USD y la política fiscal anterior. El total mostrado debe coincidir con el del servidor. La orden se vuelve a validar y reserva al aprobarla, antes de la captura. Una orden sin reserva caduca a los 15 minutos.
- Si la respuesta es incierta, conserva la reserva. El cliente puede comprobarla en el carrito. Solo se reintenta una captura aprobada dentro de la ventana de la orden con la misma [clave de idempotencia](https://developer.paypal.com/api/rest/reference/idempotency/). Una denegación confirmada devuelve el stock. La venta, sus detalles, el cupón, el asiento y la caja se confirman en una transacción. Las cuentas contables requeridas son 1102, 4101, 4103 y 5105.
- El propietario debe revisar periódicamente `SELECT orden, estado, creado, ventaid, revision FROM pago_orden WHERE estado='reservada' OR revision ORDER BY creado`. Contrasta estos casos y los avisos de `pago_aviso` con el panel de PayPal. Si falta la comisión efectiva se registra una estimación según `comision_paypal` y se marca para revisión. Si una orden no se puede conciliar, investiga antes de liberar el inventario o repetir el pago.
- Cancelar una venta antes del envío restaura una vez las existencias. **El reembolso en PayPal y el ajuste contable de la devolución son operaciones separadas y manuales.** Las devoluciones y reversiones detectadas quedan para revisión. Los importes históricos se conservan. `venta.subtotal` sigue representando el total final con envío. `producto.stock` registra unidades disponibles y las filas de inventario representan entradas por proveedor.

#### Pruebas de integración

Para probar con datos ficticios, restaura una copia en el PostgreSQL local aislado de puerto 55432, con nombre `qa789_AAAAMMDD_HHMMSS` y permisos de la API. Aplica la migración sobre esa copia. En una consola PowerShell temporal dentro de `backend/`, establece `$env:QA_CHECKOUT_DB` con el nombre de la copia y ejecuta `npm test`. El ensayo guarda datos de prueba en la copia y sustituye las llamadas a PayPal. Sin esa variable se omite la prueba de integración PostgreSQL.

### Contraseñas y segundo factor de la fase 11

1. Guarda una copia privada de la base. Desde `backend/`, después de aplicar `security.sql` y `checkout.sql`, ejecuta `psql -X -v ON_ERROR_STOP=1 -h localhost -p 5432 -U propietario -d base_tienda -f db/identity.sql` ajustando los parámetros de conexión.
2. Genera una clave aleatoria independiente de 32 bytes en hexadecimal para `MFA_ENCRYPTION_KEY`. Por ejemplo, en un terminal privado ejecuta `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Conserva la clave en el gestor de secretos y una copia protegida separada del respaldo de la base. Mantén el mismo valor al reiniciar o restaurar. Reemplazarlo directamente impide recuperar los factores. Nunca lo compartas ni lo incluyas en Git.
3. Publica ambos clientes y la API juntos. La API comprueba la clave al iniciar y cifra los secretos TOTP anteriores con AES-256-GCM en una transacción. Las contraseñas existentes en bcrypt se migran a Argon2id al completar un acceso válido, incluido el segundo factor cuando corresponda. Las contraseñas nuevas admiten de 8 a 128 caracteres y requieren mayúscula, minúscula, número y símbolo. Se usan 19 MiB de memoria, dos iteraciones y un hilo por hash según [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
4. En producción el rol Admin requiere 2FA. Si no está inscrito, solo puede configurar el factor y gestionar las sesiones. Para ensayar este flujo en desarrollo usa `ADMIN_REQUIRE_2FA=true`. El resto de perfiles puede activarlo voluntariamente. Prueba el enrolamiento con una cuenta de prueba antes de desplegar.
5. Al configurar el autenticador confirma tu contraseña, escanea el QR y verifica el código. Guarda los ocho códigos de recuperación en un lugar seguro. Se muestran una sola vez y la base conserva únicamente sus huellas. Cada código sustituye un TOTP una sola vez. Para cambiar de dispositivo confirma tu contraseña y un código válido. Si perdiste el autenticador, reserva un segundo código de recuperación para configurar el nuevo después de iniciar sesión. Cambiar de autenticador invalida los códigos anteriores.
6. Desde la pantalla de seguridad puedes cerrar otra sesión o todas. Con Redis la lista abarca las instancias del mismo entorno. Se envían avisos de seguridad por correo cuando hay credenciales SMTP configuradas. El restablecimiento por correo conserva el segundo factor. Para volver a la versión anterior hace falta una estrategia de restauración que contemple las altas y cambios posteriores al respaldo, incluido el nuevo formato de las credenciales.

### Seguridad del frontend de la fase 12

Compila desde el repositorio completo. Ambos clientes importan `shared/frontend-security.ts` para mostrar títulos y mensajes de iziToast como texto. En SweetAlert usa `text` para mensajes simples y `escapeHtml` para los datos interpolados en HTML o en atributos entre comillas. Conserva la sanitización de Angular para las descripciones enriquecidas de productos. Mantén juntos todos los archivos de cada compilación, incluidos los módulos de PDF y Excel que se cargan al exportar.

Reinicia ambos procesos de `ng serve` después de modificar las cabeceras de `angular.json`. Estas cabeceras solo se aplican en desarrollo. Para producción con Nginx sigue estos pasos.

1. Sustituye `api.example.com` por el host real de la API en [admin/security.nginx.conf](admin/security.nginx.conf) y [tienda/security.nginx.conf](tienda/security.nginx.conf). Ajusta también los orígenes de la API y Socket.IO en los clientes antes de compilarlos.
2. Incluye cada fragmento en el servidor HTTPS de su aplicación. Aplica las cabeceras también a las rutas que devuelven el HTML de Angular. Si usas otro servidor, configura las mismas políticas allí.
3. La tienda requiere el módulo `http_sub_module` de Nginx para sustituir `PAYPAL_CSP_NONCE` en el HTML por el valor de `$request_id` de esa respuesta. Sirve el HTML sin precompresión ni caché compartida y evita reutilizarlo con una cabecera nueva. Comprueba que el valor coincide con el nonce de la política y cambia entre solicitudes. El SDK de PayPal recibe ese mismo valor. El servidor de desarrollo no realiza la sustitución.
4. Valida la configuración con `nginx -t`. En un entorno de pruebas verifica el inicio de sesión, el editor de productos, los avisos, las exportaciones y el pago con PayPal Sandbox. Revisa la consola del navegador por si la política bloquea recursos legítimos.

Desde la raíz, con Node.js 22.23, ejecuta `node --experimental-strip-types --test shared/frontend-security.test.mjs` para comprobar la codificación y las políticas de ambos clientes.

### Comprobaciones automáticas de la fase 13

El [flujo Seguridad](.github/workflows/seguridad.yml) utiliza Node.js 22 y permisos de lectura. Al abrir o actualizar una propuesta de cambio hacia `main`, al publicar en esa rama y al ejecutarlo desde Actions, instala los tres proyectos desde sus archivos de bloqueo, compila ambas aplicaciones y ejecuta las pruebas sin credenciales reales. La prueba de compras con PostgreSQL queda reservada al entorno local aislado descrito más arriba.

La revisión de npm incluye dependencias de desarrollo. Distingue entre paquetes afectados y avisos originales, ya que un aviso puede afectar a varios paquetes.

- En una propuesta de cambio se consultan los avisos de la rama base y de la versión propuesta. La comprobación falla si aparece un aviso alto o crítico nuevo para un paquete o si uno alto pasa a crítico. No detecta copias adicionales de un paquete que ya tenga el mismo aviso.
- En `main` y en las ejecuciones manuales se publica el inventario completo de avisos altos y críticos en el resumen. Los lunes a las 09:23 UTC se programa una revisión que falla si persiste alguno. Un error al consultar npm siempre hace fallar la revisión.
- [Dependabot](.github/dependabot.yml) propone semanalmente cambios de npm y GitHub Actions. Revisa cada propuesta y los resultados de las pruebas antes de integrarla. El flujo no fusiona cambios ni despliega aplicaciones.

Desde la raíz ejecuta `node --experimental-strip-types --test shared/*.test.mjs` y `node shared/audit.mjs`. Para comparar con otra copia local, define `BASE_DIR` con su ruta antes de la auditoría. La consulta necesita acceso al registro npm.

Tras publicar en GitHub comprueba la primera ejecución en Actions. Para exigir resultados satisfactorios antes de fusionar, configura las comprobaciones obligatorias en las reglas de la rama. Protege también la revisión de los cambios en `.github/` y en el código de las pruebas.

### Actualización de Angular de la fase 14

Ambos clientes usan Angular 21.2, TypeScript 5.9 y el compilador de `@angular/build`. Los componentes siguen declarados en sus módulos y la detección de cambios usa Zone.js. El administrador carga TinyMCE desde sus recursos locales.

Detén los servidores Angular anteriores. Dentro de cada cliente ejecuta `npm ci`, después `npm run build` y finalmente `npm start`. La compilación usa las dependencias ya instaladas. Conserva ambos archivos de bloqueo en Git. Para volver a la versión previa, restaura los archivos de ambos clientes de esa revisión y repite la instalación con las instrucciones de entonces.

### Dependencias y exportaciones de la fase 15

El panel utiliza jsPDF 4 con AutoTable 5 y los tipos incluidos en jsPDF. SheetJS 0.20.3 se instala desde la [distribución oficial](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/). La primera instalación requiere acceso a `cdn.sheetjs.com` además del registro npm. El archivo de bloqueo conserva la URL y la huella SHA-512 del paquete. Revisa las nuevas versiones de SheetJS en su sitio al actualizar, ya que el registro npm no distribuye esta versión.

Los dos clientes fijan versiones de herramientas indirectas mediante `overrides` para mantener Angular 21. El panel también fija DOMPurify para jsPDF. Al actualizar Angular o jsPDF, revisa qué ajustes siguen siendo necesarios. Ejecuta `npm ci`, `npm ls --all` y `npm run build` en cada cliente y `node shared/audit.mjs` desde la raíz.

Desde `admin/`, ejecuta `node --test test/exportaciones.test.mjs` para comprobar la creación de PDF con varias páginas y la lectura de libros de Excel en memoria. Comprueba también las descargas del catálogo con datos de prueba.

### Fase 16 · Sesiones y límites compartidos

Para una instalación nueva, crea primero `backend/.env` e instala las dependencias de la API. Desde la raíz con Docker Desktop en ejecución, ejecuta los siguientes comandos.

```sh
node backend/scripts/init-redis.js
docker compose -f compose.redis.yml up -d
```

El primer comando se usa una sola vez. Genera una contraseña en `backend/.env.redis.conf` y añade la conexión a `backend/.env`. Ambos archivos son privados. En los siguientes arranques basta iniciar Docker y el contenedor. La conexión local se publica en 127.0.0.1:56379. Para detener Redis conservando sus datos usa `docker compose -f compose.redis.yml stop`.

El contenedor mantiene AOF con sincronización cada segundo, un volumen y 128 MiB con política sin expulsión. Vigila el espacio y la memoria. Un fallo brusco del servidor Redis puede perder escrituras recientes. El respaldo PostgreSQL no incluye Redis. En producción usa un Redis dedicado de acceso restringido con TLS, un `REDIS_NAMESPACE` diferente por entorno y los mismos secretos JWT y MFA entre réplicas del mismo entorno. La implementación requiere Redis independiente con Lua y publicación/suscripción. Las cuotas, la revocación y los dispositivos se comparten. El envío de notificaciones de negocio de Socket.IO sigue siendo local a la instancia.

Los registros se cifran y caducan. La API espera a Redis antes de escuchar cuando existe `REDIS_URL`. En una interrupción devuelve 503 en las solicitudes que requieren el almacén. Para volver al modo de una sola instancia, retira esa variable y reinicia. Al volver a Redis después de una reversión, usa un espacio de nombres nuevo para evitar retomar sesiones antiguas.

### Fase 17 · Copias cifradas y recuperación

El programa `backend/scripts/backup.js` ejecuta las herramientas de PostgreSQL. Define `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` y las credenciales de libpq mediante un archivo privado. Configura `BACKUP_DIR` y `BACKUP_KEY_FILE` fuera del repositorio, con la clave en otra carpeta protegida. Usa una clave binaria aleatoria de 32 bytes generada una sola vez. Conserva una copia segura independiente de esa clave y de la clave MFA. Una pérdida de la clave impide restaurar las copias.

- `node backend/scripts/backup.js create` genera un archivo personalizado de PostgreSQL cifrado en tránsito al disco con AES-256-GCM. Se comprueba la autenticidad antes de publicar el archivo. Usa una cuenta dedicada de lectura y, si procede, `BACKUP_ROLE=mindfest_backup`.
- `node backend/scripts/backup.js verify archivo.dump.enc` valida el cifrado. La verificación criptográfica por sí sola no demuestra que se pueda restaurar la base.
- `node backend/scripts/backup.js restore-test archivo.dump.enc` requiere permisos para crear bases y restaurar objetos. Verifica primero el archivo, crea una base de ensayo nueva y restaura en una transacción. El clúster debe disponer de los roles originales. Revisa los recuentos y los flujos de negocio antes de decidir una recuperación. El operador gestiona la retirada posterior de las bases de ensayo.
- En Windows, `backend/scripts/backup-local.ps1 -Config RUTA_PRIVADA` lee un JSON privado con los campos `port`, `database`, `user`, `role`, `directory`, `key`, `passwordFile`, `node`, `postgresBin` y `securityLog`. Usa rutas absolutas. Acepta `-Mode verify` o `-Mode restore-test` con `-File`. La tarea local `MindFest-Respaldo-Prueba` ejecuta este script a las 02:00 con la sesión de Windows del usuario y recuperación de ejecuciones omitidas. Requiere que PostgreSQL esté activo. Comprueba `LastTaskResult` y `backup.log`.
- No se borran copias automáticamente. Define retención, supervisa el espacio y conserva una réplica cifrada fuera del equipo. Respalda por separado las portadas en disco, los roles y la configuración privada.

### Fase 18 · Alertas

La API emite JSON por stderr y opcionalmente en `SECURITY_LOG_FILE` con fecha, tipo, nivel de alerta y, para HTTP, identificador de solicitud. La respuesta incluye `X-Request-Id`. Se registra el primer evento, el que cruza el umbral y cada centena. Cada proceso agrupa por minuto los accesos fallidos (10), denegaciones (10), límites alcanzados (5) y errores HTTP 5xx (3). Las incidencias de Redis, escritura de auditoría, desconexión de PostgreSQL, envío de avisos y respaldo se señalan desde la primera ocurrencia. Se mantienen las bitácoras de negocio de PostgreSQL.

El envío de correo requiere `SECURITY_ALERT_EMAIL`, `EMAIL_USER` y `EMAIL_PASS` en el proceso emisor. Las pruebas no envían correo. El respaldo se ejecuta por separado y admite el archivo de correo opcional de la fase 36. Configura la rotación de registros, un colector externo y una alerta de última copia ausente antes del despliegue. Una tarea que no llega a arrancar no puede generar su propio aviso.

Para ejecutar las pruebas adicionales usa `TEST_REDIS_URL` con una instancia de prueba y `QA_CHECKOUT_DB` con la copia aislada indicada anteriormente. Ejecuta `npm test` dentro de `backend/`. Sin esas variables se omiten las integraciones correspondientes.

### Fase 19 · Confirmación de operaciones administrativas

Despliega la API y el panel juntos. En 43 rutas sensibles, entre ellas la gestión de roles, las operaciones contables y la exportación de configuraciones, el panel pide la contraseña actual y, si la cuenta tiene 2FA, un código nuevo o uno de recuperación. Al cancelar, la operación queda sin ejecutar. El cliente puede seguir editando su propio perfil en la tienda.

Tras validar los permisos, la API responde con HTTP 428 y un desafío válido durante 3 minutos. El panel lo confirma mediante `POST /admin/confirmar-operacion` y repite la solicitud con la cabecera `X-MindFest-Confirmation`. La autorización dura 30 segundos y sirve una sola vez para la misma sesión, método, URL, datos e imagen de portada. Si hay un proxy, debe permitir esta cabecera y conservar el estado 428.

Se admiten 5 intentos por desafío y 10 por cuenta en 5 minutos. Una confirmación correcta reinicia el contador de la cuenta. Los fallos se registran en el monitor como `confirmation_failed`.

Si se restauraron roles con identificadores explícitos, ejecuta `psql -X -v ON_ERROR_STOP=1 -d NOMBRE_BD -f backend/db/role-sequence.sql` desde la raíz como propietario de la secuencia. El script solo la adelanta cuando el próximo identificador ya está ocupado. No modifica roles ni permisos.

### Fase 20 · Trazabilidad de operaciones administrativas

El monitor emite un evento JSON `admin_operation` por cada petición que llega a la confirmación de la fase 19. Estos eventos se escriben sin agrupación en stderr y, si está configurado, en `SECURITY_LOG_FILE`. No requieren una migración. Restringe el acceso a estos registros porque contienen el identificador interno del operador y configura su rotación según el volumen de operaciones.

Para seguir una operación, localiza el `requestId` de la cabecera de respuesta `X-Request-Id` y agrupa los eventos por `operationId`. Este último se deriva del identificador aleatorio del desafío. Si el servidor no puede validar el token, se omite. No se registran la URL, el formulario, las cookies, los tokens, la contraseña ni el código de segundo factor.

| Etapa | Interpretación |
| --- | --- |
| `challenge` | El panel debe pedir confirmación (428). Si el usuario cancela, puede ser el último evento. |
| `confirmation` | Resultado de la comprobación de identidad. Un 200 autoriza el siguiente paso. |
| `authorization` | La autorización se presentó, pero no se llegó al controlador de negocio. |
| `execution` | Se permitió el paso al controlador. El estado corresponde a la respuesta HTTP final. |

Si la conexión se cierra antes de finalizar la respuesta, el evento indica `interrupted: true` y `status: null`. Consulta las bitácoras de negocio de PostgreSQL antes de repetir la operación. El registro HTTP por sí solo no acredita el resultado de una transacción.

### Fase 21 · Rotación de los registros de seguridad

La API sigue emitiendo cada evento por stderr. La copia en `SECURITY_LOG_FILE` se escribe en orden por proceso. Por defecto la rotación interna está desactivada (`SECURITY_LOG_MAX_BYTES=0`). Para activarla, asigna una ruta privada exclusiva a cada proceso, configura las variables y reinicia el servicio. Ejemplo para 10 MiB por archivo y cinco históricos en un servidor Linux

```dotenv
SECURITY_LOG_FILE=/var/log/mindfest/api.log
SECURITY_LOG_MAX_BYTES=10485760
SECURITY_LOG_KEEP=5
```

Prepara el directorio con permisos restringidos. En Windows usa una ruta absoluta y restringe el acceso mediante las ACL del directorio. La rotación requiere un archivo regular sin enlaces y un único escritor por ruta. Usa otra ruta para los respaldos y para cada réplica. Si usas un rotador externo, deja el límite interno en cero.

Al superar el límite, el archivo activo pasa a `api.log.mindfest-1.log`. Los anteriores avanzan una posición y se reemplaza el más antiguo. Reserva esos nombres exclusivamente para el monitor. Se admiten de 1 a 30 históricos (5 por defecto). Reducir el número no elimina archivos que ya estén fuera del nuevo intervalo. Un evento mayor que el límite se conserva completo. El límite solo afecta al archivo del monitor, no a stderr ni a PostgreSQL.

Supervisa en stderr los avisos `security_log_invalid_rotation` (se continúa sin rotar), `security_log_write_failed` y `security_log_queue_full`. Los dos últimos comparten un aviso por minuto. Si falla el disco o hay 1024 escrituras pendientes, el evento afectado queda solo en stderr. Envía esa salida a un colector independiente. La cola en memoria no garantiza persistencia ante una terminación abrupta.

### Fase 22 · Supervisión independiente de respaldos

Ejecuta `node backend/scripts/backup.js check-latest` desde una tarea distinta de la que crea las copias. En Windows usa `backend/scripts/backup-local.ps1 -Config RUTA_PRIVADA -Mode check-latest`. Solo necesita acceso al directorio de respaldos y al archivo de clave. El script de Windows también escribe en el registro de la tarea. No utiliza credenciales de PostgreSQL, no restaura datos y no sustituye la prueba de restauración.

Para una copia diaria a las 02:00 se recomienda comprobar a las 04:00. El máximo predeterminado de 25 horas permite detectar la omisión de ese día. Ajusta `BACKUP_MAX_AGE_HOURS` entre 1 y 8760 horas enteras según la frecuencia y duración de las copias. Si la tarea se ejecuta tarde o el respaldo no ha terminado, revisa ambos horarios.

Usa un directorio privado por base y conserva los nombres originales. La antigüedad se estima por la fecha UTC del nombre, que no está autenticada. Se ignoran los archivos parciales. La comprobación verifica la integridad de la copia publicada más reciente dentro del plazo. Si falla, no se sustituye por una anterior.

| Evento | Qué revisar |
| --- | --- |
| `backup_check_ok` | La última copia está dentro del plazo y se verificó. Código de salida 0. |
| `backup_missing` o `backup_stale` | Revisa la ejecución del respaldo y el directorio. |
| `backup_timestamp_invalid` | Comprueba el reloj y los nombres de los archivos. |
| `backup_verification_failed` | Conserva el archivo y revisa su integridad, la clave y los permisos de lectura. |
| `backup_check_config_invalid` o `backup_check_failed` | Revisa el límite, la ruta de la clave y el acceso al directorio. |

Los fallos devuelven código 1 y activan el monitor de la fase 18. Configura las variables de correo en el proceso de comprobación si necesitas avisos por correo. Supervisa desde otro sistema la ausencia de `backup_check_ok` si el equipo o la tarea pueden permanecer apagados.

### Fase 23 · Automatización opcional de la comprobación en Windows

El script prepara una tarea independiente llamada `MindFest-Verificar-Respaldo`. Por defecto solo devuelve su definición en memoria. Para revisar el horario y los permisos desde la raíz del repositorio, usa PowerShell con la ruta del JSON privado de la fase 17.

```powershell
$tarea = & .\backend\scripts\schedule-backup-check.ps1 -Config 'C:\Ruta privada\backup-settings.json'
$tarea.Triggers | Select-Object StartBoundary, DaysInterval
$tarea.Principal | Select-Object LogonType, RunLevel
```

La comprobación se programa para las 04:00 locales de cada día. Windows puede mostrar la hora en UTC. Se ejecuta con la sesión interactiva del usuario y permisos limitados. Si se omite una ejecución, Windows intentará recuperarla cuando sea posible. La tarea evita ejecuciones simultáneas y limita cada comprobación a dos horas. No modifica la tarea que crea las copias a las 02:00.

La instalación requiere añadir explícitamente `-Install`. El script no reemplaza una tarea existente. Conserva el repositorio, el JSON y la clave en rutas protegidas contra modificaciones de terceros. Usa rutas absolutas en el JSON. La comprobación solo necesita los campos `node`, `directory`, `key` y, opcionalmente, `securityLog`. No lee el archivo de contraseña de PostgreSQL.

Si se instala, comprueba `LastTaskResult` con `Get-ScheduledTaskInfo -TaskName MindFest-Verificar-Respaldo` y revisa el evento de la fase 22 en `backup.log`. Un resultado 0 indica que el verificador terminó correctamente. Si el usuario no inicia sesión, el equipo por sí solo no puede garantizar el aviso.

### Fase 24 · Lectura del respaldo con PostgreSQL

Ejecuta `node backend/scripts/backup.js inspect-latest` con las mismas variables de la fase 22 y una versión de `pg_restore` compatible con el archivo en el PATH. En Windows también puedes indicar la carpeta de las herramientas en `postgresBin` dentro del JSON privado y ejecutar el siguiente comando desde la raíz.

```powershell
& .\backend\scripts\backup-local.ps1 -Config 'C:\Ruta privada\backup-settings.json' -Mode inspect-latest
```

El comando selecciona la última copia publicada, comprueba su antigüedad y verifica su autenticidad. Después lee el archivo por segunda vez y envía el contenido descifrado a `pg_restore` en formato personalizado. Descarta la salida SQL sin ejecutarla ni guardarla en disco. No necesita una conexión a PostgreSQL. Usa un directorio privado y evita mover el archivo durante ambas lecturas.

| Evento | Resultado |
| --- | --- |
| `backup_inspection_ok` | La herramienta pudo leer la copia y terminó con código 0. |
| `backup_inspector_unavailable` | Comprueba que el sistema pueda localizar `pg_restore`. |
| `backup_inspection_failed` | Revisa el acceso a la copia, el formato y la compatibilidad de versiones. Conserva el archivo para su revisión. |

Los errores de la fase 22 mantienen sus eventos. Los fallos activan el monitor y devuelven código 1. La inspección es opcional y la tarea de la fase 23 sigue usando `check-latest`. Para comprobar permisos, dependencias y datos restaurados, realiza además una restauración de ensayo en un entorno aislado.

### Fase 25 · Controles después de una restauración de ensayo

Tras ejecutar `restore-test` en un entorno aislado, anota el nombre de la base nueva. En una terminal separada configura `PGHOST`, `PGPORT`, `PGUSER` y `PGDATABASE` para esa base con una cuenta de acceso limitado. Usa un archivo privado de contraseñas de PostgreSQL. Desde la raíz ejecuta `node backend/scripts/validate-restore.js`. El comando no carga el archivo .env de la API ni necesita la clave de los respaldos.

El verificador admite los nombres generados por `restore-test` (`restore_` seguido de 16 caracteres hexadecimales en minúscula) y las copias de integración `qa789_AAAAMMDD_HHMMSS`. Comprueba el nombre de la conexión y el modo de solo lectura antes de consultar el catálogo de PostgreSQL. Finaliza la transacción con `ROLLBACK`. No crea ni elimina bases, no corrige permisos y no consulta filas de negocio.

| Control | Qué comprueba |
| --- | --- |
| Roles | Los tres roles de grupo existen, sin inicio de sesión directo ni atributos administrativos. |
| Permisos | Permisos seleccionados de la API, informes y respaldos sobre auditoría, usuarios, ventas y productos. |
| Auditoría | Los 13 disparadores de cambios están habilitados y apuntan a la función esperada. |
| Inventario | El disparador de historial de existencias está habilitado. |
| Segundo factor | Existe una clave foránea validada hacia usuarios con borrado en cascada. |
| Pagos | Presencia y estado de los tres índices únicos y las cuatro restricciones de importes. |

El evento `restore_validation_ok` y el código 0 indican que pasaron estos controles. Ante un fallo, el proceso devuelve código 1 y emite `restore_validation_failed`. Si la consulta termina, muestra los nombres de los controles fallidos. Si faltan objetos necesarios para la consulta o no hay conexión, el fallo puede ser general. Comprueba el destino, las migraciones y los roles del clúster antes de repetir.

Estas comprobaciones de metadatos complementan la comparación de datos con el origen, las pruebas de acceso con las cuentas reales del servicio y las pruebas funcionales de la base restaurada. Un resultado correcto por sí solo no acredita una recuperación completa.

### Fase 26 · Permisos efectivos de la cuenta de la API

Después de restaurar una base de ensayo, configura la conexión de la fase 25 usando la cuenta de PostgreSQL que utilizará la API en ese entorno. Indica explícitamente la base de ensayo en `PGDATABASE`. Ejecuta desde la raíz `node backend/scripts/validate-restore.js --as-api`. El comando sigue sin cargar el archivo .env de la aplicación. La opción no cambia de rol ni concede permisos.

El modo básico conserva los seis controles de la fase 25. Con `--as-api` se añaden cuatro comprobaciones sobre la conexión actual dentro de la misma transacción de solo lectura.

| Control | Qué comprueba |
| --- | --- |
| `api_cuenta` | La cuenta de conexión tiene acceso efectivo al rol de aplicación, sin atributos administrativos ni pertenencia a los roles globales de lectura, escritura o al de respaldos. |
| `api_restricciones` | La cuenta carece de permisos de creación en la base y los esquemas public y seguridad, así como de DELETE y TRUNCATE sobre usuario. |
| `api_auditoria` | Puede insertar las seis columnas de eventos que usa la API, sin fijar el identificador ni la fecha. No puede leer, actualizar o borrar los registros de auditoría ni insertar directamente en cambios. |
| `api_operaciones` | Tiene acceso a los esquemas y permisos seleccionados para consultar usuarios, gestionar existencias, procesar pagos y mantener el segundo factor. |

El evento `restore_api_validation_ok` y el código 0 indican que pasaron los diez controles. Si alguno falla, revisa las categorías devueltas y los permisos de la cuenta antes de utilizar la base. Los errores mantienen el evento `restore_validation_failed` y el código 1. El verificador consulta el catálogo de PostgreSQL sin escribir registros ni simular operaciones de negocio.

### Fase 27 · Sesiones en varias pestañas

El panel y la tienda comprueban la sesión al volver a una pestaña con una cuenta activa o recuperar una página desde la caché del historial. Tras iniciar o cerrar sesión, o recibir un 401 de una operación autenticada, la aplicación también envía un aviso a las otras pestañas de su mismo origen. El aviso usa una marca temporal en localStorage sin identificadores, datos personales ni credenciales.

Cada pestaña con sesión consulta `GET /session` con su propia cookie y sin caché. Si la API confirma que la sesión terminó o cambió la cuenta, el rol o la obligación de configurar 2FA, la pestaña abandona la vista anterior y pasa por la ruta de acceso. Los permisos siguen comprobándose en el servidor. Un fallo de red conserva la vista hasta la siguiente comprobación. Las pestañas sin sesión no hacen consultas adicionales por estos avisos.

Para probarlo, abre dos pestañas del panel con la misma cuenta y cierra sesión en una. Comprueba que ambas salen de la vista protegida. Repite el ejercicio en la tienda. Los dos orígenes mantienen sus sesiones independientes. Las pruebas de sincronización se ejecutan con `node --experimental-strip-types --test shared/session-sync.test.mjs`.

### Fase 28 · Perfil y carrito en memoria

El panel y la tienda obtienen el perfil de la API al iniciar sesión y al recargar la página. El identificador, el nombre, el correo y el rol se mantienen en memoria en cada pestaña. La tienda vuelve a consultar el carrito del cliente en el servidor. Se eliminan las copias antiguas de estos datos en `localStorage` al recuperar la sesión.

Al salir se retiran también los indicadores locales de compra, reseñas y mensajes de la aplicación. Se conservan las preferencias ajenas a la sesión. La señal entre pestañas de la fase 27 y los datos temporales del flujo de 2FA en `sessionStorage` siguen funcionando.

### Fase 29 · Privacidad durante la verificación en dos pasos

El panel y la tienda envían únicamente `twoFactorCode` en el segundo paso del inicio de sesión. La API identifica el desafío mediante su cookie HttpOnly y sigue validando la caducidad, el código y los límites de intentos. No se requieren cambios en el servidor ni en PostgreSQL.

La clave `mindfest:2fa` de `sessionStorage` conserva únicamente el vencimiento y el número de intentos fallidos de la interfaz. Recargar la página no reinicia los cinco minutos. El contador local avanza ante un rechazo HTTP 401. Los errores de red y las respuestas 429 no incrementan ese contador. Al completar el acceso, volver al formulario de inicio, agotar los intentos o detectar que venció el plazo, se descarta el estado pendiente.

Si el navegador bloquea el almacenamiento, se puede completar el segundo paso en memoria. Recargar en ese caso requiere iniciar sesión de nuevo. Al actualizar desde versiones anteriores se eliminan `loginTemporal`, `temp_email` y `temp_password`. Una verificación antigua en curso debe reiniciarse.

### Fase 30 · Finalización del segundo paso de acceso

Cuando la verificación de 2FA ya no puede continuar, la API responde con `restartLogin: true` y retira la cookie del desafío de esa aplicación. La cookie de una sesión iniciada se conserva. Si el desafío vence, la cuenta cambia de estado o se alcanza el quinto rechazo, se descarta la verificación pendiente. El límite de 10 comprobaciones por cuenta en cinco minutos sigue vigente aunque se reinicie el acceso.

El panel y la tienda reconocen esta indicación en respuestas 401 y 429 del segundo paso, limpian el estado temporal de la pestaña y vuelven al formulario de acceso. Un 401 ordinario permite reintentar mientras queden intentos. Un 429 sin la indicación de reinicio o un error de red conserva el contador local. La API sigue aplicando los límites de forma independiente.

### Fase 31 · Enlaces de recuperación de contraseña

Publica primero el panel y la tienda actualizados y después la API. Los nuevos correos usan `/restablecer-password#token=…`. El navegador omite el fragmento en la solicitud HTTP de la página. El formulario envía el código en el cuerpo del POST de restablecimiento. Cada enlace conserva su aplicación de destino, el plazo de 30 minutos y la validación de un solo uso.

Para permitir la recarga, el código permanece en la dirección durante la edición. Evita compartir la URL o capturas de pantalla. Excluye esta ruta de las herramientas que capturen la dirección completa del navegador. Al confirmar el cambio se limpian el código y los campos de contraseña y se vuelve al inicio de sesión. El formulario no guarda estos datos en localStorage ni en sessionStorage.

Los enlaces anteriores con `?token=…` siguen funcionando hasta vencer. En la primera visita a un enlace antiguo, la consulta llega al servidor web antes de que la aplicación la convierta al formato nuevo. Comprueba que el servicio de correo conserve el fragmento y evita la reescritura de estos enlaces para el seguimiento de clics.

### Fase 32 · Límites y alertas de recuperación de contraseña

La API acepta hasta 20 solicitudes por IP y aplicación en 15 minutos. Primero comprueba ese límite y después aplica el límite existente de tres solicitudes por correo normalizado en 15 minutos, compartido entre el panel y la tienda. Las cuotas usan Redis cuando está configurado. Si el servidor está detrás de un proxy, comprueba qué IP recibe Express antes de desplegar. Las personas que compartan una IP también compartirán su cuota en cada aplicación.

Para solicitudes con formato válido, el navegador recibe el mismo mensaje aunque falte la cuenta, se alcance un límite o falle el envío. El correo de recuperación se dirige a un solo buzón de la cuenta. La respuesta HTTP no confirma la entrega.

El monitor agrupa los eventos `recovery_ip_limited` y `recovery_address_limited` y activa la alerta al quinto evento de cada tipo por minuto y proceso. Los eventos `recovery_recipient_invalid`, `recovery_email_failed` y `recovery_request_failed` activan la alerta desde la primera incidencia. Estas alertas omiten IP, direcciones, enlaces y errores originales. Revisa también los registros locales si el servidor SMTP de los avisos coincide con el de recuperación.

### Fase 33 · Reintentos del respaldo local

La tarea existente usa `backup-local.ps1`. Solo al crear una copia activa `BACKUP_RETRY=1`. Si pg_dump termina con error, registra `backup_retry` y espera 60 segundos, hasta tres reintentos. Los fallos de disco, clave o verificación interrumpen el proceso. Revisa `backup_failed` y el resultado del Programador de tareas. Si Windows no inicia la tarea, se necesita supervisión independiente de la antigüedad mediante `check-latest`.

### Fase 34 · Rotación y avisos del registro

Usa un archivo privado diferente para cada proceso. Para 10 MiB y cinco históricos configura en la API `SECURITY_LOG_MAX_BYTES=10485760` y `SECURITY_LOG_KEEP=5`. En el JSON privado del respaldo asigna una ruta propia en `securityLog`, junto con `"logMaxBytes": 10485760` y `"logKeep": 5`. El registro operativo backup.log se conserva aparte. Los fallos del escritor se notifican por stderr y, si está disponible, por SMTP sin volver a escribir en la cola afectada.

### Fase 35 · Correo transaccional

Configura `SMTP_HOST` y `SMTP_PORT` (por defecto smtp.gmail.com y 587 con STARTTLS, o 465 con TLS directo), `EMAIL_USER` y `EMAIL_PASS` para autenticación, `EMAIL_FROM` para el remitente verificado (por defecto EMAIL_USER) y `SECURITY_ALERT_EMAIL` para el destinatario de alertas. La configuración SMTP se comparte con avisos de cuenta, recuperación y compras. Para Brevo usa smtp-relay.brevo.com, puerto 587, el login SMTP y una clave SMTP. Mantén las credenciales fuera del repositorio.

Desde backend, ejecuta `node scripts/check-mail.js` para validar los campos de la API. Añade `--verify` para comprobar conexión y autenticación sin enviar mensajes. La entrega requiere una prueba posterior. Reinicia la API tras cambiar su entorno. El proceso del respaldo admite variables de entorno o el archivo de correo de la fase 36. El evento `alert_email_unconfigured` indica que solo hay registro local de alertas.

### Fase 36 · Alertas operativas

Ante un fallo de arranque, la API espera hasta 12 segundos a que terminen el registro y el envío de la alerta antes de salir con código 1. Si se agota el tiempo, emite `startup_alert_timeout`.

El JSON privado de la tarea admite `mailFile` con la ruta absoluta a un archivo de formato dotenv accesible por la cuenta de la tarea. Se puede reutilizar el archivo de la API si la cuenta ya tiene acceso. Para una cuenta independiente usa un archivo restringido solo con las seis variables de correo de la fase 35. El proceso lee el archivo y selecciona únicamente esas variables para el transporte, sin cargarlas en el entorno de PostgreSQL. Si no se puede leer, queda un aviso local y el respaldo continúa.

### Fase 37 · Recuperación de servicios

Tras una incidencia, `redis_recovered` indica que las conexiones de sesión y suscripción vuelven a estar listas. Tras un error del pool de PostgreSQL, `postgres_recovered` indica que se abrió una conexión nueva. Estos avisos informativos se basan en el estado del proceso actual. Un reinicio normal no produce correos de recuperación.

### Fase 38 · Control de correos repetidos

Cada proceso limita las alertas operativas por tipo a un envío cada 15 minutos. El registro conserva sus umbrales de un minuto y marca con `mailSuppressed` los avisos omitidos. Si SMTP falla, la siguiente ventana permite reintentar al alcanzarse de nuevo el umbral. Los cambios de cuenta, compras y restablecimientos mantienen su propio flujo. Reiniciar el proceso reinicia los contadores.

### Fase 39 · Inspección antes de publicar una copia

Activa `"inspectOnCreate": true` en el JSON privado de Windows o `BACKUP_INSPECT=1` en la CLI. Después de comprobar la integridad del archivo temporal cifrado, se lee con pg_restore sin ejecutar SQL. Si la lectura falla, la tarea devuelve un error y conserva las copias previas. Revisa `backup_inspection_ok` y `backup_verified` en el registro. Mantén disponible pg_restore compatible con la versión de pg_dump. Esta comprobación no detecta tareas que nunca arrancan ni sustituye una restauración de ensayo.

### Fase 40 · Comprobación previa a producción

Desde `backend`, ejecuta `npm run check:production`. El código de salida 1 indica requisitos pendientes y el informe solo muestra nombres. `npm run start:production` exige que pase la comprobación antes de iniciar la API desde el repositorio completo. El arranque local con `npm start` sigue igual. La comprobación estática se aplica al despliegue con pagos activos, rotación interna, PostgreSQL con TLS, Redis con TLS, alertas SMTP y dos sitios HTTPS. No establece conexiones ni comprueba los certificados, la entrega de correo o la recepción del webhook.

### Fase 41 · Conexiones de los dos clientes

Desarrollo y pruebas locales usan `shared/api-origin.ts`. La configuración production de Angular lo sustituye por `shared/api-origin.production.ts`. Antes de compilar para publicar, reemplaza el dominio de ejemplo en este último archivo y en ambos `security.nginx.conf`. Usa el origen HTTPS sin barra final y su equivalente WSS en connect-src. Los interceptores y Socket.IO consumen el mismo origen. No incluyas secretos en los archivos del cliente.

### Fase 42 · Mantenimiento de recursos estáticos

Ejecuta `node shared/static-assets.mjs` desde la raíz. El manifiesto `shared/static-assets.json` compara SHA-256 del texto JS y CSS local con saltos de línea normalizados y registra las direcciones externas de estilos y scripts en los dos index.html. Los hashes detectan cambios frente al inventario inicial. No acreditan la autenticidad de origen ni detectan vulnerabilidades conocidas o cambios de contenido en el CDN.

| Componente distribuido | Versión identificada en los archivos | Aplicación |
| --- | --- | --- |
| Bootstrap, jQuery Slim | 5.3.9, 3.7.1 | Ambas |
| iziToast, SimpleBar, Smooth Scroll | 1.4.0, 5.3.0, 16.1.3 | Ambas |
| TinyMCE | 8.12.0 | Admin, autoalojado desde npm (GPLv2+) |
| Tiny Slider, LightGallery.js | 2.9.3, 1.4.0 | Tienda |
| Cleave.js, noUiSlider, Sticky Sidebar | 1.6.0, 14.6.2, 3.3.1 | Tienda |
| Font Awesome (cdnjs) | 6.0.0-beta3 | Ambas |

Los archivos de tema y personalizados sin versión se identifican por ruta y huella. Antes de aceptar un cambio, revisa procedencia, licencia, versión y compatibilidad con el editor, galerías y navegación. Actualiza la tabla y ejecuta `node shared/static-assets.mjs --write` solo tras revisar los archivos. Comprueba el diff del manifiesto y vuelve a ejecutar las pruebas.

### Fase 43 · Integración con PostgreSQL y Windows

Desde `backend`, ejecuta `node scripts/ci-postgres.js` con Docker activo y el puerto local 55433 libre. El contenedor usa PostgreSQL 16, almacenamiento temporal, contraseñas aleatorias y el esquema mínimo de `test/fixtures/base.sql`. Aplica las migraciones del proyecto y ejecuta las pruebas de cobros y permisos con un rol restringido. No sustituye el ensayo de restauración de una copia completa. La base local de desarrollo permanece en 55432.

GitHub Actions comprueba las omisiones de la suite Linux y exige por separado los casos de PostgreSQL y la prueba de PowerShell en Windows. Los cambios de recursos y orígenes se comprueban con las pruebas compartidas.

### Fase 44 · Supervisión de la última copia

Define `statusFile` en el JSON privado del respaldo y `BACKUP_STATUS_FILE` en la API con la misma ruta absoluta a un archivo JSON exclusivo, fuera del repositorio. Otorga al proceso de respaldo permiso de escritura y a la API solo lectura de ese archivo. No necesita la clave ni acceso a la base de copias. Al crear una copia verificada se publica la fecha original, el resultado de la inspección y el estado de la réplica. El monitor de la API detecta registros ausentes, inválidos o de más de 25 horas. Reinicia la API tras cambiar la configuración.

El monitor solo funciona con la API en ejecución. Un registro reciente no demuestra que los archivos sigan presentes. Usa `check-latest` para comprobar el archivo y `inspect-latest` para leerlo con pg_restore. La tarea de las 04:00 sigue siendo opcional y se prepara sin instalarla como indica la fase 23.

### Fase 45 · Réplica y retención

En el JSON de Windows configura `externalDirectory` con una carpeta privada existente, distinta de la de origen, y `"prune": false`. La CLI admite `BACKUP_EXTERNAL_DIR`. Solo se replica la copia cifrada recién generada y se verifica al escribirla. El destino debe admitir enlaces físicos internos para publicar el temporal sin sobrescribir archivos. No se copia la clave. Si el archivado falla se conserva el respaldo principal y se informa del fallo. Dos carpetas en una misma unidad no cubren una avería del disco.

La política conserva todas las copias de los últimos siete días, la última de las cuatro semanas con copias más recientes y la última de los doce meses con copias más recientes, en UTC. El modo predeterminado solo cuenta candidatos. El borrado local requiere activación explícita mediante el booleano `prune` o `BACKUP_PRUNE=1` en la CLI. Solo elimina candidatos locales regulares que tengan una réplica válida e idéntica por SHA-256, después de verificar la nueva réplica. Los archivos antiguos sin réplica se conservan. No hay eliminación automática en el destino.

### Fase 46 · Recursos y disponibilidad

Una vez por minuto la API mide la ocupación de su unidad, memoria del sistema, una consulta de PostgreSQL y la respuesta de Redis cuando está configurado. Las alertas de recursos requieren dos mediciones consecutivas con fallo, disco al 90 % o memoria al 95 %. Las incidencias persistentes de este monitor se recuerdan cada seis horas por proceso. Las alertas de conexión existentes se mantienen. Para detectar la caída completa del host se necesita supervisión externa.

### Fase 47 · Seguridad y auditoría

En el panel principal, abre **Seguridad y auditoría** en `/seguridad`. La API protege `GET /admin/seguridad/estado` con el rol Admin y evita su almacenamiento en caché. La vista de solo lectura muestra la última medición y hasta 100 eventos del proceso actual. Incluye accesos, cambios de cuenta y operaciones administrativas con su resultado HTTP. Se puede filtrar la actividad y actualizar la vista. Los registros persistentes siguen separados del panel. La API no obtiene permisos adicionales de lectura en el esquema de auditoría.

### Fase 48 · HTTPS y despliegue de los tres sitios

La configuración está pensada para un Nginx dedicado y una API Node en el mismo host de confianza. Solo Nginx expone los puertos 80 y 443. En desarrollo sigue usando `npm start` y los dos `ng serve` por HTTP, con `TRUST_LOCAL_PROXY=false`. No instales el certificado temporal de pruebas.

1. Prepara tres nombres DNS distintos del mismo dominio registrable, sin puertos personalizados. Las cookies de sesión usan SameSite estricto. Emite y configura renovación automática de un certificado válido para los tres nombres. Guarda la cadena en `/etc/mindfest/tls/fullchain.pem` y la clave privada en `/etc/mindfest/tls/privkey.pem`, legible solo por la cuenta que inicia Nginx. No copies credenciales al directorio web.
2. Configura los orígenes HTTPS de admin y tienda en `ADMIN_FRONTEND_URL` y `FRONTEND_URL`. Sigue la fase 41 para la API y las dos políticas CSP. En el entorno de producción usa `NODE_ENV=production`, `API_HOST=127.0.0.1`, `TRUST_LOCAL_PROXY=true` y un puerto interno libre, por defecto 3000. Nginx sustituye las cabeceras reenviadas. No habilites este modo detrás de otro balanceador sin adaptar la identificación del cliente. No expongas el puerto de Node.
3. Desde cada cliente ejecuta `npm ci` y `npx ng build --configuration production`. Publica solo el contenido de `admin/dist/admin/browser` y `tienda/dist/tienda/browser` en `/srv/mindfest/admin` y `/srv/mindfest/tienda`. Conserva la versión anterior para volver atrás.
4. Desde backend ejecuta `npm run nginx:production`. Si falla, corrige los nombres indicados y descarta cualquier configuración generada anteriormente. El comando aplica también los requisitos de la fase 40, incluido PayPal Live. Solo cuando tiene éxito genera `deploy/generated/mindfest.conf`. No activa servicios. Instala ese archivo en el contexto `http` de Nginx, por ejemplo en `/etc/nginx/conf.d/mindfest.conf`. Incluye las políticas de ambos clientes. Evita otro servidor predeterminado en los mismos puertos. Se requiere soporte de TLS y sub_filter.
5. Ejecuta `nginx -t`, inicia la API con `npm run start:production` y recarga Nginx solo si la validación es correcta. Confirma el certificado, la redirección 308, los accesos de ambos roles, la conexión WSS y las cabeceras en el navegador. Comprueba el pago en un entorno Sandbox separado antes de habilitar cobros reales.

La configuración usa TLS 1.2 y 1.3, HSTS de un año por host sin preload ni includeSubDomains y CSP con actualización de recursos HTTP. Conserva los estilos en línea que requieren los componentes actuales. La página HTML se entrega sin almacenamiento en caché y sin respuestas parciales para mantener el nonce de PayPal sincronizado. No habilites caché intermedia ni precompresión de index.html. El proxy conserva las cabeceras de aplicación y limita el cuerpo a 6 MiB para admitir los archivos y campos multipart del backend.

**Prueba aislada.** Desde la raíz ejecuta `node deploy/test-https.js` con Node 22, Docker y OpenSSL. Usa un certificado efímero verificado por el cliente de prueba, páginas de origen y un upstream simulado. Para verificar los HTML compilados en un mismo subdirectorio de dist, pasa su nombre como argumento, por ejemplo `node deploy/test-https.js ensayo` tras compilar ambos sitios con `--output-path dist/ensayo`. No se instala una autoridad de confianza ni se modifican DNS o servicios públicos.

**Reversión.** Restaura conjuntamente la configuración y las compilaciones anteriores, valida y recarga. Conserva HTTPS y un certificado válido. Si necesitas retirar HSTS, sirve temporalmente `max-age=0` por HTTPS en cada host afectado. Los clientes que aún no reciban esa respuesta conservarán la política hasta su vencimiento.

### Fase 49 · Notificaciones de PayPal

Desde `backend`, utiliza exclusivamente credenciales de una misma aplicación Sandbox y el identificador del comercio vendedor. Los comandos siguientes no admiten el entorno Live.

1. Configura `PAYPAL_MODE=sandbox`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` y `PAYPAL_MERCHANT_ID` en el archivo privado `.env`. Ejecuta `npm run paypal:check` para comprobar OAuth y consultar las suscripciones. Si recibes 401, revisa las credenciales antes de registrar nada.
2. Despliega el receptor en un entorno de pruebas con HTTPS público en 443. Define `PAYPAL_WEBHOOK_URL` con el origen de la API seguido de `/pagos/paypal/webhook`, sin puerto explícito, parámetros ni barra final. No uses localhost ni un dominio de ejemplo.
3. `npm run paypal:register` solicita a PayPal crear la suscripción solo si falta, reutiliza la existente para esa URL y no borra ni reemplaza otras suscripciones. Revisa la URL antes de ejecutarlo. También puedes registrarla en Apps & Credentials. Selecciona los eventos PAYMENT.CAPTURE.COMPLETED, PENDING, REFUNDED, REVERSED y los de rechazo disponibles (DECLINED o DENIED). Si aparece `events_missing`, completa la selección en el panel de PayPal.
4. Guarda el identificador devuelto en `PAYPAL_WEBHOOK_ID` y repite `npm run paypal:check` hasta obtener `subscription_ready`. Reinicia la API. La consulta no prueba la entrega ni valida la cuenta de cobro. La tienda conserva el bloqueo de pagos si faltan los campos requeridos.
5. Realiza una compra Sandbox con una cuenta de prueba distinta del vendedor. Comprueba la entrega HTTP 200 en PayPal, una sola venta y una sola afectación de inventario. Reenvía el mismo evento desde PayPal y comprueba que la venta no se repite. Los reembolsos y reversiones se marcan para revisión, sin generar ajustes automáticos. Verifica los eventos en pago_aviso y los pedidos correspondientes en pago_orden. No copies secretos ni datos de clientes al registro.

La ruta conserva el JSON original para verificar la firma mediante PayPal. Los avisos pendientes no capturan ni liberan inventario. La respuesta satisfactoria del webhook solo contiene la confirmación de recepción. Los errores temporales de verificación no se guardan como entregas procesadas. El monitor muestra avisos verificados, firmas rechazadas y pagos que requieren revisión. Para probar localmente sin conectar con PayPal ejecuta `node --test test/paypalEvents.test.js` y `node scripts/ci-postgres.js` con Docker disponible.

### Fase 51 · Pruebas de integración aisladas

Desde `backend`, ejecuta `node scripts/ci-postgres.js` con Docker disponible. PostgreSQL y la clave JWT de prueba son temporales. El proceso hijo genera su sesión con una clave aleatoria independiente del archivo .env.

En Windows, el flujo Seguridad ejecuta la prueba de PowerShell con una copia sintética y después sin ella. Los estados esperados son 0 y 1 respectivamente. Node escribe el informe TAP directamente en UTF-8. Un paso independiente comprueba que la prueba se ejecutó. Para cerrar la verificación remota deben pasar ambos trabajos en GitHub Actions.

### Fase 52 · Editor de productos

Desde `admin`, ejecuta `npm ci`, `npm run build -- --configuration production` y `node scripts/check-editor.mjs`. Angular publica los archivos minificados, la licencia y los avisos desde el paquete fijado en package-lock.json. La comprobación compara la versión y los archivos generados con el paquete instalado. El inventario de src/assets ya no incluye una copia manual del editor.

Ambos formularios utilizan la [edición GPLv2+ de TinyMCE](https://www.tiny.cloud/docs/tinymce/latest/license-key/). Al distribuir el software, conserva los avisos y cumple las condiciones de licencia aplicables. Antes de actualizar, prueba crear un producto con formato, editarlo, volver a abrirlo y revisar la presentación en tienda.

### Fase 53 · Bootstrap del admin y la tienda

Las dos aplicaciones usan Bootstrap 5.3.9 fijado en npm. Angular publica el paquete JavaScript con Popper en `assets/bootstrap` antes del tema. Los controles usan atributos `data-bs-*`. jQuery sigue disponible para las funciones propias del tema.

Los estilos de transiciones, desplegables y modales se compilan en `shared/bootstrap-ui.scss`. La tienda añade los tooltips. La capa CSS de Bootstrap queda bajo el tema existente, que conserva su cuadrícula, utilidades heredadas, colores y puntos de corte. Evita cargar otra hoja completa de Bootstrap sobre el tema.

En cada aplicación ejecuta `npm ci`, `npm run build -- --configuration production` y `node ../shared/check-bootstrap.mjs`. Al actualizar, compara las vistas de móvil, tableta y escritorio y prueba los menús, modales, filtros, descripción del producto, carrito y gráficos del panel.

### Verificación

Ejecuta `npm test` desde `backend/` con Node.js 22. Las pruebas usan usuarios ficticios y simulan PostgreSQL y el correo. Comprueba también la navegación de ambos perfiles, el cierre de sesión y los flujos propios de tu despliegue antes de publicar.
