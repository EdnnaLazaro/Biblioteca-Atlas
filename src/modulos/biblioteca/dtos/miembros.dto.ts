import { z } from 'zod';

export const idMiembroDto = z.coerce.number().int().positive();
const matriculaDto = z.string().trim().min(1).max(60).nullable();
const telefonoDto = z.string().trim().min(1).max(30).regex(/^[0-9+() .-]+$/, 'Teléfono no válido').nullable();

export const crearMiembroDto = z.strictObject({
  id_usuario: z.number().int().positive(),
  matricula: matriculaDto.optional(),
  telefono: telefonoDto.optional()
});
export const editarMiembroDto = z.strictObject({
  matricula: matriculaDto.optional(),
  telefono: telefonoDto.optional()
}).refine(d => Object.keys(d).length > 0, 'Debes indicar al menos un campo');
export const cambiarEstadoMiembroDto = z.strictObject({ activo: z.boolean() });
export const buscarMiembrosDto = z.object({
  buscar: z.string().trim().max(100).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(10)
});
export const buscarUsuariosDisponiblesDto = z.object({
  buscar: z.string().trim().max(100).optional()
});

export const solicitarLecturaDto = z.strictObject({
  telefono: telefonoDto.optional()
});
export const resolverSolicitudDto = z.strictObject({
  decision: z.enum(['APROBAR', 'RECHAZAR']),
  motivo: z.string().trim().min(5).max(250).optional()
}).superRefine((datos, ctx) => {
  if (datos.decision === 'RECHAZAR' && !datos.motivo) {
    ctx.addIssue({ code: 'custom', path: ['motivo'], message: 'Indica un motivo del rechazo' });
  }
});

export type SolicitarLectura = z.infer<typeof solicitarLecturaDto>;
export type ResolverSolicitud = z.infer<typeof resolverSolicitudDto>;
export type CrearMiembro = z.infer<typeof crearMiembroDto>;
export type EditarMiembro = z.infer<typeof editarMiembroDto>;
export type BuscarMiembros = z.infer<typeof buscarMiembrosDto>;
