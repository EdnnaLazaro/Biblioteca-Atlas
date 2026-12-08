import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Miembro } from './Miembro.js';
import { Ejemplar } from './Ejemplar.js';
import { Usuario } from './Usuario.js';

export type EstadoPrestamo = 'ACTIVE' | 'RETURNED';

@Entity({ name: 'prestamos' })
export class Prestamo {
  @PrimaryGeneratedColumn('identity') id_prestamo!: number;
  @Column({ type: 'integer' }) id_miembro!: number;
  @Column({ type: 'integer' }) id_ejemplar!: number;
  @Column({ type: 'date' }) fecha_prestamo!: string;
  @Column({ type: 'date' }) fecha_limite!: string;
  @Column({ type: 'varchar', length: 12, default: 'ACTIVE' }) estado!: EstadoPrestamo;
  @Column({ type: 'integer' }) id_registrado_por!: number;
  @CreateDateColumn({ type: 'timestamptz' }) creado_en!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) actualizado_en!: Date;
  @ManyToOne(() => Miembro, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_miembro' }) miembro!: Relation<Miembro>;
  @ManyToOne(() => Ejemplar, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_ejemplar' }) ejemplar!: Relation<Ejemplar>;
  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_registrado_por' }) registrado_por!: Relation<Usuario>;
}
