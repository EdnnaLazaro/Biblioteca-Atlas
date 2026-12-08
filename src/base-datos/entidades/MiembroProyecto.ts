import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Proyecto } from './Proyecto.js';
import { Usuario } from './Usuario.js';

@Entity({ name: 'miembros_proyecto' })
export class MiembroProyecto {
  @PrimaryColumn({ type: 'integer' }) id_proyecto!: number;
  @PrimaryColumn({ type: 'integer' }) id_usuario!: number;
  @CreateDateColumn({ type: 'timestamptz', name: 'fecha_ingreso' }) fecha_ingreso!: Date;
  @Column({ type: 'integer', nullable: true }) id_agregado_por!: number | null;
  @ManyToOne(() => Proyecto, proyecto => proyecto.miembros, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_proyecto' }) proyecto!: Relation<Proyecto>;
  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' }) usuario!: Relation<Usuario>;
  @ManyToOne(() => Usuario, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'id_agregado_por' }) agregadoPor!: Relation<Usuario> | null;
}
