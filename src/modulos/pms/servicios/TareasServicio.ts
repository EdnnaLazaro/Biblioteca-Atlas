/** Gestiona tareas, asignaciones, estados y seguimientos con autorización por recurso. */
import { confirmarYPublicar, type PublicadorCorreo } from '../../../compartido/colas/publicacion-correo.js';
import type { DataSource, EntityManager } from 'typeorm';
import { Proyecto } from '../../../base-datos/entidades/Proyecto.js';
import { Tarea } from '../../../base-datos/entidades/Tarea.js';
import { AsignacionTarea } from '../../../base-datos/entidades/AsignacionTarea.js';
import { HistorialEstadoTarea } from '../../../base-datos/entidades/HistorialEstadoTarea.js';
import { Seguimiento } from '../../../base-datos/entidades/Seguimiento.js';
import { MiembroProyecto } from '../../../base-datos/entidades/MiembroProyecto.js';
import { Usuario } from '../../../base-datos/entidades/Usuario.js';
import { ErrorAplicacion, errorProhibido } from '../../../compartido/errores/ErrorAplicacion.js';
import { auditar } from '../../seguridad/servicios/auditoria.js';
import { crearNotificacionesDeTarea } from '../../notificaciones/servicios/NotificacionesServicio.js';
import type { Identidad } from '../../seguridad/servicios/tokens.js';
import type { CrearTareaDto, EditarTareaDto, ListarTareasDto } from '../dtos/tareas.dto.js';
import type { EstadoTarea } from '../../../base-datos/entidades/Tarea.js';
import type { CrearSeguimientoDto, ListarSeguimientosDto } from '../dtos/seguimientos.dto.js';

const rolesPms = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR'];
const rolesEjecutores = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR'];
const esAdmin = (actor: Identidad) => actor.roles.includes('SUPER_ADMIN') || actor.roles.includes('ADMIN');
const esManager = (actor: Identidad) => actor.roles.includes('MANAGER');
const tienePms = (actor: Identidad) => actor.roles.some(r => rolesPms.includes(r));
const noExiste = () => new ErrorAplicacion(404, 'Tarea no encontrada', 'No existe o no tienes acceso a esta tarea');

function vista(tarea: Tarea) {
  return {
    id_tarea: tarea.id_tarea, id_proyecto: tarea.id_proyecto,
    titulo: tarea.titulo, descripcion: tarea.descripcion,
    prioridad: tarea.prioridad, estado: tarea.estado, fecha_limite: tarea.fecha_limite,
    id_creado_por: tarea.id_creado_por,
    proyecto: tarea.proyecto ? { id_proyecto: tarea.proyecto.id_proyecto, nombre: tarea.proyecto.nombre } : null,
    creado_en: tarea.creado_en, actualizado_en: tarea.actualizado_en
  };
}

export class TareasServicio {
  constructor(private readonly db: DataSource, private readonly publicarCorreo?: PublicadorCorreo) {}

  private async proyectoAutorizado(id: number, actor: Identidad, manager: EntityManager, gestionar = false, bloqueo = false) {
    if (!tienePms(actor)) throw errorProhibido();
    const qb = manager.getRepository(Proyecto).createQueryBuilder('p').where('p.id_proyecto = :id', { id });
    if (bloqueo) qb.setLock('pessimistic_write');
    const p = await qb.getOne();
    if (!p || p.eliminado_en) throw new ErrorAplicacion(404, 'Proyecto no encontrado', 'Proyecto no disponible');
    const permitido = esAdmin(actor) || p.id_responsable === actor.id_usuario ||
      await manager.getRepository(MiembroProyecto).existsBy({ id_proyecto: id, id_usuario: actor.id_usuario });
    if (!permitido) throw new ErrorAplicacion(404, 'Proyecto no encontrado', 'Proyecto no disponible');
    if (gestionar && !(esAdmin(actor) || (esManager(actor) && p.id_responsable === actor.id_usuario))) {
      throw errorProhibido();
    }
    return p;
  }

  private async tareaAutorizada(id: number, actor: Identidad, manager: EntityManager, bloqueo = false) {
    if (!tienePms(actor)) throw errorProhibido();
    const qb = manager.getRepository(Tarea).createQueryBuilder('t')
      .innerJoinAndSelect('t.proyecto', 'p')
      .where('t.id_tarea = :id AND t.eliminado_en IS NULL AND p.eliminado_en IS NULL', { id });
    // Al asignar/borrar, bloquear también el proyecto para serializar con la salida de integrantes.
    if (bloqueo) qb.setLock('pessimistic_write', undefined, ['t', 'p']);
    const tarea = await qb.getOne();
    if (!tarea) throw noExiste();
    await this.proyectoAutorizado(tarea.id_proyecto, actor, manager);
    return tarea;
  }

  private puedeGestionar(tarea: Tarea, actor: Identidad) {
    return esAdmin(actor) || (esManager(actor) && tarea.proyecto.id_responsable === actor.id_usuario);
  }

  private async puedeActualizarEstado(tarea: Tarea, actor: Identidad, manager: EntityManager) {
    if (this.puedeGestionar(tarea, actor)) return true;
    if (!actor.roles.includes('OPERATOR') && !actor.roles.includes('MANAGER')) return false;
    return manager.getRepository(AsignacionTarea).existsBy({ id_tarea: tarea.id_tarea, id_usuario: actor.id_usuario });
  }

  /** La persona asignada debe tener cuenta activa, rol ejecutor y ser integrante del proyecto. */
  private async validarAsignable(idProyecto: number, idUsuario: number, manager: EntityManager) {
    const u = await manager.getRepository(Usuario).findOne({
      where: { id_usuario: idUsuario, activo: true }, relations: { usuarioRoles: { rol: true } }
    });
    if (!u || !u.usuarioRoles.some(r => rolesEjecutores.includes(r.rol.nombre))) {
      throw new ErrorAplicacion(400, 'Persona no elegible', 'Elige una cuenta activa con rol de trabajo');
    }
    if (!await manager.getRepository(MiembroProyecto).existsBy({ id_proyecto: idProyecto, id_usuario: idUsuario })) {
      throw new ErrorAplicacion(400, 'Fuera del proyecto', 'Primero incorpora a esta persona al proyecto');
    }
    return u;
  }

  async listar(filtro: ListarTareasDto, actor: Identidad, soloMias = false) {
    if (!tienePms(actor)) throw errorProhibido();
    const qb = this.db.getRepository(Tarea).createQueryBuilder('t')
      .innerJoinAndSelect('t.proyecto', 'p', 'p.eliminado_en IS NULL')
      .where('t.eliminado_en IS NULL');
    if (!esAdmin(actor)) {
      qb.andWhere(`(p.id_responsable = :actor OR EXISTS (
        SELECT 1 FROM miembros_proyecto mp
        WHERE mp.id_proyecto = p.id_proyecto AND mp.id_usuario = :actor))`, { actor: actor.id_usuario });
    }
    if (soloMias) {
      qb.andWhere(`EXISTS (
        SELECT 1 FROM asignaciones_tarea a
        WHERE a.id_tarea = t.id_tarea AND a.id_usuario = :actor)`, { actor: actor.id_usuario });
    }
    if (filtro.id_proyecto) qb.andWhere('t.id_proyecto = :proyecto', { proyecto: filtro.id_proyecto });
    if (filtro.estado) qb.andWhere('t.estado = :estado', { estado: filtro.estado });
    if (filtro.prioridad) qb.andWhere('t.prioridad = :prioridad', { prioridad: filtro.prioridad });
    if (filtro.buscar) {
      qb.andWhere("(t.titulo ILIKE :buscar ESCAPE '\\' OR t.descripcion ILIKE :buscar ESCAPE '\\')", {
        buscar: `%${filtro.buscar.replace(/[\\%_]/g, '\\$&')}%`
      });
    }
    const [filas, total] = await qb.orderBy('t.creado_en', 'DESC').addOrderBy('t.id_tarea', 'DESC')
      .skip((filtro.pagina - 1) * filtro.limite).take(filtro.limite).getManyAndCount();
    return { datos: filas.map(vista), meta: { pagina: filtro.pagina, limite: filtro.limite, total,
      paginas: Math.ceil(total / filtro.limite) } };
  }

  async obtener(id: number, actor: Identidad) {
    const t = await this.tareaAutorizada(id, actor, this.db.manager);
    const asignaciones = await this.db.getRepository(AsignacionTarea).find({
      where: { id_tarea: id }, relations: { usuario: true }, order: { fecha_asignacion: 'ASC' }
    });
    return { ...vista(t), puede_editar: this.puedeGestionar(t, actor),
      puede_cambiar_estado: await this.puedeActualizarEstado(t, actor, this.db.manager),
      estado_proyecto: t.proyecto.estado,
      asignados: asignaciones.map(a => ({ id_usuario: a.id_usuario, nombre: a.usuario.nombre,
        correo: a.usuario.correo, fecha_asignacion: a.fecha_asignacion })) };
  }

  async crear(datos: CrearTareaDto, actor: Identidad) {
    return confirmarYPublicar(() => this.db.transaction(async manager => {
      const p = await this.proyectoAutorizado(datos.id_proyecto, actor, manager, true, true);
      if (p.estado === 'COMPLETED') throw new ErrorAplicacion(409, 'Proyecto completado', 'No se agregan tareas a proyectos completados');
      const creador = await manager.getRepository(Usuario).findOneBy({ id_usuario: actor.id_usuario, activo: true });
      if (!creador) throw errorProhibido();
      for (const id of datos.asignados) await this.validarAsignable(p.id_proyecto, id, manager);
      const repo = manager.getRepository(Tarea);
      const t = await repo.save(repo.create({
        id_proyecto: p.id_proyecto, titulo: datos.titulo, descripcion: datos.descripcion ?? null,
        prioridad: datos.prioridad, fecha_limite: datos.fecha_limite ?? null,
        estado: 'TODO', id_creado_por: actor.id_usuario, id_actualizado_por: null
      }));
      await manager.getRepository(HistorialEstadoTarea).insert({
        id_tarea: t.id_tarea, id_usuario: actor.id_usuario, estado_anterior: null, estado_nuevo: 'TODO'
      });
      for (const id of datos.asignados) {
        await manager.getRepository(AsignacionTarea).insert({ id_tarea: t.id_tarea, id_usuario: id, id_asignado_por: actor.id_usuario });
      }
      await crearNotificacionesDeTarea(manager, datos.asignados, actor.id_usuario,
        'TAREA_ASIGNADA', 'Nueva tarea asignada', `Te asignaron la tarea «${t.titulo}» del proyecto «${p.nombre}».`, t.id_tarea);
      await auditar(manager, actor.id_usuario, 'TAREA_CREADA', 'tareas', t.id_tarea, { id_proyecto: p.id_proyecto });
      t.proyecto = p;
      return vista(t);
    }), r => datos.asignados.map(idUsuario => ({ tipo: 'asignacion', idUsuario, idTarea: r.id_tarea })), this.publicarCorreo);
  }

  async editar(id: number, datos: EditarTareaDto, actor: Identidad) {
    return this.db.transaction(async manager => {
      const t = await this.tareaAutorizada(id, actor, manager, true);
      if (!this.puedeGestionar(t, actor)) throw errorProhibido();
      if (t.proyecto.estado === 'COMPLETED') throw new ErrorAplicacion(409, 'Proyecto completado', 'El proyecto está completado');
      if (datos.titulo !== undefined) t.titulo = datos.titulo;
      if (datos.descripcion !== undefined) t.descripcion = datos.descripcion;
      if (datos.prioridad !== undefined) t.prioridad = datos.prioridad;
      if (datos.fecha_limite !== undefined) t.fecha_limite = datos.fecha_limite;
      t.id_actualizado_por = actor.id_usuario;
      await manager.getRepository(Tarea).save(t);
      await auditar(manager, actor.id_usuario, 'TAREA_EDITADA', 'tareas', id, { campos: Object.keys(datos) });
      return vista(t);
    });
  }

  async cambiarEstado(id: number, nuevo: EstadoTarea, actor: Identidad) {
    return this.db.transaction(async manager => {
      const t = await this.tareaAutorizada(id, actor, manager, true);
      if (!await this.puedeActualizarEstado(t, actor, manager)) throw errorProhibido();
      if (t.proyecto.estado === 'COMPLETED') throw new ErrorAplicacion(409, 'Proyecto completado', 'El proyecto está completado');
      if (t.estado === nuevo) throw new ErrorAplicacion(409, 'Estado sin cambios', 'La tarea ya tiene ese estado');
      const anterior = t.estado;
      t.estado = nuevo; t.id_actualizado_por = actor.id_usuario;
      await manager.getRepository(Tarea).save(t);
      await manager.getRepository(HistorialEstadoTarea).insert({
        id_tarea: id, id_usuario: actor.id_usuario, estado_anterior: anterior, estado_nuevo: nuevo
      });
      const asignados = await manager.getRepository(AsignacionTarea).find({ where: { id_tarea: id } });
      await crearNotificacionesDeTarea(manager, [...asignados.map(a => a.id_usuario), t.proyecto.id_responsable],
        actor.id_usuario, 'ESTADO_TAREA', 'Estado de tarea actualizado',
        `La tarea «${t.titulo}» cambió de ${anterior} a ${nuevo}.`, id);
      await auditar(manager, actor.id_usuario, 'ESTADO_TAREA_CAMBIADO', 'tareas', id,
        { anterior, nuevo });
      return { ...vista(t), estado_anterior: anterior };
    });
  }

  /** Comentarios accesibles solo para integrantes del proyecto y personal administrativo. */
  async listarSeguimientos(id: number, filtro: ListarSeguimientosDto, actor: Identidad) {
    await this.tareaAutorizada(id, actor, this.db.manager);
    const [filas, total] = await this.db.getRepository(Seguimiento).findAndCount({
      where: { id_tarea: id }, relations: { autor: true },
      order: { fecha_registro: 'DESC', id_seguimiento: 'DESC' },
      skip: (filtro.pagina - 1) * filtro.limite, take: filtro.limite
    });
    return { datos: filas.map(s => ({ id_seguimiento: s.id_seguimiento, id_tarea: s.id_tarea,
      comentario: s.comentario, fecha_registro: s.fecha_registro,
      autor: { id_usuario: s.id_autor, nombre: s.autor.nombre } })),
      meta: { pagina: filtro.pagina, limite: filtro.limite, total, paginas: Math.ceil(total / filtro.limite) } };
  }

  /** OPERATOR necesita estar asignado; AUDITOR tiene acceso solo de lectura. */
  async agregarSeguimiento(id: number, datos: CrearSeguimientoDto, actor: Identidad) {
    return this.db.transaction(async manager => {
      const tarea = await this.tareaAutorizada(id, actor, manager, true);
      if (tarea.proyecto.estado === 'COMPLETED') {
        throw new ErrorAplicacion(409, 'Proyecto completado', 'No se agregan comentarios a proyectos completados');
      }
      if (!await this.puedeActualizarEstado(tarea, actor, manager)) throw errorProhibido();
      const autor = await manager.getRepository(Usuario).findOneBy({ id_usuario: actor.id_usuario, activo: true });
      if (!autor) throw errorProhibido();
      const repo = manager.getRepository(Seguimiento);
      const seguimiento = await repo.save(repo.create({
        id_tarea: tarea.id_tarea, id_autor: actor.id_usuario, comentario: datos.comentario
      }));
      const asignados = await manager.getRepository(AsignacionTarea).find({ where: { id_tarea: id } });
      await crearNotificacionesDeTarea(manager, [...asignados.map(a => a.id_usuario), tarea.proyecto.id_responsable],
        actor.id_usuario, 'COMENTARIO_TAREA', 'Nuevo comentario en tarea',
        `Hay un comentario nuevo en la tarea «${tarea.titulo}».`, id);
      await auditar(manager, actor.id_usuario, 'SEGUIMIENTO_CREADO', 'seguimientos', seguimiento.id_seguimiento,
        { id_tarea: tarea.id_tarea });
      return { id_seguimiento: seguimiento.id_seguimiento, id_tarea: seguimiento.id_tarea,
        comentario: seguimiento.comentario, fecha_registro: seguimiento.fecha_registro,
        autor: { id_usuario: autor.id_usuario, nombre: autor.nombre } };
    });
  }

  async historial(id: number, actor: Identidad) {
    await this.tareaAutorizada(id, actor, this.db.manager);
    const filas = await this.db.getRepository(HistorialEstadoTarea).find({
      where: { id_tarea: id }, relations: { usuario: true }, order: { fecha_cambio: 'ASC', id_historial: 'ASC' }
    });
    return { datos: filas.map(h => ({ id_historial: h.id_historial,
      estado_anterior: h.estado_anterior, estado_nuevo: h.estado_nuevo,
      fecha_cambio: h.fecha_cambio, usuario: h.usuario.nombre })) };
  }

  async usuariosDisponibles(id: number, actor: Identidad) {
    const t = await this.tareaAutorizada(id, actor, this.db.manager);
    if (!this.puedeGestionar(t, actor)) throw errorProhibido();
    const usuarios = await this.db.getRepository(Usuario).createQueryBuilder('u')
      .innerJoin(MiembroProyecto, 'mp', 'mp.id_usuario = u.id_usuario AND mp.id_proyecto = :p', { p: t.id_proyecto })
      .innerJoinAndSelect('u.usuarioRoles', 'ur')
      .innerJoinAndSelect('ur.rol', 'rol')
      .where('u.activo = true AND rol.nombre IN (:...roles)', { roles: rolesEjecutores })
      .andWhere('NOT EXISTS (SELECT 1 FROM asignaciones_tarea a WHERE a.id_tarea = :t AND a.id_usuario = u.id_usuario)', { t: id })
      .orderBy('u.nombre', 'ASC').getMany();
    return { datos: usuarios.map(u => ({ id_usuario: u.id_usuario, nombre: u.nombre, correo: u.correo })) };
  }

  async asignar(id: number, idUsuario: number, actor: Identidad) {
    return confirmarYPublicar(() => this.db.transaction(async manager => {
      const t = await this.tareaAutorizada(id, actor, manager, true);
      if (!this.puedeGestionar(t, actor)) throw errorProhibido();
      if (t.proyecto.estado === 'COMPLETED') throw new ErrorAplicacion(409, 'Proyecto completado', 'El proyecto está completado');
      const u = await this.validarAsignable(t.id_proyecto, idUsuario, manager);
      if (await manager.getRepository(AsignacionTarea).existsBy({ id_tarea: id, id_usuario: idUsuario })) {
        throw new ErrorAplicacion(409, 'Asignación duplicada', 'La persona ya tiene asignada esta tarea');
      }
      try {
        await manager.getRepository(AsignacionTarea).insert({ id_tarea: id, id_usuario: idUsuario, id_asignado_por: actor.id_usuario });
      } catch (error) {
        if ((error as { code?: string })?.code === '23505') {
          throw new ErrorAplicacion(409, 'Asignación duplicada', 'La persona ya tiene asignada esta tarea');
        }
        throw error;
      }
      await crearNotificacionesDeTarea(manager, [idUsuario], actor.id_usuario,
        'TAREA_ASIGNADA', 'Nueva tarea asignada',
        `Te asignaron la tarea «${t.titulo}» del proyecto «${t.proyecto.nombre}».`, id);
      await auditar(manager, actor.id_usuario, 'TAREA_ASIGNADA', 'tareas', id, { id_usuario: idUsuario });
      return { id_tarea: id, id_usuario: idUsuario, nombre: u.nombre, correo: u.correo };
    }), r => [{ tipo: 'asignacion', idUsuario: r.id_usuario, idTarea: r.id_tarea }], this.publicarCorreo);
  }

  async retirarAsignacion(id: number, idUsuario: number, actor: Identidad) {
    return this.db.transaction(async manager => {
      const t = await this.tareaAutorizada(id, actor, manager, true);
      if (!this.puedeGestionar(t, actor)) throw errorProhibido();
      if (t.proyecto.estado === 'COMPLETED') throw new ErrorAplicacion(409, 'Proyecto completado', 'El proyecto está completado');
      const resultado = await manager.getRepository(AsignacionTarea).delete({ id_tarea: id, id_usuario: idUsuario });
      if (!resultado.affected) throw new ErrorAplicacion(404, 'Asignación no encontrada', 'La persona no está asignada a esa tarea');
      await auditar(manager, actor.id_usuario, 'ASIGNACION_RETIRADA', 'tareas', id, { id_usuario: idUsuario });
      return { mensaje: 'Asignación retirada', id_tarea: id, id_usuario: idUsuario };
    });
  }

  async eliminar(id: number, actor: Identidad) {
    return this.db.transaction(async manager => {
      const t = await this.tareaAutorizada(id, actor, manager, true);
      if (!this.puedeGestionar(t, actor)) throw errorProhibido();
      await manager.getRepository(Tarea).softRemove(t);
      await auditar(manager, actor.id_usuario, 'TAREA_BAJA_LOGICA', 'tareas', id);
      return { mensaje: 'Tarea dada de baja; historial conservado', id_tarea: id };
    });
  }
}
