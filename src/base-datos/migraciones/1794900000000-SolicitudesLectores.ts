import type { MigrationInterface, QueryRunner } from 'typeorm';

// Incorpora las solicitudes de membresía y conserva la aprobación de lectores existentes.
export class SolicitudesLectores1794900000000 implements MigrationInterface {
  name = 'SolicitudesLectores1794900000000';
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE miembros
      ADD COLUMN estado_solicitud VARCHAR(12) NOT NULL DEFAULT 'APROBADA',
      ADD COLUMN motivo_rechazo VARCHAR(250),
      ADD COLUMN id_revisor INTEGER,
      ADD COLUMN solicitado_en TIMESTAMPTZ,
      ADD COLUMN resuelto_en TIMESTAMPTZ,
      ADD CONSTRAINT ck_miembros_solicitud_estado
        CHECK (estado_solicitud IN ('PENDIENTE','APROBADA','RECHAZADA')),
      ADD CONSTRAINT fk_miembros_revisor FOREIGN KEY (id_revisor)
        REFERENCES usuarios (id_usuario) ON DELETE RESTRICT`);
    await q.query('CREATE INDEX idx_miembros_estado_solicitud ON miembros (estado_solicitud)');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP INDEX IF EXISTS idx_miembros_estado_solicitud');
    await q.query(`ALTER TABLE miembros DROP CONSTRAINT fk_miembros_revisor,
      DROP CONSTRAINT ck_miembros_solicitud_estado,
      DROP COLUMN estado_solicitud, DROP COLUMN motivo_rechazo,
      DROP COLUMN id_revisor, DROP COLUMN solicitado_en, DROP COLUMN resuelto_en`);
  }
}
