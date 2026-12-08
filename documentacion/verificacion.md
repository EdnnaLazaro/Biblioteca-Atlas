# Verificación del sistema

## Pruebas automatizadas

La suite Mocha integra pruebas unitarias, contratos HTTP, seguridad y persistencia. Las pruebas de integración requieren PostgreSQL y Redis aislados de los datos operativos.

| Comando | Alcance |
| --- | --- |
| `npm test` | Suite de pruebas; las integraciones se omiten si sus variables de conexión no están configuradas. |
| `npm run test:integration` | Inicia PostgreSQL 16 y Redis 7 de pruebas mediante Docker Compose, espera su disponibilidad, ejecuta la suite completa sin admitir omisiones y detiene los servicios. |
| `npm run test:coverage` | Genera cobertura de las pruebas disponibles. |
| `npm run test:integral` | Ejecuta la regresión completa y las suites complementarias con cobertura combinada en servicios aislados. |
| `npm run test:demo` | Ejecuta los escenarios de interfaz Playwright contra una API local con datos de demostración. |

`compose.pruebas.yaml` utiliza los puertos locales 55432 y 56379 y la base `biblioteca_atlas_test`. El almacenamiento de PostgreSQL de pruebas es temporal. Los servicios de la aplicación utilizan una configuración independiente. El comando de integración requiere Docker Compose con soporte de `up --wait`.

## Diagnóstico y persistencia

`GET /api/health` ejecuta una consulta PostgreSQL y, cuando Redis está configurado, una operación PING. Devuelve HTTP 503 cuando alguna dependencia configurada no responde y HTTP 200 cuando las dependencias requeridas están disponibles. La ausencia de configuración Redis se identifica como `DESACTIVADO`.

Las pruebas de esquema comprueban las 14 migraciones registradas, las 20 tablas de aplicación y los cinco roles del sistema. La comprobación real verifica que una segunda ejecución de las migraciones no tenga cambios pendientes. `npm run db:check` permite verificar índices y restricciones seleccionados de la base configurada.

## Demostración de interfaz

La demostración requiere una API local operativa, PostgreSQL y Redis, Chromium instalado mediante `npx playwright install chromium`, y dos cuentas de prueba: un administrador y un operador con rol exclusivo `OPERATOR`. Las credenciales se proporcionan mediante las variables `ATLAS_ADMIN_EMAIL`, `ATLAS_ADMIN_PASSWORD`, `ATLAS_OPERATOR_EMAIL` y `ATLAS_OPERATOR_PASSWORD`. En Windows, `demostracion/ejecutar-demo.ps1` solicita las credenciales durante la ejecución.

La preparación automatizada utiliza la API para crear un proyecto activo, vincular al operador y generar una tarea asignada. Cada ejecución utiliza nombres únicos. Al finalizar se solicita la baja lógica de los recursos creados y se revocan las sesiones de preparación; se conserva la trazabilidad de auditoría. La suite debe ejecutarse contra un entorno de demostración con cuentas y datos no productivos. La configuración ejecuta el navegador sin interfaz gráfica por defecto; `ATLAS_DEMO_HEADLESS=0` habilita la visualización.

## Correspondencia funcional

| Modelado BPMN | Verificación |
| --- | --- |
| P009, SP006, SP007 | Estado de cuenta y reevaluación de permisos vigentes. |
| P036–P043 | Acceso, administración de proyectos e integrantes. |
| P044–P054, SP023–SP025 | Consultas de tareas, asignaciones, restricciones y estados. |
| P071–P072, SP033–SP035 | Disponibilidad de Redis y comportamiento de caché. |
