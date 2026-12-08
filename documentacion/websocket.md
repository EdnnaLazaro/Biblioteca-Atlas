# Sincronización PMS mediante Socket.IO

El servidor utiliza el mismo puerto HTTP de la API. La activación se controla mediante `ATLAS_WS_ENABLED=true`; el canal permanece desactivado por defecto.

El cliente presenta el JWT de acceso mediante `auth.token`, nunca como parámetro de URL. El servidor comprueba firma, emisor, audiencia, tipo, expiración y estado de la cuenta. Los permisos se consultan al suscribirse y antes de cada entrega. Los operadores que solo tienen ese rol reciben eventos de tareas asignadas.

| Evento | Dirección | Datos |
| --- | --- | --- |
| `project:join` | Cliente a servidor | Identificador numérico de proyecto; respuesta `{ok}` |
| `project:leave` | Cliente a servidor | Identificador numérico de proyecto; respuesta `{ok}` |
| `task:created` | Servidor a cliente | `id_proyecto`, `id_tarea`, `estado` |
| `task:status_updated` | Servidor a cliente | `id_proyecto`, `id_tarea`, `estado` |
| `project:member_added` | Servidor a cliente | `id_proyecto`, `id_usuario` |

Los eventos se publican después de confirmar la operación de negocio. Los fallos de publicación no alteran la respuesta HTTP. La entrega no es durable: el cliente debe consultar la API después de reconectar. Las conexiones caducan al expirar el JWT. Las salas se limitan a una instancia del backend; no existe distribución de salas entre réplicas del backend. La prueba utiliza conexiones reales Socket.IO, JWT sintéticos y una autorización simulada, sin acceder a PostgreSQL.
