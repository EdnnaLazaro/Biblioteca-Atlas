import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { Usuario } from './Usuario.js';
import { Rol } from './Rol.js';

@Entity({ name: 'usuario_rol' })
export class UsuarioRol {
  @PrimaryColumn({ type: 'integer' }) id_usuario!: number;
  @PrimaryColumn({ type: 'integer' }) id_rol!: number;
  @CreateDateColumn({ type: 'timestamptz' }) fecha_asignacion!: Date;
  @Column({ type: 'integer', nullable: true }) id_asignado_por!: number | null;
  @ManyToOne(() => Usuario, user => user.usuarioRoles, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_usuario' }) usuario!: Relation<Usuario>;
  @ManyToOne(() => Rol, rol => rol.usuarios, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_rol' }) rol!: Relation<Rol>;
}
