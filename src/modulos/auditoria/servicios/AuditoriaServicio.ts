/** Consulta y filtra registros de auditoría de operaciones del sistema. */
import type { DataSource } from 'typeorm';
import type { ListarAuditoriaDto } from '../dtos/auditoria.dto.js';

// Lista de campos permitidos para evitar la exposición de información sensible.
const camposVisibles = new Set([
  'id_usuario', 'id_proyecto', 'id_tarea', 'id_miembro', 'id_ejemplar', 'id_devolucion',
  'fecha_limite', 'anterior', 'nuevo', 'roles_anteriores', 'roles_nuevos', 'campos',
  'id_libro', 'estado_anterior', 'estado_nuevo'
]);
export function detalleSeguro(detalle: unknown): Record<string, unknown> | null {
  if (!detalle || typeof detalle !== 'object' || Array.isArray(detalle)) return null;
  const permitido: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(detalle)) {
    if (!camposVisibles.has(clave)) continue;
    if (typeof valor === 'number' || typeof valor === 'boolean' || typeof valor === 'string') {
      permitido[clave] = typeof valor === 'string' ? valor.slice(0, 160) : valor;
    } else if (Array.isArray(valor)) {
      permitido[clave] = valor.slice(0, 20).filter(v => typeof v === 'string' || typeof v === 'number')
        .map(v => typeof v === 'string' ? v.slice(0, 80) : v);
    }
  }
  return Object.keys(permitido).length ? permitido : null;
}

type FilaAuditoria = {
  id_auditoria: number; id_usuario: number | null; accion: string; entidad: string;
  id_entidad: number | null; detalle: unknown; fecha_registro: Date | string;
  actor_nombre: string | null; actor_correo: string | null;
};

export class AuditoriaServicio {
  constructor(private readonly db: DataSource) {}

  async listar(filtro: ListarAuditoriaDto) {
    // Los nombres de columnas son constantes. Todos los valores vienen parametrizados.
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    const agregar = (sql: string, valor: unknown) => {
      parametros.push(valor);
      condiciones.push(sql.replace('?', `$${parametros.length}`));
    };
    if (filtro.entidad) agregar('a.entidad = ?', filtro.entidad);
    if (filtro.accion) agregar('a.accion = ?', filtro.accion);
    if (filtro.id_usuario) agregar('a.id_usuario = ?', filtro.id_usuario);
    if (filtro.fecha_desde) agregar("a.fecha_registro >= (?::date AT TIME ZONE 'America/Mexico_City')", filtro.fecha_desde);
    if (filtro.fecha_hasta) {
      agregar("a.fecha_registro < ((?::date + 1) AT TIME ZONE 'America/Mexico_City')", filtro.fecha_hasta);
    }
    const donde = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
    const [cuenta] = await this.db.query(`SELECT COUNT(*)::int AS total FROM auditoria a ${donde}`, parametros);
    const total = Number(cuenta?.total ?? 0);
    const limitados = [...parametros, filtro.limite, (filtro.pagina - 1) * filtro.limite];
    const filas: FilaAuditoria[] = await this.db.query(`
      SELECT a.id_auditoria, a.id_usuario, a.accion, a.entidad, a.id_entidad,
             a.detalle, a.fecha_registro, u.nombre AS actor_nombre, u.correo AS actor_correo
      FROM auditoria a
      LEFT JOIN usuarios u ON u.id_usuario = a.id_usuario
      ${donde}
      ORDER BY a.fecha_registro DESC, a.id_auditoria DESC
      LIMIT $${limitados.length - 1} OFFSET $${limitados.length}`, limitados);
    return {
      datos: filas.map(a => ({
        id_auditoria: a.id_auditoria,
        usuario: a.id_usuario === null ? null : {
          id_usuario: a.id_usuario, nombre: a.actor_nombre || 'Cuenta no disponible',
          correo: a.actor_correo || null
        },
        accion: a.accion, entidad: a.entidad, id_entidad: a.id_entidad,
        fecha_registro: a.fecha_registro, detalle: detalleSeguro(a.detalle)
      })),
      meta: { pagina: filtro.pagina, limite: filtro.limite, total, paginas: Math.ceil(total / filtro.limite) }
    };
  }
}
