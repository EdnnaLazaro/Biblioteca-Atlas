import { z } from 'zod';

export const idTareaDto = z.coerce.number().int().positive();
export const estadoTareaDto = z.enum(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']);
export const prioridadTareaDto = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
const fecha = z.iso.date().refine(v => !Number.isNaN(Date.parse(`${v}T12:00:00Z`)), 'Fecha no válida');
const campos = {
  titulo: z.string().trim().min(3).max(180),
  descripcion: z.string().trim().max(3000).nullable(),
  prioridad: prioridadTareaDto,
  fecha_limite: fecha.nullable()
};
export const crearTareaDto = z.strictObject({
  id_proyecto: idTareaDto,
  titulo: campos.titulo,
  descripcion: campos.descripcion.optional(),
  prioridad: campos.prioridad.default('MEDIUM'),
  fecha_limite: campos.fecha_limite.optional(),
  asignados: z.array(idTareaDto).max(30).refine(ids => new Set(ids).size === ids.length, 'No repitas personas').default([])
});
export const editarTareaDto = z.strictObject({
  titulo: campos.titulo.optional(),
  descripcion: campos.descripcion.optional(),
  prioridad: campos.prioridad.optional(),
  fecha_limite: campos.fecha_limite.optional()
}).refine(data => Object.keys(data).length > 0, 'Indica un campo para actualizar');
export const cambiarEstadoTareaDto = z.strictObject({ estado: estadoTareaDto });
export const asignarTareaDto = z.strictObject({ id_usuario: idTareaDto });
export const listarTareasDto = z.strictObject({
  pagina: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(10),
  id_proyecto: idTareaDto.optional(),
  estado: estadoTareaDto.optional(),
  prioridad: prioridadTareaDto.optional(),
  buscar: z.string().trim().max(120).optional()
});
export type CrearTareaDto = z.infer<typeof crearTareaDto>;
export type EditarTareaDto = z.infer<typeof editarTareaDto>;
export type ListarTareasDto = z.infer<typeof listarTareasDto>;
