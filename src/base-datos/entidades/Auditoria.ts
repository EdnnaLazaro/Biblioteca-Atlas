import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Usuario } from './Usuario.js';

@Entity({ name: 'auditoria' })
export class Auditoria {
  @PrimaryGeneratedColumn('identity') id_auditoria!: number;
  @Column({ type: 'integer', nullable: true }) id_usuario!: number | null;
  @Column({ type: 'varchar', length: 100 }) accion!: string;
  @Column({ type: 'varchar', length: 100 }) entidad!: string;
  @Column({ type: 'integer', nullable: true }) id_entidad!: number | null;
  @Column({ type: 'jsonb', nullable: true }) detalle!: Record<string, unknown> | null;
  @CreateDateColumn({ type: 'timestamptz' }) fecha_registro!: Date;
  @ManyToOne(() => Usuario, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' }) usuario!: Relation<Usuario> | null;
}
