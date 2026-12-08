import type { RequestHandler } from 'express';
import { identidadRequerida } from '../../seguridad/intermediarios/autenticacion.js';
import { idNotificacionDto, listarNotificacionesDto } from '../dtos/notificaciones.dto.js';
import type { NotificacionesServicio } from '../servicios/NotificacionesServicio.js';

export class NotificacionesControlador {
  constructor(private readonly servicio: NotificacionesServicio) {}
  listar: RequestHandler = async (req, res) => {
    res.json(await this.servicio.listar(listarNotificacionesDto.parse(req.query), identidadRequerida(req)));
  };
  resumen: RequestHandler = async (req, res) => {
    res.json(await this.servicio.resumen(identidadRequerida(req)));
  };
  marcarLeida: RequestHandler = async (req, res) => {
    res.json(await this.servicio.marcarLeida(idNotificacionDto.parse(req.params.id), identidadRequerida(req)));
  };
  marcarTodasLeidas: RequestHandler = async (req, res) => {
    res.json(await this.servicio.marcarTodasLeidas(identidadRequerida(req)));
  };
}
