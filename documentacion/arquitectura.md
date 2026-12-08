# Arquitectura y operación

## Organización del sistema

Biblioteca Atlas utiliza una arquitectura modular en un único servicio Node.js. La interfaz web se sirve desde Express y consume la API del sistema. Los módulos agrupan las responsabilidades funcionales; los componentes compartidos centralizan la validación de contratos, errores, caché y documentación OpenAPI.

| Componente | Responsabilidad |
| --- | --- |
| `src/servidor.ts` | Inicialización de servicios, escucha HTTP y cierre del proceso. |
| `src/aplicacion.ts` | Configuración de Express, seguridad HTTP y composición de rutas. |
| `src/configuracion/` | Validación de las variables de entorno. |
| `src/base-datos/entidades/` | Entidades relacionales mapeadas mediante TypeORM. |
| `src/base-datos/migraciones/` | Evolución versionada del esquema de PostgreSQL. |
| `src/base-datos/scripts/` | Migraciones, inicialización administrativa y diagnóstico del esquema. |
| `src/modulos/` | Lógica de seguridad, biblioteca, PMS y servicios transversales. |
| `src/compartido/` | Middleware, errores, caché, utilidades y especificación OpenAPI. |
| `src/pruebas/` | Pruebas unitarias, HTTP e integración. |
| `demostracion/` | Pruebas de interfaz y navegación mediante Playwright. |

Las rutas definen los endpoints y sus restricciones; los controladores procesan las solicitudes HTTP; los DTO establecen los contratos de validación; los servicios aplican las reglas de negocio y las operaciones de persistencia. Los módulos de adjuntos y configuraciones concentran sus operaciones en sus archivos de rutas.

## Persistencia

PostgreSQL almacena las cuentas, permisos, sesiones, recursos bibliotecarios y operaciones del PMS. Las 14 migraciones crean 20 tablas de aplicación; 17 cuentan con entidades TypeORM registradas. Las tablas `archivos_adjuntos`, `configuraciones` y `reportes_generados` se consultan mediante SQL parametrizado. El esquema no se sincroniza automáticamente (`synchronize: false`).

El archivo `sql/modelo_20_tablas_visual_paradigm.sql` constituye un modelo de referencia de las 20 tablas implementadas, no un script de instalación. Incluye `reportes_generados`, con el documento PDF y su estado persistente. El [modelo relacional](modelo-relacional.md) describe las claves y relaciones. El esquema operativo se define por las migraciones, no por el DDL de referencia.

Los adjuntos se almacenan fuera del directorio público, en `storage/adjuntos` por defecto. Los metadatos y las relaciones de acceso permanecen en PostgreSQL.

## Seguridad y contrato HTTP

La autenticación utiliza tokens JWT de acceso y renovación, contraseñas protegidas con bcrypt y verificación del estado y roles de la cuenta en PostgreSQL. La sesión web utiliza una cookie HttpOnly para el token de renovación. Las rutas protegidas de la API admiten autorización Bearer.

Las respuestas JSON exitosas presentan `success`, `data`, `message` y `meta`; las respuestas de error utilizan un formato de problema HTTP. Las descargas y respuestas sin cuerpo conservan su formato. El encabezado `X-Atlas-Contrato: legacy` mantiene la compatibilidad con la interfaz web existente.

## Caché

Redis es opcional para las consultas PMS. La caché distingue identidad, roles, alcance y filtros. Las escrituras exitosas invalidan las lecturas mediante una revisión compartida en Redis; las claves previas expiran según el TTL. Si Redis no está disponible, la API consulta PostgreSQL. No se garantiza consistencia inmediata entre instancias durante una partición de red.

## Procesamiento asíncrono y tiempo real

BullMQ utiliza una instancia Redis independiente, persistente y configurada con `noeviction`. Los procesadores procesan correos y reportes PDF fuera del proceso HTTP. Socket.IO proporciona salas por proyecto y autentica las conexiones con JWT. Los componentes requieren habilitación explícita; las condiciones de configuración y las limitaciones se describen en [Procesamiento asíncrono](procesamiento-asincrono.md), [Reportes persistentes](reportes-persistentes.md) y [WebSockets](websocket.md).

## Configuración local

| Variable | Propósito |
| --- | --- |
| `NODE_ENV`, `PORT` | Entorno y puerto HTTP. |
| `DATABASE_URL` | Conexión PostgreSQL. |
| `DATABASE_SSL_MODE` | TLS PostgreSQL: `verify-full` verifica el certificado; `disable` se reserva para conexiones locales aisladas. El valor predeterminado en producción es `verify-full`. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Secretos distintos, de al menos 32 caracteres. |
| `JWT_ISSUER`, `JWT_AUDIENCE` | Identificación y audiencia de los tokens. |
| `BCRYPT_ROUNDS` | Factor de costo de bcrypt. |
| `INSTITUTIONAL_EMAIL_DOMAINS` | Dominios de correo institucional autorizados. |
| `CORS_ORIGINS` | Orígenes HTTP autorizados. |
| `REDIS_URL`, `REDIS_CACHE_TTL` | Conexión opcional y vigencia de caché (60 a 300 segundos). |
| `ATLAS_ARCHIVOS_DIR` | Directorio privado de adjuntos. |
| `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_PASSWORD` | Datos de inicialización del primer superadministrador. |
| `TEST_DATABASE_URL`, `TEST_REDIS_URL` | Conexiones aisladas para pruebas de integración. |

El archivo `.env.example` contiene una plantilla de desarrollo; los secretos y valores privados se proporcionan mediante `.env` o variables de entorno. PostgreSQL y Redis se pueden iniciar con `docker compose up -d`. El Compose de esta versión contiene los servicios de datos, no el backend. La configuración de desarrollo no constituye una configuración de producción.

## Comandos

| Comando | Función |
| --- | --- |
| `npm ci` | Instala las dependencias fijadas en el archivo de bloqueo. |
| `npm run build` | Compila el código TypeScript. |
| `npm run db:migrate` | Aplica las migraciones pendientes. |
| `npm run db:check` | Comprueba índices y restricciones seleccionados. |
| `npm run admin:create` | Inicializa el primer SUPER_ADMIN si aún no existe. |
| `npm run dev` | Inicia el servidor en modo desarrollo. |
| `npm start` | Ejecuta el código compilado. |
| `npm test` | Ejecuta las pruebas Mocha, Chai y Supertest. |
| `npm run test:integration` | Ejecuta la suite completa con servicios aislados de Docker Compose. |
| `npm run test:integral` | Ejecuta regresión y suites complementarias con cobertura combinada en servicios aislados. |
| `npm run test:demo` | Ejecuta la demostración automatizada de interfaz. |
| `npm run test:coverage` | Genera cobertura mediante c8. |
| `npm run audit:prod` | Consulta vulnerabilidades de dependencias de producción. |

La inicialización administrativa requiere los valores `BOOTSTRAP_ADMIN_*` y un correo de dominio autorizado. El secreto inicial se retira del entorno una vez realizada la operación. Las pruebas de integración PostgreSQL requieren una base independiente cuyo nombre termine en `_test`; la base operativa no se utiliza para las pruebas. Redis de pruebas también se mantiene aislado.

Playwright utiliza una API local con cuentas de prueba administrativas y operativas. Los proyectos y tareas necesarios se crean automáticamente mediante la API, sin depender de registros previos. Los detalles de los entornos y la ejecución se describen en [Verificación del sistema](verificacion.md).
