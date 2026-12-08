# Publicación de trabajos de correo

La publicación opcional en `email-queue` se realiza después de confirmar las transacciones de registro libre, alta de operador, creación de tareas con responsables y asignación posterior. No modifica las respuestas existentes, las autorizaciones, las credenciales ni las notificaciones internas. Se transmiten exclusivamente identificadores y tipo de evento.

La variable `ATLAS_EMAIL_ENABLED=true` habilita el productor; por defecto permanece desactivado. El consumidor SMTP es un proceso independiente. La prueba utiliza un prefijo Redis aleatorio y no activa el productor del servidor ni ejecuta operaciones de negocio contra PostgreSQL.

El productor tiene espera acotada y registra fallos sin devolver una respuesta de error para una operación de negocio ya confirmada. Esta integración es de mejor esfuerzo: no garantiza la publicación si Redis está indisponible o el proceso termina entre la confirmación y el encolado. Un timeout tampoco confirma que el trabajo no se haya encolado. Para entrega recuperable se requiere un patrón outbox transaccional o mecanismo equivalente; no se garantiza entrega exactamente una vez. La verificación del productor utiliza Redis aislado y no realiza envíos SMTP reales.
