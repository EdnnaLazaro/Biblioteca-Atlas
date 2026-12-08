import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Tarea, type EstadoTarea } from './Tarea.js';
import { Usuario } from './Usuario.js';

@Entity({ name: 'historial_estados_tarea' })
export class HistorialEstadoTarea {
  @PrimaryGeneratedColumn('identity') id_historial!: number;
  @Column({ type: 'integer' }) id_tarea!: number;
  @Column({ type: 'integer' }) id_usuario!: number;
  @Column({ type: 'varchar', length: 20, nullable: true }) estado_anterior!: EstadoTarea | null;
  @Column({ type: 'varchar', length: 20 }) estado_nuevo!: EstadoTarea;
  @CreateDateColumn({ type: 'timestamptz' }) fecha_cambio!: Date;
  @ManyToOne(() => Tarea, tarea => tarea.historial, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_tarea' }) tarea!: Relation<Tarea>;
  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' }) usuario!: Relation<Usuario>;
}
