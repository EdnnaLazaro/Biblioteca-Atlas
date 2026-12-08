import type { RequestHandler } from 'express';
import type { ReportesServicio } from '../servicios/ReportesServicio.js';
import { filtrosReportesDto } from '../dtos/reportes.dto.js';

export class ReportesControlador {
  constructor(private readonly servicio: ReportesServicio) {}
  resumen: RequestHandler = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await this.servicio.consultar(filtrosReportesDto.parse(req.query)));
  };
  bibliotecaCsv: RequestHandler = async (req, res) => {
    const filtros = filtrosReportesDto.parse(req.query);
    const csv = await this.servicio.csvBiblioteca(filtros);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="reporte_biblioteca.csv"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.send(csv);
  };
  pmsCsv: RequestHandler = async (req, res) => {
    const filtros = filtrosReportesDto.parse(req.query);
    const csv = await this.servicio.csvPms(filtros);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="reporte_pms.csv"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.send(csv);
  };
}
