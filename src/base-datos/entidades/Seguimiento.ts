import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Tarea } from './Tarea.js';
import { Usuario } from './Usuario.js';

/** Seguimiento colaborativo; distinto del historial automático de estados. */
@Entity({ name: 'seguimientos' })
export class Seguimiento {
  @PrimaryGeneratedColumn('identity') id_seguimiento!: number;
  @Column({ type: 'integer' }) id_tarea!: number;
  @Column({ type: 'integer' }) id_autor!: number;
  @Column({ type: 'text' }) comentario!: string;
  @CreateDateColumn({ type: 'timestamptz' }) fecha_registro!: Date;
  @ManyToOne(() => Tarea, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_tarea' }) tarea!: Relation<Tarea>;
  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_autor' }) autor!: Relation<Usuario>;
}
