import { describe, it } from 'mocha';
import { expect } from 'chai';
import { crearFuenteDatos } from '../base-datos/fuente-datos.js';
import type { Configuracion } from '../configuracion/configuracion.js';

const url = process.env.TEST_DATABASE_URL;
const configuracion: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: url ?? 'postgresql://test:test@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv', secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
const tablas = ['usuarios', 'roles', 'usuario_rol', 'sesiones', 'auditoria', 'libros', 'ejemplares', 'miembros',
  'prestamos', 'devoluciones', 'proyectos', 'miembros_proyecto', 'tareas', 'asignaciones_tarea',
  'historial_estados_tarea', 'seguimientos', 'notificaciones', 'archivos_adjuntos', 'configuraciones', 'reportes_generados'];

describe('Configuración de migraciones', () => {
  it('registra migraciones y entidades sin sincronización automática', () => {
    const baseDatos = crearFuenteDatos(configuracion);
    expect(baseDatos.options.synchronize).to.equal(false);
    expect(baseDatos.options.migrationsRun).to.equal(false);
    expect(baseDatos.options.migrations).to.have.length(14);
    expect(baseDatos.options.entities).to.have.length(17);
  });
});
(url ? describe : describe.skip)('Integridad del esquema PostgreSQL', () => {
  it('aplica las migraciones, verifica tablas y confirma idempotencia', async function () {
    this.timeout(30000);
    if (!url || !new URL(url).pathname.endsWith('_test')) throw new Error('Base de pruebas aislada requerida.');
    const baseDatos = crearFuenteDatos(configuracion);
    try {
      await baseDatos.initialize();
      await baseDatos.runMigrations({ transaction: 'all' });
      expect(await baseDatos.showMigrations()).to.equal(false);
      expect(await baseDatos.runMigrations({ transaction: 'all' })).to.have.length(0);
      const filas: { table_name: string }[] = await baseDatos.query("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'");
      expect(filas.map(f => f.table_name)).to.include.members(tablas);
      const roles: { nombre: string }[] = await baseDatos.query('SELECT nombre FROM roles');
      expect(roles.map(r => r.nombre)).to.have.members(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR']);
    } finally { if (baseDatos.isInitialized) await baseDatos.destroy(); }
  });
});
