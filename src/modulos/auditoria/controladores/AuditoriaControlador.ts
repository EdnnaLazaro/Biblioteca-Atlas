import type { RequestHandler } from 'express';
import { listarAuditoriaDto } from '../dtos/auditoria.dto.js';
import type { AuditoriaServicio } from '../servicios/AuditoriaServicio.js';

export class AuditoriaControlador {
  constructor(private readonly servicio: AuditoriaServicio) {}
  listar: RequestHandler = async (req, res) => {
    res.json(await this.servicio.listar(listarAuditoriaDto.parse(req.query)));
  };
}
