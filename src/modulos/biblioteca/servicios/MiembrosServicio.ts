/** Gestiona solicitudes, aprobación, perfiles y habilitación de lectores. */
import type { DataSource } from 'typeorm';
import { Usuario } from '../../../base-datos/entidades/Usuario.js';
import { Miembro } from '../../../base-datos/entidades/Miembro.js';
import type { BuscarMiembros, CrearMiembro, EditarMiembro, ResolverSolicitud, SolicitarLectura } from '../dtos/miembros.dto.js';
import { ErrorAplicacion, errorProhibido } from '../../../compartido/errores/ErrorAplicacion.js';
import type { Identidad } from '../../seguridad/servicios/tokens.js';
import { auditar } from '../../seguridad/servicios/auditoria.js';

function administrador(actor: Identidad): boolean {
  return actor.roles.some(rol => rol === 'ADMIN' || rol === 'SUPER_ADMIN');
}

function normalizar(v: string | null | undefined): string | null {
  return v?.trim() || null;
}

function publico(miembro: Miembro) {
  return {
    id_miembro: miembro.id_miembro, id_usuario: miembro.id_usuario,
    matricula: miembro.matricula, telefono: miembro.telefono, activo: miembro.activo,
    estado_solicitud: miembro.estado_solicitud,
    creado_en: miembro.creado_en, actualizado_en: miembro.actualizado_en,
    usuario: {
      id_usuario: miembro.usuario.id_usuario, nombre: miembro.usuario.nombre,
      correo: miembro.usuario.correo, activo: miembro.usuario.activo
    }
  };
}

function manejarUnicidad(error: unknown): never {
  const e = error as { code?: string; driverError?: { code?: string; constraint?: string }; constraint?: string } | null;
  if (e?.code === '23505' || e?.driverError?.code === '23505') {
    throw new ErrorAplicacion(409, 'Miembro duplicado', 'El usuario o la matrícula ya están registrados');
  }
  throw error;
}

export class MiembrosServicio {
  constructor(private readonly db: DataSource) {}

  async listar(filtros: BuscarMiembros) {
    const qb = this.db.getRepository(Miembro).createQueryBuilder('miembro')
      .innerJoinAndSelect('miembro.usuario', 'usuario')
      .andWhere('miembro.estado_solicitud = :aprobada', { aprobada: 'APROBADA' });
    if (filtros.buscar) {
      const buscar = `%${filtros.buscar.replace(/[\\%_]/g, '\\$&')}%`;
      qb.andWhere(`(usuario.nombre ILIKE :buscar ESCAPE '\\' OR usuario.correo ILIKE :buscar ESCAPE '\\' OR miembro.matricula ILIKE :buscar ESCAPE '\\')`, { buscar });
    }
    const [datos, total] = await qb.orderBy('miembro.id_miembro', 'DESC')
      .skip((filtros.pagina - 1) * filtros.limite).take(filtros.limite).getManyAndCount();
    return { datos: datos.map(publico), meta: { pagina: filtros.pagina, limite: filtros.limite, total,
      paginas: Math.ceil(total / filtros.limite) } };
  }

  async obtener(id: number, actor: Identidad) {
    const miembro = await this.db.getRepository(Miembro).findOne({
      where: { id_miembro: id }, relations: { usuario: true }
    });
    if (!miembro) throw new ErrorAplicacion(404, 'Miembro no encontrado', 'No existe ese miembro');
    if (!administrador(actor) && (miembro.id_usuario !== actor.id_usuario || miembro.estado_solicitud !== 'APROBADA')) throw errorProhibido();
    return publico(miembro);
  }

  async miPerfil(actor: Identidad) {
    const miembro = await this.db.getRepository(Miembro).findOne({
      where: { id_usuario: actor.id_usuario }, relations: { usuario: true }
    });
    if (!miembro || miembro.estado_solicitud !== 'APROBADA') throw new ErrorAplicacion(404, 'Sin perfil de miembro', 'Tu cuenta aún no tiene un lector aprobado');
    return publico(miembro);
  }

  async usuariosDisponibles(buscar?: string) {
    const qb = this.db.getRepository(Usuario).createQueryBuilder('usuario')
      .leftJoin(Miembro, 'miembro', 'miembro.id_usuario = usuario.id_usuario')
      .where('usuario.activo = TRUE AND usuario.eliminado_en IS NULL AND miembro.id_usuario IS NULL');
    if (buscar) {
      const palabra = `%${buscar.replace(/[\\%_]/g, '\\$&')}%`;
      qb.andWhere(`(usuario.nombre ILIKE :palabra ESCAPE '\\' OR usuario.correo ILIKE :palabra ESCAPE '\\')`, { palabra });
    }
    const usuarios = await qb.orderBy('usuario.nombre', 'ASC').take(50).getMany();
    return { datos: usuarios.map(u => ({ id_usuario: u.id_usuario, nombre: u.nombre, correo: u.correo })) };
  }

  async crear(datos: CrearMiembro, actor: Identidad) {
    try {
      return await this.db.transaction(async manager => {
        const usuario = await manager.getRepository(Usuario).createQueryBuilder('usuario')
          .where('usuario.id_usuario = :id', { id: datos.id_usuario })
          .setLock('pessimistic_write').getOne();
        if (!usuario || !usuario.activo) throw new ErrorAplicacion(409, 'Usuario no disponible',
          'El usuario debe existir y estar activo para recibir un perfil de lector');
        const repo = manager.getRepository(Miembro);
        const existe = await repo.findOneBy({ id_usuario: datos.id_usuario });
        if (existe) throw new ErrorAplicacion(409, 'Perfil duplicado', 'Este usuario ya es miembro');
        const creado = await repo.save(repo.create({ id_usuario: datos.id_usuario,
          matricula: normalizar(datos.matricula), telefono: normalizar(datos.telefono), activo: true,
          estado_solicitud: 'APROBADA', id_revisor: actor.id_usuario, resuelto_en: new Date() }));
        await auditar(manager, actor.id_usuario, 'MIEMBRO_CREADO', 'miembros', creado.id_miembro,
          { id_usuario: datos.id_usuario });
        const miembro = await repo.findOneOrFail({ where: { id_miembro: creado.id_miembro },
          relations: { usuario: true } });
        return publico(miembro);
      });
    } catch (error) { return manejarUnicidad(error); }
  }

  async editar(id: number, datos: EditarMiembro, actor: Identidad) {
    try {
      return await this.db.transaction(async manager => {
        const repo = manager.getRepository(Miembro);
        const miembro = await repo.createQueryBuilder('miembro')
          .where('miembro.id_miembro = :id', { id }).setLock('pessimistic_write').getOne();
        if (!miembro) throw new ErrorAplicacion(404, 'Miembro no encontrado', 'No existe ese miembro');
        if (miembro.estado_solicitud !== 'APROBADA') throw new ErrorAplicacion(409, 'Pendiente', 'Primero resuelve la solicitud');
        if (datos.matricula !== undefined) miembro.matricula = normalizar(datos.matricula);
        if (datos.telefono !== undefined) miembro.telefono = normalizar(datos.telefono);
        await repo.save(miembro);
        await auditar(manager, actor.id_usuario, 'MIEMBRO_ACTUALIZADO', 'miembros', id);
        const actualizado = await repo.findOneOrFail({ where: { id_miembro: id }, relations: { usuario: true } });
        return publico(actualizado);
      });
    } catch (error) { return manejarUnicidad(error); }
  }

  async cambiarEstado(id: number, activo: boolean, actor: Identidad) {
    return this.db.transaction(async manager => {
      const repo = manager.getRepository(Miembro);
      const miembro = await repo.createQueryBuilder('miembro')
        .where('miembro.id_miembro = :id', { id }).setLock('pessimistic_write').getOne();
      if (!miembro) throw new ErrorAplicacion(404, 'Miembro no encontrado', 'No existe ese miembro');
      if (miembro.estado_solicitud !== 'APROBADA') throw new ErrorAplicacion(409, 'Pendiente', 'Primero resuelve la solicitud');
      if (activo) {
        const usuario = await manager.getRepository(Usuario).findOneBy({ id_usuario: miembro.id_usuario });
        if (!usuario?.activo) throw new ErrorAplicacion(409, 'Usuario desactivado',
          'No puede habilitarse un lector cuya cuenta de usuario está inactiva');
      }
      miembro.activo = activo;
      await repo.save(miembro);
      await auditar(manager, actor.id_usuario, activo ? 'MIEMBRO_HABILITADO' : 'MIEMBRO_DESHABILITADO', 'miembros', id);
      const actualizado = await repo.findOneOrFail({ where: { id_miembro: id }, relations: { usuario: true } });
      return publico(actualizado);
    });
  }
  // El usuario solicita una membresía. No se convierte automáticamente en lector.
  async solicitar(datos: SolicitarLectura, actor: Identidad) {
    try {
      return await this.db.transaction(async manager => {
        const usuario = await manager.getRepository(Usuario).createQueryBuilder('usuario')
          .where('usuario.id_usuario = :id', { id: actor.id_usuario })
          .setLock('pessimistic_write').getOne();
        if (!usuario?.activo) throw new ErrorAplicacion(403, 'Cuenta inactiva', 'No puedes solicitar membresía');
        const repo = manager.getRepository(Miembro);
        const existente = await repo.findOneBy({ id_usuario: actor.id_usuario });
        if (existente?.estado_solicitud === 'PENDIENTE') {
          throw new ErrorAplicacion(409, 'Solicitud existente', 'Tu solicitud ya está pendiente de revisión');
        }
        if (existente?.estado_solicitud === 'APROBADA') {
          throw new ErrorAplicacion(409, 'Lector registrado', 'Ya tienes un perfil de lector');
        }
        const miembro = existente ?? repo.create({ id_usuario: actor.id_usuario, matricula: null });
        miembro.estado_solicitud = 'PENDIENTE';
        miembro.activo = false;
        miembro.motivo_rechazo = null;
        miembro.id_revisor = null;
        miembro.resuelto_en = null;
        miembro.solicitado_en = new Date();
        if (datos.telefono !== undefined) miembro.telefono = normalizar(datos.telefono);
        const guardado = await repo.save(miembro);
        await auditar(manager, actor.id_usuario, 'MEMBRESIA_SOLICITADA', 'miembros', guardado.id_miembro);
        return { id_miembro: guardado.id_miembro, estado: 'PENDIENTE', solicitado_en: guardado.solicitado_en };
      });
    } catch (error) { return manejarUnicidad(error); }
  }

  async miSolicitud(actor: Identidad) {
    const miembro = await this.db.getRepository(Miembro).findOneBy({ id_usuario: actor.id_usuario });
    if (!miembro) return { estado: 'SIN_SOLICITUD' };
    return { estado: miembro.estado_solicitud, activo: miembro.activo,
      solicitado_en: miembro.solicitado_en, resuelto_en: miembro.resuelto_en,
      motivo_rechazo: miembro.estado_solicitud === 'RECHAZADA' ? miembro.motivo_rechazo : null,
      matricula: miembro.estado_solicitud === 'APROBADA' ? miembro.matricula : null };
  }

  async solicitudesPendientes() {
    const datos = await this.db.getRepository(Miembro).find({
      where: { estado_solicitud: 'PENDIENTE' },
      relations: { usuario: true }, order: { solicitado_en: 'ASC' }, take: 100
    });
    return { datos: datos.map(m => ({ ...publico(m), solicitado_en: m.solicitado_en })), total: datos.length };
  }

  async resolverSolicitud(id: number, datos: ResolverSolicitud, actor: Identidad) {
    try {
      return await this.db.transaction(async manager => {
        const repo = manager.getRepository(Miembro);
        const miembro = await repo.createQueryBuilder('miembro')
          .where('miembro.id_miembro = :id', { id })
          .setLock('pessimistic_write').getOne();
        if (!miembro) throw new ErrorAplicacion(404, 'Solicitud inexistente', 'No se encontró la solicitud');
        if (miembro.estado_solicitud !== 'PENDIENTE') {
          throw new ErrorAplicacion(409, 'Solicitud resuelta', 'La solicitud ya fue revisada');
        }
        if (datos.decision === 'APROBAR') {
          const usuario = await manager.getRepository(Usuario).findOneBy({ id_usuario: miembro.id_usuario });
          if (!usuario?.activo) throw new ErrorAplicacion(409, 'Cuenta inactiva', 'No se puede aprobar una cuenta inactiva');
          miembro.estado_solicitud = 'APROBADA';
          miembro.activo = true;
          // Genera el código a partir de la clave primaria.
          miembro.matricula ||= `ATL-LECT-${String(miembro.id_miembro).padStart(6, '0')}`;
        } else {
          miembro.estado_solicitud = 'RECHAZADA';
          miembro.activo = false;
          miembro.motivo_rechazo = datos.motivo ?? 'Solicitud rechazada';
        }
        miembro.id_revisor = actor.id_usuario;
        miembro.resuelto_en = new Date();
        await repo.save(miembro);
        await auditar(manager, actor.id_usuario,
          datos.decision === 'APROBAR' ? 'MEMBRESIA_APROBADA' : 'MEMBRESIA_RECHAZADA',
          'miembros', miembro.id_miembro, datos.decision === 'RECHAZAR' ? { motivo: miembro.motivo_rechazo } : null);
        const completo = await repo.findOneOrFail({ where: { id_miembro: id }, relations: { usuario: true } });
        return publico(completo);
      });
    } catch (error) { return manejarUnicidad(error); }
  }

}
