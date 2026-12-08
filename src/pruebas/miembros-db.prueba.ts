import { describe, it, before, after } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { crearFuenteDatos } from '../base-datos/fuente-datos.js';
import { crearAplicacion } from '../aplicacion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { Rol } from '../base-datos/entidades/Rol.js';
import { UsuarioRol } from '../base-datos/entidades/UsuarioRol.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';
import type { Configuracion } from '../configuracion/configuracion.js';

const url = process.env.TEST_DATABASE_URL;
const pruebas = url ? describe : describe.skip;
pruebas('Lectores: integración con PostgreSQL de pruebas', () => {
  const cfg: Configuracion = {
    entorno: 'test', puerto: 3000, urlBaseDatos: url ?? 'postgresql://test:test@localhost/atlas_test',
    secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
    secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
    emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
    dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
  };
  const baseDatos = crearFuenteDatos(cfg);
  const aplicacion = crearAplicacion(baseDatos, cfg);
  const unico = randomUUID().slice(0, 12);
  let idMiembro = 0;
  let idUsuario = 0;
  let tokenAdmin = '';
  let tokenOperador = '';

  before(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL debe ser una base aislada terminada en _test');
    }
    await baseDatos.initialize();
    await baseDatos.runMigrations({ transaction: 'all' });
    const repo = baseDatos.getRepository(Usuario);
    const admin = await repo.save(repo.create({ nombre: 'Admin Lectores', correo: `admin-miembros-${unico}@atlas.edu.mx`,
      password_hash: 'HASH_SOLO_PARA_TEST', activo: true }));
    const operador = await repo.save(repo.create({ nombre: 'Lector Test', correo: `lector-${unico}@atlas.edu.mx`,
      password_hash: 'HASH_SOLO_PARA_TEST', activo: true }));
    idUsuario = operador.id_usuario;
    const roles = baseDatos.getRepository(Rol);
    const rolAdmin = await roles.findOneByOrFail({ nombre: 'ADMIN' });
    const rolOp = await roles.findOneByOrFail({ nombre: 'OPERATOR' });
    const relaciones = baseDatos.getRepository(UsuarioRol);
    await relaciones.save([
      relaciones.create({ id_usuario: admin.id_usuario, id_rol: rolAdmin.id_rol, id_asignado_por: null }),
      relaciones.create({ id_usuario: operador.id_usuario, id_rol: rolOp.id_rol, id_asignado_por: null })
    ]);
    tokenAdmin = emitirToken('access', { id_usuario: admin.id_usuario, correo: admin.correo, roles: ['ADMIN'] }, cfg);
    tokenOperador = emitirToken('access', { id_usuario: operador.id_usuario, correo: operador.correo, roles: ['OPERATOR'] }, cfg);
  });
  after(async () => { if (baseDatos.isInitialized) await baseDatos.destroy(); });

  it('vincula una cuenta activa a un lector real', async () => {
    const r = await request(aplicacion).post('/api/miembros').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ id_usuario: idUsuario, matricula: `MAT-${unico}`, telefono: '5512345678' });
    expect(r.status).to.equal(201);
    expect(r.body.usuario.id_usuario).to.equal(idUsuario);
    idMiembro = r.body.id_miembro;
  });
  it('rechaza segundo perfil para el mismo usuario', async () => {
    const r = await request(aplicacion).post('/api/miembros').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ id_usuario: idUsuario, matricula: `OTRA-${unico}` });
    expect(r.status).to.equal(409);
  });
  it('permite al lector ver su perfil sin exponer otras cuentas', async () => {
    const r = await request(aplicacion).get('/api/miembros/yo').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${tokenOperador}`);
    expect(r.status).to.equal(200);
    expect(r.body.id_miembro).to.equal(idMiembro);
    expect(r.body.usuario).not.to.have.property('password_hash');
  });
  it('deshabilita y conserva al lector sin borrarlo', async () => {
    const cambio = await request(aplicacion).patch(`/api/miembros/${idMiembro}/estado`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', `Bearer ${tokenAdmin}`).send({ activo: false });
    expect(cambio.status).to.equal(200);
    expect(cambio.body.activo).to.equal(false);
    const lector = await request(aplicacion).get(`/api/miembros/${idMiembro}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', `Bearer ${tokenOperador}`);
    expect(lector.status).to.equal(200);
    expect(lector.body.activo).to.equal(false);
  });
  it('no permite duplicar matrícula en otro usuario', async () => {
    const nuevo = await baseDatos.getRepository(Usuario).save(baseDatos.getRepository(Usuario).create({
      nombre: 'Otro Lector', correo: `otro-${unico}@atlas.edu.mx`, password_hash: 'HASH_SOLO_PARA_TEST', activo: true
    }));
    const r = await request(aplicacion).post('/api/miembros').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ id_usuario: nuevo.id_usuario, matricula: `MAT-${unico}` });
    expect(r.status).to.equal(409);
  });
});
