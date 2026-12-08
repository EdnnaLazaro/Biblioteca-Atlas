import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { identidadRequerida, rolesPermitidos } from '../../seguridad/intermediarios/autenticacion.js';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';
import { filtrosReportesDto } from '../dtos/reportes.dto.js';
import type { ReportesGeneradosServicio } from '../servicios/ReportesGeneradosServicio.js';

const solicitudDto = z.strictObject({ tipo: z.enum(['biblioteca','pms']), filtros: filtrosReportesDto.default({}) });
const idDto = z.coerce.number().int().positive().max(2147483647);
/** Solicitudes PDF privadas, accesibles solo con los roles de reportes. */
export function rutasReportesPdf(servicio: ReportesGeneradosServicio, proteger: RequestHandler) {
  const enrutador = Router();
  enrutador.use(proteger, rolesPermitidos('SUPER_ADMIN','ADMIN','AUDITOR'));
  enrutador.post('/', asincrono(async (req,res) => {
    const { tipo, filtros } = solicitudDto.parse(req.body);
    const reporte = await servicio.solicitar(identidadRequerida(req).id_usuario,tipo,filtros);
    res.location(`/api/reportes/pdf/${reporte.id_reporte}`).status(202).json(reporte);
  }));
  enrutador.get('/:id', asincrono(async (req,res) => {
    res.json(await servicio.consultar(identidadRequerida(req).id_usuario,idDto.parse(req.params.id)));
  }));
  enrutador.get('/:id/archivo', asincrono(async (req,res) => {
    const id = idDto.parse(req.params.id);
    const { tipo, documento } = await servicio.descargar(identidadRequerida(req).id_usuario,id);
    res.set({ 'Content-Type':'application/pdf', 'Content-Disposition':`attachment; filename="reporte-${tipo}-${id}.pdf"`, 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff' }).send(documento);
  }));
  return enrutador;
}
