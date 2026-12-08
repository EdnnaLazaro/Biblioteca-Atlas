import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Tarea } from './Tarea.js';
import { Usuario } from './Usuario.js';

@Entity({ name: 'asignaciones_tarea' })
export class AsignacionTarea {
  @PrimaryColumn({ type: 'integer' }) id_tarea!: number;
  @PrimaryColumn({ type: 'integer' }) id_usuario!: number;
  @Column({ type: 'integer', nullable: true }) id_asignado_por!: number | null;
  @CreateDateColumn({ type: 'timestamptz' }) fecha_asignacion!: Date;
  @ManyToOne(() => Tarea, tarea => tarea.asignaciones, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_tarea' }) tarea!: Relation<Tarea>;
  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' }) usuario!: Relation<Usuario>;
  @ManyToOne(() => Usuario, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'id_asignado_por' }) asignadoPor!: Relation<Usuario> | null;
}
