/** Gestiona el registro, la autenticación y la rotación y revocación de sesiones. */
import bcrypt from 'bcrypt';
import { confirmarYPublicar, type PublicadorCorreo } from '../../../compartido/colas/publicacion-correo.js';
import type { DataSource, EntityManager } from 'typeorm';
import { Usuario } from '../../../base-datos/entidades/Usuario.js';
import { Sesion } from '../../../base-datos/entidades/Sesion.js';
import type { Configuracion } from '../../../configuracion/configuracion.js';
import type { RegistroDto, LoginDto } from '../dtos/seguridad.dto.js';
import { validarDominioInstitucional } from '../dtos/seguridad.dto.js';
import { ErrorAplicacion, errorNoAutorizado } from '../../../compartido/errores/ErrorAplicacion.js';
import { auditar } from './auditoria.js';
import { comprobarToken, emitirToken, hashToken, type Identidad, type NombreRol } from './tokens.js';

export type Credenciales = { accessToken: string; refreshToken: string; tokenType: 'Bearer'; expiresIn: 900 };
export type UsuarioPublico = {
  id_usuario: number; nombre: string; correo: string; activo: boolean; roles: NombreRol[];
};

export function perfilPublico(usuario: Usuario): UsuarioPublico {
  return {
    id_usuario: usuario.id_usuario, nombre: usuario.nombre,
    correo: usuario.correo, activo: usuario.activo,
    roles: (usuario.usuarioRoles ?? []).map(r => r.rol.nombre as NombreRol)
  };
}

export class AutenticacionServicio {
  constructor(private readonly db: DataSource, private readonly c: Configuracion, private readonly publicarCorreo?: PublicadorCorreo) {}

  private async crearCredenciales(manager: EntityManager, usuario: Usuario): Promise<Credenciales> {
    const identidad: Identidad = {
      id_usuario: usuario.id_usuario, correo: usuario.correo,
      roles: (usuario.usuarioRoles ?? []).map(r => r.rol.nombre as NombreRol)
    };
    const accessToken = emitirToken('access', identidad, this.c);
    const refreshToken = emitirToken('refresh', identidad, this.c);
    const contenido = comprobarToken(refreshToken, 'refresh', this.c);
    const repo = manager.getRepository(Sesion);
    await repo.save(repo.create({
      id_usuario: usuario.id_usuario, token_hash: hashToken(refreshToken),
      fecha_expiracion: new Date((contenido.exp ?? 0) * 1000), fecha_revocacion: null
    }));
    return { accessToken, refreshToken, tokenType: 'Bearer', expiresIn: 900 };
  }

  async registrar(datos: RegistroDto): Promise<{ usuario: UsuarioPublico; tokens: Credenciales }> {
    if (!validarDominioInstitucional(datos.correo, this.c.dominiosInstitucionales)) {
      throw new ErrorAplicacion(400, 'Correo no permitido', 'Utiliza un correo del dominio institucional autorizado');
    }
    try {
      return await confirmarYPublicar(() => this.db.transaction(async manager => {
        const repo = manager.getRepository(Usuario);
        const existe = await repo.findOne({ where: { correo: datos.correo } });
        if (existe) throw new ErrorAplicacion(409, 'Conflicto', 'El correo ya está registrado');
        const hash = await bcrypt.hash(datos.password, this.c.rondasBcrypt);
        const usuario = await repo.save(repo.create({ nombre: datos.nombre, correo: datos.correo,
          password_hash: hash, activo: true }));
        // El registro libre crea solo una cuenta de acceso.
        // Ningún rol de trabajo se concede automáticamente.
        // El perfil de lector se crea por separado y los roles PMS se asignan por SUPER_ADMIN.
        usuario.usuarioRoles = [];
        await auditar(manager, usuario.id_usuario, 'USUARIO_REGISTRADO', 'usuarios', usuario.id_usuario);
        const tokens = await this.crearCredenciales(manager, usuario);
        return { usuario: perfilPublico(usuario), tokens };
      }), r => [{ tipo: 'bienvenida', idUsuario: r.usuario.id_usuario }], this.publicarCorreo);
    } catch (error: unknown) {
      if (error instanceof ErrorAplicacion) throw error;
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
        throw new ErrorAplicacion(409, 'Conflicto', 'El correo ya está registrado');
      }
      throw error;
    }
  }

  async iniciarSesion(datos: LoginDto): Promise<{ usuario: UsuarioPublico; tokens: Credenciales }> {
    const usuario = await this.db.getRepository(Usuario).createQueryBuilder('usuario')
      .addSelect('usuario.password_hash')
      .leftJoinAndSelect('usuario.usuarioRoles', 'ur')
      .leftJoinAndSelect('ur.rol', 'rol')
      .where('LOWER(usuario.correo) = :correo', { correo: datos.correo })
      .andWhere('usuario.eliminado_en IS NULL')
      .getOne();
    if (!usuario || !usuario.activo || !await bcrypt.compare(datos.password, usuario.password_hash)) {
      throw errorNoAutorizado();
    }
    return this.db.transaction(async manager => {
      const tokens = await this.crearCredenciales(manager, usuario);
      await auditar(manager, usuario.id_usuario, 'INICIO_SESION', 'usuarios', usuario.id_usuario);
      return { usuario: perfilPublico(usuario), tokens };
    });
  }

  async renovar(refreshToken: string): Promise<Credenciales> {
    let idUsuario: number;
    try { idUsuario = Number(comprobarToken(refreshToken, 'refresh', this.c).sub); }
    catch { throw errorNoAutorizado(); }
    return this.db.transaction(async manager => {
      const sesion = await manager.getRepository(Sesion).createQueryBuilder('sesion')
        .setLock('pessimistic_write').where('sesion.token_hash = :hash', { hash: hashToken(refreshToken) })
        .getOne();
      if (!sesion || sesion.id_usuario !== idUsuario || sesion.fecha_revocacion ||
          sesion.fecha_expiracion.getTime() <= Date.now()) throw errorNoAutorizado();
      const usuario = await manager.getRepository(Usuario).findOne({
        where: { id_usuario: idUsuario }, relations: { usuarioRoles: { rol: true } }
      });
      if (!usuario || !usuario.activo) throw errorNoAutorizado();
      sesion.fecha_revocacion = new Date();
      await manager.getRepository(Sesion).save(sesion);
      const tokens = await this.crearCredenciales(manager, usuario);
      await auditar(manager, usuario.id_usuario, 'SESION_RENOVADA', 'sesiones', sesion.id_sesion);
      return tokens;
    });
  }

  async cerrarSesion(refreshToken: string): Promise<void> {
    let idUsuario: number;
    try { idUsuario = Number(comprobarToken(refreshToken, 'refresh', this.c).sub); }
    catch { throw errorNoAutorizado(); }
    await this.db.transaction(async manager => {
      const sesion = await manager.getRepository(Sesion).createQueryBuilder('sesion')
        .setLock('pessimistic_write').where('sesion.token_hash = :hash', { hash: hashToken(refreshToken) })
        .getOne();
      if (!sesion || sesion.id_usuario !== idUsuario || sesion.fecha_revocacion) throw errorNoAutorizado();
      sesion.fecha_revocacion = new Date();
      await manager.getRepository(Sesion).save(sesion);
      await auditar(manager, idUsuario, 'CIERRE_SESION', 'sesiones', sesion.id_sesion);
    });
  }
}
