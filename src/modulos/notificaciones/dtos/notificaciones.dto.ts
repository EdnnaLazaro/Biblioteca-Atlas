import { z } from 'zod';

export const listarNotificacionesDto = z.strictObject({
  pagina: z.coerce.number().int().min(1).max(100000).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(20),
  solo_no_leidas: z.enum(['true', 'false']).default('false').transform(v => v === 'true')
});
export const idNotificacionDto = z.coerce.number().int().positive();
export type ListarNotificacionesDto = z.infer<typeof listarNotificacionesDto>;
