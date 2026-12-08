import { ErrorAplicacion } from '../../../compartido/errores/ErrorAplicacion.js';
import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';
import { rolesPermitidos } from '../intermediarios/autenticacion.js';
import { AutenticacionControlador } from '../controladores/AutenticacionControlador.js';
import { UsuariosControlador } from '../controladores/UsuariosControlador.js';

export function rutasAutenticacion(controlador: AutenticacionControlador, proteger: RequestHandler): Router {
  const enrutador = Router();
  const limitador = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10,
    standardHeaders: 'draft-7', legacyHeaders: false,
    handler: (_req, _res, next) => next(new ErrorAplicacion(429, 'Demasiados intentos', 'Intenta más tarde'))
  });
  enrutador.post('/register', limitador, asincrono(controlador.registrar));
  // Limita los intentos de inicio de sesion de forma independiente.
  const limitadorLogin = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new ErrorAplicacion(429, 'Demasiados intentos', 'Intenta mas tarde'))
  });
  enrutador.post('/login', limitadorLogin, asincrono(controlador.login));
  enrutador.post('/refresh', limitador, asincrono(controlador.refresh));
  enrutador.post('/logout', asincrono(controlador.logout));
  enrutador.get('/me', proteger, asincrono(controlador.perfil));
  return enrutador;
}

export function rutasUsuarios(controlador: UsuariosControlador, proteger: RequestHandler): Router {
  const enrutador = Router();
  enrutador.use(proteger);
  enrutador.get('/', rolesPermitidos('SUPER_ADMIN', 'ADMIN'), asincrono(controlador.listar));
  enrutador.post('/operadores', rolesPermitidos('SUPER_ADMIN', 'ADMIN'), asincrono(controlador.registrarOperador));
  enrutador.get('/:id', asincrono(controlador.obtener));
  enrutador.patch('/:id/estado', rolesPermitidos('SUPER_ADMIN', 'ADMIN'), asincrono(controlador.estado));
  enrutador.put('/:id/roles', rolesPermitidos('SUPER_ADMIN'), asincrono(controlador.roles));
  return enrutador;
}
