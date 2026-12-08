import { Column, CreateDateColumn, DeleteDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Usuario } from './Usuario.js';
import { MiembroProyecto } from './MiembroProyecto.js';

export type EstadoProyecto = 'PLANNING' | 'ACTIVE' | 'COMPLETED';

@Entity({ name: 'proyectos' })
export class Proyecto {
  @PrimaryGeneratedColumn('identity') id_proyecto!: number;
  @Column({ type: 'integer' }) id_responsable!: number;
  @Column({ type: 'varchar', length: 180 }) nombre!: string;
  @Column({ type: 'text', nullable: true }) descripcion!: string | null;
  @Column({ type: 'date', nullable: true }) fecha_inicio!: string | null;
  @Column({ type: 'date', nullable: true }) fecha_fin!: string | null;
  @Column({ type: 'varchar', length: 30, default: 'PLANNING' }) estado!: EstadoProyecto;
  @CreateDateColumn({ type: 'timestamptz' }) creado_en!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) actualizado_en!: Date;
  @DeleteDateColumn({ type: 'timestamptz', nullable: true }) eliminado_en!: Date | null;
  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_responsable' }) responsable!: Relation<Usuario>;
  @OneToMany(() => MiembroProyecto, miembro => miembro.proyecto) miembros!: Relation<MiembroProyecto[]>;
}
