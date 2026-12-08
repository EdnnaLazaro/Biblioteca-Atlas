/** Verifica tokens JWT, cuentas activas y autorización por roles. */
import type { RequestHandler } from 'express';
import type { DataSource } from 'typeorm';
import { Usuario } from '../../../base-datos/entidades/Usuario.js';
import type { Configuracion } from '../../../configuracion/configuracion.js';
import { comprobarToken, type Identidad, type NombreRol } from '../servicios/tokens.js';
import { errorNoAutorizado, errorProhibido } from '../../../compartido/errores/ErrorAplicacion.js';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';

declare global {
  namespace Express {
    interface Request { identidad?: Identidad }
  }
}

export function autenticacion(baseDatos: DataSource, configuracion: Configuracion): RequestHandler {
  return asincrono(async (req, _res, next) => {
    const header = req.header('authorization');
    if (!header || !/^Bearer \S+$/i.test(header)) throw errorNoAutorizado();
    let idUsuario: number;
    try { idUsuario = Number(comprobarToken(header.substring(7), 'access', configuracion).sub); }
    catch { throw errorNoAutorizado(); }
    const usuario = await baseDatos.getRepository(Usuario).findOne({
      where: { id_usuario: idUsuario }, relations: { usuarioRoles: { rol: true } }
    });
    if (!usuario || !usuario.activo) throw errorNoAutorizado();
    req.identidad = {
      id_usuario: usuario.id_usuario, correo: usuario.correo,
      roles: usuario.usuarioRoles.map(r => r.rol.nombre as NombreRol)
    };
    next();
  });
}

export function rolesPermitidos(...roles: NombreRol[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.identidad) return next(errorNoAutorizado());
    if (!req.identidad.roles.some(rol => roles.includes(rol))) return next(errorProhibido());
    next();
  };
}

export function identidadRequerida(req: { identidad?: Identidad }): Identidad {
  if (!req.identidad) throw errorNoAutorizado();
  return req.identidad;
}
