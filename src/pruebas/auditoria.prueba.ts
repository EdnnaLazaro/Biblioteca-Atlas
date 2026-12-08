import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearAplicacion } from '../aplicacion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { emitirToken, type NombreRol } from '../modulos/seguridad/servicios/tokens.js';
import { listarAuditoriaDto } from '../modulos/auditoria/dtos/auditoria.dto.js';
import { detalleSeguro } from '../modulos/auditoria/servicios/AuditoriaServicio.js';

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
  { id_usuario: 3, correo: 'manager@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'MANAGER' } }] },
  { id_usuario: 4, correo: 'auditor@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'AUDITOR' } }] },
  { id_usuario: 5, correo: 'admin@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'ADMIN' } }] },
  { id_usuario: 6, correo: 'super@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'SUPER_ADMIN' } }] }
];
const consultas: Array<{ sql: string; params: unknown[] }> = [];
const baseDatos = {
  getRepository: (entidad: unknown) => entidad === Usuario
    ? { findOne: async ({ where }: { where: { id_usuario: number } }) =>
      usuarios.find(u => u.id_usuario === where.id_usuario) ?? null }
    : { findOne: async () => null },
  query: async (sql: string, params: unknown[]) => {
    consultas.push({ sql, params });
    if (sql.includes('COUNT(*)')) return [{ total: 1 }];
    return [{ id_auditoria: 99, id_usuario: 5, actor_nombre: 'Admin', actor_correo: 'admin@atlas.edu.mx',
      accion: 'PRESTAMO_REGISTRADO', entidad: 'prestamos', id_entidad: 10,
      fecha_registro: new Date('2026-11-16T16:00:00.000Z'),
      detalle: { id_ejemplar: 3, fecha_limite: '2026-11-30', token: 'NO_MOSTRAR', password_hash: 'NO_MOSTRAR' } }];
  }
} as unknown as DataSource;
const aplicacion = crearAplicacion(baseDatos, configuracion);
const bearer = (id: number, roles: NombreRol[]) => `Bearer ${emitirToken('access',
  { id_usuario: id, correo: usuarios[id - 1].correo, roles }, configuracion)}`;

describe('Auditoría, permisos y filtros', () => {
  it('no permite consultar sin autenticación', async () => {
    expect((await request(aplicacion).get('/api/auditoria').set('X-Atlas-Contrato', 'legacy')).status).to.equal(401);
  });
  it('bloquea cuentas generales, operadores y managers', async () => {
    for (const [id, rol] of [[1, []], [2, ['OPERATOR']], [3, ['MANAGER']]] as const) {
      const r = await request(aplicacion).get('/api/auditoria').set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(id, [...rol]));
      expect(r.status).to.equal(403);
    }
  });
  it('permite acceso a AUDITOR, ADMIN y SUPER_ADMIN', async () => {
    for (const [id, rol] of [[4, 'AUDITOR'], [5, 'ADMIN'], [6, 'SUPER_ADMIN']] as const) {
      const r = await request(aplicacion).get('/api/auditoria').set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(id, [rol]));
      expect(r.status).to.equal(200);
      expect(r.body.meta.total).to.equal(1);
      expect(r.body.datos[0].usuario.nombre).to.equal('Admin');
      expect(r.body.datos[0].detalle).to.deep.equal({ id_ejemplar: 3, fecha_limite: '2026-11-30' });
    }
  });
  it('auditoría es solo lectura y no expone rutas de edición', async () => {
    const r = await request(aplicacion).delete('/api/auditoria/99').set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(4, ['AUDITOR']));
    expect(r.status).to.equal(404);
    const post = await request(aplicacion).post('/api/auditoria').set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(5, ['ADMIN']));
    expect(post.status).to.equal(404);
  });
  it('aplica parámetros seguros con paginación', async () => {
    consultas.length = 0;
    const r = await request(aplicacion).get('/api/auditoria?entidad=prestamos&accion=PRESTAMO_REGISTRADO&id_usuario=5&pagina=2&limite=10&fecha_desde=2026-11-01&fecha_hasta=2026-11-30').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', bearer(4, ['AUDITOR']));
    expect(r.status).to.equal(200);
    expect(r.body.meta.pagina).to.equal(2);
    expect(consultas[0].sql).to.include('a.entidad = $1');
    expect(consultas[0].params).to.deep.equal(['prestamos','PRESTAMO_REGISTRADO',5,'2026-11-01','2026-11-30']);
    expect(consultas[1].params.slice(-2)).to.deep.equal([10,10]);
    expect(consultas[1].sql).to.include('LEFT JOIN usuarios');
  });
  it('rechaza consultas invalidas antes de consultar BD', async () => {
    for (const ruta of [
      '/api/auditoria?pagina=0', '/api/auditoria?limite=100',
      '/api/auditoria?fecha_desde=2026-12-01&fecha_hasta=2026-11-01',
      '/api/auditoria?entidad=prestamos%3BDELETE', '/api/auditoria?id_usuario=0',
      '/api/auditoria?accion=alta%20libro', '/api/auditoria?invalido=1'
    ]) {
      const r = await request(aplicacion).get(ruta).set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(4, ['AUDITOR']));
      expect(r.status, ruta).to.equal(400);
    }
  });
  it('valida DTO y limita contenido de detalles visibles', () => {
    expect(listarAuditoriaDto.parse({}).limite).to.equal(20);
    expect(detalleSeguro({ id_proyecto: 1, secreto: 'abcdef', password: 'clave' })).to.deep.equal({ id_proyecto: 1 });
    expect(detalleSeguro(null)).to.equal(null);
  });
  it('la pantalla incluye menú, filtros y tabla de auditoría', async () => {
    const r = await request(aplicacion).get('/').set('X-Atlas-Contrato', 'legacy');
    expect(r.status).to.equal(200);
    for (const id of ['menuAuditoria', 'vista-auditoria', 'filtroAuditoria', 'tablaAuditoria']) {
      expect(r.text).to.include(`id="${id}"`);
    }
  });
});
