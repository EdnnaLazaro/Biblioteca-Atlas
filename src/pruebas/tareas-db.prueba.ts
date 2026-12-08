import { describe, it, before, after } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearFuenteDatos } from '../base-datos/fuente-datos.js';
import { crearAplicacion } from '../aplicacion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { UsuarioRol } from '../base-datos/entidades/UsuarioRol.js';
import { Rol } from '../base-datos/entidades/Rol.js';
import { Tarea } from '../base-datos/entidades/Tarea.js';
import { AsignacionTarea } from '../base-datos/entidades/AsignacionTarea.js';
import { HistorialEstadoTarea } from '../base-datos/entidades/HistorialEstadoTarea.js';
import { emitirToken, type NombreRol } from '../modulos/seguridad/servicios/tokens.js';

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite('integración real PostgreSQL, tareas y asignaciones', () => {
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
  let manager: { id_usuario: number; correo: string };
  let operador: { id_usuario: number; correo: string };
  let otro: { id_usuario: number; correo: string };
  let admin: { id_usuario: number; correo: string };
  let idProyecto = 0;
  let idTarea = 0;
  const token = (u: { id_usuario: number; correo: string }, roles: NombreRol[]) =>
    `Bearer ${emitirToken('access', { ...u, roles }, configuracion)}`;
  const managerToken = () => token(manager, ['MANAGER']);
  const operadorToken = () => token(operador, ['OPERATOR']);
  const otroToken = () => token(otro, ['OPERATOR']);

  before(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL debe ser una base aislada terminada en _test');
    }
    await baseDatos.initialize();
    await baseDatos.runMigrations({ transaction: 'all' });
    const repo = baseDatos.getRepository(Usuario);
    [manager, operador, otro, admin] = await repo.save(['Gestor', 'Operador', 'Otro', 'Admin'].map(nombre =>
      repo.create({ nombre, correo: `tareas-${nombre.toLowerCase()}-${sufijo}@atlas.edu.mx`, password_hash: 'HASH_TEST', activo: true })));
    for (const [u, nombreRol] of [[manager, 'MANAGER'], [operador, 'OPERATOR'],
      [otro, 'OPERATOR'], [admin, 'ADMIN']] as const) {
      const rol = await baseDatos.getRepository(Rol).findOneByOrFail({ nombre: nombreRol });
      await baseDatos.getRepository(UsuarioRol).insert({ id_usuario: u.id_usuario, id_rol: rol.id_rol });
    }
    const r = await request(aplicacion).post('/api/proyectos').set('X-Atlas-Contrato', 'legacy').set('Authorization', managerToken())
      .send({ nombre: `Tareas de prueba ${sufijo}` });
    if (r.status !== 201) throw new Error(`No se pudo crear proyecto: ${r.status} ${JSON.stringify(r.body)}`);
    idProyecto = r.body.id_proyecto;
  });
  after(async () => { if (baseDatos.isInitialized) await baseDatos.destroy(); });

  it('impide asignar una cuenta ajena al proyecto', async () => {
    const r = await request(aplicacion).post('/api/tareas').set('X-Atlas-Contrato', 'legacy').set('Authorization', managerToken())
      .send({ id_proyecto: idProyecto, titulo: 'Tarea restringida', asignados: [operador.id_usuario] });
    expect(r.status).to.equal(400);
  });
  it('incorpora operador al proyecto y crea tarea asignada', async () => {
    expect((await request(aplicacion).post(`/api/proyectos/${idProyecto}/miembros`).set('X-Atlas-Contrato', 'legacy').set('Authorization', managerToken())
      .send({ correo: operador.correo })).status).to.equal(201);
    const r = await request(aplicacion).post(`/api/projects/${idProyecto}/tasks`).set('Authorization', managerToken())
      .send({ titulo: 'Preparar documentación', prioridad: 'HIGH',
        fecha_limite: '2026-12-15', asignados: [operador.id_usuario] });
    expect(r.status).to.equal(201);
    idTarea = r.body.data.id_tarea;
    expect(r.body.data.estado).to.equal('TODO');
    expect(await baseDatos.getRepository(AsignacionTarea).countBy({ id_tarea: idTarea, id_usuario: operador.id_usuario })).to.equal(1);
  });
  it('OPERATOR ve su tarea y no puede crear ni editar', async () => {
    const r = await request(aplicacion).get('/api/tareas/mis').set('X-Atlas-Contrato', 'legacy').set('Authorization', operadorToken());
    expect(r.status).to.equal(200);
    expect(r.body.datos.some((t: { id_tarea: number }) => t.id_tarea === idTarea)).to.equal(true);
    expect((await request(aplicacion).post('/api/tareas').set('X-Atlas-Contrato', 'legacy').set('Authorization', operadorToken())
      .send({ id_proyecto: idProyecto, titulo: 'No autorizada' })).status).to.equal(403);
    expect((await request(aplicacion).patch(`/api/tareas/${idTarea}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', operadorToken())
      .send({ titulo: 'No autorizada' })).status).to.equal(403);
  });
  it('operador ajeno no ve la tarea ni cambia su estado', async () => {
    expect((await request(aplicacion).get(`/api/tareas/${idTarea}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', otroToken())).status).to.equal(404);
    expect((await request(aplicacion).patch(`/api/tareas/${idTarea}/estado`).set('X-Atlas-Contrato', 'legacy').set('Authorization', otroToken())
      .send({ estado: 'IN_PROGRESS' })).status).to.equal(404);
  });
  it('operador asignado cambia estado y genera historial', async () => {
    const r = await request(aplicacion).patch(`/api/tasks/${idTarea}/status`).set('Authorization', operadorToken())
      .send({ status: 'IN_PROGRESS' });
    expect(r.status).to.equal(200);
    expect(r.body.data.estado_anterior).to.equal('TODO');
    const filtradas=await request(aplicacion).get(`/api/projects/${idProyecto}/tasks?status=IN_PROGRESS`).set('Authorization',operadorToken());
    expect(filtradas.status).to.equal(200); expect(filtradas.body.data.some((t:{id_tarea:number})=>t.id_tarea===idTarea)).to.equal(true);
    expect((await request(aplicacion).get(`/api/projects/${idProyecto}/tasks`).set('Authorization',otroToken())).status).to.equal(404);
    const h = await request(aplicacion).get(`/api/tareas/${idTarea}/historial`).set('X-Atlas-Contrato', 'legacy').set('Authorization', operadorToken());
    expect(h.status).to.equal(200);
    expect(h.body.datos.length).to.equal(2);
    expect(h.body.datos[1].estado_nuevo).to.equal('IN_PROGRESS');
    expect(h.body.datos[1].usuario).to.equal('Operador');
    expect((await request(aplicacion).patch(`/api/tareas/${idTarea}/estado`).set('X-Atlas-Contrato', 'legacy').set('Authorization', operadorToken())
      .send({ estado: 'IN_PROGRESS' })).status).to.equal(409);
  });
  it('impide retirar del proyecto a alguien con asignaciones', async () => {
    const r = await request(aplicacion).delete(`/api/proyectos/${idProyecto}/miembros/${operador.id_usuario}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', managerToken());
    expect(r.status).to.equal(409);
  });
  it('evita duplicar asignaciones y asignar alguien que no pertenezca al proyecto', async () => {
    expect((await request(aplicacion).post(`/api/tareas/${idTarea}/asignaciones`).set('X-Atlas-Contrato', 'legacy').set('Authorization', managerToken())
      .send({ id_usuario: operador.id_usuario })).status).to.equal(409);
    expect((await request(aplicacion).post(`/api/tareas/${idTarea}/asignaciones`).set('X-Atlas-Contrato', 'legacy').set('Authorization', managerToken())
      .send({ id_usuario: otro.id_usuario })).status).to.equal(400);
  });
  it('controla baja lógica y conserva el historial histórico', async () => {
    const r = await request(aplicacion).delete(`/api/tareas/${idTarea}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', managerToken());
    expect(r.status).to.equal(200);
    const t = await baseDatos.getRepository(Tarea).createQueryBuilder('t').withDeleted()
      .where('t.id_tarea = :id', { id: idTarea }).getOne();
    expect(t?.eliminado_en).not.to.equal(null);
    expect((await request(aplicacion).get(`/api/tareas/${idTarea}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', managerToken())).status).to.equal(404);
    expect(await baseDatos.getRepository(HistorialEstadoTarea).countBy({ id_tarea: idTarea })).to.equal(2);
  });
});
