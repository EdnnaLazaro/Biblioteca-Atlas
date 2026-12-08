import { Column, CreateDateColumn, DeleteDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Proyecto } from './Proyecto.js';
import { Usuario } from './Usuario.js';
import { AsignacionTarea } from './AsignacionTarea.js';
import { HistorialEstadoTarea } from './HistorialEstadoTarea.js';

export type EstadoTarea = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
export type PrioridadTarea = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

@Entity({ name: 'tareas' })
export class Tarea {
  @PrimaryGeneratedColumn('identity') id_tarea!: number;
  @Column({ type: 'integer' }) id_proyecto!: number;
  @Column({ type: 'varchar', length: 180 }) titulo!: string;
  @Column({ type: 'text', nullable: true }) descripcion!: string | null;
  @Column({ type: 'varchar', length: 20, default: 'TODO' }) estado!: EstadoTarea;
  @Column({ type: 'varchar', length: 15, default: 'MEDIUM' }) prioridad!: PrioridadTarea;
  @Column({ type: 'date', nullable: true }) fecha_limite!: string | null;
  @Column({ type: 'integer' }) id_creado_por!: number;
  @Column({ type: 'integer', nullable: true }) id_actualizado_por!: number | null;
  @CreateDateColumn({ type: 'timestamptz' }) creado_en!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) actualizado_en!: Date;
  @DeleteDateColumn({ type: 'timestamptz', nullable: true }) eliminado_en!: Date | null;
  @ManyToOne(() => Proyecto, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_proyecto' }) proyecto!: Relation<Proyecto>;
  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_creado_por' }) creadoPor!: Relation<Usuario>;
  @ManyToOne(() => Usuario, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'id_actualizado_por' }) actualizadoPor!: Relation<Usuario> | null;
  @OneToMany(() => AsignacionTarea, a => a.tarea) asignaciones!: Relation<AsignacionTarea[]>;
  @OneToMany(() => HistorialEstadoTarea, h => h.tarea) historial!: Relation<HistorialEstadoTarea[]>;
}
