# Modelo relacional

El esquema de Biblioteca Atlas se define mediante 14 migraciones de TypeORM sobre PostgreSQL. Contiene 20 tablas funcionales, sin contar la tabla técnica de control de migraciones. Se registran 17 entidades ORM; adjuntos, configuraciones y reportes generados se gestionan mediante consultas SQL parametrizadas. La sincronización automática se mantiene deshabilitada.

## Inventario de tablas

| Dominio | Tabla | Clave primaria | Responsabilidad |
| --- | --- | --- | --- |
| Seguridad y auditoría | `usuarios` | `id_usuario` | Cuentas, estado y credenciales protegidas. |
| Seguridad y auditoría | `roles` | `id_rol` | Catálogo de roles de trabajo. |
| Seguridad y auditoría | `usuario_rol` | `id_usuario`, `id_rol` | Relación entre cuentas y roles. |
| Seguridad y auditoría | `sesiones` | `id_sesion` | Tokens de renovación protegidos y revocación. |
| Seguridad y auditoría | `auditoria` | `id_auditoria` | Registro histórico de operaciones. |
| Biblioteca | `libros` | `id_libro` | Catálogo bibliográfico. |
| Biblioteca | `ejemplares` | `id_ejemplar` | Inventario físico y disponibilidad. |
| Biblioteca | `miembros` | `id_miembro` | Membresías y solicitudes de lectores. |
| Biblioteca | `prestamos` | `id_prestamo` | Operaciones de préstamo y fechas límite. |
| Biblioteca | `devoluciones` | `id_devolucion` | Registro de devolución de un préstamo. |
| PMS | `proyectos` | `id_proyecto` | Proyectos y responsables. |
| PMS | `miembros_proyecto` | `id_proyecto`, `id_usuario` | Integrantes de proyectos. |
| PMS | `tareas` | `id_tarea` | Actividades, prioridad y estado. |
| PMS | `asignaciones_tarea` | `id_tarea`, `id_usuario` | Responsables asignados a tareas. |
| PMS | `historial_estados_tarea` | `id_historial` | Trazabilidad de transiciones. |
| PMS | `seguimientos` | `id_seguimiento` | Comentarios de seguimiento. |
| Servicios transversales | `notificaciones` | `id_notificacion` | Avisos personales y estado de lectura. |
| Servicios transversales | `archivos_adjuntos` | `id_archivo` | Metadatos y relación con proyecto o tarea. |
| Servicios transversales | `configuraciones` | `id_configuracion` | Preferencias autorizadas del sistema. |
| Servicios transversales | `reportes_generados` | `id_reporte` | Solicitudes, estado y documento PDF persistente. |

## Relaciones referenciales

| Tabla dependiente | Clave foránea | Tabla referenciada | Clave referenciada |
| --- | --- | --- | --- |
| `usuario_rol` | `id_usuario` | `usuarios` | `id_usuario` |
| `usuario_rol` | `id_rol` | `roles` | `id_rol` |
| `usuario_rol` | `id_asignado_por` | `usuarios` | `id_usuario` |
| `sesiones` | `id_usuario` | `usuarios` | `id_usuario` |
| `auditoria` | `id_usuario` | `usuarios` | `id_usuario` |
| `ejemplares` | `id_libro` | `libros` | `id_libro` |
| `miembros` | `id_usuario` | `usuarios` | `id_usuario` |
| `miembros` | `id_revisor` | `usuarios` | `id_usuario` |
| `prestamos` | `id_miembro` | `miembros` | `id_miembro` |
| `prestamos` | `id_ejemplar` | `ejemplares` | `id_ejemplar` |
| `prestamos` | `id_registrado_por` | `usuarios` | `id_usuario` |
| `devoluciones` | `id_prestamo` | `prestamos` | `id_prestamo` |
| `devoluciones` | `id_usuario` | `usuarios` | `id_usuario` |
| `proyectos` | `id_responsable` | `usuarios` | `id_usuario` |
| `miembros_proyecto` | `id_proyecto` | `proyectos` | `id_proyecto` |
| `miembros_proyecto` | `id_usuario` | `usuarios` | `id_usuario` |
| `miembros_proyecto` | `id_agregado_por` | `usuarios` | `id_usuario` |
| `tareas` | `id_proyecto` | `proyectos` | `id_proyecto` |
| `tareas` | `id_creado_por` | `usuarios` | `id_usuario` |
| `tareas` | `id_actualizado_por` | `usuarios` | `id_usuario` |
| `asignaciones_tarea` | `id_tarea` | `tareas` | `id_tarea` |
| `asignaciones_tarea` | `id_usuario` | `usuarios` | `id_usuario` |
| `asignaciones_tarea` | `id_asignado_por` | `usuarios` | `id_usuario` |
| `historial_estados_tarea` | `id_tarea` | `tareas` | `id_tarea` |
| `historial_estados_tarea` | `id_usuario` | `usuarios` | `id_usuario` |
| `seguimientos` | `id_tarea` | `tareas` | `id_tarea` |
| `seguimientos` | `id_autor` | `usuarios` | `id_usuario` |
| `notificaciones` | `id_usuario` | `usuarios` | `id_usuario` |
| `notificaciones` | `id_tarea` | `tareas` | `id_tarea` |
| `archivos_adjuntos` | `id_usuario` | `usuarios` | `id_usuario` |
| `archivos_adjuntos` | `id_proyecto` | `proyectos` | `id_proyecto` |
| `archivos_adjuntos` | `id_tarea` | `tareas` | `id_tarea` |
| `configuraciones` | `id_usuario` | `usuarios` | `id_usuario` |
| `reportes_generados` | `id_usuario` | `usuarios` | `id_usuario` |

## Integridad y reglas de negocio

- Los identificadores y claves compuestas preservan la unicidad de las relaciones de roles, integrantes y asignaciones.
- Un ejemplar admite un único préstamo activo y cada préstamo tiene como máximo una devolución. La duración de 14 días se restringe en PostgreSQL; el máximo de tres préstamos activos por lector se controla en el servicio mediante transacciones.
- Las solicitudes de lectura se conservan en `miembros`, con estado y revisor.
- Las tareas se asignan mediante `asignaciones_tarea`; el historial conserva los cambios de estado. Las restricciones de pertenencia al proyecto se aplican en el servicio.
- Un adjunto pertenece a un proyecto o a una tarea, de forma excluyente. El archivo permanece fuera de la carpeta pública; la base conserva sus metadatos.
- Los reportes PDF se guardan en `reportes_generados.documento` (`bytea`). La solicitud referencia al usuario propietario; los estados admitidos son `PENDIENTE`, `GENERADO` y `FALLIDO`. Las restricciones vinculan estado, documento y fecha de finalización.
- Redis mantiene caché y trabajos asíncronos por separado; las colas no constituyen tablas relacionales.

## Representación física

El [DDL de referencia](../sql/modelo_20_tablas_visual_paradigm.sql) reproduce las instrucciones de creación, alteración e índices de las migraciones, sin datos iniciales. Permite representar tablas, claves y relaciones en Visual Paradigm mediante ingeniería inversa de DDL PostgreSQL. Las migraciones son la fuente de instalación y evolución del esquema.
