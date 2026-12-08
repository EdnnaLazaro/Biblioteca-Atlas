/** Administra cuentas, roles, estados y consultas de usuarios. */
import bcrypt from 'bcrypt';
import { confirmarYPublicar, type PublicadorCorreo } from '../../../compartido/colas/publicacion-correo.js';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../../../configuracion/configuracion.js';
import type { RegistroDto } from '../dtos/seguridad.dto.js';
import { validarDominioInstitucional } from '../dtos/seguridad.dto.js';
import { Usuario } from '../../../base-datos/entidades/Usuario.js';
import { Rol } from '../../../base-datos/entidades/Rol.js';
import { Sesion } from '../../../base-datos/entidades/Sesion.js';
import { UsuarioRol } from '../../../base-datos/entidades/UsuarioRol.js';
import { ErrorAplicacion, errorProhibido } from '../../../compartido/errores/ErrorAplicacion.js';
import { auditar } from './auditoria.js';
import { perfilPublico, type UsuarioPublico } from './AutenticacionServicio.js';
import type { Identidad, NombreRol } from './tokens.js';

function esAdministrador(u: Identidad): boolean {
  return u.roles.includes('SUPER_ADMIN') || u.roles.includes('ADMIN');
}

export class UsuariosServicio {
  constructor(private readonly db: DataSource, private readonly config?: Configuracion, private readonly publicarCorreo?: PublicadorCorreo) {}

  async registrarOperador(datos: RegistroDto, actor: Identidad): Promise<UsuarioPublico> {
    if (!esAdministrador(actor)) throw errorProhibido();
    if (!this.config) throw new Error('Falta configuración para registrar operadores');
    if (!validarDominioInstitucional(datos.correo, this.config.dominiosInstitucionales)) {
      throw new ErrorAplicacion(400, 'Correo no permitido', 'Utiliza un dominio autorizado');
    }
    try {
      return await confirmarYPublicar(() => this.db.transaction(async manager => {
        const repo = manager.getRepository(Usuario);
        if (await repo.findOneBy({ correo: datos.correo })) {
          throw new ErrorAplicacion(409, 'Correo duplicado', 'La cuenta ya existe: utiliza la asignación de roles');
        }
        const rol = await manager.getRepository(Rol).findOneByOrFail({ nombre: 'OPERATOR' });
        const password_hash = await bcrypt.hash(datos.password, this.config!.rondasBcrypt);
        const usuario = await repo.save(repo.create({ nombre: datos.nombre,
          correo: datos.correo, password_hash, activo: true }));
        const ur = manager.getRepository(UsuarioRol);
        await ur.save(ur.create({ id_usuario: usuario.id_usuario,
          id_rol: rol.id_rol, id_asignado_por: actor.id_usuario }));
        await auditar(manager, actor.id_usuario, 'OPERADOR_REGISTRADO', 'usuarios', usuario.id_usuario);
        return { ...perfilPublico(usuario), roles: ['OPERATOR'] as NombreRol[] };
      }), r => [{ tipo: 'bienvenida', idUsuario: r.id_usuario }], this.publicarCorreo);
    } catch (error: unknown) {
      if ((error as { code?: string } | null)?.code === '23505') {
        throw new ErrorAplicacion(409, 'Correo duplicado', 'La cuenta ya existe');
      }
      throw error;
    }
  }

  async obtener(id: number, solicitante: Identidad): Promise<UsuarioPublico> {
    if (id !== solicitante.id_usuario && !esAdministrador(solicitante)) throw errorProhibido();
    const u = await this.db.getRepository(Usuario).findOne({
      where: { id_usuario: id }, relations: { usuarioRoles: { rol: true } }
    });
    if (!u) throw new ErrorAplicacion(404, 'No encontrado', 'El usuario no existe');
    return perfilPublico(u);
  }

  async listar(): Promise<UsuarioPublico[]> {
    const usuarios = await this.db.getRepository(Usuario).find({ relations: { usuarioRoles: { rol: true } },
      order: { id_usuario: 'ASC' }, take: 100 });
    return usuarios.map(perfilPublico);
  }

  async cambiarEstado(id: number, activo: boolean, solicitante: Identidad): Promise<UsuarioPublico> {
    if (!esAdministrador(solicitante)) throw errorProhibido();
    if (id === solicitante.id_usuario && !activo) {
      throw new ErrorAplicacion(409, 'Operación no permitida', 'No puedes desactivar tu propia cuenta');
    }
    return this.db.transaction(async manager => {
      const bloqueado = await manager.getRepository(Usuario).createQueryBuilder('usuario')
        .setLock('pessimistic_write').where('usuario.id_usuario = :id', { id }).getOne();
      if (!bloqueado) throw new ErrorAplicacion(404, 'No encontrado', 'El usuario no existe');
      const usuario = await manager.getRepository(Usuario).findOneOrFail({
        where: { id_usuario: id }, relations: { usuarioRoles: { rol: true } }
      });
      if (!activo && usuario.usuarioRoles.some(r => r.rol.nombre === 'SUPER_ADMIN')) {
        throw new ErrorAplicacion(409, 'Operación no permitida', 'No se puede desactivar una cuenta SUPER_ADMIN desde esta ruta');
      }
      usuario.activo = activo;
      await manager.getRepository(Usuario).save(usuario);
      if (!activo) {
        await manager.getRepository(Sesion).createQueryBuilder().update(Sesion)
          .set({ fecha_revocacion: new Date() })
          .where('id_usuario = :id AND fecha_revocacion IS NULL', { id }).execute();
      }
      await auditar(manager, solicitante.id_usuario, activo ? 'USUARIO_ACTIVADO' : 'USUARIO_DESACTIVADO',
        'usuarios', id);
      return perfilPublico(usuario);
    });
  }

  async asignarRoles(id: number, roles: NombreRol[], solicitante: Identidad): Promise<UsuarioPublico> {
    if (!solicitante.roles.includes('SUPER_ADMIN')) throw errorProhibido();
    if (id === solicitante.id_usuario) {
      throw new ErrorAplicacion(409, 'Operación no permitida', 'No puedes modificar tus propios roles');
    }
    return this.db.transaction(async manager => {
      const repo = manager.getRepository(Usuario);
      const bloqueado = await repo.createQueryBuilder('usuario')
        .setLock('pessimistic_write').where('usuario.id_usuario = :id', { id }).getOne();
      if (!bloqueado) throw new ErrorAplicacion(404, 'No encontrado', 'El usuario no existe');
      const usuario = await repo.findOneOrFail({
        where: { id_usuario: id }, relations: { usuarioRoles: { rol: true } }
      });
      const encontrados = roles.length
        ? await manager.getRepository(Rol).createQueryBuilder('rol')
          .where('rol.nombre IN (:...nombres)', { nombres: roles }).getMany()
        : [];
      if (encontrados.length !== roles.length) {
        throw new ErrorAplicacion(400, 'Roles inválidos', 'Uno o más roles no existen');
      }
      const antes = usuario.usuarioRoles.map(x => x.rol.nombre);
      await manager.getRepository(UsuarioRol).delete({ id_usuario: id });
      usuario.usuarioRoles = encontrados.length
        ? await manager.getRepository(UsuarioRol).save(encontrados.map(r =>
          manager.getRepository(UsuarioRol).create({
            id_usuario: id, id_rol: r.id_rol, id_asignado_por: solicitante.id_usuario, rol: r
          })
        ))
        : [];
      await auditar(manager, solicitante.id_usuario, 'ROLES_ACTUALIZADOS', 'usuario_rol', id,
        { roles_anteriores: antes, roles_nuevos: roles });
      return perfilPublico(usuario);
    });
  }
}
