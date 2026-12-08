import type { MigrationInterface, QueryRunner } from 'typeorm';
export class CrearConfiguraciones1795700000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE configuraciones (
      id_configuracion SERIAL PRIMARY KEY, id_usuario integer REFERENCES usuarios(id_usuario),
      clave varchar(80) UNIQUE NOT NULL, valor text NOT NULL, descripcion text NOT NULL,
      fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
      CHECK (clave IN ('mensaje_bienvenida','intervalo_notificaciones'))
    )`);
    await q.query(`INSERT INTO configuraciones(clave,valor,descripcion) VALUES
      ('mensaje_bienvenida','Consulta el catálogo y gestiona tus actividades.','Mensaje general del panel'),
      ('intervalo_notificaciones','60','Intervalo de actualización en segundos')`);
  }
  async down(q: QueryRunner): Promise<void> { await q.query('DROP TABLE configuraciones'); }
}
