import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearAplicacion } from '../aplicacion.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';
import { cambiarEstadoMiembroDto, crearMiembroDto, editarMiembroDto, buscarMiembrosDto } from '../modulos/biblioteca/dtos/miembros.dto.js';
import { Miembro } from '../base-datos/entidades/Miembro.js';

const configuracion: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: 'postgresql://test:test@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
  secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
const usuarioOperador = { id_usuario: 1, nombre: 'Operador', correo: 'operador@atlas.edu.mx', activo: true,
  usuarioRoles: [{ rol: { nombre: 'OPERATOR' } }] };
const usuarioAdmin = { id_usuario: 2, nombre: 'Administradora', correo: 'admin@atlas.edu.mx', activo: true,
  usuarioRoles: [{ rol: { nombre: 'ADMIN' } }] };
const miembro = { id_miembro: 4, id_usuario: 1, matricula: 'ATL-M001', telefono: null, activo: true,
  estado_solicitud: 'APROBADA', motivo_rechazo: null, id_revisor: 2,
  solicitado_en: new Date(), resuelto_en: new Date(),
  creado_en: new Date(), actualizado_en: new Date(), usuario: usuarioOperador };
const baseDatos = {
  getRepository: (entidad: unknown) => entidad === Miembro
    ? { findOne: async () => miembro }
    : { findOne: async (datos: { where: { id_usuario: number } }) => datos.where.id_usuario === 2 ? usuarioAdmin : usuarioOperador },
  query: async () => []
} as unknown as DataSource;
const aplicacion = crearAplicacion(baseDatos, configuracion);
const tokenOperador = emitirToken('access', { id_usuario: 1, correo: usuarioOperador.correo, roles: ['OPERATOR'] }, configuracion);
const tokenAdmin = emitirToken('access', { id_usuario: 2, correo: usuarioAdmin.correo, roles: ['ADMIN'] }, configuracion);

describe('lectores, DTO y autorización', () => {
  it('exige usuario existente y positivo al registrar', () => {
    expect(crearMiembroDto.safeParse({ id_usuario: -1 }).success).to.equal(false);
    expect(crearMiembroDto.safeParse({ matricula: 'X' }).success).to.equal(false);
  });
  it('rechaza campos desconocidos y matrícula vacía', () => {
    expect(crearMiembroDto.safeParse({ id_usuario: 1, password_hash: 'secreto' }).success).to.equal(false);
    expect(crearMiembroDto.safeParse({ id_usuario: 1, matricula: ' ' }).success).to.equal(false);
  });
  it('solo acepta estados booleanos', () => {
    expect(cambiarEstadoMiembroDto.safeParse({ activo: 'false' }).success).to.equal(false);
    expect(cambiarEstadoMiembroDto.safeParse({ activo: false }).success).to.equal(true);
  });
  it('exige al menos un campo para editar', () => {
    expect(editarMiembroDto.safeParse({}).success).to.equal(false);
    expect(editarMiembroDto.safeParse({ telefono: null }).success).to.equal(true);
  });
  it('limita paginación del listado', () => {
    expect(buscarMiembrosDto.safeParse({ limite: 51 }).success).to.equal(false);
    expect(buscarMiembrosDto.parse({}).pagina).to.equal(1);
  });
  it('prohíbe la lista a usuarios sin privilegios', async () => {
    const r = await request(aplicacion).get('/api/miembros').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${tokenOperador}`);
    expect(r.status).to.equal(403);
  });
  it('prohíbe el alta y cambios de estado a OPERATOR', async () => {
    const crear = await request(aplicacion).post('/api/miembros').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${tokenOperador}`)
      .send({ id_usuario: 1 });
    const cambio = await request(aplicacion).patch('/api/miembros/4/estado').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', `Bearer ${tokenOperador}`).send({ activo: false });
    expect(crear.status).to.equal(403);
    expect(cambio.status).to.equal(403);
  });
  it('exige autenticación para consultar lectores', async () => {
    expect((await request(aplicacion).get('/api/miembros/yo').set('X-Atlas-Contrato', 'legacy')).status).to.equal(401);
  });
  it('permite consultar únicamente el perfil de lector propio', async () => {
    const r = await request(aplicacion).get('/api/miembros/yo').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${tokenOperador}`);
    expect(r.status).to.equal(200);
    expect(r.body.matricula).to.equal('ATL-M001');
    expect(r.body.usuario).not.to.have.property('password_hash');
  });
  it('rechaza datos inválidos de un administrador antes de guardar', async () => {
    const r = await request(aplicacion).post('/api/miembros').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ id_usuario: 'no-numérico' });
    expect(r.status).to.equal(400);
  });
});
