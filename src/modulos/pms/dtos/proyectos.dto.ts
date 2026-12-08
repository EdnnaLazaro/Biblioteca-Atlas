import { z } from 'zod';

export const idProyectoDto = z.coerce.number().int().positive();
const fecha = z.iso.date().refine(v => !Number.isNaN(Date.parse(`${v}T12:00:00Z`)), 'Fecha no válida');
export const estadoProyectoDto = z.enum(['PLANNING', 'ACTIVE', 'COMPLETED']);
const camposProyecto = {
  nombre: z.string().trim().min(5).max(180),
  descripcion: z.string().trim().max(3000).nullable(),
  fecha_inicio: fecha.nullable(),
  fecha_fin: fecha.nullable(),
  estado: estadoProyectoDto
};
function fechasValidas(datos: { fecha_inicio?: string | null; fecha_fin?: string | null }) {
  return !datos.fecha_inicio || !datos.fecha_fin || datos.fecha_fin >= datos.fecha_inicio;
}
export const crearProyectoDto = z.strictObject({
  nombre: camposProyecto.nombre,
  descripcion: camposProyecto.descripcion.optional(),
  fecha_inicio: camposProyecto.fecha_inicio.optional(),
  fecha_fin: camposProyecto.fecha_fin.optional(),
  estado: camposProyecto.estado.default('PLANNING')
}).refine(fechasValidas, { message: 'La fecha final no puede ser anterior al inicio', path: ['fecha_fin'] });
export const editarProyectoDto = z.strictObject({
  nombre: camposProyecto.nombre.optional(),
  descripcion: camposProyecto.descripcion.optional(),
  fecha_inicio: camposProyecto.fecha_inicio.optional(),
  fecha_fin: camposProyecto.fecha_fin.optional(),
  estado: camposProyecto.estado.optional()
}).refine(v => Object.keys(v).length > 0, 'Indica al menos un campo para actualizar');
export const listarProyectosDto = z.strictObject({
  pagina: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(10),
  buscar: z.string().trim().max(120).optional(),
  estado: estadoProyectoDto.optional()
});
export const agregarMiembroDto = z.strictObject({ correo: z.email().trim().toLowerCase().max(255) });
export type CrearProyectoDto = z.infer<typeof crearProyectoDto>;
export type EditarProyectoDto = z.infer<typeof editarProyectoDto>;
export type ListarProyectosDto = z.infer<typeof listarProyectosDto>;
