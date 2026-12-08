import { Column, CreateDateColumn, Entity, JoinColumn, OneToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Usuario } from './Usuario.js';

@Entity({ name: 'miembros' })
export class Miembro {
  @PrimaryGeneratedColumn('identity') id_miembro!: number;
  @Column({ type: 'integer', unique: true }) id_usuario!: number;
  @Column({ type: 'varchar', length: 60, nullable: true, unique: true }) matricula!: string | null;
  @Column({ type: 'varchar', length: 30, nullable: true }) telefono!: string | null;
  @Column({ type: 'boolean', default: true }) activo!: boolean;
  @Column({ type: 'varchar', length: 12, default: 'APROBADA' }) estado_solicitud!: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
  @Column({ type: 'varchar', length: 250, nullable: true }) motivo_rechazo!: string | null;
  @Column({ type: 'integer', nullable: true }) id_revisor!: number | null;
  @Column({ type: 'timestamptz', nullable: true }) solicitado_en!: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) resuelto_en!: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) creado_en!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) actualizado_en!: Date;
  @OneToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' }) usuario!: Relation<Usuario>;
}
