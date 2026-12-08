import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource, EntityManager } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearAplicacion } from '../aplicacion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { Notificacion } from '../base-datos/entidades/Notificacion.js';
import { emitirToken, type NombreRol } from '../modulos/seguridad/servicios/tokens.js';
import { crearNotificacionesDeTarea } from '../modulos/notificaciones/servicios/NotificacionesServicio.js';
import { listarNotificacionesDto } from '../modulos/notificaciones/dtos/notificaciones.dto.js';

const configuracion: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: 'postgresql://test:test@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
  secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
const usuarios = [
  { id_usuario: 1, correo: 'general@atlas.edu.mx', activo: true, usuarioRoles: [] },
  { id_usuario: 2, correo: 'operador@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'OPERATOR' } }] },
  { id_usuario: 3, correo: 'otra@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'OPERATOR' } }] }
];
const accesos: Array<{ id_usuario: number; tipo: string }> = [];
let encontrado = true;
const qb = {
  update() { return this; }, set() { return this; },
  where(_sql: string, params: { id?: number; usuario: number }) {
    accesos.push({ id_usuario: params.usuario, tipo: params.id ? 'una' : 'todas' }); return this;
  },
  execute: async () => ({ affected: encontrado ? 1 : 0 })
};
let ultimoFiltro: unknown;
const baseDatos = {
  getRepository: (entidad: unknown) => entidad === Usuario
    ? { findOne: async ({ where }: { where: { id_usuario: number } }) =>
      usuarios.find(u => u.id_usuario === where.id_usuario) ?? null }
    : entidad === Notificacion ? {
      findAndCount: async (filtro: unknown) => {
        ultimoFiltro = filtro;
        return [[{ id_notificacion: 4, id_usuario: 2, tipo: 'TAREA_ASIGNADA',
          titulo: 'Nueva tarea', mensaje: 'Tarea asignada', id_tarea: 5,
          creado_en: new Date('2026-11-16T15:00:00Z'), leida_en: null }], 1];
      }, count: async (filtro: unknown) => { ultimoFiltro = filtro; return 3; },
      createQueryBuilder: () => qb
    } : { findOne: async () => null }
} as unknown as DataSource;
const aplicacion = crearAplicacion(baseDatos, configuracion);
const token = (id: number, roles: NombreRol[]) => `Bearer ${emitirToken('access',
  { id_usuario: id, correo: usuarios[id - 1].correo, roles }, configuracion)}`;

describe('notificaciones y autorización personal', () => {
  it('sin token retorna 401 y cuenta general recibe 403', async () => {
    expect((await request(aplicacion).get('/api/notificaciones').set('X-Atlas-Contrato', 'legacy')).status).to.equal(401);
    expect((await request(aplicacion).get('/api/notificaciones').set('X-Atlas-Contrato', 'legacy').set('Authorization', token(1, []))).status).to.equal(403);
  });
  it('un operador obtiene solo el buzón de su usuario con paginación', async () => {
    const r = await request(aplicacion).get('/api/notificaciones?pagina=2&limite=5&solo_no_leidas=true').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(2, ['OPERATOR']));
    expect(r.status).to.equal(200);
    expect(r.body.meta.pagina).to.equal(2);
    expect(r.body.datos[0].titulo).to.equal('Nueva tarea');
    const filtro = ultimoFiltro as { where: { id_usuario: number }; skip: number; take: number };
    expect(filtro.where.id_usuario).to.equal(2);
    expect(filtro.skip).to.equal(5);
    expect(filtro.take).to.equal(5);
  });
  it('contador obtiene únicamente el total de mi usuario', async () => {
    const r = await request(aplicacion).get('/api/notificaciones/resumen').set('X-Atlas-Contrato', 'legacy').set('Authorization', token(3, ['OPERATOR']));
    expect(r.status).to.equal(200);
    expect(r.body.no_leidas).to.equal(3);
    expect((ultimoFiltro as { where: { id_usuario: number } }).where.id_usuario).to.equal(3);
  });
  it('marcar leída incluye el ID del dueño en la condición del UPDATE', async () => {
    accesos.length = 0; encontrado = true;
    const r = await request(aplicacion).patch('/api/notificaciones/4/leer').set('X-Atlas-Contrato', 'legacy').set('Authorization', token(2, ['OPERATOR']));
    expect(r.status).to.equal(200);
    expect(accesos).to.deep.equal([{ id_usuario: 2, tipo: 'una' }]);
    encontrado = false;
    const ajena = await request(aplicacion).patch('/api/notificaciones/999/leer').set('X-Atlas-Contrato', 'legacy').set('Authorization', token(3, ['OPERATOR']));
    expect(ajena.status).to.equal(404);
    encontrado = true;
  });
  it('marcar todas usa id_usuario y nunca modifica buzones ajenos', async () => {
    accesos.length = 0;
    const r = await request(aplicacion).patch('/api/notificaciones/leer-todas').set('X-Atlas-Contrato', 'legacy').set('Authorization', token(3, ['OPERATOR']));
    expect(r.status).to.equal(200);
    expect(accesos).to.deep.equal([{ id_usuario: 3, tipo: 'todas' }]);
  });
  it('valida y rechaza filtros extra, IDs inválidos y escritura arbitraria de avisos', async () => {
    for (const ruta of ['/api/notificaciones?pagina=0', '/api/notificaciones?limite=51',
      '/api/notificaciones?solo_no_leidas=si', '/api/notificaciones?otro=1']) {
      expect((await request(aplicacion).get(ruta).set('X-Atlas-Contrato', 'legacy').set('Authorization', token(2, ['OPERATOR']))).status, ruta).to.equal(400);
    }
    expect((await request(aplicacion).patch('/api/notificaciones/x/leer').set('X-Atlas-Contrato', 'legacy').set('Authorization', token(2, ['OPERATOR']))).status).to.equal(400);
    expect((await request(aplicacion).post('/api/notificaciones').set('X-Atlas-Contrato', 'legacy').set('Authorization', token(2, ['OPERATOR']))).status).to.equal(404);
    expect(listarNotificacionesDto.parse({}).solo_no_leidas).to.equal(false);
  });
  it('genera avisos sin duplicar destinatarios, excluye actor y cuentas inactivas', async () => {
    let insertados: Array<Record<string, unknown>> = [];
    const manager = { getRepository: (entidad: unknown) => entidad === Usuario
      ? { find: async () => [{ id_usuario: 2 }, { id_usuario: 3 }] }
      : { insert: async (filas: Array<Record<string, unknown>>) => { insertados = filas; } } } as unknown as EntityManager;
    await crearNotificacionesDeTarea(manager, [1, 2, 2, 3, 0], 1,
      'TAREA_ASIGNADA', 'Asignación', 'Nueva tarea', 55);
    expect(insertados.map(x => x.id_usuario)).to.deep.equal([2, 3]);
    expect(insertados.every(x => x.id_tarea === 55)).to.equal(true);
  });
  it('la pantalla incluye centro de avisos y contador personal', async () => {
    const r = await request(aplicacion).get('/').set('X-Atlas-Contrato', 'legacy');
    expect(r.status).to.equal(200);
    for (const id of ['menuNotificaciones', 'contadorNotificaciones', 'vista-notificaciones',
      'listaNotificaciones', 'soloNoLeidas', 'marcarTodasNotificaciones']) expect(r.text).to.include(`id="${id}"`);
  });
});
