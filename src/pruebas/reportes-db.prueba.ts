import { describe, it, before, after } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { crearFuenteDatos } from '../base-datos/fuente-datos.js';
import { crearAplicacion } from '../aplicacion.js';
import type { Configuracion } from '../configuracion/configuracion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { UsuarioRol } from '../base-datos/entidades/UsuarioRol.js';
import { Rol } from '../base-datos/entidades/Rol.js';
import { Proyecto } from '../base-datos/entidades/Proyecto.js';
import { Tarea } from '../base-datos/entidades/Tarea.js';
import { AsignacionTarea } from '../base-datos/entidades/AsignacionTarea.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite('reportes integrados con PostgreSQL aislado', () => {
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
  let adminToken = '';
  let operadorToken = '';
  let identificadorOperador = 0;

  before(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL debe terminar en _test. Nunca se ejecuta sobre biblioteca_atlas.');
    }
    await baseDatos.initialize();
    await baseDatos.runMigrations({ transaction: 'all' });
    const repo = baseDatos.getRepository(Usuario);
    const [admin, operador] = await repo.save([
      repo.create({ nombre: 'Admin Reportes', correo: `admin-reportes-${sufijo}@atlas.edu.mx`, password_hash: 'HASH_TEST', activo: true }),
      repo.create({ nombre: 'Operador Reportes', correo: `op-reportes-${sufijo}@atlas.edu.mx`, password_hash: 'HASH_TEST', activo: true })
    ]);
    identificadorOperador = operador.id_usuario;
    const roles = baseDatos.getRepository(Rol);
    const rolAdmin = await roles.findOneByOrFail({ nombre: 'ADMIN' });
    const rolOperador = await roles.findOneByOrFail({ nombre: 'OPERATOR' });
    await baseDatos.getRepository(UsuarioRol).save([
      { id_usuario: admin.id_usuario, id_rol: rolAdmin.id_rol },
      { id_usuario: operador.id_usuario, id_rol: rolOperador.id_rol }
    ]);
    const proyecto = await baseDatos.getRepository(Proyecto).save(baseDatos.getRepository(Proyecto).create({
      id_responsable: admin.id_usuario, nombre: `Proyecto Reporte ${sufijo}`, estado: 'ACTIVE'
    }));
    const tarea = await baseDatos.getRepository(Tarea).save(baseDatos.getRepository(Tarea).create({
      id_proyecto: proyecto.id_proyecto, titulo: `Validar reportes ${sufijo}`,
      estado: 'IN_PROGRESS', prioridad: 'MEDIUM', id_creado_por: admin.id_usuario
    }));
    await baseDatos.getRepository(AsignacionTarea).save(baseDatos.getRepository(AsignacionTarea).create({
      id_tarea: tarea.id_tarea, id_usuario: operador.id_usuario, id_asignado_por: admin.id_usuario
    }));
    adminToken = emitirToken('access', { id_usuario: admin.id_usuario, correo: admin.correo, roles: ['ADMIN'] }, configuracion);
    operadorToken = emitirToken('access', { id_usuario: operador.id_usuario, correo: operador.correo, roles: ['OPERATOR'] }, configuracion);
  });
  after(async () => { if (baseDatos.isInitialized) await baseDatos.destroy(); });

  it('calcula un resumen real que incluye la asignación creada', async () => {
    const r = await request(aplicacion).get('/api/reportes/resumen').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${adminToken}`);
    expect(r.status).to.equal(200);
    expect(r.body.pms.proyectos_activos).to.be.greaterThanOrEqual(1);
    expect(r.body.pms.tareas_en_progreso).to.be.greaterThanOrEqual(1);
    expect(r.body.asignaciones_por_persona.some((a: { id_usuario: number; en_progreso: number }) =>
      a.id_usuario === identificadorOperador && a.en_progreso >= 1)).to.equal(true);
    const [{ total }] = await baseDatos.query('SELECT COUNT(*)::int AS total FROM libros WHERE eliminado_en IS NULL');
    expect(r.body.biblioteca.titulos).to.equal(Number(total));
  });
  it('CSV refleja asignaciones guardadas realmente', async () => {
    const r = await request(aplicacion).get('/api/reportes/pms.csv').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${adminToken}`);
    expect(r.status).to.equal(200);
    expect(r.text).to.include('Operador Reportes');
  });
  it('impide que un operador lea reportes globales', async () => {
    expect((await request(aplicacion).get('/api/reportes/resumen').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${operadorToken}`)).status).to.equal(403);
  });
});
