import { Router, type RequestHandler } from 'express';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';
import { rolesPermitidos } from '../../seguridad/intermediarios/autenticacion.js';
import type { ReportesControlador } from '../controladores/ReportesControlador.js';

export function rutasReportes(controlador: ReportesControlador, proteger: RequestHandler): Router {
  const enrutador = Router();
  enrutador.use(proteger, rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'AUDITOR'));
  enrutador.get('/resumen', asincrono(controlador.resumen));
  enrutador.get('/biblioteca.csv', asincrono(controlador.bibliotecaCsv));
  enrutador.get('/pms.csv', asincrono(controlador.pmsCsv));
  return enrutador;
}
