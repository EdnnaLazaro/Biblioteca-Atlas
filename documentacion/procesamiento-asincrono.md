# Procesamiento asíncrono

El subsistema de colas utiliza BullMQ y una instancia Redis independiente del almacenamiento temporal de consultas PMS. El servicio local `redis-colas` escucha exclusivamente en la interfaz de loopback (puerto 6380), utiliza persistencia AOF y mantiene la política `noeviction` para proteger las claves de los trabajos.

| Cola | Finalidad |
|---|---|
| `email-queue` | Trabajos de correo de bienvenida y notificación de asignaciones. |
| `reports-queue` | Trabajos asociados a la generación asíncrona de reportes. |

Cada trabajo dispone de tres intentos totales con espera exponencial a partir de un segundo. Los resultados y fallos tienen una retención acotada en Redis. La fábrica de colas recibe la conexión de forma explícita y permite configurar un prefijo de aislamiento.

La verificación `scripts/verificar-colas.mjs` ejecuta trabajos sintéticos bajo un prefijo aleatorio: una operación exitosa y otra que falla dos veces antes de completarse. No utiliza PostgreSQL, no envía correos ni genera reportes reales. Los procesadores de correo y PDF consumen las colas de forma independiente del servidor HTTP.
