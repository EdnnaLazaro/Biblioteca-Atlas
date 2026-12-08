import { before, after, describe, it } from 'mocha';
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
pruebas('Solicitudes y operadores: integración PostgreSQL (base aislada)', () => {
  const configuracion: Configuracion = {
    entorno: 'test', puerto: 3000, urlBaseDatos: url ?? 'postgresql://test:test@localhost/atlas_test',
    secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
    secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
    emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
    dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
  };
  const baseDatos = crearFuenteDatos(configuracion);
  const aplicacion = crearAplicacion(baseDatos, configuracion);
  const sufijo = randomUUID().slice(0, 8);
  let lectorId = 0;
  let idMiembro = 0;
  let tokenLector = '';
  let tokenAdmin = '';

  before(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL debe apuntar a base aislada terminada en _test');
    }
    await baseDatos.initialize();
    await baseDatos.runMigrations({ transaction: 'all' });
    const repo = baseDatos.getRepository(Usuario);
    const [lector, admin] = await repo.save([
      repo.create({ nombre: 'Lector Solicitud', correo: `lector-sol-${sufijo}@atlas.edu.mx`,
        password_hash: 'HASH_TEST', activo: true }),
      repo.create({ nombre: 'Admin Solicitudes', correo: `admin-sol-${sufijo}@atlas.edu.mx`,
        password_hash: 'HASH_TEST', activo: true })
    ]);
    lectorId = lector.id_usuario;
    const rol = await baseDatos.getRepository(Rol).findOneByOrFail({ nombre: 'ADMIN' });
    await baseDatos.getRepository(UsuarioRol).save({ id_usuario: admin.id_usuario, id_rol: rol.id_rol });
    tokenLector = `Bearer ${emitirToken('access', { id_usuario: lector.id_usuario, correo: lector.correo,
      roles: [] }, configuracion)}`;
    tokenAdmin = `Bearer ${emitirToken('access', { id_usuario: admin.id_usuario, correo: admin.correo,
      roles: ['ADMIN'] }, configuracion)}`;
  });
  after(async () => { if (baseDatos.isInitialized) await baseDatos.destroy(); });

  it('cuenta general envía solicitud pendiente sin obtener permiso de lector', async () => {
    const r = await request(aplicacion).post('/api/miembros/solicitud').set('X-Atlas-Contrato', 'legacy').set('Authorization', tokenLector)
      .send({ telefono: '5512345678' });
    expect(r.status).to.equal(201);
    idMiembro = r.body.id_miembro;
    expect(r.body.estado).to.equal('PENDIENTE');
    const estado = await request(aplicacion).get('/api/miembros/solicitud/yo').set('X-Atlas-Contrato', 'legacy').set('Authorization', tokenLector);
    expect(estado.body.estado).to.equal('PENDIENTE');
    expect((await request(aplicacion).get('/api/miembros/yo').set('X-Atlas-Contrato', 'legacy').set('Authorization', tokenLector)).status).to.equal(404);
  });
  it('impide solicitud duplicada', async () => {
    const r = await request(aplicacion).post('/api/miembros/solicitud').set('X-Atlas-Contrato', 'legacy').set('Authorization', tokenLector).send({});
    expect(r.status).to.equal(409);
  });
  it('admin ve la solicitud y la aprueba', async () => {
    const listado = await request(aplicacion).get('/api/miembros/solicitudes/pendientes').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tokenAdmin);
    expect(listado.status).to.equal(200);
    expect(listado.body.datos.some((x: { id_miembro: number }) => x.id_miembro === idMiembro)).to.equal(true);
    const r = await request(aplicacion).patch(`/api/miembros/solicitudes/${idMiembro}/resolver`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tokenAdmin).send({ decision: 'APROBAR' });
    expect(r.status).to.equal(200);
    expect(r.body.estado_solicitud).to.equal('APROBADA');
    expect(r.body.activo).to.equal(true);
    expect(r.body.id_usuario).to.equal(lectorId);
    expect(r.body.matricula).to.match(/^ATL-LECT-/);
  });
  it('el lector aprobado ve su membresía y no se aprueba dos veces', async () => {
    const r = await request(aplicacion).get('/api/miembros/yo').set('X-Atlas-Contrato', 'legacy').set('Authorization', tokenLector);
    expect(r.status).to.equal(200);
    expect(r.body.estado_solicitud).to.equal('APROBADA');
    expect((await request(aplicacion).patch(`/api/miembros/solicitudes/${idMiembro}/resolver`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tokenAdmin).send({ decision: 'APROBAR' })).status).to.equal(409);
  });
  it('ADMIN registra un operador sin ampliar roles de otros', async () => {
    const r = await request(aplicacion).post('/api/usuarios/operadores').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tokenAdmin)
      .send({ nombre: 'Operador Nuevo', correo: `operador-${sufijo}@atlas.edu.mx`,
        password: 'ClaveSegura#987' });
    expect(r.status).to.equal(201);
    expect(r.body.roles).to.deep.equal(['OPERATOR']);
    expect(r.body).not.to.have.property('password_hash');
    expect((await request(aplicacion).post('/api/usuarios/operadores').set('X-Atlas-Contrato', 'legacy').set('Authorization', tokenAdmin)
      .send({ nombre: 'Operador Nuevo', correo: `operador-${sufijo}@atlas.edu.mx`,
        password: 'ClaveSegura#987' })).status).to.equal(409);
  });
});
