# Contrato REST y Postman

## Contrato

La especificación OpenAPI 3.0.3 se sirve en `/openapi.json` y Swagger UI en `/api-docs`. Incluye 76 rutas y 101 combinaciones de método y ruta, incluidos rutas alternativas compatibles. El contrato público utiliza JWT Bearer en rutas protegidas, respuestas JSON `success`, `data`, `message` y `meta`, y errores `application/problem+json`. Las descargas binarias, CSV y respuestas 204 no se envuelven.

## Postman

Las colecciones se encuentran en `documentacion/postman/`:

- `Biblioteca_Atlas.postman_collection.json`: operaciones de la API REST.
- `Biblioteca_Atlas_Flujos.postman_collection.json`: flujos funcionales.
- `Biblioteca_Atlas_Azure.postman_environment.json`: entorno de conexión.

Importar las colecciones y el entorno en Postman. Seleccionar Biblioteca Atlas - Azure y establecer el valor local de `password` con la contraseña proporcionada.

Ejecutar los bloques de la colección REST en orden y cada carpeta de flujos funcionales desde su primera solicitud. Las operaciones de escritura generan sus propios registros.

Las credenciales y los tokens de sesión no deben compartirse mediante archivos de entorno exportados.

## Swagger UI

La documentación interactiva está disponible en `/api-docs/`.

Iniciar sesión mediante `POST /api/auth/login` con las credenciales correspondientes. Swagger establece la autorización JWT a partir de la respuesta de autenticación.

Seleccionar una operación, habilitar Try it out, completar los parámetros requeridos y utilizar Execute.

Las operaciones protegidas requieren los permisos establecidos para cada perfil.

## Reportes PDF

Los endpoints `POST /api/reportes/pdf`, `GET /api/reportes/pdf/{id}` y `GET /api/reportes/pdf/{id}/archivo` requieren habilitar `ATLAS_REPORTS_ENABLED=true`, aplicar la migración correspondiente y ejecutar el procesador de reportes para completar solicitudes. Solo los roles SUPER_ADMIN, ADMIN y AUDITOR pueden utilizarlos, y cada solicitud se restringe a su propietario. La creación devuelve 202 y `Location`; el estado puede ser PENDIENTE, GENERADO o FALLIDO. La descarga devuelve PDF o 409 si todavía no existe el documento. Las solicitudes ajenas o inexistentes devuelven 404. La colección conserva el identificador del reporte al recibir 202.

## Procesamiento asíncrono y tiempo real

Los procesadores son procesos separados del servidor HTTP. Las colas utilizan Redis independiente, con política `noeviction` y persistencia. El productor de correo se habilita con `ATLAS_EMAIL_ENABLED=true` y el procesador requiere configuración SMTP. El canal Socket.IO se habilita con `ATLAS_WS_ENABLED=true`, utiliza JWT de acceso en `handshake.auth.token` y admite `project:join` y `project:leave` con identificador numérico y acuse. Emite `task:created`, `task:status_updated` y `project:member_added` a conexiones autorizadas. Los eventos Socket.IO no son operaciones REST y no se incluyen como solicitudes HTTP de Postman. Véanse los documentos específicos para configuración y limitaciones.
