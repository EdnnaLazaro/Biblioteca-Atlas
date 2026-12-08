import type { MigrationInterface, QueryRunner } from 'typeorm';

// Agrega índices de consulta sin modificar los registros de auditoría.
export class IndicesConsultaAuditoria1795400000000 implements MigrationInterface {
  name = 'IndicesConsultaAuditoria1795400000000';
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE INDEX IF NOT EXISTS idx_auditoria_fecha_id ON auditoria (fecha_registro DESC, id_auditoria DESC)');
    await q.query('CREATE INDEX IF NOT EXISTS idx_auditoria_entidad_fecha ON auditoria (entidad, fecha_registro DESC)');
    await q.query('CREATE INDEX IF NOT EXISTS idx_auditoria_accion_fecha ON auditoria (accion, fecha_registro DESC)');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP INDEX IF EXISTS idx_auditoria_accion_fecha');
    await q.query('DROP INDEX IF EXISTS idx_auditoria_entidad_fecha');
    await q.query('DROP INDEX IF EXISTS idx_auditoria_fecha_id');
  }
}
