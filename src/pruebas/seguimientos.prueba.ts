import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearAplicacion } from '../aplicacion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { emitirToken, type NombreRol } from '../modulos/seguridad/servicios/tokens.js';
import { crearSeguimientoDto, listarSeguimientosDto } from '../modulos/pms/dtos/seguimientos.dto.js';

const configuracion: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: 'postgresql://test:test@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
  secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
const usuarios = [
  { id_usuario: 1, nombre: 'General', correo: 'general@atlas.edu.mx', activo: true, usuarioRoles: [] },
  { id_usuario: 2, nombre: 'Operador', correo: 'operador@atlas.edu.mx', activo: true,
    usuarioRoles: [{ rol: { nombre: 'OPERATOR' } }] },
  { id_usuario: 3, nombre: 'Auditor', correo: 'auditor@atlas.edu.mx', activo: true,
    usuarioRoles: [{ rol: { nombre: 'AUDITOR' } }] }
];
const baseDatos = { getRepository: (entidad: unknown) => entidad === Usuario
  ? { findOne: async ({ where }: { where: { id_usuario: number } }) =>
      usuarios.find(u => u.id_usuario === where.id_usuario) ?? null }
  : { findOne: async () => null }, query: async () => [] } as unknown as DataSource;
const aplicacion = crearAplicacion(baseDatos, configuracion);
const bearer = (id: number, roles: NombreRol[]) => `Bearer ${emitirToken('access',
  { id_usuario: id, correo: usuarios[id - 1].correo, roles }, configuracion)}`;

describe('DTO, endpoints y permisos de seguimientos', () => {
  it('permite un comentario valido y elimina espacios laterales', () => {
    const resultado = crearSeguimientoDto.parse({ comentario: '  Revisión completada  ' });
    expect(resultado.comentario).to.equal('Revisión completada');
  });
  it('rechaza comentarios vacíos, excesivos y campos extra', () => {
    expect(crearSeguimientoDto.safeParse({ comentario: '  ' }).success).to.equal(false);
    expect(crearSeguimientoDto.safeParse({ comentario: 'a'.repeat(2001) }).success).to.equal(false);
    expect(crearSeguimientoDto.safeParse({ comentario: 'Correcto', id_autor: 999 }).success).to.equal(false);
  });
  it('limita la paginación y conserva el valor por defecto', () => {
    expect(listarSeguimientosDto.parse({}).limite).to.equal(20);
    expect(listarSeguimientosDto.safeParse({ limite: '100' }).success).to.equal(false);
    expect(listarSeguimientosDto.safeParse({ pagina: '0' }).success).to.equal(false);
  });
  it('impide leer o publicar sin autenticación', async () => {
    expect((await request(aplicacion).get('/api/tareas/1/seguimientos').set('X-Atlas-Contrato', 'legacy')).status).to.equal(401);
    expect((await request(aplicacion).post('/api/tareas/1/seguimientos').set('X-Atlas-Contrato', 'legacy').send({ comentario: 'X' })).status).to.equal(401);
  });
  it('la cuenta general no puede consultar ni publicar seguimientos', async () => {
    const t = bearer(1, []);
    expect((await request(aplicacion).get('/api/tareas/1/seguimientos').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)).status).to.equal(403);
    expect((await request(aplicacion).post('/api/tareas/1/seguimientos').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', t).send({ comentario: 'No permitido' })).status).to.equal(403);
  });
  it('AUDITOR no puede publicar seguimientos aunque participe en un proyecto', async () => {
    const r = await request(aplicacion).post('/api/tasks/1/seguimientos').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', bearer(3, ['AUDITOR'])).send({ comentario: 'No permitido' });
    expect(r.status).to.equal(403);
  });
  it('valida el cuerpo antes de consultar la base', async () => {
    const t = bearer(2, ['OPERATOR']);
    expect((await request(aplicacion).post('/api/tareas/1/seguimientos').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', t).send({ comentario: '' })).status).to.equal(400);
    expect((await request(aplicacion).post('/api/tareas/1/seguimientos').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', t).send({ comentario: 'Bien', id_autor: 1 })).status).to.equal(400);
    expect((await request(aplicacion).get('/api/tareas/1/seguimientos?limite=100').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', t)).status).to.equal(400);
  });
  it('rechaza identificadores de tarea inválidos', async () => {
    const t = bearer(2, ['OPERATOR']);
    expect((await request(aplicacion).get('/api/tareas/abc/seguimientos').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)).status).to.equal(400);
    expect((await request(aplicacion).post('/api/tasks/abc/seguimientos').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', t).send({ comentario: 'OK' })).status).to.equal(400);
  });
});
