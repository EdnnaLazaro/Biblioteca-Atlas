import { Router, type RequestHandler } from 'express';
import { rolesPermitidos } from '../../seguridad/intermediarios/autenticacion.js';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';
import type { CatalogoControlador } from '../controladores/CatalogoControlador.js';

export function rutasCatalogo(controlador: CatalogoControlador, proteger: RequestHandler): Router {
  const r = Router();
  const administrar = rolesPermitidos('SUPER_ADMIN', 'ADMIN');
  r.use(proteger);
  r.get('/', asincrono(controlador.listarLibros));
  r.post('/', administrar, asincrono(controlador.crearLibro));
  r.get('/:id', asincrono(controlador.obtenerLibro));
  r.patch('/:id', administrar, asincrono(controlador.editarLibro));
  r.delete('/:id', administrar, asincrono(controlador.eliminarLibro));
  r.get('/:id/ejemplares', asincrono(controlador.listarEjemplares));
  r.post('/:id/ejemplares', administrar, asincrono(controlador.crearEjemplar));
  return r;
}
export function rutasEjemplares(controlador: CatalogoControlador, proteger: RequestHandler): Router {
  const r = Router();
  r.use(proteger);
  r.patch('/:id', rolesPermitidos('SUPER_ADMIN', 'ADMIN'), asincrono(controlador.editarEjemplar));
  return r;
}
