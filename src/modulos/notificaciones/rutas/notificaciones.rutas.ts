import { Router, type RequestHandler } from 'express';
import { rolesPermitidos } from '../../seguridad/intermediarios/autenticacion.js';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';
import type { NotificacionesControlador } from '../controladores/NotificacionesControlador.js';

export function rutasNotificaciones(controlador: NotificacionesControlador, proteger: RequestHandler): Router {
  const enrutador = Router();
  enrutador.use(proteger, rolesPermitidos('SUPER_ADMIN','ADMIN','MANAGER','OPERATOR','AUDITOR'));
  enrutador.get('/', asincrono(controlador.listar));
  enrutador.get('/resumen', asincrono(controlador.resumen));
  enrutador.patch('/leer-todas', asincrono(controlador.marcarTodasLeidas));
  enrutador.patch('/:id/leer', asincrono(controlador.marcarLeida));
  return enrutador;
}
