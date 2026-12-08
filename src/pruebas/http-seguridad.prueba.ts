import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearAplicacion } from '../aplicacion.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';

const configuracion: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: 'postgresql://test:test@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
  secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
const identidad = { id_usuario: 1, correo: 'prueba@atlas.edu.mx', roles: ['OPERATOR' as const] };
const usuario = { id_usuario: 1, nombre: 'Prueba', correo: identidad.correo, activo: true,
  usuarioRoles: [{ rol: { nombre: 'OPERATOR' } }]
};
const falso = {
  getRepository: () => ({ findOne: async () => usuario }),
  query: async () => [{ '?column?': 1 }]
} as unknown as DataSource;
const aplicacion = crearAplicacion(falso, configuracion);
const access = emitirToken('access', identidad, configuracion);
const refresh = emitirToken('refresh', identidad, configuracion);

describe('endpoints y acceso a recursos (HTTP)', () => {
  it('GET /api/health confirma disponibilidad simulada', async () => {
    const r = await request(aplicacion).get('/api/health').set('X-Atlas-Contrato', 'legacy');
    expect(r.status).to.equal(200);
    expect(r.body.postgres).to.equal('OK');
  });
  it('rechaza el acceso sin bearer', async () => {
    const r = await request(aplicacion).get('/api/auth/me').set('X-Atlas-Contrato', 'legacy');
    expect(r.status).to.equal(401);
    expect(r.headers['content-type']).to.include('application/problem+json');
  });
  it('obtiene el perfil sin exponer el hash', async () => {
    const r = await request(aplicacion).get('/api/auth/me').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${access}`);
    expect(r.status).to.equal(200);
    expect(r.body.correo).to.equal(identidad.correo);
    expect(r.body).not.to.have.property('password_hash');
  });
  it('deniega leer otro usuario (protección BOLA)', async () => {
    const r = await request(aplicacion).get('/api/usuarios/99').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${access}`);
    expect(r.status).to.equal(403);
  });
  it('impide a OPERATOR listar usuarios', async () => {
    const r = await request(aplicacion).get('/api/usuarios').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${access}`);
    expect(r.status).to.equal(403);
  });
  it('no acepta refresh token en el header de acceso', async () => {
    const r = await request(aplicacion).get('/api/auth/me').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${refresh}`);
    expect(r.status).to.equal(401);
  });
  it('rechaza un token vigente si la cuenta está desactivada', async () => {
    const baseDatos = { getRepository: () => ({ findOne: async () => ({ ...usuario, activo: false }) }) } as unknown as DataSource;
    const r = await request(crearAplicacion(baseDatos, configuracion)).get('/api/auth/me').set('Authorization', `Bearer ${access}`);
    expect(r.status).to.equal(401);
  });
  it('aplica los roles vigentes aunque el JWT contenga privilegios anteriores', async () => {
    const tokenAdmin = emitirToken('access', { ...identidad, roles: ['ADMIN'] }, configuracion);
    const r = await request(aplicacion).get('/api/usuarios').set('Authorization', `Bearer ${tokenAdmin}`);
    expect(r.status).to.equal(403);
  });
  it('rechaza el registro inválido antes de tocar la base', async () => {
    const r = await request(aplicacion).post('/api/auth/register').set('X-Atlas-Contrato', 'legacy').send({ correo: 'x', nombre: 'A', password: '123' });
    expect(r.status).to.equal(400);
  });
});
