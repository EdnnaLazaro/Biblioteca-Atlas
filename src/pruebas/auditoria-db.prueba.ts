import { describe, it, before, after } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearFuenteDatos } from '../base-datos/fuente-datos.js';
import { crearAplicacion } from '../aplicacion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { Rol } from '../base-datos/entidades/Rol.js';
import { UsuarioRol } from '../base-datos/entidades/UsuarioRol.js';
import { Auditoria } from '../base-datos/entidades/Auditoria.js';
import { emitirToken, type NombreRol } from '../modulos/seguridad/servicios/tokens.js';

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite('integración real PostgreSQL de auditoría', () => {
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
  let auditor: Usuario;
  let general: Usuario;
  let idLog = 0;
  const token = (u: Usuario, roles: NombreRol[]) => `Bearer ${emitirToken('access',
    { id_usuario: u.id_usuario, correo: u.correo, roles }, configuracion)}`;
  before(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('La base de pruebas debe terminar en _test; nunca se usa la base principal.');
    }
    await baseDatos.initialize();
    await baseDatos.runMigrations({ transaction: 'all' });
    const repo = baseDatos.getRepository(Usuario);
    [auditor, general] = await repo.save(['Auditor08','General08'].map(nombre => repo.create({
      nombre, correo: `${nombre.toLowerCase()}-${sufijo}@atlas.edu.mx`, password_hash: 'HASH_PRUEBA', activo: true
    })));
    const rol = await baseDatos.getRepository(Rol).findOneByOrFail({ nombre: 'AUDITOR' });
    await baseDatos.getRepository(UsuarioRol).insert({ id_usuario: auditor.id_usuario, id_rol: rol.id_rol });
    const log = await baseDatos.getRepository(Auditoria).save(baseDatos.getRepository(Auditoria).create({
      id_usuario: general.id_usuario, accion: 'PRUEBA_AUDITORIA', entidad: 'usuarios',
      id_entidad: general.id_usuario, detalle: { id_usuario: general.id_usuario, secreto: 'PROHIBIDO' }
    }));
    idLog = log.id_auditoria;
  });
  after(async () => { if (baseDatos.isInitialized) await baseDatos.destroy(); });
  it('auditor puede consultar evento guardado y filtrar por usuario', async () => {
    const r = await request(aplicacion).get(`/api/auditoria?accion=PRUEBA_AUDITORIA&id_usuario=${general.id_usuario}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(auditor, ['AUDITOR']));
    expect(r.status).to.equal(200);
    expect(r.body.datos.some((a: { id_auditoria: number }) => a.id_auditoria === idLog)).to.equal(true);
    expect(r.body.datos[0].detalle).to.deep.equal({ id_usuario: general.id_usuario });
  });
  it('cuenta general no puede consultar el mismo historial', async () => {
    expect((await request(aplicacion).get('/api/auditoria').set('X-Atlas-Contrato', 'legacy').set('Authorization', token(general, []))).status).to.equal(403);
  });
  it('el listado no altera los registros historicos', async () => {
    const antes = await baseDatos.getRepository(Auditoria).count();
    await request(aplicacion).get('/api/auditoria?limite=1').set('X-Atlas-Contrato', 'legacy').set('Authorization', token(auditor, ['AUDITOR']));
    expect(await baseDatos.getRepository(Auditoria).count()).to.equal(antes);
  });
});
