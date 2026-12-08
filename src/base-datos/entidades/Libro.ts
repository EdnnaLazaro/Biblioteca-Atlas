import { Column, CreateDateColumn, DeleteDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Ejemplar } from './Ejemplar.js';

@Entity({ name: 'libros' })
export class Libro {
  @PrimaryGeneratedColumn('identity') id_libro!: number;
  @Column({ type: 'varchar', length: 255 }) titulo!: string;
  @Column({ type: 'varchar', length: 200, nullable: true }) autor!: string | null;
  @Column({ type: 'varchar', length: 30, nullable: true }) isbn!: string | null;
  @Column({ type: 'varchar', length: 100, nullable: true }) categoria!: string | null;
  @Column({ type: 'text', nullable: true }) descripcion!: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) creado_en!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) actualizado_en!: Date;
  @DeleteDateColumn({ type: 'timestamptz', nullable: true }) eliminado_en!: Date | null;
  @OneToMany(() => Ejemplar, ejemplar => ejemplar.libro) ejemplares!: Relation<Ejemplar[]>;
}
