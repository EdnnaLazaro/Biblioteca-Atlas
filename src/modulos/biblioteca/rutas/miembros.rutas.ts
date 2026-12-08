import { Router, type RequestHandler } from 'express';
import { rolesPermitidos } from '../../seguridad/intermediarios/autenticacion.js';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';
import type { MiembrosControlador } from '../controladores/MiembrosControlador.js';

export function rutasMiembros(controlador: MiembrosControlador, proteger: RequestHandler): Router {
  const enrutador = Router();
  const administrar = rolesPermitidos('SUPER_ADMIN', 'ADMIN');
  enrutador.use(proteger);
  enrutador.get('/yo', asincrono(controlador.mio));
  enrutador.get('/solicitud/yo', asincrono(controlador.miSolicitud));
  enrutador.post('/solicitud', asincrono(controlador.solicitar));
  enrutador.get('/solicitudes/pendientes', administrar, asincrono(controlador.pendientes));
  enrutador.patch('/solicitudes/:id/resolver', administrar, asincrono(controlador.resolver));
  enrutador.get('/usuarios-disponibles', administrar, asincrono(controlador.disponibles));
  enrutador.get('/', administrar, asincrono(controlador.listar));
  enrutador.post('/', administrar, asincrono(controlador.crear));
  enrutador.get('/:id', asincrono(controlador.obtener));
  enrutador.patch('/:id', administrar, asincrono(controlador.editar));
  enrutador.patch('/:id/estado', administrar, asincrono(controlador.estado));
  return enrutador;
}
