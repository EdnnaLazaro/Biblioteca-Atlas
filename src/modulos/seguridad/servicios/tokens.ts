import { createHash, randomUUID } from 'node:crypto';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import type { Configuracion } from '../../../configuracion/configuracion.js';

export const ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR'] as const;
export type NombreRol = (typeof ROLES)[number];
export type Identidad = { id_usuario: number; correo: string; roles: NombreRol[] };

type TipoToken = 'access' | 'refresh';
export type CargaToken = JwtPayload & { tipo: TipoToken; sub: string; jti: string };

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function emitirToken(tipo: TipoToken, usuario: Identidad, c: Configuracion): string {
  const secreto = tipo === 'access' ? c.secretoAcceso : c.secretoRenovacion;
  return jwt.sign(
    { tipo, ...(tipo === 'access' ? { roles: usuario.roles } : {}) }, secreto,
    { algorithm: 'HS256', subject: String(usuario.id_usuario), jwtid: randomUUID(),
      issuer: c.emisor, audience: c.audiencia, expiresIn: tipo === 'access' ? '15m' : '7d' }
  );
}

export function comprobarToken(token: string, tipo: TipoToken, c: Configuracion): CargaToken {
  const secreto = tipo === 'access' ? c.secretoAcceso : c.secretoRenovacion;
  const carga = jwt.verify(token, secreto, {
    algorithms: ['HS256'], issuer: c.emisor, audience: c.audiencia
  });
  if (typeof carga === 'string' || carga.tipo !== tipo || !carga.sub || !carga.jti ||
    !/^\d+$/.test(carga.sub) || !Number.isSafeInteger(Number(carga.sub)) || Number(carga.sub) < 1) {
    throw new Error('Token de tipo o identificador incorrecto');
  }
  return carga as CargaToken;
}
