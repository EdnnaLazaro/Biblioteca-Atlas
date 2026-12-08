import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearAplicacion } from '../aplicacion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';
import { resolverSolicitudDto, solicitarLecturaDto } from '../modulos/biblioteca/dtos/miembros.dto.js';
import { registrarOperadorDto } from '../modulos/seguridad/dtos/seguridad.dto.js';

const configuracion: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: 'postgresql://test:test@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
  secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
const general = { id_usuario: 6, correo: 'general@atlas.edu.mx', nombre: 'Cuenta general', activo: true, usuarioRoles: [] };
const admin = { id_usuario: 7, correo: 'admin@atlas.edu.mx', nombre: 'Admin', activo: true,
  usuarioRoles: [{ rol: { nombre: 'ADMIN' } }] };
const superadmin = { id_usuario: 8, correo: 'super@atlas.edu.mx', nombre: 'Super', activo: true,
  usuarioRoles: [{ rol: { nombre: 'SUPER_ADMIN' } }] };
const baseDatos = { getRepository: (entidad: unknown) => entidad === Usuario
  ? { findOne: async ({ where }: { where: { id_usuario: number } }) =>
      [general, admin, superadmin].find(u => u.id_usuario === where.id_usuario) ?? null }
  : { findOne: async () => null }, query: async () => [] } as unknown as DataSource;
const aplicacion = crearAplicacion(baseDatos, configuracion);
const token = (id_usuario: number, correo: string, roles: Array<'ADMIN'|'SUPER_ADMIN'> = []) =>
  `Bearer ${emitirToken('access', { id_usuario, correo, roles }, configuracion)}`;

describe('Solicitudes de lectura y altas de operadores: validación de acceso', () => {
  it('no admite una solicitud sin autenticación', async () => {
    expect((await request(aplicacion).post('/api/miembros/solicitud').set('X-Atlas-Contrato', 'legacy').send({})).status).to.equal(401);
  });
  it('una cuenta general no puede listar ni resolver solicitudes de otros', async () => {
    const bearer = token(6, general.correo);
    expect((await request(aplicacion).get('/api/miembros/solicitudes/pendientes').set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer)).status).to.equal(403);
    expect((await request(aplicacion).patch('/api/miembros/solicitudes/1/resolver').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', bearer).send({ decision: 'APROBAR' })).status).to.equal(403);
  });
  it('no admite alta de operador público ni por cuenta general', async () => {
    expect((await request(aplicacion).post('/api/usuarios/operadores').set('X-Atlas-Contrato', 'legacy').send({})).status).to.equal(401);
    expect((await request(aplicacion).post('/api/usuarios/operadores').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(6, general.correo)).send({})).status).to.equal(403);
  });
  it('ADMIN no puede reasignar roles de otros usuarios', async () => {
    expect((await request(aplicacion).put('/api/usuarios/6/roles').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(7, admin.correo, ['ADMIN'])).send({ roles: ['OPERATOR'] })).status).to.equal(403);
  });
  it('rechaza solicitudes inválidas y motivos de rechazo ausentes', () => {
    expect(solicitarLecturaDto.safeParse({ id_usuario: 9 }).success).to.equal(false);
    expect(solicitarLecturaDto.safeParse({ telefono: 'abc' }).success).to.equal(false);
    expect(solicitarLecturaDto.safeParse({ telefono: null }).success).to.equal(true);
    expect(resolverSolicitudDto.safeParse({ decision: 'RECHAZAR' }).success).to.equal(false);
    expect(resolverSolicitudDto.safeParse({ decision: 'RECHAZAR', motivo: 'Incompleto' }).success).to.equal(true);
  });
  it('rechaza creación de operador con contraseña débil', () => {
    expect(registrarOperadorDto.safeParse({ nombre: 'Un Operador', correo: 'op@atlas.edu.mx',
      password: '12345678' }).success).to.equal(false);
  });
  it('ruta administrativa rechaza DTO inválido antes de usar BD', async () => {
    const r = await request(aplicacion).post('/api/usuarios/operadores').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(8, superadmin.correo, ['SUPER_ADMIN'])).send({ nombre: 'X' });
    expect(r.status).to.equal(400);
  });
});
