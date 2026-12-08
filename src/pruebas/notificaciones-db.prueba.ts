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
import { Notificacion } from '../base-datos/entidades/Notificacion.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite('Notificaciones: integración con PostgreSQL', () => {
  const configuracion: Configuracion = {
    entorno: 'test', puerto: 3000, urlBaseDatos: url ?? 'postgresql://test:test@localhost/atlas_test',
    secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
    secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
    emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
    dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
  };
  const baseDatos = crearFuenteDatos(configuracion);
  const aplicacion = crearAplicacion(baseDatos, configuracion);
  let usuario1: Usuario; let usuario2: Usuario; let avisoId = 0;
  const autorizacion = (u: Usuario) => `Bearer ${emitirToken('access',
    { id_usuario: u.id_usuario, correo: u.correo, roles: ['OPERATOR'] }, configuracion)}`;
  before(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('Usar únicamente TEST_DATABASE_URL apuntando a una base _test separada.');
    }
    await baseDatos.initialize();
    await baseDatos.runMigrations({ transaction: 'all' });
    const sufijo = randomUUID().slice(0, 8);
    const repo = baseDatos.getRepository(Usuario);
    [usuario1, usuario2] = await repo.save(['uno', 'dos'].map(nombre => repo.create({
      nombre: `Avisos ${nombre}`, correo: `avisos-${nombre}-${sufijo}@atlas.edu.mx`,
      password_hash: 'HASH_PRUEBA', activo: true
    })));
    const rol = await baseDatos.getRepository(Rol).findOneByOrFail({ nombre: 'OPERATOR' });
    await baseDatos.getRepository(UsuarioRol).insert([usuario1, usuario2].map(u => ({ id_usuario: u.id_usuario, id_rol: rol.id_rol })));
    avisoId = (await baseDatos.getRepository(Notificacion).save(baseDatos.getRepository(Notificacion).create({
      id_usuario: usuario1.id_usuario, tipo: 'TAREA_ASIGNADA', titulo: 'Prueba', mensaje: 'Tarea de integración',
      id_tarea: null, leida_en: null
    }))).id_notificacion;
  });
  after(async () => { if (baseDatos.isInitialized) await baseDatos.destroy(); });
  it('el propietario consulta el aviso y el tercero no lo ve', async () => {
    const propio = await request(aplicacion).get('/api/notificaciones').set('X-Atlas-Contrato', 'legacy').set('Authorization', autorizacion(usuario1));
    const ajeno = await request(aplicacion).get('/api/notificaciones').set('X-Atlas-Contrato', 'legacy').set('Authorization', autorizacion(usuario2));
    expect(propio.status).to.equal(200); expect(ajeno.status).to.equal(200);
    expect(propio.body.datos.some((n: { id_notificacion: number }) => n.id_notificacion === avisoId)).to.equal(true);
    expect(ajeno.body.datos.some((n: { id_notificacion: number }) => n.id_notificacion === avisoId)).to.equal(false);
  });
  it('un usuario ajeno no puede marcarlo como leído', async () => {
    const r = await request(aplicacion).patch(`/api/notificaciones/${avisoId}/leer`).set('X-Atlas-Contrato', 'legacy').set('Authorization', autorizacion(usuario2));
    expect(r.status).to.equal(404);
    expect((await baseDatos.getRepository(Notificacion).findOneByOrFail({ id_notificacion: avisoId })).leida_en).to.equal(null);
  });
  it('su dueño puede marcarlo y entonces desaparece del filtro no leídas', async () => {
    const r = await request(aplicacion).patch(`/api/notificaciones/${avisoId}/leer`).set('X-Atlas-Contrato', 'legacy').set('Authorization', autorizacion(usuario1));
    expect(r.status).to.equal(200);
    const filtro = await request(aplicacion).get('/api/notificaciones?solo_no_leidas=true').set('X-Atlas-Contrato', 'legacy').set('Authorization', autorizacion(usuario1));
    expect(filtro.status).to.equal(200);
    expect(filtro.body.datos.some((n: { id_notificacion: number }) => n.id_notificacion === avisoId)).to.equal(false);
  });
});
