import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Prestamo } from './Prestamo.js';
import { Usuario } from './Usuario.js';

@Entity({ name: 'devoluciones' })
export class Devolucion {
  @PrimaryGeneratedColumn('identity') id_devolucion!: number;
  @Column({ type: 'integer', unique: true }) id_prestamo!: number;
  @Column({ type: 'integer' }) id_usuario!: number;
  @Column({ type: 'timestamptz' }) fecha_devolucion!: Date;
  @Column({ type: 'varchar', length: 500, nullable: true }) observaciones!: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) creado_en!: Date;
  @OneToOne(() => Prestamo, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_prestamo' }) prestamo!: Relation<Prestamo>;
  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' }) usuario!: Relation<Usuario>;
}
