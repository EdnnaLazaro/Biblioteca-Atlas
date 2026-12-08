/** Almacena solicitudes y PDF; las consultas externas se limitan al propietario. */
import type { DataSource } from 'typeorm';
import { ErrorAplicacion } from '../../../compartido/errores/ErrorAplicacion.js';
import { ReportesServicio, resolverPeriodo } from './ReportesServicio.js';
import type { FiltrosReportesDto } from '../dtos/reportes.dto.js';
import type { TipoReporte, SolicitudReporte, PersistenciaReportes } from '../../../compartido/colas/reportes.js';

export type EstadoReporte = 'PENDIENTE' | 'GENERADO' | 'FALLIDO';
export type ReporteRegistrado = { id_reporte: number; tipo: TipoReporte; fecha_desde: string; fecha_hasta: string; estado: EstadoReporte; creado_en: Date; finalizado_en: Date | null };
const columnas = `id_reporte, tipo, to_char(fecha_desde,'YYYY-MM-DD') AS fecha_desde, to_char(fecha_hasta,'YYYY-MM-DD') AS fecha_hasta, estado, creado_en, finalizado_en`;
const noExiste = () => new ErrorAplicacion(404, 'No encontrado', 'Solicitud de reporte inexistente');
export class ReportesGeneradosServicio implements PersistenciaReportes {
  constructor(private readonly db: DataSource) {}
  async solicitar(usuario: number, tipo: TipoReporte, filtros: FiltrosReportesDto): Promise<ReporteRegistrado> {
    const periodo = resolverPeriodo(filtros);
    const [fila]: ReporteRegistrado[] = await this.db.query(`INSERT INTO reportes_generados(id_usuario,tipo,fecha_desde,fecha_hasta) VALUES ($1,$2,$3,$4) RETURNING ${columnas}`, [usuario,tipo,periodo.fecha_desde,periodo.fecha_hasta]);
    return fila;
  }
  async consultar(usuario: number, id: number): Promise<ReporteRegistrado> {
    const [fila]: ReporteRegistrado[] = await this.db.query(`SELECT ${columnas} FROM reportes_generados WHERE id_usuario=$1 AND id_reporte=$2`, [usuario,id]);
    if (!fila) throw noExiste();
    return fila;
  }
  async descargar(usuario: number, id: number): Promise<{ tipo: TipoReporte; documento: Buffer }> {
    const [fila]: { tipo: TipoReporte; estado: EstadoReporte; documento: Buffer | null }[] = await this.db.query('SELECT tipo,estado,documento FROM reportes_generados WHERE id_usuario=$1 AND id_reporte=$2', [usuario,id]);
    if (!fila) throw noExiste();
    if (fila.estado !== 'GENERADO' || !fila.documento) throw new ErrorAplicacion(409,'Reporte no disponible','El documento no se ha generado');
    return { tipo: fila.tipo, documento: fila.documento };
  }
  async pendientes(): Promise<number[]> {
    const filas: { id_reporte: number }[] = await this.db.query("SELECT id_reporte FROM reportes_generados WHERE estado='PENDIENTE' ORDER BY id_reporte LIMIT 100");
    return filas.map(f => f.id_reporte);
  }
  async cargar(id: number): Promise<SolicitudReporte | null> {
    const [fila]: Pick<ReporteRegistrado,'tipo'|'fecha_desde'|'fecha_hasta'>[] = await this.db.query(`SELECT r.tipo, to_char(r.fecha_desde,'YYYY-MM-DD') AS fecha_desde, to_char(r.fecha_hasta,'YYYY-MM-DD') AS fecha_hasta FROM reportes_generados r JOIN usuarios u ON u.id_usuario=r.id_usuario WHERE r.id_reporte=$1 AND r.estado='PENDIENTE' AND u.activo AND u.eliminado_en IS NULL AND EXISTS (SELECT 1 FROM usuario_rol ur JOIN roles ro ON ro.id_rol=ur.id_rol WHERE ur.id_usuario=u.id_usuario AND ro.nombre IN ('SUPER_ADMIN','ADMIN','AUDITOR'))`, [id]);
    if (!fila) return null;
    return { tipo: fila.tipo, datos: await new ReportesServicio(this.db).consultar({ fecha_desde: fila.fecha_desde, fecha_hasta: fila.fecha_hasta }) };
  }
  async guardar(id: number, pdf: Uint8Array): Promise<void> {
    await this.db.query("UPDATE reportes_generados SET documento=$2,estado='GENERADO',finalizado_en=now() WHERE id_reporte=$1 AND estado='PENDIENTE'", [id,Buffer.from(pdf)]);
  }
  async marcarFallido(id: number): Promise<void> {
    await this.db.query("UPDATE reportes_generados SET estado='FALLIDO',finalizado_en=now() WHERE id_reporte=$1 AND estado='PENDIENTE'", [id]);
  }
}
