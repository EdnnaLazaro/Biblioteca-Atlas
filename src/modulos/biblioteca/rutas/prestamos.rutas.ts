import { Router, type RequestHandler } from 'express';
import { rolesPermitidos } from '../../seguridad/intermediarios/autenticacion.js';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';
import type { PrestamosControlador } from '../controladores/PrestamosControlador.js';

export function rutasPrestamos(controlador: PrestamosControlador, proteger: RequestHandler): Router {
  const enrutador = Router();
  const bibliotecario = rolesPermitidos('ADMIN', 'SUPER_ADMIN');
  enrutador.use(proteger);
  enrutador.get('/mios', asincrono(controlador.mios));
  enrutador.get('/opciones', bibliotecario, asincrono(controlador.opciones));
  enrutador.get('/', bibliotecario, asincrono(controlador.listar));
  enrutador.post('/', bibliotecario, asincrono(controlador.registrar));
  enrutador.get('/:id', asincrono(controlador.obtener));
  enrutador.post('/:id/devolucion', bibliotecario, asincrono(controlador.devolver));
  return enrutador;
}
