import { Column, CreateDateColumn, DeleteDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Libro } from './Libro.js';

export const ESTADOS_EJEMPLAR = ['AVAILABLE', 'ON_LOAN', 'MAINTENANCE', 'RETIRED'] as const;
export type EstadoEjemplar = typeof ESTADOS_EJEMPLAR[number];

@Entity({ name: 'ejemplares' })
export class Ejemplar {
  @PrimaryGeneratedColumn('identity') id_ejemplar!: number;
  @Column({ type: 'integer' }) id_libro!: number;
  @Column({ type: 'varchar', length: 80, unique: true }) codigo_inventario!: string;
  @Column({ type: 'varchar', length: 30, default: 'AVAILABLE' }) estado!: EstadoEjemplar;
  @Column({ type: 'varchar', length: 100, nullable: true }) ubicacion!: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) creado_en!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) actualizado_en!: Date;
  @DeleteDateColumn({ type: 'timestamptz', nullable: true }) eliminado_en!: Date | null;
  @ManyToOne(() => Libro, libro => libro.ejemplares, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_libro' }) libro!: Relation<Libro>;
}
