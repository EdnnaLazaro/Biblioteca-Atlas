# Biblioteca Atlas

Sistema de gestión bibliotecaria y administración de proyectos (PMS). Integra una API REST, persistencia relacional, seguridad basada en roles, caché de consultas y una interfaz web.

## Funcionalidades

- Seguridad: registro institucional, autenticación JWT, sesiones y administración de usuarios y roles.
- Biblioteca: catálogo, ejemplares, solicitudes de membresía, lectores, préstamos y devoluciones.
- PMS: proyectos, integrantes, tareas, asignaciones, cambios de estado y seguimientos.
- Servicios transversales: auditoría, notificaciones internas, reportes CSV, estadísticas, archivos adjuntos y configuraciones.
- Procesamiento asíncrono: BullMQ, procesadores de correo y PDF, solicitudes de reportes persistentes y eventos Socket.IO. Los componentes opcionales requieren habilitación y configuración explícitas.

## Tecnologías

Node.js, TypeScript, Express, PostgreSQL 16/17, TypeORM, Redis 7, Zod, JWT, bcrypt, BullMQ, Nodemailer, pdf-lib, Socket.IO, Swagger UI, Mocha, Chai, Supertest y Playwright. Interfaz web integrada con HTML, CSS y JavaScript.

## Estructura

| Directorio | Contenido |
| --- | --- |
| `src/` | Backend modular, configuración, persistencia y pruebas automatizadas. |
| `publico/` | Interfaz web y recursos estáticos. |
| `sql/` | Modelo relacional de referencia. |
| `documentacion/` | Arquitectura, documentación funcional, modelado BPMN y ejemplos HTTP. |
| `demostracion/` | Pruebas de interfaz con Playwright. |

## Ejecución local

Requisitos: Node.js (según `package.json`), npm y Docker con Compose, o instancias compatibles de PostgreSQL y Redis. La configuración se define mediante `.env`, a partir de `.env.example`. Los secretos JWT deben ser independientes y las credenciales de administración se gestionan fuera del repositorio.

```bash
npm ci
docker compose up -d
npm run db:migrate
npm run dev
```

| Recurso | Dirección local |
| --- | --- |
| Interfaz web | http://localhost:3000/ |
| Swagger UI | http://localhost:3000/api-docs |
| OpenAPI JSON | http://localhost:3000/openapi.json |
| Diagnóstico | http://localhost:3000/api/health |

## Acceso al sistema

| Recurso | Dirección |
| --- | --- |
| Interfaz web | https://biblioteca-atlas-3deb392d.northcentralus.cloudapp.azure.com/ |
| Swagger UI | https://biblioteca-atlas-3deb392d.northcentralus.cloudapp.azure.com/api-docs/ |
| OpenAPI | https://biblioteca-atlas-3deb392d.northcentralus.cloudapp.azure.com/openapi.json |
| Diagnóstico | https://biblioteca-atlas-3deb392d.northcentralus.cloudapp.azure.com/api/health |

Las instrucciones de acceso mediante Postman se encuentran en [Postman](documentacion/postman/LEEME.md).

El entorno publicado contiene datos sintéticos. Las credenciales se proporcionan por separado.

## Verificación

`npm run build` compila TypeScript; `npm test` ejecuta las pruebas automatizadas; `npm run test:coverage` genera el informe de cobertura. El comando `npm run test:integration` prepara servicios aislados y ejecuta la suite completa sin admitir pruebas omitidas. `npm run test:integral` reúne la regresión y las suites complementarias con cobertura combinada. La inicialización del administrador, las condiciones de seguridad y los detalles de ejecución se describen en la documentación técnica.

## Documentación

- [Modelo relacional de 20 tablas](documentacion/modelo-relacional.md)
- [Arquitectura y operación](documentacion/arquitectura.md)
- [Verificación del sistema](documentacion/verificacion.md)
- [Alcance funcional y modelado](documentacion/alcance-funcional.md)
- [Matriz de trazabilidad funcional](documentacion/matriz-trazabilidad.md)
- [Despliegue en contenedores](documentacion/contenedores.md)
- [Modelado de procesos BPMN](documentacion/modelado-procesos.pdf)
- [Ejemplos HTTP: autenticación](documentacion/autenticacion.http)
- [Ejemplos HTTP: PMS](documentacion/pms.http)
- [Contrato REST y Postman](documentacion/api-rest.md)
- [Procesamiento asíncrono](documentacion/procesamiento-asincrono.md)
- [Procesador de correo](documentacion/procesador-correo.md)
- [Publicación de correo](documentacion/publicacion-correo.md)
- [Procesador de reportes](documentacion/procesador-reportes.md)
- [Reportes persistentes](documentacion/reportes-persistentes.md)
- [WebSockets](documentacion/websocket.md)
- [Caché distribuida](documentacion/cache-distribuida.md)
