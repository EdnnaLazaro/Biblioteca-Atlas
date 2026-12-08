/** Genera reportes PDF y procesa trabajos mediante un adaptador de persistencia. */
import { PDFDocument, StandardFonts, rgb, type PDFPage } from 'pdf-lib';
import { Worker, UnrecoverableError, type ConnectionOptions } from 'bullmq';
import { z } from 'zod';
import type { ReportesServicio } from '../../modulos/reportes/servicios/ReportesServicio.js';
import { nombresCola, type TrabajoReporte } from './colas.js';

export type DatosReporte = Awaited<ReturnType<ReportesServicio['consultar']>>;
export type TipoReporte = 'biblioteca' | 'pms';
export type SolicitudReporte = { tipo: TipoReporte; datos: DatosReporte };
const etiquetas: Record<string, string> = {
  titulos: 'Títulos', ejemplares: 'Ejemplares', ejemplares_disponibles: 'Ejemplares disponibles',
  lectores_aprobados: 'Lectores aprobados', prestamos_activos: 'Préstamos activos',
  prestamos_vencidos: 'Préstamos vencidos', prestamos_periodo: 'Préstamos del periodo',
  devoluciones_periodo: 'Devoluciones del periodo', proyectos_planeacion: 'Proyectos en planeación',
  proyectos_activos: 'Proyectos activos', proyectos_completados: 'Proyectos completados',
  tareas_por_hacer: 'Tareas por hacer', tareas_en_progreso: 'Tareas en progreso',
  tareas_en_revision: 'Tareas en revisión', tareas_completadas: 'Tareas completadas',
  tareas_creadas_periodo: 'Tareas creadas en el periodo'
};

export async function generarReportePdf(tipo: TipoReporte, datos: DatosReporte): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Biblioteca Atlas - Reporte ${tipo}`);
  pdf.setCreator('Biblioteca Atlas');
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const permitidos = new Set(normal.getCharacterSet());
  // Las fuentes estándar admiten acentos españoles; se sustituyen glifos no representables.
  const textoSeguro = (texto: string) => Array.from(texto.normalize('NFC')).map(c =>
    permitidos.has(c.codePointAt(0) ?? 0) && !/[\r\n\t]/u.test(c) ? c : '?').join('');
  const azul = rgb(0.12, 0.24, 0.38);
  const negro = rgb(0.15, 0.15, 0.15);
  let pagina: PDFPage;
  let y = 0;
  const titulo = tipo === 'biblioteca' ? 'Actividad bibliotecaria' : 'Proyectos y tareas';
  function nuevaPagina() {
    pagina = pdf.addPage([595.28, 841.89]);
    pagina.drawText('BIBLIOTECA ATLAS', { x: 42, y: 790, size: 18, font: negrita, color: azul });
    pagina.drawText(titulo, { x: 42, y: 766, size: 13, font: negrita, color: azul });
    pagina.drawText(`${datos.periodo.fecha_desde} a ${datos.periodo.fecha_hasta}`, { x: 42, y: 746, size: 10, font: normal });
    pagina.drawLine({ start: { x: 42, y: 733 }, end: { x: 553, y: 733 }, thickness: 1, color: azul });
    pagina.drawText(`Página ${pdf.getPageCount()}`, { x: 42, y: 30, size: 9, font: normal });
    y = 710;
  }
  function linea(texto: string, encabezado = false) {
    const font = encabezado ? negrita : normal;
    const size = encabezado ? 12 : 10;
    const seguro = textoSeguro(texto);
    let restante = seguro;
    do {
      let n = restante.length;
      while (n > 1 && font.widthOfTextAtSize(restante.slice(0, n), size) > 511) n--;
      if (n < restante.length && restante.lastIndexOf(' ', n - 1) > 0) n = restante.lastIndexOf(' ', n - 1);
      if (y < 55) nuevaPagina();
      pagina.drawText(restante.slice(0, n), { x: 42, y, size, font, color: encabezado ? azul : negro });
      y -= 17;
      restante = restante.slice(n).trimStart();
    } while (restante.length > 0);
  }
  nuevaPagina();
  linea('Resumen', true);
  for (const [clave, valor] of Object.entries(tipo === 'biblioteca' ? datos.biblioteca : datos.pms)) {
    linea(`${etiquetas[clave] ?? clave}: ${valor}`);
  }
  y -= 10;
  if (tipo === 'biblioteca') {
    linea('Actividad diaria', true);
    for (const dia of datos.actividad_biblioteca) {
      linea(`${dia.fecha} | Préstamos: ${dia.prestamos} | Devoluciones: ${dia.devoluciones}`);
    }
  } else {
    linea('Asignaciones por persona', true);
    for (const persona of datos.asignaciones_por_persona) {
      linea(`${persona.nombre} (ID ${persona.id_usuario})`);
      linea(`Por hacer: ${persona.por_hacer} | En progreso: ${persona.en_progreso} | En revisión: ${persona.en_revision} | Completadas: ${persona.completadas} | Total: ${persona.total_asignadas}`);
    }
    if (datos.asignaciones_limitadas) linea(`Listado limitado a ${datos.max_personas_reporte} personas.`);
  }
  return pdf.save();
}

const esquema = z.strictObject({ idTrabajo: z.number().int().positive() });
export type PersistenciaReportes = {
  cargar(id: number): Promise<SolicitudReporte | null>;
  guardar(id: number, pdf: Uint8Array): Promise<void>;
};
export function crearProcesadorReportes(conexion: ConnectionOptions, persistencia: PersistenciaReportes, prefijo = 'atlas') {
  const procesador = new Worker<TrabajoReporte, { estado: 'generado' }>(nombresCola.reportes, async trabajo => {
    const validacion = esquema.safeParse(trabajo.data);
    if (!validacion.success) throw new UnrecoverableError('Trabajo de reporte invalido');
    const id = validacion.data.idTrabajo;
    const solicitud = await persistencia.cargar(id);
    if (!solicitud) throw new UnrecoverableError('Solicitud de reporte inexistente');
    const pdf = await generarReportePdf(solicitud.tipo, solicitud.datos);
    await persistencia.guardar(id, pdf);
    return { estado: 'generado' };
  }, { connection: conexion, prefix: prefijo, concurrency: 1 });
  procesador.on('failed', trabajo => console.error(JSON.stringify({ componente: 'reportes', evento: 'fallo', idTrabajo: trabajo?.id, intentos: trabajo?.attemptsMade, maxIntentos: trabajo?.opts.attempts })));
  procesador.on('error', () => console.error(JSON.stringify({ componente: 'reportes', evento: 'error_worker' })));
  return procesador;
}
