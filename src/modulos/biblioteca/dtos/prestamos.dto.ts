import { z } from 'zod';

export const idPrestamoDto = z.coerce.number().int().positive();
export const altaPrestamoDto = z.strictObject({
  id_miembro: z.number().int().positive(),
  id_ejemplar: z.number().int().positive()
});
// La fecha límite se calcula en servidor; el cliente no puede fijarla.
export const devolucionDto = z.strictObject({
  observaciones: z.string().trim().max(500).nullable().optional()
});
export const consultaPrestamosDto = z.strictObject({
  pagina: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(10),
  estado: z.enum(['ACTIVE', 'RETURNED']).optional(),
  id_miembro: z.coerce.number().int().positive().optional()
});
export const consultaPropiosDto = z.strictObject({
  pagina: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(10),
  estado: z.enum(['ACTIVE', 'RETURNED']).optional()
});
export type AltaPrestamo = z.infer<typeof altaPrestamoDto>;
export type NuevaDevolucion = z.infer<typeof devolucionDto>;
export type ConsultaPrestamos = z.infer<typeof consultaPrestamosDto>;
