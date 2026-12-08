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
import { Seguimiento } from '../base-datos/entidades/Seguimiento.js';
import { emitirToken, type NombreRol } from '../modulos/seguridad/servicios/tokens.js';

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite('integración PostgreSQL de seguimientos (base aislada)', () => {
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
  let gestor: Usuario;
  let operador: Usuario;
  let externo: Usuario;
  let auditor: Usuario;
  let idProyecto = 0;
  let idTarea = 0;
  const bearer = (u: Usuario, roles: NombreRol[]) => `Bearer ${emitirToken('access',
    { id_usuario: u.id_usuario, correo: u.correo, roles }, configuracion)}`;
  const tGestor = () => bearer(gestor, ['MANAGER']);
  const tOperador = () => bearer(operador, ['OPERATOR']);
  const tExterno = () => bearer(externo, ['OPERATOR']);
  const tAuditor = () => bearer(auditor, ['AUDITOR']);

  before(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('Usa una TEST_DATABASE_URL aislada terminada en _test. Nunca la base de desarrollo.');
    }
    await baseDatos.initialize();
    await baseDatos.runMigrations({ transaction: 'all' });
    const repo = baseDatos.getRepository(Usuario);
    [gestor, operador, externo, auditor] = await repo.save(
      ['Gestor07', 'Operador07', 'Externo07', 'Auditor07'].map(nombre => repo.create({
        nombre, correo: `${nombre.toLowerCase()}-${sufijo}@atlas.edu.mx`, password_hash: 'HASH_PRUEBA', activo: true
      })));
    for (const [u, rolNombre] of [[gestor, 'MANAGER'], [operador, 'OPERATOR'],
      [externo, 'OPERATOR'], [auditor, 'AUDITOR']] as const) {
      const rol = await baseDatos.getRepository(Rol).findOneByOrFail({ nombre: rolNombre });
      await baseDatos.getRepository(UsuarioRol).insert({ id_usuario: u.id_usuario, id_rol: rol.id_rol });
    }
    const r = await request(aplicacion).post('/api/proyectos').set('X-Atlas-Contrato', 'legacy').set('Authorization', tGestor())
      .send({ nombre: `Proyecto seguimientos ${sufijo}` });
    if (r.status !== 201) throw new Error(`No se creó proyecto: ${r.status} ${JSON.stringify(r.body)}`);
    idProyecto = r.body.id_proyecto;
    for (const usuario of [operador, auditor]) {
      const a = await request(aplicacion).post(`/api/proyectos/${idProyecto}/miembros`).set('X-Atlas-Contrato', 'legacy').set('Authorization', tGestor())
        .send({ correo: usuario.correo });
      if (a.status !== 201) throw new Error(`No se agregó participante: ${a.status} ${JSON.stringify(a.body)}`);
    }
    const t = await request(aplicacion).post('/api/tareas').set('X-Atlas-Contrato', 'legacy').set('Authorization', tGestor())
      .send({ id_proyecto: idProyecto, titulo: 'Revisar documentación', asignados: [operador.id_usuario] });
    if (t.status !== 201) throw new Error(`No se creó tarea: ${t.status} ${JSON.stringify(t.body)}`);
    idTarea = t.body.id_tarea;
  });
  after(async () => { if (baseDatos.isInitialized) await baseDatos.destroy(); });

  it('OPERATOR asignado publica seguimiento y queda guardado con autor', async () => {
    const r = await request(aplicacion).post(`/api/tareas/${idTarea}/seguimientos`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tOperador()).send({ comentario: '  Pruebas realizadas sin errores  ' });
    expect(r.status).to.equal(201);
    expect(r.body.comentario).to.equal('Pruebas realizadas sin errores');
    expect(r.body.autor.nombre).to.equal('Operador07');
    expect(await baseDatos.getRepository(Seguimiento).countBy({ id_tarea: idTarea })).to.equal(1);
  });
  it('gestor puede comentar y ver seguimientos del equipo', async () => {
    const r = await request(aplicacion).post(`/api/tasks/${idTarea}/seguimientos`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tGestor()).send({ comentario: 'Revisado por el responsable' });
    expect(r.status).to.equal(201);
    const lista = await request(aplicacion).get(`/api/tareas/${idTarea}/seguimientos?limite=10`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tGestor());
    expect(lista.status).to.equal(200);
    expect(lista.body.meta.total).to.equal(2);
    expect(lista.body.datos[0].comentario).to.equal('Revisado por el responsable');
  });
  it('auditor integrante solo puede consultar, nunca publicar', async () => {
    expect((await request(aplicacion).get(`/api/tareas/${idTarea}/seguimientos`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tAuditor())).status).to.equal(200);
    expect((await request(aplicacion).post(`/api/tareas/${idTarea}/seguimientos`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tAuditor()).send({ comentario: 'Prohibido' })).status).to.equal(403);
  });
  it('operador ajeno no puede consultar ni publicar', async () => {
    expect((await request(aplicacion).get(`/api/tareas/${idTarea}/seguimientos`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tExterno())).status).to.equal(404);
    expect((await request(aplicacion).post(`/api/tareas/${idTarea}/seguimientos`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tExterno()).send({ comentario: 'Prohibido' })).status).to.equal(404);
  });
  it('impide comentar tarea no asignada aunque se pertenezca al proyecto', async () => {
    const r = await request(aplicacion).post('/api/tareas').set('X-Atlas-Contrato', 'legacy').set('Authorization', tGestor())
      .send({ id_proyecto: idProyecto, titulo: 'Otra tarea sin asignar' });
    expect(r.status).to.equal(201);
    expect((await request(aplicacion).post(`/api/tareas/${r.body.id_tarea}/seguimientos`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tOperador()).send({ comentario: 'No asignado' })).status).to.equal(403);
  });
  it('filtra por tarea y conserva comentarios por separado del historial', async () => {
    const resultado = await request(aplicacion).get(`/api/tareas/${idTarea}/seguimientos?limite=1&pagina=2`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tGestor());
    expect(resultado.status).to.equal(200);
    expect(resultado.body.datos).to.have.length(1);
    expect(resultado.body.meta.total).to.equal(2);
    expect(resultado.body.meta.paginas).to.equal(2);
  });
  it('proyecto completado permite leer pero no añadir nuevos seguimientos', async () => {
    const r = await request(aplicacion).patch(`/api/proyectos/${idProyecto}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tGestor()).send({ estado: 'COMPLETED' });
    expect(r.status).to.equal(200);
    expect((await request(aplicacion).get(`/api/tareas/${idTarea}/seguimientos`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tGestor())).status).to.equal(200);
    expect((await request(aplicacion).post(`/api/tareas/${idTarea}/seguimientos`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', tGestor()).send({ comentario: 'No modificable' })).status).to.equal(409);
    expect(await baseDatos.getRepository(Seguimiento).countBy({ id_tarea: idTarea })).to.equal(2);
  });
});
