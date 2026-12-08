/** Centraliza el tratamiento de errores HTTP y la respuesta de problemas. */
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { ErrorAplicacion } from '../errores/ErrorAplicacion.js';

export const noEncontrado: RequestHandler = (req, _res, next) => {
  next(new ErrorAplicacion(404, 'No encontrado', `No existe la ruta ${req.method} ${req.path}`));
};

export const manejarErrores: ErrorRequestHandler = (error: unknown, req, res, _next) => {
  let e: ErrorAplicacion;
  if (error instanceof ZodError) {
    e = new ErrorAplicacion(400, 'Datos no válidos', error.issues.map(x => `${x.path.join('.')}: ${x.message}`).join('; '));
  } else if (error instanceof SyntaxError && 'body' in error) {
    e = new ErrorAplicacion(400, 'JSON inválido', 'El cuerpo de la petición no es JSON válido');
  } else if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large') {
    e = new ErrorAplicacion(413, 'Cuerpo demasiado grande', 'La petición supera el límite permitido');
  } else if (error && typeof error === 'object' && 'driverError' in error && error.driverError && typeof error.driverError === 'object' && 'code' in error.driverError && ['23505', '23503', '23514'].includes(String(error.driverError.code))) {
    e = new ErrorAplicacion(409, 'Conflicto de integridad', 'La operación incumple una restricción de los datos');
  } else if (error instanceof ErrorAplicacion) {
    e = error;
  } else {
    if (process.env.NODE_ENV !== 'test') process.stderr.write(`Error interno en ${req.path}\n`);
    e = new ErrorAplicacion(500, 'Error interno', 'Ocurrió un problema inesperado');
  }
  res.status(e.estado).type('application/problem+json').json({
    type: e.tipo, title: e.titulo, status: e.estado, detail: e.detalle, instance: req.originalUrl.split('?')[0]
  });
};
