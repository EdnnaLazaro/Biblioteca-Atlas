import type { RequestHandler } from 'express';
import { identidadRequerida } from '../../seguridad/intermediarios/autenticacion.js';
import { buscarMiembrosDto, buscarUsuariosDisponiblesDto, cambiarEstadoMiembroDto,
  crearMiembroDto, editarMiembroDto, idMiembroDto, solicitarLecturaDto, resolverSolicitudDto } from '../dtos/miembros.dto.js';
import type { MiembrosServicio } from '../servicios/MiembrosServicio.js';

export class MiembrosControlador {
  constructor(private readonly miembros: MiembrosServicio) {}
  solicitar: RequestHandler = async (req, res) => {
    res.status(201).json(await this.miembros.solicitar(solicitarLecturaDto.parse(req.body), identidadRequerida(req)));
  };
  miSolicitud: RequestHandler = async (req, res) => {
    res.json(await this.miembros.miSolicitud(identidadRequerida(req)));
  };
  pendientes: RequestHandler = async (_req, res) => {
    res.json(await this.miembros.solicitudesPendientes());
  };
  resolver: RequestHandler = async (req, res) => {
    res.json(await this.miembros.resolverSolicitud(idMiembroDto.parse(req.params.id),
      resolverSolicitudDto.parse(req.body), identidadRequerida(req)));
  };
  listar: RequestHandler = async (req, res) => {
    res.json(await this.miembros.listar(buscarMiembrosDto.parse(req.query)));
  };
  disponibles: RequestHandler = async (req, res) => {
    const { buscar } = buscarUsuariosDisponiblesDto.parse(req.query);
    res.json(await this.miembros.usuariosDisponibles(buscar));
  };
  mio: RequestHandler = async (req, res) => {
    res.json(await this.miembros.miPerfil(identidadRequerida(req)));
  };
  obtener: RequestHandler = async (req, res) => {
    res.json(await this.miembros.obtener(idMiembroDto.parse(req.params.id), identidadRequerida(req)));
  };
  crear: RequestHandler = async (req, res) => {
    res.status(201).json(await this.miembros.crear(crearMiembroDto.parse(req.body), identidadRequerida(req)));
  };
  editar: RequestHandler = async (req, res) => {
    res.json(await this.miembros.editar(idMiembroDto.parse(req.params.id),
      editarMiembroDto.parse(req.body), identidadRequerida(req)));
  };
  estado: RequestHandler = async (req, res) => {
    const { activo } = cambiarEstadoMiembroDto.parse(req.body);
    res.json(await this.miembros.cambiarEstado(idMiembroDto.parse(req.params.id), activo, identidadRequerida(req)));
  };
}
