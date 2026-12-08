import type { LecturasCachePms } from '../servicios/LecturasCachePms.js';
import { Router, type RequestHandler } from 'express';
import { rolesPermitidos } from '../../seguridad/intermediarios/autenticacion.js';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';
import type { ProyectosControlador } from '../controladores/ProyectosControlador.js';

export function rutasProyectos(controlador: ProyectosControlador, proteger: RequestHandler, lecturas?: LecturasCachePms): Router {
  const enrutador = Router();
  enrutador.use(proteger, rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR'));
  enrutador.get('/', asincrono(lecturas?.listar ?? controlador.listar));
  enrutador.post('/', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER'), asincrono(controlador.crear));
  enrutador.get('/:id', asincrono(lecturas?.detalle ?? controlador.obtener));
  enrutador.patch('/:id', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER'), asincrono(controlador.editar));
  enrutador.delete('/:id', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER'), asincrono(controlador.eliminar));
  enrutador.get('/:id/usuarios-disponibles', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
    asincrono(controlador.usuariosDisponibles));
  enrutador.post('/:id/miembros', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER'), asincrono(controlador.agregarMiembro));
  enrutador.delete('/:id/miembros/:usuarioId', rolesPermitidos('SUPER_ADMIN', 'ADMIN', 'MANAGER'), asincrono(controlador.quitarMiembro));
  return enrutador;
}
