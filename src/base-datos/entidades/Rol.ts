import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { UsuarioRol } from './UsuarioRol.js';

@Entity({ name: 'roles' })
export class Rol {
  @PrimaryGeneratedColumn('identity') id_rol!: number;
  @Column({ type: 'varchar', length: 80, unique: true }) nombre!: string;
  @Column({ type: 'varchar', length: 255, nullable: true }) descripcion!: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) creado_en!: Date;
  @OneToMany(() => UsuarioRol, ur => ur.rol) usuarios!: UsuarioRol[];
}
