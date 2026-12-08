# Procesador de reportes PDF

El consumidor de `reports-queue` genera documentos PDF para actividad bibliotecaria y gestión de proyectos. El contrato `DatosReporte` reutiliza la estructura devuelta por `ReportesServicio.consultar`. Los documentos contienen un resumen, información detallada y paginación. Los caracteres que no admiten las fuentes estándar se sustituyen por un signo de interrogación.

El trabajo en Redis solo contiene el identificador de solicitud; los datos y el documento se gestionan mediante un adaptador de persistencia. El resultado de BullMQ no contiene el PDF. Los trabajos inválidos o inexistentes no se reintentan; los errores recuperables siguen la política de tres intentos con espera exponencial configurada en las colas.

La prueba `node scripts/verificar-procesador-reportes.mjs` usa un prefijo exclusivo y datos sintéticos, comprueba la apertura de los PDF, la paginación, los reintentos y los trabajos inválidos. No consulta PostgreSQL ni escribe archivos de reporte en el entorno habitual.

El procesador independiente utiliza PostgreSQL para conservar las solicitudes y documentos. La API controla el acceso por rol y propietario. El despliegue aislado verifica la generación, persistencia y descarga de PDF mediante Nginx. Los endpoints de resumen y CSV operan de forma independiente.
