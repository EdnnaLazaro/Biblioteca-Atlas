import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Usuario } from './Usuario.js';
import { Tarea } from './Tarea.js';

export type TipoNotificacion = 'TAREA_ASIGNADA' | 'ESTADO_TAREA' | 'COMENTARIO_TAREA';

/** Avisos internos personales; no son registros de auditoría ni correos electrónicos. */
@Entity({ name: 'notificaciones' })
export class Notificacion {
  @PrimaryGeneratedColumn('identity') id_notificacion!: number;
  @Column({ type: 'integer' }) id_usuario!: number;
  @Column({ type: 'varchar', length: 32 }) tipo!: TipoNotificacion;
  @Column({ type: 'varchar', length: 140 }) titulo!: string;
  @Column({ type: 'varchar', length: 500 }) mensaje!: string;
  @Column({ type: 'integer', nullable: true }) id_tarea!: number | null;
  @CreateDateColumn({ type: 'timestamptz' }) creado_en!: Date;
  @Column({ type: 'timestamptz', nullable: true }) leida_en!: Date | null;
  @ManyToOne(() => Usuario, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_usuario' }) usuario!: Relation<Usuario>;
  @ManyToOne(() => Tarea, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'id_tarea' }) tarea!: Relation<Tarea> | null;
}
