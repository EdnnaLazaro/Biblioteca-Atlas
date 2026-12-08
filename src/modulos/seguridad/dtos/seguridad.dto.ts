import { z } from 'zod';

export const registroDto = z.object({
  nombre: z.string().trim().min(2).max(150),
  correo: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(8).max(128)
    .regex(/[A-Z]/, 'Debe incluir una mayúscula')
    .regex(/[a-z]/, 'Debe incluir una minúscula')
    .regex(/[0-9]/, 'Debe incluir un número')
    .regex(/[^A-Za-z0-9]/, 'Debe incluir un carácter especial')
});

export const registrarOperadorDto = registroDto;

export const modificarPasswordDto = z.strictObject({
  password_actual: z.string().min(1),
  password_nueva: registroDto.shape.password
});

export const loginDto = z.object({
  correo: z.string().trim().toLowerCase().email(),
  password: z.string().min(1)
});

export const tokenDto = z.object({ refreshToken: z.string().min(1) });
export const cambioEstadoDto = z.object({ activo: z.boolean() });
export const asignacionRolesDto = z.object({
  roles: z.array(z.enum(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR'])).max(5)
}).refine(x => new Set(x.roles).size === x.roles.length, 'No deben repetirse roles');

export type RegistroDto = z.infer<typeof registroDto>;
export type LoginDto = z.infer<typeof loginDto>;
export type RolesDto = z.infer<typeof asignacionRolesDto>;

export function validarDominioInstitucional(correo: string, dominios: string[]): boolean {
  const partes = correo.toLowerCase().split('@');
  return partes.length === 2 && dominios.includes(partes[1]);
}
