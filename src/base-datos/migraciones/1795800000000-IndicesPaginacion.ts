import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Índices alineados con los ORDER BY y la baja lógica; no modifica filas. */
export class IndicesPaginacion1795800000000 implements MigrationInterface {
  name = 'IndicesPaginacion1795800000000';
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE INDEX idx_proyectos_visibles_fecha_id ON proyectos(creado_en DESC, id_proyecto DESC) WHERE eliminado_en IS NULL');
    await q.query('CREATE INDEX idx_tareas_visibles_fecha_id ON tareas(creado_en DESC, id_tarea DESC) WHERE eliminado_en IS NULL');
    await q.query('CREATE INDEX idx_tareas_proyecto_fecha_id ON tareas(id_proyecto, creado_en DESC, id_tarea DESC) WHERE eliminado_en IS NULL');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP INDEX idx_tareas_proyecto_fecha_id');
    await q.query('DROP INDEX idx_tareas_visibles_fecha_id');
    await q.query('DROP INDEX idx_proyectos_visibles_fecha_id');
  }
}
