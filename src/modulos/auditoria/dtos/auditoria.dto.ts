import { z } from 'zod';

const fecha = z.iso.date();
export const listarAuditoriaDto = z.strictObject({
  pagina: z.coerce.number().int().min(1).max(100000).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(20),
  entidad: z.string().trim().regex(/^[a-z][a-z0-9_]{0,99}$/).optional(),
  accion: z.string().trim().regex(/^[A-Z][A-Z0-9_]{0,99}$/).optional(),
  id_usuario: z.coerce.number().int().positive().optional(),
  fecha_desde: fecha.optional(),
  fecha_hasta: fecha.optional()
}).refine(v => !v.fecha_desde || !v.fecha_hasta || v.fecha_desde <= v.fecha_hasta, {
  message: 'La fecha inicial no puede superar la final', path: ['fecha_hasta']
});
export type ListarAuditoriaDto = z.infer<typeof listarAuditoriaDto>;
