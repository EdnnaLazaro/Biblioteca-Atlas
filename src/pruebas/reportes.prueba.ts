import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearAplicacion } from '../aplicacion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { emitirToken, type NombreRol } from '../modulos/seguridad/servicios/tokens.js';
import { campoCsv, resolverPeriodo, serializarCsv } from '../modulos/reportes/servicios/ReportesServicio.js';
import { filtrosReportesDto } from '../modulos/reportes/dtos/reportes.dto.js';

const configuracion: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: 'postgresql://test:test@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
  secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
const usuarios = [
  { id_usuario: 1, correo: 'general@atlas.edu.mx', activo: true, usuarioRoles: [] },
  { id_usuario: 2, correo: 'op@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'OPERATOR' } }] },
  { id_usuario: 3, correo: 'manager@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'MANAGER' } }] },
  { id_usuario: 4, correo: 'auditor@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'AUDITOR' } }] },
  { id_usuario: 5, correo: 'admin@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'ADMIN' } }] },
  { id_usuario: 6, correo: 'super@atlas.edu.mx', activo: true, usuarioRoles: [{ rol: { nombre: 'SUPER_ADMIN' } }] }
];
const queries: Array<{ sql: string; params: unknown[] }> = [];
const baseDatos = {
  getRepository: (entidad: unknown) => entidad === Usuario
    ? { findOne: async ({ where }: { where: { id_usuario: number } }) => usuarios.find(u => u.id_usuario === where.id_usuario) ?? null }
    : { findOne: async () => null },
  query: async (sql: string, params: unknown[] = []) => {
    queries.push({ sql, params });
    if (sql.includes('AS titulos')) return [{ titulos: 8, ejemplares: 11, ejemplares_disponibles: 9, lectores_aprobados: 3, prestamos_activos: 2, prestamos_vencidos: 1 }];
    if (sql.includes('AS prestamos_periodo')) return [{ prestamos_periodo: 5, devoluciones_periodo: 2 }];
    if (sql.includes('WITH dias')) return [{ fecha: '2026-11-15', prestamos: 2, devoluciones: 1 }, { fecha: '2026-11-16', prestamos: 3, devoluciones: 1 }];
    if (sql.includes('AS proyectos_planeacion')) return [{ proyectos_planeacion: 1, proyectos_activos: 2, proyectos_completados: 0, tareas_por_hacer: 3, tareas_en_progreso: 2, tareas_en_revision: 1, tareas_completadas: 6, tareas_creadas_periodo: 5 }];
    if (sql.includes('FROM asignaciones_tarea a')) return [{ id_usuario: 2, nombre: '=OPERADOR', por_hacer: 1, en_progreso: 2, en_revision: 0, completadas: 3, total_asignadas: 6 }];
    throw new Error('Consulta inesperada');
  }
} as unknown as DataSource;
const aplicacion = crearAplicacion(baseDatos, configuracion);
const bearer = (id: number, roles: NombreRol[]) => `Bearer ${emitirToken('access',
  { id_usuario: id, correo: usuarios[id - 1].correo, roles }, configuracion)}`;
const periodo = '?fecha_desde=2026-11-15&fecha_hasta=2026-11-16';

describe('reportes y exportación segura', () => {
  it('exige autenticación en resumen y CSV', async () => {
    for (const ruta of ['/api/reportes/resumen', '/api/reportes/biblioteca.csv', '/api/reportes/pms.csv']) {
      expect((await request(aplicacion).get(ruta).set('X-Atlas-Contrato', 'legacy')).status, ruta).to.equal(401);
    }
  });
  it('impide consulta global a cuenta general, OPERATOR y MANAGER', async () => {
    for (const [id, roles] of [[1, []], [2, ['OPERATOR']], [3, ['MANAGER']]] as const) {
      const r = await request(aplicacion).get(`/api/reportes/resumen${periodo}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(id, [...roles]));
      expect(r.status).to.equal(403);
    }
  });
  it('permite lectura a ADMIN, SUPER_ADMIN y AUDITOR sin crear datos', async () => {
    for (const [id, rol] of [[4, 'AUDITOR'], [5, 'ADMIN'], [6, 'SUPER_ADMIN']] as const) {
      const r = await request(aplicacion).get(`/api/reportes/resumen${periodo}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(id, [rol]));
      expect(r.status).to.equal(200);
      expect(r.body.periodo).to.deep.equal({ fecha_desde: '2026-11-15', fecha_hasta: '2026-11-16' });
      expect(r.body.biblioteca.prestamos_periodo).to.equal(5);
      expect(r.body.pms.tareas_completadas).to.equal(6);
      expect(r.body.actividad_biblioteca).to.have.lengthOf(2);
      expect(r.body.asignaciones_por_persona[0].total_asignadas).to.equal(6);
      expect(r.headers['cache-control']).to.equal('no-store');
    }
    expect(queries.every(q => /\bselect\b|\bwith\b/i.test(q.sql.trim()))).to.equal(true);
  });
  it('separa indicadores actuales de movimientos y parametriza fechas', async () => {
    queries.length = 0;
    await request(aplicacion).get(`/api/reportes/resumen${periodo}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(5, ['ADMIN']));
    expect(queries).to.have.lengthOf(5);
    expect(queries[0].params).to.deep.equal([]);
    expect(queries[1].params).to.deep.equal(['2026-11-15', '2026-11-16']);
    expect(queries[2].sql).to.include('generate_series($1::date, $2::date');
    expect(queries[4].params).to.deep.equal([501]);
  });
  it('exporta CSV para personal autorizado, con UTF-8 y formato seguro', async () => {
    const headers = { Authorization: bearer(4, ['AUDITOR']) };
    const biblioteca = await request(aplicacion).get(`/api/reportes/biblioteca.csv${periodo}`).set('X-Atlas-Contrato', 'legacy').set(headers);
    expect(biblioteca.status).to.equal(200);
    expect(biblioteca.headers['content-type']).to.include('text/csv');
    expect(biblioteca.headers['content-disposition']).to.include('reporte_biblioteca.csv');
    expect(biblioteca.text).to.include('"2026-11-15","2","1"');
    const pms = await request(aplicacion).get(`/api/reportes/pms.csv${periodo}`).set('X-Atlas-Contrato', 'legacy').set(headers);
    expect(pms.status).to.equal(200);
    expect(pms.text).to.include("'=OPERADOR");
    expect((await request(aplicacion).get('/api/reportes/pms.csv').set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(2, ['OPERATOR']))).status).to.equal(403);
  });
  it('rechaza rangos inválidos, demasiado extensos y campos extra', async () => {
    for (const qs of [
      '?fecha_desde=2026-12-01&fecha_hasta=2026-11-01',
      '?fecha_desde=2025-01-01&fecha_hasta=2026-11-01',
      '?fecha_desde=invalida', '?otra=1'
    ]) {
      const r = await request(aplicacion).get(`/api/reportes/resumen${qs}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(5, ['ADMIN']));
      expect(r.status, qs).to.equal(400);
    }
  });
  it('todas las operaciones expuestas son de solo lectura', async () => {
    for (const metodo of ['post', 'patch', 'delete'] as const) {
      const r = await request(aplicacion)[metodo]('/api/reportes/resumen').set('X-Atlas-Contrato', 'legacy').set('Authorization', bearer(5, ['ADMIN']));
      expect(r.status).to.equal(404);
    }
  });
  it('escapa caracteres y bloquea fórmulas en exportación', () => {
    expect(campoCsv('=1+1')).to.equal('"\'=1+1"');
    expect(campoCsv('  @suma')).to.equal('"\'  @suma"');
    expect(campoCsv('Ana "Doña", Pérez')).to.equal('"Ana ""Doña"", Pérez"');
    expect(serializarCsv(['Nombre'], [['+COMANDO']])).to.include('"\'+COMANDO"');
    expect(resolverPeriodo(filtrosReportesDto.parse({ fecha_desde: '2026-11-15', fecha_hasta: '2026-11-16' }))).to.deep.equal({ fecha_desde: '2026-11-15', fecha_hasta: '2026-11-16' });
  });
  it('la interfaz expone reportes y el contrato está documentado', async () => {
    const r = await request(aplicacion).get('/').set('X-Atlas-Contrato', 'legacy');
    expect(r.status).to.equal(200);
    for (const id of ['menuReportes','vista-reportes','formFiltroReportes','resumenBibliotecaReportes','resumenPmsReportes','tablaAsignacionesReportes']) {
      expect(r.text).to.include(`id="${id}"`);
    }
    const spec = await request(aplicacion).get('/openapi.json').set('X-Atlas-Contrato', 'legacy');
    expect(spec.body.paths).to.have.property('/api/reportes/resumen');
    expect(spec.body.paths).to.have.property('/api/reportes/biblioteca.csv');
    expect(spec.body.paths).to.have.property('/api/reportes/pms.csv');
  });
});
