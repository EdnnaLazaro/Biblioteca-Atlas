import { Router, type RequestHandler } from 'express';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';
import { rolesPermitidos } from '../../seguridad/intermediarios/autenticacion.js';
import type { AuditoriaControlador } from '../controladores/AuditoriaControlador.js';

export function rutasAuditoria(controlador: AuditoriaControlador, proteger: RequestHandler): Router {
  const enrutador = Router();
  // Restringe el módulo a operaciones de consulta.
  enrutador.get('/', proteger, rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'AUDITOR'), asincrono(controlador.listar));
  return enrutador;
}
