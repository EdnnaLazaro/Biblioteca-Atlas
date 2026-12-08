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
import { Proyecto } from '../base-datos/entidades/Proyecto.js';
import { MiembroProyecto } from '../base-datos/entidades/MiembroProyecto.js';
import { emitirToken, type NombreRol } from '../modulos/seguridad/servicios/tokens.js';

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite('integración real PostgreSQL de proyectos', () => {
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
  let idProyecto = 0;
  let admin = { id_usuario: 0, correo: '' };
  let manager = { id_usuario: 0, correo: '' };
  let otroManager = { id_usuario: 0, correo: '' };
  let operador = { id_usuario: 0, correo: '' };
  let general = { id_usuario: 0, correo: '' };
  let auditor = { id_usuario: 0, correo: '' };
  const token = (u: { id_usuario: number; correo: string }, roles: NombreRol[]) =>
    `Bearer ${emitirToken('access', { ...u, roles }, configuracion)}`;
  before(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL debe apuntar a una base de pruebas terminada en _test');
    }
    await baseDatos.initialize();
    await baseDatos.runMigrations({ transaction: 'all' });
    const repo = baseDatos.getRepository(Usuario);
    const creados = await repo.save(['Admin', 'Manager', 'OtroManager', 'Operador', 'General', 'Auditor'].map(nombre =>
      repo.create({ nombre, correo: `pms-${nombre.toLowerCase()}-${sufijo}@atlas.edu.mx`, password_hash: 'HASH_TEST', activo: true })));
    [admin, manager, otroManager, operador, general, auditor] = creados;
    for (const [u, nombreRol] of [[admin, 'ADMIN'], [manager, 'MANAGER'], [otroManager, 'MANAGER'],
      [operador, 'OPERATOR'], [auditor, 'AUDITOR']] as const) {
      const rol = await baseDatos.getRepository(Rol).findOneByOrFail({ nombre: nombreRol });
      await baseDatos.getRepository(UsuarioRol).insert({ id_usuario: u.id_usuario, id_rol: rol.id_rol });
    }
  });
  after(async () => { if (baseDatos.isInitialized) await baseDatos.destroy(); });

  it('MANAGER crea un proyecto, queda como responsable e integrante', async () => {
    const r = await request(aplicacion).post('/api/projects').set('Authorization', token(manager, ['MANAGER']))
      .send({ nombre: `Proyecto PMS ${sufijo}`, descripcion: 'Proyecto de pruebas', estado: 'PLANNING',
        fecha_inicio: '2026-11-16', fecha_fin: '2026-12-16' });
    expect(r.status).to.equal(201);
    idProyecto = r.body.data.id_proyecto;
    expect(r.body.data.id_responsable).to.equal(manager.id_usuario);
    expect(await baseDatos.getRepository(MiembroProyecto).countBy({ id_proyecto: idProyecto })).to.equal(1);
  });
  it('contrato académico lista y actualiza por PUT sin duplicar auditoría', async () => {
    const t = token(manager, ['MANAGER']);
    const r = await request(aplicacion).get(`/api/projects?page=1&limit=10&buscar=${sufijo}`).set('Authorization', t);
    expect(r.status).to.equal(200); expect(r.body.success).to.equal(true);
    expect(r.body.meta.page).to.equal(1); expect(r.body.data.some((p: {id_proyecto:number})=>p.id_proyecto===idProyecto)).to.equal(true);
    const detalle=await request(aplicacion).get(`/api/projects/${idProyecto}`).set('Authorization',t);
    expect(detalle.status).to.equal(200);expect(detalle.body.data.id_proyecto).to.equal(idProyecto);
    const datos={nombre:`Proyecto PMS ${sufijo}`,descripcion:'Proyecto de pruebas',estado:'PLANNING',fecha_inicio:'2026-11-16',fecha_fin:'2026-12-16'};
    const antes=await baseDatos.query("SELECT count(*)::int AS n FROM auditoria WHERE entidad='proyectos' AND id_entidad=$1 AND accion='PROYECTO_ACTUALIZADO'",[idProyecto]);
    for(let i=0;i<2;i++) expect((await request(aplicacion).put(`/api/projects/${idProyecto}`).set('Authorization',t).send(datos)).status).to.equal(200);
    const despues=await baseDatos.query("SELECT count(*)::int AS n FROM auditoria WHERE entidad='proyectos' AND id_entidad=$1 AND accion='PROYECTO_ACTUALIZADO'",[idProyecto]);
    expect(despues[0].n).to.equal(antes[0].n);
  });
  it('cuenta general no accede al módulo y OPERATOR ajeno no ve el proyecto', async () => {
    expect((await request(aplicacion).get('/api/proyectos').set('X-Atlas-Contrato', 'legacy').set('Authorization', token(general, []))).status).to.equal(403);
    const t = token(operador, ['OPERATOR']);
    const lista = await request(aplicacion).get('/api/proyectos').set('X-Atlas-Contrato', 'legacy').set('Authorization', t);
    expect(lista.status).to.equal(200);
    expect(lista.body.datos.some((p: { id_proyecto: number }) => p.id_proyecto === idProyecto)).to.equal(false);
    expect((await request(aplicacion).get(`/api/proyectos/${idProyecto}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', t)).status).to.equal(404);
  });
  it('el selector consulta roles vigentes y omite usuarios ya vinculados', async () => {
    const ruta = `/api/proyectos/${idProyecto}/usuarios-disponibles`;
    const t = token(manager, ['MANAGER']);
    const antes = await request(aplicacion).get(ruta).set('X-Atlas-Contrato', 'legacy').set('Authorization', t);
    expect(antes.status).to.equal(200);
    expect(antes.body.datos.some((u: { id_usuario: number }) => u.id_usuario === operador.id_usuario)).to.equal(true);
    expect(antes.body.datos.some((u: { id_usuario: number }) => u.id_usuario === general.id_usuario)).to.equal(false);
    expect(antes.body.datos.some((u: { id_usuario: number }) => u.id_usuario === manager.id_usuario)).to.equal(false);
    expect(antes.body.datos.some((u: { id_usuario: number }) => u.id_usuario === otroManager.id_usuario)).to.equal(true);

    // Una cuenta general aparece tras recibir OPERATOR, sin recargar ni reiniciar servidor.
    const rol = await baseDatos.getRepository(Rol).findOneByOrFail({ nombre: 'OPERATOR' });
    await baseDatos.getRepository(UsuarioRol).insert({ id_usuario: general.id_usuario, id_rol: rol.id_rol });
    try {
      const actualizado = await request(aplicacion).get(ruta).set('X-Atlas-Contrato', 'legacy').set('Authorization', t);
      expect(actualizado.status).to.equal(200);
      expect(actualizado.body.datos.some((u: { id_usuario: number }) => u.id_usuario === general.id_usuario)).to.equal(true);
    } finally {
      await baseDatos.getRepository(UsuarioRol).delete({ id_usuario: general.id_usuario, id_rol: rol.id_rol });
    }
    const despues = await request(aplicacion).get(ruta).set('X-Atlas-Contrato', 'legacy').set('Authorization', t);
    expect(despues.body.datos.some((u: { id_usuario: number }) => u.id_usuario === general.id_usuario)).to.equal(false);
    expect((await request(aplicacion).get(ruta).set('X-Atlas-Contrato', 'legacy').set('Authorization', token(operador, ['OPERATOR']))).status).to.equal(403);
    expect((await request(aplicacion).get(ruta).set('X-Atlas-Contrato', 'legacy').set('Authorization', token(otroManager, ['MANAGER']))).status).to.equal(404);
  });
  it('MANAGER distinto no puede editar un proyecto ajeno', async () => {
    const r = await request(aplicacion).patch(`/api/proyectos/${idProyecto}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(otroManager, ['MANAGER'])).send({ estado: 'ACTIVE' });
    expect(r.status).to.equal(404);
  });
  it('impide añadir una cuenta general sin rol de trabajo', async () => {
    const r = await request(aplicacion).post(`/api/proyectos/${idProyecto}/miembros`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(manager, ['MANAGER'])).send({ correo: general.correo });
    expect(r.status).to.equal(404);
  });
  it('permite incorporar operador y bloquea duplicados', async () => {
    const r = await request(aplicacion).post(`/api/proyectos/${idProyecto}/miembros`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(manager, ['MANAGER'])).send({ correo: operador.correo });
    expect(r.status).to.equal(201);
    const disponibles = await request(aplicacion).get(`/api/proyectos/${idProyecto}/usuarios-disponibles`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(manager, ['MANAGER']));
    expect(disponibles.status).to.equal(200);
    expect(disponibles.body.datos.some((u: { id_usuario: number }) => u.id_usuario === operador.id_usuario)).to.equal(false);
    expect((await request(aplicacion).post(`/api/proyectos/${idProyecto}/miembros`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(manager, ['MANAGER'])).send({ correo: operador.correo })).status).to.equal(409);
    const visible = await request(aplicacion).get(`/api/proyectos/${idProyecto}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(operador, ['OPERATOR']));
    expect(visible.status).to.equal(200);
    expect(visible.body.puede_editar).to.equal(false);
  });
  it('OPERATOR no puede editar ni eliminar el proyecto', async () => {
    expect((await request(aplicacion).patch(`/api/proyectos/${idProyecto}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(operador, ['OPERATOR'])).send({ nombre: 'Cambio' })).status).to.equal(403);
    expect((await request(aplicacion).delete(`/api/proyectos/${idProyecto}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(operador, ['OPERATOR']))).status).to.equal(403);
  });
  it('MANAGER actualiza estado y protege fechas inconsistentes', async () => {
    const t = token(manager, ['MANAGER']);
    expect((await request(aplicacion).patch(`/api/proyectos/${idProyecto}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', t)
      .send({ fecha_fin: '2026-10-01' })).status).to.equal(400);
    const r = await request(aplicacion).patch(`/api/proyectos/${idProyecto}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', t)
      .send({ estado: 'ACTIVE' });
    expect(r.status).to.equal(200);
    expect(r.body.estado).to.equal('ACTIVE');
  });
  it('no permite retirar al responsable', async () => {
    const r = await request(aplicacion).delete(`/api/proyectos/${idProyecto}/miembros/${manager.id_usuario}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(admin, ['ADMIN']));
    expect(r.status).to.equal(409);
  });
  it('AUDITOR ajeno no consulta proyectos, pero ADMIN sí', async () => {
    expect((await request(aplicacion).get(`/api/proyectos/${idProyecto}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(auditor, ['AUDITOR']))).status).to.equal(404);
    expect((await request(aplicacion).get(`/api/proyectos/${idProyecto}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(admin, ['ADMIN']))).status).to.equal(200);
  });
  it('baja lógica conserva registros y evita que aparezcan en listados', async () => {
    const r = await request(aplicacion).delete(`/api/proyectos/${idProyecto}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(manager, ['MANAGER']));
    expect(r.status).to.equal(200);
    const repo = baseDatos.getRepository(Proyecto);
    const histórico = await repo.createQueryBuilder('p').withDeleted().where('p.id_proyecto = :id', { id: idProyecto }).getOne();
    expect(histórico?.eliminado_en).not.to.equal(null);
    expect((await request(aplicacion).get(`/api/proyectos/${idProyecto}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', token(admin, ['ADMIN']))).status).to.equal(404);
  });
});
