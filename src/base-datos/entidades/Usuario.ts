import { Column, CreateDateColumn, DeleteDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { UsuarioRol } from './UsuarioRol.js';
import { Sesion } from './Sesion.js';

@Entity({ name: 'usuarios' })
export class Usuario {
  @PrimaryGeneratedColumn('identity') id_usuario!: number;
  @Column({ type: 'varchar', length: 150 }) nombre!: string;
  @Column({ type: 'varchar', length: 255, unique: true }) correo!: string;
  @Column({ type: 'varchar', length: 255, select: false }) password_hash!: string;
  @Column({ type: 'boolean', default: true }) activo!: boolean;
  @CreateDateColumn({ type: 'timestamptz' }) creado_en!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) actualizado_en!: Date;
  @DeleteDateColumn({ type: 'timestamptz', nullable: true }) eliminado_en!: Date | null;
  @OneToMany(() => UsuarioRol, ur => ur.usuario) usuarioRoles!: UsuarioRol[];
  @OneToMany(() => Sesion, sesion => sesion.usuario) sesiones!: Sesion[];
}
