# Alcance funcional y modelado de procesos

Biblioteca Atlas integra la gestión de servicios bibliotecarios, la administración de proyectos y tareas (PMS) y los servicios transversales que permiten controlar y dar seguimiento a sus operaciones.

El documento académico [Modelado de procesos del sistema Biblioteca Atlas](modelado-procesos.pdf) establece 72 procesos funcionales y 35 subprocesos internos representados mediante BPMN 2.0 en Bonita Studio. Constituye la referencia funcional para identificar actores, actividades, validaciones y reglas de negocio. No implica la ejecución automática de los procesos mediante un motor BPMN.

## Áreas funcionales

| Área | Procesos funcionales | Componente de implementación |
| --- | --- | --- |
| Seguridad, usuarios y sesiones | P001–P010 | `src/modulos/seguridad/` |
| Catálogo y ejemplares | P011–P018 | `src/modulos/biblioteca/` |
| Miembros y solicitudes | P019–P029 | `src/modulos/biblioteca/` |
| Préstamos y devoluciones | P030–P035 | `src/modulos/biblioteca/` |
| Proyectos e integrantes | P036–P043 | `src/modulos/pms/` |
| Tareas y asignaciones | P044–P054 | `src/modulos/pms/` |
| Seguimientos y comentarios | P055–P056 | `src/modulos/pms/` |
| Auditoría | P057 | `src/modulos/auditoria/` |
| Notificaciones | P058–P061 | `src/modulos/notificaciones/` |
| Reportes y estadísticas | P062–P064 | `src/modulos/reportes/` |
| Archivos adjuntos | P065–P068 | `src/modulos/adjuntos/` |
| Configuraciones | P069–P070 | `src/modulos/configuraciones/` |
| Indicadores y caché PMS | P071–P072 | `src/modulos/pms/`, `src/compartido/cache/` |

Esta correspondencia identifica los componentes por área; no constituye una certificación individual de las 107 operaciones ni de su cobertura de pruebas.

## Actores y control de acceso

| Perfil | Responsabilidad funcional |
| --- | --- |
| Cuenta general | Acceso a las operaciones autorizadas de cuenta, catálogo y solicitud de membresía. |
| Lector | Servicios bibliotecarios correspondientes a su membresía y consulta de su historial. |
| SUPER_ADMIN | Administración de usuarios, asignación de roles y gestión del sistema. |
| ADMIN | Gestión bibliotecaria y administrativa de proyectos y tareas. |
| MANAGER | Gestión de proyectos bajo su responsabilidad, integrantes y tareas. |
| OPERATOR | Participación en proyectos y ejecución de tareas conforme a sus asignaciones. |
| AUDITOR | Consulta autorizada de proyectos, tareas, auditoría y reportes. |

La implementación registra cinco roles de trabajo. El lector, identificado como READER en el documento de modelado, corresponde a un perfil funcional de membresía bibliotecaria, no a un sexto rol RBAC persistido. El registro público no concede roles de trabajo. La autorización también considera el estado de la cuenta, pertenencia a los proyectos, responsabilidad y asignación de tareas.

## Reglas de negocio destacadas

- Los préstamos se registran en transacciones; se aplican un máximo de tres préstamos activos por lector, vigencia de 14 días y disponibilidad exclusiva de cada ejemplar.
- La membresía bibliotecaria requiere aprobación; su habilitación y estado condicionan las operaciones de préstamo.
- La baja lógica conserva la información histórica en los recursos que la implementan.
- La asignación de tareas requiere personal elegible e integrante del proyecto; los cambios de estado generan historial.
- Los estados PMS de tareas son `TODO`, `IN_PROGRESS`, `IN_REVIEW` y `DONE`.
- Las notificaciones internas se asocian a operaciones del PMS; la consulta se restringe al destinatario.
- Los archivos adjuntos están sujetos a las autorizaciones del proyecto o tarea correspondiente.

## Familias de endpoints

| Recurso | Rutas principales |
| --- | --- |
| Autenticación | `/api/auth` |
| Usuarios | `/api/usuarios` |
| Libros y ejemplares | `/api/libros`, `/api/ejemplares` |
| Membresías | `/api/miembros` |
| Préstamos | `/api/prestamos` |
| Proyectos | `/api/proyectos`, `/api/projects` |
| Tareas | `/api/tareas`, `/api/tasks`, `/api/projects/:id/tasks` |
| Auditoría | `/api/auditoria` |
| Notificaciones | `/api/notificaciones` |
| Reportes | `/api/reportes` |
| Adjuntos | `/api/adjuntos` |
| Configuración | `/api/configuraciones` |
| Indicadores | `/api/projects/:id/dashboard`, `/api/metrics` |
| Diagnóstico | `/api/health` |

Los métodos y parámetros se definen en los archivos de rutas y DTO del backend. La especificación OpenAPI se encuentra disponible en `/openapi.json`; Swagger UI se sirve en `/api-docs`.
