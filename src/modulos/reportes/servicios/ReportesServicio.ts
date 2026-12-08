/** Genera estadísticas y conjuntos de datos para reportes bibliotecarios y PMS. */
import type { DataSource } from 'typeorm';
import { ErrorAplicacion } from '../../../compartido/errores/ErrorAplicacion.js';
import type { FiltrosReportesDto } from '../dtos/reportes.dto.js';

export type Periodo = { fecha_desde: string; fecha_hasta: string };
type Conteo = Record<string, number>;
type DiaActividad = { fecha: string; prestamos: number; devoluciones: number };
type AsignacionPersona = {
  id_usuario: number; nombre: string; por_hacer: number; en_progreso: number;
  en_revision: number; completadas: number; total_asignadas: number;
};
const ZONA_HORARIA = 'America/Mexico_City';
const MAX_PERSONAS = 500;

function fechaHoyMexico(): string {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA_HORARIA, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const valor = (tipo: string) => partes.find(p => p.type === tipo)?.value ?? '';
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}
function diaMenos(fecha: string, dias: number): string {
  const date = new Date(`${fecha}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - dias);
  return date.toISOString().slice(0, 10);
}
export function resolverPeriodo(filtro: FiltrosReportesDto): Periodo {
  const hasta = filtro.fecha_hasta ?? fechaHoyMexico();
  const desde = filtro.fecha_desde ?? diaMenos(hasta, 29);
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 86400000;
  if (!Number.isFinite(dias) || dias < 0 || dias > 365) {
    throw new ErrorAplicacion(400, 'Periodo invalido', 'El periodo debe ser de 1 a 366 dias');
  }
  return { fecha_desde: desde, fecha_hasta: hasta };
}
function numeros(fila: Record<string, unknown> | undefined): Conteo {
  return Object.fromEntries(Object.entries(fila ?? {}).map(([clave, valor]) => [clave, Number(valor ?? 0)]));
}

export function campoCsv(valor: unknown): string {
  let texto = String(valor ?? '');
  // eslint-disable-next-line no-control-regex -- Detecta fórmulas CSV precedidas por caracteres de control.
  if (/^[\s\u0000-\u001f]*[=+\-@]/u.test(texto)) texto = `'${texto}`;
  return `"${texto.replaceAll('"', '""')}"`;
}
export function serializarCsv(cabeceras: string[], filas: unknown[][]): string {
  return '\uFEFF' + [cabeceras, ...filas].map(fila => fila.map(campoCsv).join(',')).join('\r\n') + '\r\n';
}

export class ReportesServicio {
  constructor(private readonly db: DataSource) {}

  async consultar(filtros: FiltrosReportesDto) {
    const periodo = resolverPeriodo(filtros);
    const params = [periodo.fecha_desde, periodo.fecha_hasta];
    const [resumenBibliotecaRows, movimientosRows, actividadRows, resumenPmsRows, asignacionesRows] = await Promise.all([
      this.db.query(`SELECT
        (SELECT COUNT(*)::int FROM libros WHERE eliminado_en IS NULL) AS titulos,
        (SELECT COUNT(*)::int FROM ejemplares e JOIN libros l ON l.id_libro = e.id_libro WHERE e.eliminado_en IS NULL AND l.eliminado_en IS NULL) AS ejemplares,
        (SELECT COUNT(*)::int FROM ejemplares e JOIN libros l ON l.id_libro = e.id_libro WHERE e.eliminado_en IS NULL AND l.eliminado_en IS NULL AND e.estado = 'AVAILABLE') AS ejemplares_disponibles,
        (SELECT COUNT(*)::int FROM miembros WHERE activo = true AND estado_solicitud = 'APROBADA') AS lectores_aprobados,
        (SELECT COUNT(*)::int FROM prestamos WHERE estado = 'ACTIVE') AS prestamos_activos,
        (SELECT COUNT(*)::int FROM prestamos WHERE estado = 'ACTIVE' AND fecha_limite < (now() AT TIME ZONE 'America/Mexico_City')::date) AS prestamos_vencidos`),
      this.db.query(`SELECT
        (SELECT COUNT(*)::int FROM prestamos WHERE fecha_prestamo BETWEEN $1::date AND $2::date) AS prestamos_periodo,
        (SELECT COUNT(*)::int FROM devoluciones WHERE fecha_devolucion >= ($1::date AT TIME ZONE 'America/Mexico_City')
           AND fecha_devolucion < (($2::date + 1) AT TIME ZONE 'America/Mexico_City')) AS devoluciones_periodo`, params),
      this.db.query(`WITH dias AS (
          SELECT generate_series($1::date, $2::date, interval '1 day')::date AS fecha
        ), p AS (
          SELECT fecha_prestamo AS fecha, COUNT(*)::int AS total FROM prestamos
          WHERE fecha_prestamo BETWEEN $1::date AND $2::date GROUP BY fecha_prestamo
        ), d AS (
          SELECT (fecha_devolucion AT TIME ZONE 'America/Mexico_City')::date AS fecha, COUNT(*)::int AS total
          FROM devoluciones WHERE fecha_devolucion >= ($1::date AT TIME ZONE 'America/Mexico_City')
            AND fecha_devolucion < (($2::date + 1) AT TIME ZONE 'America/Mexico_City')
          GROUP BY 1
        )
        SELECT to_char(dias.fecha, 'YYYY-MM-DD') AS fecha,
               COALESCE(p.total, 0)::int AS prestamos, COALESCE(d.total, 0)::int AS devoluciones
        FROM dias LEFT JOIN p USING (fecha) LEFT JOIN d USING (fecha) ORDER BY dias.fecha ASC`, params),
      this.db.query(`SELECT
        (SELECT COUNT(*)::int FROM proyectos WHERE eliminado_en IS NULL AND estado = 'PLANNING') AS proyectos_planeacion,
        (SELECT COUNT(*)::int FROM proyectos WHERE eliminado_en IS NULL AND estado = 'ACTIVE') AS proyectos_activos,
        (SELECT COUNT(*)::int FROM proyectos WHERE eliminado_en IS NULL AND estado = 'COMPLETED') AS proyectos_completados,
        COUNT(*) FILTER (WHERE t.estado = 'TODO')::int AS tareas_por_hacer,
        COUNT(*) FILTER (WHERE t.estado = 'IN_PROGRESS')::int AS tareas_en_progreso,
        COUNT(*) FILTER (WHERE t.estado = 'IN_REVIEW')::int AS tareas_en_revision,
        COUNT(*) FILTER (WHERE t.estado = 'DONE')::int AS tareas_completadas,
        COUNT(*) FILTER (WHERE t.creado_en >= ($1::date AT TIME ZONE 'America/Mexico_City')
          AND t.creado_en < (($2::date + 1) AT TIME ZONE 'America/Mexico_City'))::int AS tareas_creadas_periodo
        FROM tareas t JOIN proyectos p ON p.id_proyecto = t.id_proyecto
        WHERE t.eliminado_en IS NULL AND p.eliminado_en IS NULL`, params),
      this.db.query(`SELECT u.id_usuario, u.nombre,
          COUNT(*) FILTER (WHERE t.estado = 'TODO')::int AS por_hacer,
          COUNT(*) FILTER (WHERE t.estado = 'IN_PROGRESS')::int AS en_progreso,
          COUNT(*) FILTER (WHERE t.estado = 'IN_REVIEW')::int AS en_revision,
          COUNT(*) FILTER (WHERE t.estado = 'DONE')::int AS completadas,
          COUNT(*)::int AS total_asignadas
        FROM asignaciones_tarea a
        JOIN tareas t ON t.id_tarea = a.id_tarea AND t.eliminado_en IS NULL
        JOIN proyectos p ON p.id_proyecto = t.id_proyecto AND p.eliminado_en IS NULL
        JOIN usuarios u ON u.id_usuario = a.id_usuario
        GROUP BY u.id_usuario, u.nombre
        ORDER BY total_asignadas DESC, u.nombre ASC, u.id_usuario ASC
        LIMIT $1`, [MAX_PERSONAS + 1])
    ]);
    const asignaciones = asignacionesRows as AsignacionPersona[];
    const actividad = (actividadRows as DiaActividad[]).map(d => ({
      fecha: d.fecha, prestamos: Number(d.prestamos), devoluciones: Number(d.devoluciones)
    }));
    return {
      periodo,
      biblioteca: { ...numeros(resumenBibliotecaRows[0]), ...numeros(movimientosRows[0]) },
      pms: numeros(resumenPmsRows[0]),
      actividad_biblioteca: actividad,
      asignaciones_por_persona: asignaciones.slice(0, MAX_PERSONAS).map(a => ({
        id_usuario: Number(a.id_usuario), nombre: a.nombre,
        por_hacer: Number(a.por_hacer), en_progreso: Number(a.en_progreso),
        en_revision: Number(a.en_revision), completadas: Number(a.completadas),
        total_asignadas: Number(a.total_asignadas)
      })),
      asignaciones_limitadas: asignaciones.length > MAX_PERSONAS,
      max_personas_reporte: MAX_PERSONAS
    };
  }

  async csvBiblioteca(filtros: FiltrosReportesDto): Promise<string> {
    const reporte = await this.consultar(filtros);
    return serializarCsv(['Fecha', 'Prestamos registrados', 'Devoluciones registradas'],
      reporte.actividad_biblioteca.map(d => [d.fecha, d.prestamos, d.devoluciones]));
  }

  async csvPms(filtros: FiltrosReportesDto): Promise<string> {
    const reporte = await this.consultar(filtros);
    return serializarCsv(['ID usuario', 'Nombre', 'Por hacer', 'En progreso', 'En revision', 'Completadas', 'Total asignadas'],
      reporte.asignaciones_por_persona.map(a => [a.id_usuario, a.nombre, a.por_hacer, a.en_progreso,
        a.en_revision, a.completadas, a.total_asignadas]));
  }
}
