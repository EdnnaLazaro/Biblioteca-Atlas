import type { RequestHandler } from 'express';
import { identidadRequerida } from '../../seguridad/intermediarios/autenticacion.js';
import { altaPrestamoDto, consultaPrestamosDto, consultaPropiosDto, devolucionDto, idPrestamoDto } from '../dtos/prestamos.dto.js';
import type { PrestamosServicio } from '../servicios/PrestamosServicio.js';

export class PrestamosControlador {
  constructor(private readonly servicio: PrestamosServicio) {}
  registrar: RequestHandler = async (req, res) => {
    res.status(201).json(await this.servicio.registrar(altaPrestamoDto.parse(req.body), identidadRequerida(req)));
  };
  devolver: RequestHandler = async (req, res) => {
    res.json(await this.servicio.devolver(idPrestamoDto.parse(req.params.id), devolucionDto.parse(req.body), identidadRequerida(req)));
  };
  opciones: RequestHandler = async (req, res) => {
    const busqueda = typeof req.query.buscar === 'string' ? req.query.buscar : '';
    res.json(await this.servicio.opciones(busqueda));
  };
  listar: RequestHandler = async (req, res) => {
    res.json(await this.servicio.listar(consultaPrestamosDto.parse(req.query)));
  };
  mios: RequestHandler = async (req, res) => {
    res.json(await this.servicio.mios(identidadRequerida(req), consultaPropiosDto.parse(req.query)));
  };
  obtener: RequestHandler = async (req, res) => {
    res.json(await this.servicio.obtener(idPrestamoDto.parse(req.params.id), identidadRequerida(req)));
  };
}
