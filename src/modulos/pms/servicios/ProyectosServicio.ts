/** Gestiona proyectos e integrantes con autorización por recurso. */
import type { DataSource, EntityManager } from 'typeorm';
import { Proyecto } from '../../../base-datos/entidades/Proyecto.js';
import { MiembroProyecto } from '../../../base-datos/entidades/MiembroProyecto.js';
import { AsignacionTarea } from '../../../base-datos/entidades/AsignacionTarea.js';
import { Usuario } from '../../../base-datos/entidades/Usuario.js';
import { ErrorAplicacion, errorProhibido } from '../../../compartido/errores/ErrorAplicacion.js';
import { auditar } from '../../seguridad/servicios/auditoria.js';
import type { Identidad } from '../../seguridad/servicios/tokens.js';
import type { CrearProyectoDto, EditarProyectoDto, ListarProyectosDto } from '../dtos/proyectos.dto.js';

const esAdmin = (actor: Identidad) => actor.roles.some(r => r === 'ADMIN' || r === 'SUPER_ADMIN');
const esManager = (actor: Identidad) => actor.roles.includes('MANAGER');
const tienePms = (actor: Identidad) => actor.roles.some(r =>
  ['ADMIN', 'SUPER_ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR'].includes(r));
const noEncontrado = () => new ErrorAplicacion(404, 'Proyecto no encontrado', 'El proyecto no existe o no tienes acceso');

function vistaProyecto(p: Proyecto) {
  return {
    id_proyecto: p.id_proyecto,
    nombre: p.nombre, descripcion: p.descripcion, estado: p.estado,
    fecha_inicio: p.fecha_inicio, fecha_fin: p.fecha_fin,
    id_responsable: p.id_responsable,
    responsable: p.responsable ? { id_usuario: p.responsable.id_usuario, nombre: p.responsable.nombre } : null,
    creado_en: p.creado_en, actualizado_en: p.actualizado_en
  };
}

export class ProyectosServicio {
  constructor(private readonly db: DataSource) {}

  private puedeGestionar(p: Proyecto, actor: Identidad): boolean {
    return esAdmin(actor) || (esManager(actor) && p.id_responsable === actor.id_usuario);
  }

  private async consultar(id: number, actor: Identidad, manager: EntityManager, bloqueo = false): Promise<Proyecto> {
    if (!tienePms(actor)) throw errorProhibido();
    const qb = manager.getRepository(Proyecto).createQueryBuilder('p')
      .leftJoinAndSelect('p.responsable', 'responsable')
      .where('p.id_proyecto = :id AND p.eliminado_en IS NULL', { id });
    if (!esAdmin(actor)) {
      qb.andWhere(`(p.id_responsable = :actor OR EXISTS (
        SELECT 1 FROM miembros_proyecto mp
        WHERE mp.id_proyecto = p.id_proyecto AND mp.id_usuario = :actor))`, { actor: actor.id_usuario });
    }
    if (bloqueo) qb.setLock('pessimistic_write', undefined, ['p']);
    const proyecto = await qb.getOne();
    if (!proyecto) throw noEncontrado();
    return proyecto;
  }

  async listar(filtro: ListarProyectosDto, actor: Identidad) {
    if (!tienePms(actor)) throw errorProhibido();
    const qb = this.db.getRepository(Proyecto).createQueryBuilder('p')
      .leftJoinAndSelect('p.responsable', 'responsable')
      .where('p.eliminado_en IS NULL');
    if (!esAdmin(actor)) {
      qb.andWhere(`(p.id_responsable = :actor OR EXISTS (
        SELECT 1 FROM miembros_proyecto mp
        WHERE mp.id_proyecto = p.id_proyecto AND mp.id_usuario = :actor))`, { actor: actor.id_usuario });
    }
    if (filtro.estado) qb.andWhere('p.estado = :estado', { estado: filtro.estado });
    if (filtro.buscar) {
      const buscar = `%${filtro.buscar.replace(/[\\%_]/g, '\\$&')}%`;
      qb.andWhere("(p.nombre ILIKE :buscar ESCAPE '\\' OR p.descripcion ILIKE :buscar ESCAPE '\\')", { buscar });
    }
    const [datos, total] = await qb.orderBy('p.creado_en', 'DESC').addOrderBy('p.id_proyecto', 'DESC')
      .skip((filtro.pagina - 1) * filtro.limite).take(filtro.limite).getManyAndCount();
    return { datos: datos.map(vistaProyecto), meta: { pagina: filtro.pagina, limite: filtro.limite,
      total, paginas: Math.ceil(total / filtro.limite) } };
  }

  async verificarAcceso(id: number, actor: Identidad): Promise<void> {
    await this.consultar(id, actor, this.db.manager);
  }

  async obtener(id: number, actor: Identidad) {
    const proyecto = await this.consultar(id, actor, this.db.manager);
    const miembros = await this.db.getRepository(MiembroProyecto).find({
      where: { id_proyecto: id }, relations: { usuario: true }, order: { fecha_ingreso: 'ASC' }
    });
    return { ...vistaProyecto(proyecto), puede_editar: this.puedeGestionar(proyecto, actor),
      miembros: miembros.map(m => ({ id_usuario: m.id_usuario, nombre: m.usuario.nombre,
        correo: m.usuario.correo, activo: m.usuario.activo, fecha_ingreso: m.fecha_ingreso,
        responsable: m.id_usuario === proyecto.id_responsable })) };
  }

  async crear(datos: CrearProyectoDto, actor: Identidad) {
    if (!(esAdmin(actor) || esManager(actor))) throw errorProhibido();
    return this.db.transaction(async manager => {
      const usuario = await manager.getRepository(Usuario).findOneBy({ id_usuario: actor.id_usuario, activo: true });
      if (!usuario) throw errorProhibido();
      const repo = manager.getRepository(Proyecto);
      const proyecto = await repo.save(repo.create({
        nombre: datos.nombre, descripcion: datos.descripcion ?? null,
        fecha_inicio: datos.fecha_inicio ?? null, fecha_fin: datos.fecha_fin ?? null,
        estado: datos.estado, id_responsable: actor.id_usuario
      }));
      await manager.getRepository(MiembroProyecto).save(manager.getRepository(MiembroProyecto).create({
        id_proyecto: proyecto.id_proyecto, id_usuario: actor.id_usuario, id_agregado_por: actor.id_usuario
      }));
      await auditar(manager, actor.id_usuario, 'PROYECTO_CREADO', 'proyectos', proyecto.id_proyecto,
        { nombre: proyecto.nombre, estado: proyecto.estado });
      proyecto.responsable = usuario;
      return vistaProyecto(proyecto);
    });
  }

  async editar(id: number, datos: EditarProyectoDto, actor: Identidad) {
    return this.db.transaction(async manager => {
      const proyecto = await this.consultar(id, actor, manager, true);
      if (!this.puedeGestionar(proyecto, actor)) throw errorProhibido();
      const inicio = datos.fecha_inicio === undefined ? proyecto.fecha_inicio : datos.fecha_inicio;
      const fin = datos.fecha_fin === undefined ? proyecto.fecha_fin : datos.fecha_fin;
      if (inicio && fin && fin < inicio) {
        throw new ErrorAplicacion(400, 'Fechas inválidas', 'La fecha final no puede ser anterior al inicio');
      }
      const cambio = Object.entries(datos).some(([clave, valor]) => valor !== undefined && proyecto[clave as keyof Proyecto] !== valor);
      if (!cambio) return vistaProyecto(proyecto);
      if (datos.nombre !== undefined) proyecto.nombre = datos.nombre;
      if (datos.descripcion !== undefined) proyecto.descripcion = datos.descripcion;
      if (datos.fecha_inicio !== undefined) proyecto.fecha_inicio = datos.fecha_inicio;
      if (datos.fecha_fin !== undefined) proyecto.fecha_fin = datos.fecha_fin;
      if (datos.estado !== undefined) proyecto.estado = datos.estado;
      await manager.getRepository(Proyecto).save(proyecto);
      await auditar(manager, actor.id_usuario, 'PROYECTO_ACTUALIZADO', 'proyectos', id,
        { campos: Object.keys(datos) });
      return vistaProyecto(proyecto);
    });
  }

  async eliminar(id: number, actor: Identidad) {
    return this.db.transaction(async manager => {
      const proyecto = await this.consultar(id, actor, manager, true);
      if (!this.puedeGestionar(proyecto, actor)) throw errorProhibido();
      await manager.getRepository(Proyecto).softRemove(proyecto);
      await auditar(manager, actor.id_usuario, 'PROYECTO_BAJA_LOGICA', 'proyectos', id);
      return { mensaje: 'Proyecto dado de baja. Se conserva su historial.', id_proyecto: id };
    });
  }

  /** Personas disponibles para integrar este proyecto.
   * La API filtra en PostgreSQL y no revela el directorio del personal a usuarios sin permiso.
   * Se consulta siempre al abrir el detalle o refrescar el selector; no se almacena una lista fija.
   */
  async usuariosDisponibles(id: number, actor: Identidad) {
    const proyecto = await this.consultar(id, actor, this.db.manager);
    if (!this.puedeGestionar(proyecto, actor)) throw errorProhibido();

    const usuarios = await this.db.getRepository(Usuario).createQueryBuilder('usuario')
      .innerJoinAndSelect('usuario.usuarioRoles', 'usuarioRol')
      .innerJoinAndSelect('usuarioRol.rol', 'rol')
      .where('usuario.activo = true')
      .andWhere('rol.nombre IN (:...roles)', {
        roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR']
      })
      .andWhere(`NOT EXISTS (
        SELECT 1 FROM miembros_proyecto mp
        WHERE mp.id_proyecto = :id AND mp.id_usuario = usuario.id_usuario
      )`, { id })
      .orderBy('usuario.nombre', 'ASC')
      .addOrderBy('usuario.id_usuario', 'ASC')
      .getMany();

    return { datos: usuarios.map(usuario => ({
      id_usuario: usuario.id_usuario,
      nombre: usuario.nombre,
      correo: usuario.correo,
      roles: usuario.usuarioRoles.map(x => x.rol.nombre).sort()
    })) };
  }

  async agregarMiembro(id: number, correo: string, actor: Identidad) {
    return this.db.transaction(async manager => {
      const proyecto = await this.consultar(id, actor, manager, true);
      if (!this.puedeGestionar(proyecto, actor)) throw errorProhibido();
      const usuario = await manager.getRepository(Usuario).findOne({
        where: { correo: correo.toLowerCase(), activo: true }, relations: { usuarioRoles: { rol: true } }
      });
      if (!usuario || !usuario.usuarioRoles.some(r =>
        ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR'].includes(r.rol.nombre))) {
        throw new ErrorAplicacion(404, 'Personal no encontrado',
          'Solo puedes agregar usuarios activos con un rol de trabajo');
      }
      if (await manager.getRepository(MiembroProyecto).existsBy({ id_proyecto: id, id_usuario: usuario.id_usuario })) {
        throw new ErrorAplicacion(409, 'Ya es integrante', 'La persona ya pertenece a este proyecto');
      }
      try {
        await manager.getRepository(MiembroProyecto).insert({
          id_proyecto: id, id_usuario: usuario.id_usuario, id_agregado_por: actor.id_usuario
        });
      } catch (error) {
        if ((error as { code?: string })?.code === '23505') {
          throw new ErrorAplicacion(409, 'Ya es integrante', 'La persona ya pertenece a este proyecto');
        }
        throw error;
      }
      await auditar(manager, actor.id_usuario, 'MIEMBRO_PROYECTO_AGREGADO', 'proyectos', id,
        { id_usuario: usuario.id_usuario });
      return { id_proyecto: id, id_usuario: usuario.id_usuario, nombre: usuario.nombre, correo: usuario.correo };
    });
  }

  async quitarMiembro(id: number, usuarioId: number, actor: Identidad) {
    return this.db.transaction(async manager => {
      const proyecto = await this.consultar(id, actor, manager, true);
      if (!this.puedeGestionar(proyecto, actor)) throw errorProhibido();
      if (proyecto.id_responsable === usuarioId) {
        throw new ErrorAplicacion(409, 'Responsable protegido', 'No puedes retirar al responsable del proyecto');
      }
      // Impide retirar integrantes con tareas asignadas para conservar la integridad del proyecto.
      const pendientes = await manager.getRepository(AsignacionTarea).createQueryBuilder('a')
        .innerJoin('a.tarea', 't')
        .where('t.id_proyecto = :id AND t.eliminado_en IS NULL AND a.id_usuario = :usuarioId', { id, usuarioId })
        .getCount();
      if (pendientes > 0) throw new ErrorAplicacion(409, 'Asignaciones activas',
        'Primero retira las asignaciones de tareas de esta persona');
      const resultado = await manager.getRepository(MiembroProyecto).delete({ id_proyecto: id, id_usuario: usuarioId });
      if (!resultado.affected) throw new ErrorAplicacion(404, 'Integrante no encontrado', 'La persona no pertenece al proyecto');
      await auditar(manager, actor.id_usuario, 'MIEMBRO_PROYECTO_RETIRADO', 'proyectos', id, { id_usuario: usuarioId });
      return { mensaje: 'Integrante retirado', id_usuario: usuarioId };
    });
  }
}
