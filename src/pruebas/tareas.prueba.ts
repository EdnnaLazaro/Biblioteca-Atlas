import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearAplicacion } from '../aplicacion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { emitirToken, type NombreRol } from '../modulos/seguridad/servicios/tokens.js';
import { crearTareaDto, editarTareaDto, cambiarEstadoTareaDto, listarTareasDto, asignarTareaDto } from '../modulos/pms/dtos/tareas.dto.js';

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
  { id_usuario: 4, correo: 'auditor@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'AUDITOR' } }] }
];
const baseDatos = { getRepository: (entidad: unknown) => entidad === Usuario
  ? { findOne: async ({ where }: { where: { id_usuario: number } }) =>
      usuarios.find(u => u.id_usuario === where.id_usuario) ?? null }
  : { findOne: async () => null }, query: async () => [] } as unknown as DataSource;
const aplicacion = crearAplicacion(baseDatos, configuracion);
const bearer = (id: number, roles: NombreRol[]) =>
  `Bearer ${emitirToken('access', { id_usuario: id, correo: usuarios[id - 1].correo, roles }, configuracion)}`;

const tareaValida = { id_proyecto: 12, titulo: 'Documentar pruebas', prioridad: 'HIGH', fecha_limite: '2026-12-15' };

describe('tareas PMS, validación y permisos', () => {
  it('no permite listar sin sesión', async () => {
    expect((await request(aplicacion).get('/api/tareas').set('X-Atlas-Contrato', 'legacy')).status).to.equal(401);
    expect((await request(aplicacion).get('/api/tasks/mis').set('X-Atlas-Contrato', 'legacy')).status).to.equal(401);
  });
  it('la cuenta general no puede ver ni registrar tareas', async () => {
    const t = bearer(1, []);
    expect((await request(aplicacion).get('/api/tareas').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)).status).to.equal(403);
    expect((await request(aplicacion).post('/api/tareas').set('X-Atlas-Contrato', 'legacy').set('Authorization', t).send(tareaValida)).status).to.equal(403);
  });
  it('operador no puede crear ni editar o eliminar tareas', async () => {
    const t = bearer(2, ['OPERATOR']);
    expect((await request(aplicacion).post('/api/tareas').set('X-Atlas-Contrato', 'legacy').set('Authorization', t).send(tareaValida)).status).to.equal(403);
    expect((await request(aplicacion).patch('/api/tareas/3').set('X-Atlas-Contrato', 'legacy').set('Authorization', t).send({ titulo: 'Otro título' })).status).to.equal(403);
    expect((await request(aplicacion).delete('/api/tareas/3').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)).status).to.equal(403);
    expect((await request(aplicacion).post('/api/tareas/3/asignaciones').set('X-Atlas-Contrato', 'legacy').set('Authorization', t).send({ id_usuario: 2 })).status).to.equal(403);
  });
  it('auditor no puede modificar estado ni asignaciones', async () => {
    const t = bearer(4, ['AUDITOR']);
    expect((await request(aplicacion).patch('/api/tareas/3/estado').set('X-Atlas-Contrato', 'legacy').set('Authorization', t).send({ estado: 'DONE' })).status).to.equal(403);
    expect((await request(aplicacion).delete('/api/tareas/3/asignaciones/2').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)).status).to.equal(403);
  });
  it('MANAGER recibe 400 con DTO inválido antes de consultar la base', async () => {
    const t = bearer(3, ['MANAGER']);
    expect((await request(aplicacion).post('/api/tareas').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)
      .send({ id_proyecto: 12, titulo: '' })).status).to.equal(400);
    expect((await request(aplicacion).patch('/api/tareas/2/estado').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)
      .send({ estado: 'HACKED' })).status).to.equal(400);
    expect((await request(aplicacion).post('/api/tareas/2/asignaciones').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)
      .send({ id_usuario: 0 })).status).to.equal(400);
  });
  it('no permite IDs arbitrarios', async () => {
    const t = bearer(2, ['OPERATOR']);
    expect((await request(aplicacion).get('/api/tareas/no-id').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)).status).to.equal(400);
    expect((await request(aplicacion).get('/api/tareas/no-id/historial').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)).status).to.equal(400);
  });
  it('valida proyecto, título y personas sin repetir', () => {
    expect(crearTareaDto.safeParse(tareaValida).success).to.equal(true);
    expect(crearTareaDto.safeParse({ ...tareaValida, id_proyecto: 0 }).success).to.equal(false);
    expect(crearTareaDto.safeParse({ ...tareaValida, titulo: 'a' }).success).to.equal(false);
    expect(crearTareaDto.safeParse({ ...tareaValida, asignados: [2, 2] }).success).to.equal(false);
    expect(crearTareaDto.safeParse({ ...tareaValida, prioridad: 'SECRET' }).success).to.equal(false);
    expect(crearTareaDto.safeParse({ ...tareaValida, campoExtra: true }).success).to.equal(false);
  });
  it('admite únicamente los cuatro estados académicos', () => {
    for (const estado of ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']) {
      expect(cambiarEstadoTareaDto.safeParse({ estado }).success).to.equal(true);
    }
    expect(cambiarEstadoTareaDto.safeParse({ estado: 'FINISHED' }).success).to.equal(false);
  });
  it('exige cambios reales y valida paginación', () => {
    expect(editarTareaDto.safeParse({}).success).to.equal(false);
    expect(editarTareaDto.safeParse({ descripcion: null }).success).to.equal(true);
    expect(listarTareasDto.safeParse({ pagina: '0' }).success).to.equal(false);
    expect(listarTareasDto.safeParse({ limite: '51' }).success).to.equal(false);
    expect(listarTareasDto.safeParse({ id_proyecto: '7', estado: 'TODO' }).success).to.equal(true);
    expect(asignarTareaDto.safeParse({ id_usuario: -1 }).success).to.equal(false);
  });
  it('la interfaz contiene los controles nuevos para tareas', async () => {
    const pagina = await request(aplicacion).get('/').set('X-Atlas-Contrato', 'legacy');
    expect(pagina.status).to.equal(200);
    expect(pagina.text).to.include('id="vista-tareas"');
    expect(pagina.text).to.include('id="tablaAsignadosTarea"');
    expect(pagina.text).to.include('id="tablaHistorialTarea"');
    expect(pagina.text).to.include('id="soloMisTareas"');
  });
});
