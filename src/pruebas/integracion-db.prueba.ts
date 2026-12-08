import { describe, it, before, after } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { crearFuenteDatos } from '../base-datos/fuente-datos.js';
import { crearAplicacion } from '../aplicacion.js';
import type { Configuracion } from '../configuracion/configuracion.js';

const url = process.env.TEST_DATABASE_URL;
const conjunto = url ? describe : describe.skip;

conjunto('Seguridad: integración con PostgreSQL de pruebas', () => {
  const configuracion: Configuracion = {
    entorno: 'test', puerto: 3000, urlBaseDatos: url ?? 'postgresql://test:test@localhost/atlas_test',
    secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
    secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
    emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
    dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
  };
  const baseDatos = crearFuenteDatos(configuracion);
  const aplicacion = crearAplicacion(baseDatos, configuracion);
  const correo = `u${randomUUID().slice(0, 8)}@atlas.edu.mx`;
  const contrasena = 'ContrasenaFuerte1!';
  let accessToken = '';
  let refreshToken = '';

  before(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL debe apuntar a una base separada cuyo nombre termine en _test');
    }
    await baseDatos.initialize();
    await baseDatos.runMigrations({ transaction: 'all' });
  });
  after(async () => { if (baseDatos.isInitialized) await baseDatos.destroy(); });

  it('registra un usuario sin privilegios de trabajo por defecto', async () => {
    const r = await request(aplicacion).post('/api/auth/register').set('X-Atlas-Contrato', 'legacy').send({ nombre: 'Prueba Atlas', correo, password: contrasena });
    expect(r.status).to.equal(201);
    expect(r.body.usuario.roles).to.deep.equal([]);
    accessToken = r.body.tokens.accessToken;
    refreshToken = r.body.tokens.refreshToken;
    const prohibido = await request(aplicacion).post('/api/libros').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', `Bearer ${accessToken}`).send({ titulo: 'Sin permiso' });
    expect(prohibido.status).to.equal(403);
  });
  it('rechaza correo duplicado', async () => {
    const r = await request(aplicacion).post('/api/auth/register').set('X-Atlas-Contrato', 'legacy').send({ nombre: 'Prueba Atlas', correo, password: contrasena });
    expect(r.status).to.equal(409);
  });
  it('rechaza clave incorrecta', async () => {
    const r = await request(aplicacion).post('/api/auth/login').set('X-Atlas-Contrato', 'legacy').send({ correo, password: 'Error123!' });
    expect(r.status).to.equal(401);
  });
  it('acepta login correcto y perfil', async () => {
    const r = await request(aplicacion).post('/api/auth/login').set('X-Atlas-Contrato', 'legacy').send({ correo, password: contrasena });
    expect(r.status).to.equal(200);
    const perfil = await request(aplicacion).get('/api/auth/me').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${accessToken}`);
    expect(perfil.status).to.equal(200);
  });
  it('rota refresh token y rechaza el reutilizado', async () => {
    const nuevo = await request(aplicacion).post('/api/auth/refresh').set('X-Atlas-Contrato', 'legacy').send({ refreshToken });
    expect(nuevo.status).to.equal(200);
    const repetido = await request(aplicacion).post('/api/auth/refresh').set('X-Atlas-Contrato', 'legacy').send({ refreshToken });
    expect(repetido.status).to.equal(401);
    refreshToken = nuevo.body.refreshToken;
  });
  it('revoca la sesión al cerrar y no permite renovarla', async () => {
    const cerrado = await request(aplicacion).post('/api/auth/logout').set('X-Atlas-Contrato', 'legacy').send({ refreshToken });
    expect(cerrado.status).to.equal(204);
    const renovado = await request(aplicacion).post('/api/auth/refresh').set('X-Atlas-Contrato', 'legacy').send({ refreshToken });
    expect(renovado.status).to.equal(401);
  });
});
