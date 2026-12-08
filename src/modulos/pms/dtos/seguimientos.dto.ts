import { z } from 'zod';

export const crearSeguimientoDto = z.strictObject({
  comentario: z.string().trim().min(1, 'Escribe un comentario').max(2000, 'Maximo 2000 caracteres')
});
export const listarSeguimientosDto = z.strictObject({
  pagina: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(20)
});
export type CrearSeguimientoDto = z.infer<typeof crearSeguimientoDto>;
export type ListarSeguimientosDto = z.infer<typeof listarSeguimientosDto>;
