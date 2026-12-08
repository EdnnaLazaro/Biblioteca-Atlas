import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearAplicacion } from '../aplicacion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';
import { agregarMiembroDto, crearProyectoDto, editarProyectoDto, listarProyectosDto } from '../modulos/pms/dtos/proyectos.dto.js';

const configuracion: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: 'postgresql://test:test@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
  secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
const usuarios = [
  { id_usuario: 1, nombre: 'Cuenta general', correo: 'general@atlas.edu.mx', activo: true, usuarioRoles: [] },
  { id_usuario: 2, nombre: 'Operador', correo: 'operador@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'OPERATOR' } }] },
  { id_usuario: 3, nombre: 'Manager', correo: 'manager@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'MANAGER' } }] },
  { id_usuario: 4, nombre: 'Auditor', correo: 'auditor@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'AUDITOR' } }] }
];
const baseDatos = { getRepository: (entidad: unknown) => entidad === Usuario
  ? { findOne: async ({ where }: { where: { id_usuario: number } }) =>
      usuarios.find(u => u.id_usuario === where.id_usuario) ?? null }
  : { findOne: async () => null }, query: async () => [] } as unknown as DataSource;
const aplicacion = crearAplicacion(baseDatos, configuracion);
const bearer = (id_usuario: number, roles: Array<'MANAGER' | 'OPERATOR' | 'AUDITOR'>) =>
  `Bearer ${emitirToken('access', { id_usuario, correo: usuarios[id_usuario - 1].correo, roles }, configuracion)}`;

describe('Proyectos PMS, validaciones y autorización', () => {
  it('prohíbe consultar proyectos sin sesión', async () => {
    expect((await request(aplicacion).get('/api/proyectos').set('X-Atlas-Contrato', 'legacy')).status).to.equal(401);
    expect((await request(aplicacion).get('/api/projects').set('X-Atlas-Contrato', 'legacy')).status).to.equal(401);
  });
  it('la cuenta general no accede a PMS', async () => {
    const t = bearer(1, []);
    expect((await request(aplicacion).get('/api/proyectos').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)).status).to.equal(403);
    expect((await request(aplicacion).post('/api/proyectos').set('X-Atlas-Contrato', 'legacy').set('Authorization', t).send({})).status).to.equal(403);
  });
  it('solo personal administrador del proyecto puede consultar personas disponibles', async () => {
    expect((await request(aplicacion).get('/api/proyectos/1/usuarios-disponibles').set('X-Atlas-Contrato', 'legacy')).status).to.equal(401);
    expect((await request(aplicacion).get('/api/proyectos/1/usuarios-disponibles').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', bearer(1, []))).status).to.equal(403);
    expect((await request(aplicacion).get('/api/proyectos/1/usuarios-disponibles').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', bearer(2, ['OPERATOR']))).status).to.equal(403);
    expect((await request(aplicacion).get('/api/proyectos/1/usuarios-disponibles').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', bearer(4, ['AUDITOR']))).status).to.equal(403);
    const invalido = await request(aplicacion).get('/api/proyectos/no-es-id/usuarios-disponibles').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', bearer(3, ['MANAGER']));
    expect(invalido.status).to.equal(400);
  });
  it('OPERATOR no puede crear, editar, dar de baja ni modificar integrantes', async () => {
    const t = bearer(2, ['OPERATOR']);
    expect((await request(aplicacion).post('/api/proyectos').set('X-Atlas-Contrato', 'legacy').set('Authorization', t).send({})).status).to.equal(403);
    expect((await request(aplicacion).patch('/api/proyectos/1').set('X-Atlas-Contrato', 'legacy').set('Authorization', t).send({})).status).to.equal(403);
    expect((await request(aplicacion).delete('/api/proyectos/1').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)).status).to.equal(403);
    expect((await request(aplicacion).post('/api/proyectos/1/miembros').set('X-Atlas-Contrato', 'legacy').set('Authorization', t).send({})).status).to.equal(403);
  });
  it('AUDITOR no puede modificar proyectos ni participantes', async () => {
    const t = bearer(4, ['AUDITOR']);
    expect((await request(aplicacion).post('/api/proyectos').set('X-Atlas-Contrato', 'legacy').set('Authorization', t).send({})).status).to.equal(403);
    expect((await request(aplicacion).delete('/api/proyectos/2/miembros/1').set('X-Atlas-Contrato', 'legacy').set('Authorization', t)).status).to.equal(403);
  });
  it('MANAGER recibe 400 cuando falta nombre, antes de consultar la base', async () => {
    const r = await request(aplicacion).post('/api/proyectos').set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(3, ['MANAGER']))
      .send({ estado: 'ACTIVE' });
    expect(r.status).to.equal(400);
  });
  it('valida estados, fechas y campos desconocidos', () => {
    expect(crearProyectoDto.safeParse({ nombre: 'Proyecto válido', estado: 'OTHER' }).success).to.equal(false);
    expect(crearProyectoDto.safeParse({ nombre: 'Proyecto válido', fecha_inicio: '2026-12-01', fecha_fin: '2026-11-01' }).success).to.equal(false);
    expect(crearProyectoDto.safeParse({ nombre: 'Proyecto válido', inyectado: true }).success).to.equal(false);
    expect(crearProyectoDto.safeParse({ nombre: 'Proyecto válido' }).success).to.equal(true);
    expect(editarProyectoDto.safeParse({}).success).to.equal(false);
  });
  it('valida paginación y correo para integrantes', () => {
    expect(listarProyectosDto.safeParse({ pagina: '0' }).success).to.equal(false);
    expect(listarProyectosDto.safeParse({ limite: '51' }).success).to.equal(false);
    expect(listarProyectosDto.safeParse({ pagina: '2', limite: '10' }).success).to.equal(true);
    expect(agregarMiembroDto.safeParse({ correo: 'no-es-correo' }).success).to.equal(false);
    const correo = agregarMiembroDto.safeParse({ correo: 'EJEMPLO@ATLAS.EDU.MX' });
    expect(correo.success).to.equal(true);
    if (correo.success) expect(correo.data.correo).to.equal('ejemplo@atlas.edu.mx');
  });
  it('la ruta de proyecto exige identificador válido', async () => {
    const r = await request(aplicacion).get('/api/proyectos/no-es-id').set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(2, ['OPERATOR']));
    expect(r.status).to.equal(400);
  });
});
