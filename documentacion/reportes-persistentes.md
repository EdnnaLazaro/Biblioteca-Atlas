# Solicitudes y descarga de reportes PDF

La migración `CrearReportesGenerados1795900000000` agrega la tabla `reportes_generados`. Cada solicitud conserva el propietario, tipo, periodo, estado, fechas y PDF en PostgreSQL. El API devuelve metadatos, nunca el contenido binario en JSON. El documento se descarga por separado.

| Método | Ruta | Resultado |
| --- | --- | --- |
| POST | `/api/reportes/pdf` | 202, solicitud pendiente; cuerpo `{"tipo":"biblioteca","filtros":{"fecha_desde":"2026-01-01","fecha_hasta":"2026-01-31"}}` |
| GET | `/api/reportes/pdf/:id` | Estado de la solicitud |
| GET | `/api/reportes/pdf/:id/archivo` | PDF generado; 409 mientras no esté disponible |

Las rutas requieren autenticación, rol SUPER_ADMIN, ADMIN o AUDITOR y propiedad de la solicitud. Una solicitud ajena devuelve 404. El procesador vuelve a comprobar la cuenta y su rol antes de consultar datos. Los endpoints CSV y resumen conservan su comportamiento.

El despachador consulta las solicitudes pendientes y publica un identificador estable en BullMQ. Si Redis no está disponible, la fila permanece pendiente para un ciclo posterior. Los fallos terminales se reconcilian en PostgreSQL; los reintentos usan la política de la cola. El PDF se calcula con datos vigentes al procesar, no con una instantánea al solicitar. El procesamiento y el guardado toleran la repetición de trabajos. No se garantiza una única ejecución del cálculo. El alcance del módulo comprende la generación, conservación y descarga de documentos, sin una política automatizada de retención.

El API y el procesador se activan mediante `ATLAS_REPORTS_ENABLED=true` después de aplicar la migración de forma explícita. El procesador se ejecuta por separado con `node dist/procesadores/reportes.js`. La conexión a Redis de colas usa `ATLAS_QUEUE_HOST` y `ATLAS_QUEUE_PORT` (por defecto 127.0.0.1:6380), con contraseña opcional. No se activa ni se migra la base habitual durante la prueba.

La prueba `scripts/verificar-reportes-persistentes.mjs` utiliza exclusivamente una base temporal en el puerto 55433, usuarios de prueba y un prefijo de cola aleatorio. Comprueba autorización, solicitud, persistencia, descarga y fallo terminal. Las operaciones de reportes PDF se documentan en OpenAPI y forman parte de la regresión combinada.
