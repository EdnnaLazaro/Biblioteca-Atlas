import type { RequestHandler } from 'express';
import { z } from 'zod';
import { asignacionRolesDto, cambioEstadoDto, registrarOperadorDto } from '../dtos/seguridad.dto.js';
import type { UsuariosServicio } from '../servicios/UsuariosServicio.js';
import { identidadRequerida } from '../intermediarios/autenticacion.js';

const idDto = z.coerce.number().int().positive();

export class UsuariosControlador {
  constructor(private readonly usuarios: UsuariosServicio) {}

  registrarOperador: RequestHandler = async (req, res) => {
    res.status(201).json(await this.usuarios.registrarOperador(registrarOperadorDto.parse(req.body), identidadRequerida(req)));
  };
  listar: RequestHandler = async (_req, res) => {
    res.json({ datos: await this.usuarios.listar() });
  };
  obtener: RequestHandler = async (req, res) => {
    const actor = identidadRequerida(req);
    res.json(await this.usuarios.obtener(idDto.parse(req.params.id), actor));
  };
  estado: RequestHandler = async (req, res) => {
    const actor = identidadRequerida(req);
    const { activo } = cambioEstadoDto.parse(req.body);
    res.json(await this.usuarios.cambiarEstado(idDto.parse(req.params.id), activo, actor));
  };
  roles: RequestHandler = async (req, res) => {
    const actor = identidadRequerida(req);
    const { roles } = asignacionRolesDto.parse(req.body);
    res.json(await this.usuarios.asignarRoles(idDto.parse(req.params.id), roles, actor));
  };
}
