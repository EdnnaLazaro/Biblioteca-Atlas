import type { EntityManager } from 'typeorm';
import { Auditoria } from '../../../base-datos/entidades/Auditoria.js';

export async function auditar(
  manager: EntityManager, idUsuario: number | null, accion: string,
  entidad: string, idEntidad: number | null, detalle: Record<string, unknown> | null = null
): Promise<void> {
  await manager.getRepository(Auditoria).save(manager.getRepository(Auditoria).create({
    id_usuario: idUsuario, accion, entidad, id_entidad: idEntidad, detalle
  }));
}
