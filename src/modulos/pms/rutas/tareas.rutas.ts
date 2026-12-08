import { Router, type RequestHandler } from 'express';
import { rolesPermitidos } from '../../seguridad/intermediarios/autenticacion.js';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';
import type { TareasControlador } from '../controladores/TareasControlador.js';

export function rutasTareas(controlador: TareasControlador, proteger: RequestHandler): Router {
  const enrutador = Router();
  enrutador.use(proteger, rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR'));
  enrutador.get('/', asincrono(controlador.listar));
  enrutador.get('/mis', asincrono(controlador.misTareas));
  enrutador.post('/', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER'), asincrono(controlador.crear));
  enrutador.get('/:id', asincrono(controlador.obtener));
  enrutador.patch('/:id', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER'), asincrono(controlador.editar));
  enrutador.patch('/:id/estado', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR'), asincrono(controlador.cambiarEstado));
  enrutador.get('/:id/historial', asincrono(controlador.historial));
  enrutador.get('/:id/seguimientos', asincrono(controlador.listarSeguimientos));
  enrutador.post('/:id/seguimientos', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR'), asincrono(controlador.agregarSeguimiento));
  enrutador.get('/:id/usuarios-disponibles', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER'), asincrono(controlador.usuariosDisponibles));
  enrutador.post('/:id/asignaciones', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER'), asincrono(controlador.asignar));
  enrutador.delete('/:id/asignaciones/:usuarioId', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER'), asincrono(controlador.quitarAsignacion));
  enrutador.delete('/:id', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER'), asincrono(controlador.eliminar));
  return enrutador;
}
