import { cargarConfiguracion } from '../../configuracion/configuracion.js';
import { crearFuenteDatos } from '../fuente-datos.js';

const baseDatos = crearFuenteDatos(cargarConfiguracion());
try {
  await baseDatos.initialize();
  const [info] = await baseDatos.query("SELECT current_database() AS base, current_setting('server_version') AS version, current_setting('TimeZone') AS zona");
  console.table([info]);
  const indices: {indexname:string;indexdef:string}[] = await baseDatos.query(`SELECT indexname,indexdef FROM pg_indexes WHERE schemaname=current_schema() AND indexname = ANY($1) ORDER BY indexname`, [['uq_prestamo_activo_ejemplar','idx_prestamos_miembro_estado','idx_proyectos_visibles_fecha_id','idx_tareas_visibles_fecha_id','idx_tareas_proyecto_fecha_id']]);
  const restricciones: {conname:string;definicion:string}[] = await baseDatos.query(`SELECT conname,pg_get_constraintdef(oid) AS definicion FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = ANY($1) ORDER BY conname`, [['ck_prestamos_duracion','ck_prestamos_estado','ck_tarea_estado','ck_proyecto_fechas']]);
  console.table(indices);
  console.table(restricciones);
  if (indices.length !== 5 || restricciones.length !== 4) { process.stderr.write('Faltan índices o restricciones esperados. Revisa las migraciones.\n'); process.exitCode = 1; }
  else process.stdout.write('Índices y restricciones de la revisión presentes. synchronize: false.\n');
} catch {
  process.stderr.write('No se pudo verificar el esquema. Revisa la configuración y conexión PostgreSQL.\n'); process.exitCode = 1;
} finally { if (baseDatos.isInitialized) await baseDatos.destroy(); }
