import { z } from 'zod';

const opcionalTexto = (longitud: number) => z.string().trim().max(longitud).nullable().optional();
export const idLibroDto = z.coerce.number().int().positive();
export const altaLibroDto = z.strictObject({
  titulo: z.string().trim().min(1).max(255),
  autor: opcionalTexto(200), isbn: opcionalTexto(30),
  categoria: opcionalTexto(100), descripcion: opcionalTexto(3000)
});
export const edicionLibroDto = altaLibroDto.partial().refine(
  v => Object.keys(v).length > 0, 'Debes especificar algún campo'
);
export const consultaLibrosDto = z.object({
  buscar: z.string().trim().max(100).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(10)
});
export const altaEjemplarDto = z.strictObject({
  codigo_inventario: z.string().trim().min(1).max(80),
  ubicacion: opcionalTexto(100),
  estado: z.enum(['AVAILABLE', 'MAINTENANCE']).default('AVAILABLE')
});
export const edicionEjemplarDto = z.strictObject({
  estado: z.enum(['AVAILABLE', 'MAINTENANCE', 'RETIRED']),
  ubicacion: opcionalTexto(100)
});
export type AltaLibro = z.infer<typeof altaLibroDto>;
export type EdicionLibro = z.infer<typeof edicionLibroDto>;
export type ConsultaLibros = z.infer<typeof consultaLibrosDto>;
export type AltaEjemplar = z.infer<typeof altaEjemplarDto>;
export type EdicionEjemplar = z.infer<typeof edicionEjemplarDto>;
