/** Registra y consulta notificaciones personales asociadas a las operaciones del PMS. */
import type { DataSource, EntityManager } from 'typeorm';
import { In, IsNull } from 'typeorm';
import { Notificacion, type TipoNotificacion } from '../../../base-datos/entidades/Notificacion.js';
import { Usuario } from '../../../base-datos/entidades/Usuario.js';
import type { Identidad } from '../../seguridad/servicios/tokens.js';
import { ErrorAplicacion } from '../../../compartido/errores/ErrorAplicacion.js';
import type { ListarNotificacionesDto } from '../dtos/notificaciones.dto.js';

/** Se llama dentro de la misma transacción que guarda una asignación, estado o comentario. */
export async function crearNotificacionesDeTarea(manager: EntityManager, destinatarios: number[],
  actorId: number, tipo: TipoNotificacion, titulo: string, mensaje: string, idTarea: number): Promise<void> {
  const ids = [...new Set(destinatarios)].filter(id => Number.isInteger(id) && id > 0 && id !== actorId);
  if (ids.length === 0) return;
  const activos = await manager.getRepository(Usuario).find({
    where: { id_usuario: In(ids), activo: true }, select: { id_usuario: true }
  });
  if (!activos.length) return;
  await manager.getRepository(Notificacion).insert(activos.map(usuario => ({
    id_usuario: usuario.id_usuario, tipo, titulo: titulo.slice(0, 140),
    mensaje: mensaje.slice(0, 500), id_tarea: idTarea, leida_en: null
  })));
}

export class NotificacionesServicio {
  constructor(private readonly db: DataSource) {}

  async listar(filtro: ListarNotificacionesDto, actor: Identidad) {
    const donde = { id_usuario: actor.id_usuario, ...(filtro.solo_no_leidas ? { leida_en: IsNull() } : {}) };
    const [datos, total] = await this.db.getRepository(Notificacion).findAndCount({
      where: donde, order: { creado_en: 'DESC', id_notificacion: 'DESC' },
      take: filtro.limite, skip: (filtro.pagina - 1) * filtro.limite
    });
    return { datos: datos.map(n => ({ id_notificacion: n.id_notificacion, tipo: n.tipo,
      titulo: n.titulo, mensaje: n.mensaje, id_tarea: n.id_tarea,
      creado_en: n.creado_en, leida_en: n.leida_en })),
      meta: { pagina: filtro.pagina, limite: filtro.limite, total, paginas: Math.ceil(total / filtro.limite) } };
  }

  async resumen(actor: Identidad) {
    const no_leidas = await this.db.getRepository(Notificacion).count({
      where: { id_usuario: actor.id_usuario, leida_en: IsNull() }
    });
    return { no_leidas };
  }

  async marcarLeida(id: number, actor: Identidad) {
    const repo = this.db.getRepository(Notificacion);
    // El predicado del UPDATE incluye siempre id_usuario: evita acceso horizontal (BOLA).
    const actualizado = await repo.createQueryBuilder().update(Notificacion)
      .set({ leida_en: () => 'COALESCE(leida_en, CURRENT_TIMESTAMP)' })
      .where('id_notificacion = :id AND id_usuario = :usuario', { id, usuario: actor.id_usuario })
      .execute();
    if (!actualizado.affected) throw new ErrorAplicacion(404, 'Aviso no encontrado', 'La notificación no existe o no te pertenece');
    return { mensaje: 'Notificación marcada como leída', id_notificacion: id };
  }

  async marcarTodasLeidas(actor: Identidad) {
    const actualizado = await this.db.getRepository(Notificacion).createQueryBuilder()
      .update(Notificacion).set({ leida_en: () => 'CURRENT_TIMESTAMP' })
      .where('id_usuario = :usuario AND leida_en IS NULL', { usuario: actor.id_usuario })
      .execute();
    return { mensaje: 'Notificaciones marcadas como leídas', total: actualizado.affected ?? 0 };
  }
}
