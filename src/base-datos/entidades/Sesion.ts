import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Usuario } from './Usuario.js';

@Entity({ name: 'sesiones' })
export class Sesion {
  @PrimaryGeneratedColumn('identity') id_sesion!: number;
  @Column({ type: 'integer' }) id_usuario!: number;
  @Column({ type: 'varchar', length: 255, unique: true }) token_hash!: string;
  @CreateDateColumn({ type: 'timestamptz' }) fecha_creacion!: Date;
  @Column({ type: 'timestamptz' }) fecha_expiracion!: Date;
  @Column({ type: 'timestamptz', nullable: true }) fecha_revocacion!: Date | null;
  @ManyToOne(() => Usuario, user => user.sesiones, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' }) usuario!: Relation<Usuario>;
}
